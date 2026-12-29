# ==============================================================================
# Security Alert Service (Milestone B10)
# ==============================================================================
# Handles:
#   - Alert generation from explainable RiskAssessmentResult
#   - Deduplication & cooldowns (prevents alert flooding)
#   - In-place risk escalation (medium -> high) without duplicate spam
#   - Dynamic device risk_level updates & sensible recovery after normal streak
#   - Authenticated owner-scoped query, acknowledge, and resolve operations

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from models.alert import SecurityAlert
from models.device import Device
from models.telemetry import TelemetryDetection
from services.device_service import DatabaseOperationError
from services.risk_assessment import RiskAssessmentResult

DEFAULT_RECENT_WINDOW_SECONDS = 300       # 5-minute window for repeated activity
DEFAULT_ALERT_COOLDOWN_SECONDS = 300      # 5-minute dedup cooldown
RECOVERY_NORMAL_STREAK = 3                # consecutive normal readings to recover

_RISK_RANK = {"unknown": 0, "low": 1, "medium": 2, "high": 3}


class AlertNotFoundError(Exception):
    """Raised when an alert does not exist or belongs to another user."""


class InvalidAlertTransitionError(Exception):
    """Raised when attempting an invalid status change (e.g. acknowledging a resolved alert)."""


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def count_recent_suspicious(
    db: Session,
    device_db_id: int,
    *,
    now: datetime,
    window_seconds: int = DEFAULT_RECENT_WINDOW_SECONDS,
    exclude_event_id: Optional[int] = None,
) -> int:
    """Count prior anomalous detections for this device inside the recent window."""
    cutoff = _ensure_utc(now) - timedelta(seconds=window_seconds)
    stmt = select(func.count(TelemetryDetection.id)).where(
        TelemetryDetection.device_id == device_db_id,
        TelemetryDetection.anomaly_detected.is_(True),
        TelemetryDetection.evaluated_at >= cutoff,
    )
    if exclude_event_id is not None:
        stmt = stmt.where(TelemetryDetection.telemetry_event_id != exclude_event_id)
    return int(db.scalar(stmt) or 0)


def count_consecutive_normal(
    db: Session,
    device_db_id: int,
    *,
    limit: int = RECOVERY_NORMAL_STREAK,
) -> int:
    """Count how many of the most recent detections were cleanly normal (False)."""
    recent_flags = db.scalars(
        select(TelemetryDetection.anomaly_detected)
        .where(TelemetryDetection.device_id == device_db_id)
        .order_by(TelemetryDetection.evaluated_at.desc(), TelemetryDetection.id.desc())
        .limit(limit)
    ).all()
    streak = 0
    for flag in recent_flags:
        if flag is False:
            streak += 1
        else:
            break
    return streak


def _allocate_alert_id(db: Session, row_id: int) -> str:
    return f"ALT-{row_id:04d}"


def apply_risk_and_generate_alert(
    db: Session,
    device: Device,
    risk: RiskAssessmentResult,
    *,
    detection_method: str,
    now: datetime,
    cooldown_seconds: int = DEFAULT_ALERT_COOLDOWN_SECONDS,
) -> Optional[SecurityAlert]:
    """Update device.risk_level dynamically and create/deduplicate alert if needed.

    Caller owns committing the surrounding transaction.
    """
    current = _ensure_utc(now)

    # 1. Unavailable risk:
    #    - Preserve active elevated risk ('medium'/'high') so warnings are never hidden.
    #    - Move previously 'low' devices to 'unknown' so unavailable monitoring never
    #      misleadingly implies current safety.
    if risk.risk_level == "unknown":
        if device.risk_level not in ("medium", "high"):
            device.risk_level = "unknown"
        return None

    # 2. Normal reading -> recover device risk_level once streak threshold is reached
    if risk.risk_level == "low" and not risk.should_alert:
        if device.risk_level in ("medium", "high"):
            if count_consecutive_normal(db, device.id) >= RECOVERY_NORMAL_STREAK:
                device.risk_level = "low"
        elif device.risk_level == "unknown":
            # Only set 'low' cleanly when normal reading came from an available model
            device.risk_level = "low"
        return None

    # 3. Elevated risk (medium or high) -> update device risk_level dynamically
    if _RISK_RANK.get(risk.risk_level, 0) >= _RISK_RANK.get(device.risk_level, 0):
        device.risk_level = risk.risk_level

    if not risk.should_alert or device.owner_id is None:
        return None

    # 4. Deduplication & strict cooldown check (<= cooldown_seconds merges; > cooldown creates new alert)
    cooldown_cutoff = current - timedelta(seconds=cooldown_seconds)
    existing = db.scalar(
        select(SecurityAlert)
        .where(
            SecurityAlert.device_id == device.id,
            SecurityAlert.alert_key == risk.alert_key,
            SecurityAlert.status.in_(("active", "acknowledged")),
        )
        .order_by(SecurityAlert.last_seen_at.desc(), SecurityAlert.id.desc())
        .limit(1)
    )
    if existing is not None:
        elapsed_seconds = (current - _ensure_utc(existing.last_seen_at)).total_seconds()
        if elapsed_seconds <= cooldown_seconds:
            existing.occurrence_count += 1
            existing.last_seen_at = current
            # Escalate in place if severity increased; reopen acknowledged alerts for renewed attention
            if _RISK_RANK.get(risk.risk_level, 0) > _RISK_RANK.get(existing.risk_level, 0):
                existing.risk_level = risk.risk_level
                existing.reason = risk.reason[:500]
                existing.recommended_action = risk.recommended_action[:300]
                existing.detection_method = detection_method
                if existing.status == "acknowledged":
                    existing.status = "active"
                    existing.acknowledged_at = None
            return existing

    # Honor resolved cooldown ONLY for non-high alerts.
    # Renewed HIGH-risk activity after resolution MUST raise a new active alert immediately!
    if risk.risk_level != "high":
        recent_resolved = db.scalar(
            select(SecurityAlert)
            .where(
                SecurityAlert.device_id == device.id,
                SecurityAlert.alert_key == risk.alert_key,
                SecurityAlert.status == "resolved",
                SecurityAlert.last_seen_at >= cooldown_cutoff,
                SecurityAlert.risk_level == risk.risk_level,
            )
            .order_by(SecurityAlert.last_seen_at.desc())
            .limit(1)
        )
        if recent_resolved is not None:
            return None

    # 5. Create new persistent alert
    placeholder = f"ALT-TMP-{current.timestamp()}"
    alert = SecurityAlert(
        alert_id=placeholder,
        owner_id=device.owner_id,
        device_id=device.id,
        public_device_id=device.device_id,
        device_name=device.name,
        device_type=device.device_type,
        alert_key=risk.alert_key,
        risk_level=risk.risk_level,
        reason=risk.reason[:500],
        recommended_action=risk.recommended_action[:300],
        detection_method=detection_method,
        status="active",
        occurrence_count=1,
        created_at=current,
        last_seen_at=current,
    )
    db.add(alert)
    db.flush()
    alert.alert_id = _allocate_alert_id(db, alert.id)
    return alert


# ------------------------------------------------------------------------------
# Authenticated Owner-Scoped API Helpers
# ------------------------------------------------------------------------------

def list_alerts(
    db: Session,
    owner_id: int,
    *,
    status: Optional[str] = None,
    risk_level: Optional[str] = None,
    device_id: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    try:
        filters = [SecurityAlert.owner_id == owner_id]
        if status:
            norm_status = status.strip().lower()
            if norm_status == "unresolved":
                filters.append(SecurityAlert.status.in_(("active", "acknowledged")))
            else:
                filters.append(SecurityAlert.status == norm_status)
        if risk_level:
            filters.append(SecurityAlert.risk_level == risk_level.strip().lower())
        if device_id:
            filters.append(SecurityAlert.public_device_id == device_id.strip())

        total = int(db.scalar(select(func.count(SecurityAlert.id)).where(*filters)) or 0)
        rows = db.scalars(
            select(SecurityAlert)
            .where(*filters)
            .order_by(SecurityAlert.created_at.desc(), SecurityAlert.id.desc())
            .offset(offset)
            .limit(limit)
        ).all()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [r.to_api_dict() for r in rows],
        }
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to retrieve alerts right now.") from exc


def get_alert_summary(db: Session, owner_id: int) -> dict:
    try:
        def _cnt(*extra):
            return int(
                db.scalar(
                    select(func.count(SecurityAlert.id)).where(
                        SecurityAlert.owner_id == owner_id,
                        *extra,
                    )
                )
                or 0
            )

        return {
            "total_alerts": _cnt(),
            "active_alerts": _cnt(SecurityAlert.status == "active"),
            "acknowledged_alerts": _cnt(SecurityAlert.status == "acknowledged"),
            "resolved_alerts": _cnt(SecurityAlert.status == "resolved"),
            "high_risk_alerts": _cnt(SecurityAlert.risk_level == "high", SecurityAlert.status != "resolved"),
            "medium_risk_alerts": _cnt(SecurityAlert.risk_level == "medium", SecurityAlert.status != "resolved"),
            "low_risk_alerts": _cnt(SecurityAlert.risk_level == "low", SecurityAlert.status != "resolved"),
        }
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to compute alert summary right now.") from exc


def get_alert(db: Session, owner_id: int, alert_id: str) -> dict:
    try:
        row = db.scalar(
            select(SecurityAlert).where(
                SecurityAlert.alert_id == alert_id,
                SecurityAlert.owner_id == owner_id,
            )
        )
        if row is None:
            raise AlertNotFoundError(f"Alert '{alert_id}' was not found.")
        return row.to_api_dict()
    except AlertNotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to retrieve alert right now.") from exc


def acknowledge_alert(db: Session, owner_id: int, alert_id: str) -> dict:
    try:
        row = db.scalar(
            select(SecurityAlert).where(
                SecurityAlert.alert_id == alert_id,
                SecurityAlert.owner_id == owner_id,
            )
        )
        if row is None:
            raise AlertNotFoundError(f"Alert '{alert_id}' was not found.")
        if row.status == "resolved":
            raise InvalidAlertTransitionError("Resolved alerts cannot be acknowledged.")
        if row.status != "acknowledged":
            row.status = "acknowledged"
            row.acknowledged_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(row)
        return row.to_api_dict()
    except (AlertNotFoundError, InvalidAlertTransitionError):
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError("Unable to acknowledge alert right now.") from exc


def resolve_alert(db: Session, owner_id: int, alert_id: str) -> dict:
    try:
        row = db.scalar(
            select(SecurityAlert).where(
                SecurityAlert.alert_id == alert_id,
                SecurityAlert.owner_id == owner_id,
            )
        )
        if row is None:
            raise AlertNotFoundError(f"Alert '{alert_id}' was not found.")
        now = datetime.now(timezone.utc)
        if row.status != "resolved":
            row.status = "resolved"
            row.resolved_at = now
            if row.acknowledged_at is None:
                row.acknowledged_at = now

            # Recalculate device risk_level from any remaining open alerts
            device = db.get(Device, row.device_id)
            if device is not None:
                remaining_levels = db.scalars(
                    select(SecurityAlert.risk_level).where(
                        SecurityAlert.device_id == device.id,
                        SecurityAlert.status.in_(("active", "acknowledged")),
                    )
                ).all()
                if remaining_levels:
                    highest = max(remaining_levels, key=lambda lvl: _RISK_RANK.get(lvl, 0))
                    device.risk_level = highest
                else:
                    device.risk_level = "low"
                device.updated_at = now

            db.commit()
            db.refresh(row)
        return row.to_api_dict()
    except AlertNotFoundError:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError("Unable to resolve alert right now.") from exc
