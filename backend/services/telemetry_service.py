# ==============================================================================
# Telemetry Ingestion & Query Service (Milestone 7.2)
# ==============================================================================
# Handles:
#   - Explicit opt-in simulator-to-registered-device mapping
#   - Strict ownership validation (registered, owned by an ACTIVE user, type match)
#   - Database-level duplicate rejection (unique event_id)
#   - Timestamp skew / staleness checks while preserving delayed valid data
#   - Monotonic last_seen updates strictly from backend receipt time
#   - Authenticated owner-scoped query & summary endpoints

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from models.device import Device, format_utc_iso
from models.telemetry import TelemetryDetection, TelemetryEvent
from models.user import User
from services.device_service import DatabaseOperationError, DeviceNotFoundError

DEFAULT_MAX_FUTURE_SKEW_SECONDS = 300      # 5 minutes ahead of backend clock
DEFAULT_MAX_STALE_AGE_SECONDS = 7 * 86400  # 7 days behind backend clock

_DEFAULT_DETECTOR = None


def _get_default_detector():
    """Lazily initialize one shared AnomalyDetector (keeps models cached)."""
    global _DEFAULT_DETECTOR
    if _DEFAULT_DETECTOR is None:
        import sys

        root = str(Path(__file__).resolve().parents[2])
        if root not in sys.path:
            sys.path.insert(0, root)
        from ai_engine.detector import AnomalyDetector

        _DEFAULT_DETECTOR = AnomalyDetector()
    return _DEFAULT_DETECTOR


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_iso_utc(value: str) -> datetime:
    candidate = value[:-1] + "+00:00" if value.endswith("Z") else value
    dt = datetime.fromisoformat(candidate)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@dataclass(frozen=True)
class DeviceMapping:
    """Temporary local dev mapping from simulator source ID to registered device ID."""

    target_device_id: str
    device_type: Optional[str] = None


def load_device_mappings(path: Optional[str | Path] = None) -> dict[str, DeviceMapping]:
    """Load explicit local simulator mappings from JSON.

    Returns an empty dict when unconfigured — telemetry ingestion rejects all
    unmapped devices by default (never auto-associates personal accounts).
    """
    raw_path = str(path) if path is not None else os.environ.get("SENTINEL_MQTT_DEVICE_MAPPINGS", "")
    if not raw_path.strip():
        return {}
    file_path = Path(raw_path).resolve()
    if not file_path.is_file():
        return {}

    data = json.loads(file_path.read_text(encoding="utf-8"))
    entries = data.get("mappings") if isinstance(data, dict) else None
    if not isinstance(entries, dict):
        raise ValueError("Mapping JSON must contain a 'mappings' object.")

    result: dict[str, DeviceMapping] = {}
    for source_id, spec in entries.items():
        if not isinstance(source_id, str) or not source_id.strip():
            raise ValueError("Mapping source device ID must be a non-empty string.")
        if isinstance(spec, str):
            result[source_id.strip()] = DeviceMapping(target_device_id=spec.strip())
        elif isinstance(spec, dict) and isinstance(spec.get("target_device_id"), str):
            dtype = spec.get("device_type")
            result[source_id.strip()] = DeviceMapping(
                target_device_id=spec["target_device_id"].strip(),
                device_type=dtype.strip() if isinstance(dtype, str) and dtype.strip() else None,
            )
        else:
            raise ValueError(f"Invalid mapping entry for '{source_id}'.")
    return result


@dataclass(frozen=True)
class IngestionOutcome:
    """Structured result of attempting to persist one validated telemetry event."""

    status: str  # 'accepted' | 'duplicate' | 'rejected' | 'error'
    reason: Optional[str] = None
    event_id: Optional[str] = None
    device_id: Optional[str] = None


def ingest_telemetry_event(
    db: Session,
    payload: dict[str, Any],
    *,
    mappings: dict[str, DeviceMapping],
    topic: Optional[str] = None,
    received_at: Optional[datetime] = None,
    max_future_skew_seconds: int = DEFAULT_MAX_FUTURE_SKEW_SECONDS,
    max_stale_age_seconds: int = DEFAULT_MAX_STALE_AGE_SECONDS,
    detector: Any = None,
) -> IngestionOutcome:
    """Persist one already-schema-validated telemetry dict into SQLite.

    Ownership is determined strictly from the backend database (never telemetry).
    When ``topic`` is supplied, verifies the MQTT topic device ID strictly
    matches the payload device_id (defense-in-depth alongside broker ACLs).
    """
    now = _ensure_utc(received_at or datetime.now(timezone.utc))
    source_id = payload.get("device_id", "")
    event_id = payload.get("event_id", "")
    incoming_type = payload.get("device_type", "")

    # 0. Defense-in-depth: confirm MQTT topic identity matches payload device_id
    if topic is not None:
        from mqtt.topics import parse_telemetry_topic

        try:
            topic_device_id = parse_telemetry_topic(topic)
        except ValueError:
            return IngestionOutcome(
                status="rejected",
                reason="Malformed MQTT telemetry topic.",
                event_id=event_id,
                device_id=source_id,
            )
        if topic_device_id != source_id:
            return IngestionOutcome(
                status="rejected",
                reason="Device identity mismatch between MQTT topic and payload.",
                event_id=event_id,
                device_id=source_id,
            )

    # 1. Explicit opt-in simulator mapping required
    mapping = mappings.get(source_id)
    if mapping is None:
        return IngestionOutcome(
            status="rejected",
            reason="Device is not explicitly mapped for telemetry ingestion.",
            event_id=event_id,
            device_id=source_id,
        )

    if mapping.device_type and mapping.device_type != incoming_type:
        return IngestionOutcome(
            status="rejected",
            reason="Incoming device_type does not match mapping configuration.",
            event_id=event_id,
            device_id=source_id,
        )

    # 2. Validate device timestamp policy (skew & extreme staleness)
    try:
        device_ts = _parse_iso_utc(payload["timestamp"])
    except (KeyError, TypeError, ValueError):
        return IngestionOutcome(
            status="rejected",
            reason="Invalid device UTC timestamp.",
            event_id=event_id,
            device_id=source_id,
        )

    if (device_ts - now).total_seconds() > max_future_skew_seconds:
        return IngestionOutcome(
            status="rejected",
            reason="Device timestamp is too far in the future.",
            event_id=event_id,
            device_id=source_id,
        )
    if (now - device_ts).total_seconds() > max_stale_age_seconds:
        return IngestionOutcome(
            status="rejected",
            reason="Device timestamp exceeds maximum allowed staleness.",
            event_id=event_id,
            device_id=source_id,
        )

    try:
        # 3. Resolve registered device & verify active owner strictly from DB
        device = db.scalar(
            select(Device).where(Device.device_id == mapping.target_device_id)
        )
        if device is None:
            return IngestionOutcome(
                status="rejected",
                reason="Mapped registered device does not exist.",
                event_id=event_id,
                device_id=source_id,
            )
        if device.owner_id is None:
            return IngestionOutcome(
                status="rejected",
                reason="Legacy unowned devices cannot accept telemetry.",
                event_id=event_id,
                device_id=device.device_id,
            )

        owner = db.get(User, device.owner_id)
        if owner is None or not owner.is_active:
            return IngestionOutcome(
                status="rejected",
                reason="Device owner account is missing or inactive.",
                event_id=event_id,
                device_id=device.device_id,
            )

        if device.device_type != incoming_type:
            return IngestionOutcome(
                status="rejected",
                reason="Telemetry device_type does not match registered device type.",
                event_id=event_id,
                device_id=device.device_id,
            )

        # 4. Fast duplicate check before insert (unique constraint guarantees safety)
        existing = db.scalar(
            select(TelemetryEvent.id).where(TelemetryEvent.event_id == event_id)
        )
        if existing is not None:
            return IngestionOutcome(
                status="duplicate",
                reason="Duplicate event_id already recorded.",
                event_id=event_id,
                device_id=device.device_id,
            )

        # 5. Insert telemetry row
        row = TelemetryEvent(
            event_id=event_id,
            device_id=device.id,
            public_device_id=device.device_id,
            schema_version=payload["schema_version"],
            event_type=payload["event_type"],
            timestamp=device_ts,
            received_at=now,
            sequence_number=payload["sequence_number"],
            reporting_interval=payload["reporting_interval"],
            readings=payload["readings"],
        )
        db.add(row)
        db.flush()  # obtain row.id for 1-to-1 TelemetryDetection FK

        # 5b. Run anomaly detection (ML + explainable rules) & persist result
        #     Gracefully records `unavailable` (anomaly_detected=NULL) if model missing;
        #     never classifies unavailable predictions as normal.
        active_detector = detector if detector is not None else _get_default_detector()
        det = active_detector.predict(device.device_type, payload["readings"])
        db.add(
            TelemetryDetection(
                telemetry_event_id=row.id,
                device_id=device.id,
                anomaly_detected=det.anomaly_detected,
                anomaly_score=det.anomaly_score,
                ml_anomaly=det.ml_anomaly,
                rule_anomaly=det.rule_anomaly,
                detection_method=det.detection_method,
                explanation=det.explanation[:500],
                model_version=det.model_version,
                evaluated_at=now,
            )
        )
        db.flush()

        # 5c. Explainable risk assessment & deduplicated alert generation (B10)
        from services.alert_service import apply_risk_and_generate_alert, count_recent_suspicious
        from services.risk_assessment import assess_risk

        recent_susp = count_recent_suspicious(
            db,
            device.id,
            now=now,
            exclude_event_id=row.id,
        )
        risk = assess_risk(
            device_type=device.device_type,
            device_name=device.name,
            readings=payload["readings"],
            anomaly_detected=det.anomaly_detected,
            ml_anomaly=det.ml_anomaly,
            rule_anomaly=det.rule_anomaly,
            detection_method=det.detection_method,
            triggered_rules=det.triggered_rules,
            recent_suspicious_count=recent_susp,
        )
        apply_risk_and_generate_alert(
            db,
            device,
            risk,
            detection_method=det.detection_method,
            now=now,
        )

        # 6. Monotonic last_seen using backend receipt time (never moves backwards)
        if device.last_seen is None or now > _ensure_utc(device.last_seen):
            device.last_seen = now

        # Do NOT overwrite future isolation state, health, or risk_level
        if device.status != "isolated":
            device.status = "online"
        device.updated_at = now

        db.commit()
        return IngestionOutcome(
            status="accepted",
            event_id=event_id,
            device_id=device.device_id,
        )
    except IntegrityError:
        db.rollback()
        return IngestionOutcome(
            status="duplicate",
            reason="Duplicate event_id rejected by database constraint.",
            event_id=event_id,
            device_id=mapping.target_device_id,
        )
    except SQLAlchemyError:
        db.rollback()
        return IngestionOutcome(
            status="error",
            reason="Database write failed during telemetry ingestion.",
            event_id=event_id,
            device_id=mapping.target_device_id,
        )


# ------------------------------------------------------------------------------
# Authenticated Owner-Scoped Query Helpers
# ------------------------------------------------------------------------------

def _get_owned_device_or_raise(db: Session, owner_id: int, device_id: str) -> Device:
    row = db.scalar(
        select(Device).where(
            Device.device_id == device_id,
            Device.owner_id == owner_id,
        )
    )
    if row is None:
        raise DeviceNotFoundError(f"Device '{device_id}' was not found.")
    return row


def get_latest_telemetry(db: Session, owner_id: int, device_id: str) -> dict:
    try:
        device = _get_owned_device_or_raise(db, owner_id, device_id)
        latest = db.scalar(
            select(TelemetryEvent)
            .where(TelemetryEvent.device_id == device.id)
            .order_by(TelemetryEvent.received_at.desc(), TelemetryEvent.id.desc())
            .limit(1)
        )
        if latest is None:
            return {
                "device_id": device.device_id,
                "device_type": device.device_type,
                "has_telemetry": False,
                "timestamp": None,
                "received_at": None,
                "sequence_number": None,
                "readings": None,
                "detection": None,
            }
        det_row = db.scalar(
            select(TelemetryDetection).where(
                TelemetryDetection.telemetry_event_id == latest.id
            )
        )
        return {
            "device_id": device.device_id,
            "device_type": device.device_type,
            "has_telemetry": True,
            "timestamp": format_utc_iso(latest.timestamp),
            "received_at": format_utc_iso(latest.received_at),
            "sequence_number": latest.sequence_number,
            "readings": latest.readings,
            "detection": det_row.to_api_dict() if det_row is not None else None,
        }
    except DeviceNotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to retrieve latest telemetry.") from exc


def list_telemetry_history(
    db: Session,
    owner_id: int,
    device_id: str,
    *,
    limit: int = 50,
    offset: int = 0,
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
) -> dict:
    try:
        device = _get_owned_device_or_raise(db, owner_id, device_id)
        filters = [TelemetryEvent.device_id == device.id]
        if start_time is not None:
            filters.append(TelemetryEvent.received_at >= _ensure_utc(start_time))
        if end_time is not None:
            filters.append(TelemetryEvent.received_at <= _ensure_utc(end_time))

        total = (
            db.scalar(select(func.count(TelemetryEvent.id)).where(*filters)) or 0
        )
        rows = db.scalars(
            select(TelemetryEvent)
            .where(*filters)
            .order_by(TelemetryEvent.received_at.desc(), TelemetryEvent.id.desc())
            .offset(offset)
            .limit(limit)
        ).all()

        event_ids = [r.id for r in rows]
        det_map: dict[int, dict] = {}
        if event_ids:
            det_rows = db.scalars(
                select(TelemetryDetection).where(
                    TelemetryDetection.telemetry_event_id.in_(event_ids)
                )
            ).all()
            det_map = {d.telemetry_event_id: d.to_api_dict() for d in det_rows}

        return {
            "device_id": device.device_id,
            "device_type": device.device_type,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [row.to_api_dict(device.device_type, detection=det_map.get(row.id)) for row in rows],
        }
    except DeviceNotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to retrieve telemetry history.") from exc


def get_device_telemetry_summary(db: Session, owner_id: int, device_id: str) -> dict:
    try:
        device = _get_owned_device_or_raise(db, owner_id, device_id)
        stats = db.execute(
            select(
                func.count(TelemetryEvent.id),
                func.min(TelemetryEvent.received_at),
                func.max(TelemetryEvent.received_at),
            ).where(TelemetryEvent.device_id == device.id)
        ).one()
        return {
            "device_id": device.device_id,
            "device_type": device.device_type,
            "total_readings": stats[0] or 0,
            "first_received_at": format_utc_iso(stats[1]),
            "last_received_at": format_utc_iso(stats[2]),
            "status": device.status,
            "reporting_interval": device.reporting_interval,
        }
    except DeviceNotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to compute device telemetry summary.") from exc


def get_account_telemetry_summary(db: Session, owner_id: int) -> dict:
    try:
        device_ids_sub = select(Device.id).where(Device.owner_id == owner_id)
        total_records = (
            db.scalar(
                select(func.count(TelemetryEvent.id)).where(
                    TelemetryEvent.device_id.in_(device_ids_sub)
                )
            )
            or 0
        )
        reporting_devices = (
            db.scalar(
                select(func.count(func.distinct(TelemetryEvent.device_id))).where(
                    TelemetryEvent.device_id.in_(device_ids_sub)
                )
            )
            or 0
        )
        most_recent = db.scalar(
            select(func.max(TelemetryEvent.received_at)).where(
                TelemetryEvent.device_id.in_(device_ids_sub)
            )
        )
        online_devices = (
            db.scalar(
                select(func.count(Device.id)).where(
                    Device.owner_id == owner_id,
                    Device.status == "online",
                )
            )
            or 0
        )
        offline_devices = (
            db.scalar(
                select(func.count(Device.id)).where(
                    Device.owner_id == owner_id,
                    Device.status == "offline",
                )
            )
            or 0
        )
        return {
            "total_telemetry_records": total_records,
            "reporting_devices": reporting_devices,
            "online_devices": online_devices,
            "offline_devices": offline_devices,
            "most_recent_received_at": format_utc_iso(most_recent),
        }
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to compute account telemetry summary.") from exc


def get_account_analytics(
    db: Session,
    owner_id: int,
    *,
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    device_id: Optional[str] = None,
    device_type: Optional[str] = None,
    location: Optional[str] = None,
    risk_level: Optional[str] = None,
    buckets: int = 12,
    tz_offset_minutes: int = 0,
    recent_limit: int = 30,
) -> dict:
    """Compute exact owner-scoped analytics across ALL matching SQLite rows.

    Avoids page-1 truncation and N+1 per-device calls. Never converts
    unavailable AI detections (anomaly_detected IS NULL) into normal readings.
    """
    from datetime import timedelta

    from models.alert import SecurityAlert

    try:
        now = datetime.now(timezone.utc)
        win_end = _ensure_utc(end_time) if end_time is not None else now
        win_start = (
            _ensure_utc(start_time)
            if start_time is not None
            else (win_end - timedelta(hours=24))
        )
        duration = max(timedelta(minutes=1), win_end - win_start)
        prev_start = win_start - duration
        prev_end = win_start

        bucket_count = max(4, min(24, int(buckets)))
        bucket_seconds = max(1.0, duration.total_seconds() / bucket_count)
        tz_shift = timedelta(minutes=max(-840, min(840, int(tz_offset_minutes))))

        # 1. Owned devices (used for filters & device status/risk snapshots)
        all_devices = db.scalars(
            select(Device).where(Device.owner_id == owner_id)
        ).all()
        device_by_pk = {d.id: d for d in all_devices}

        status_counts = {"online": 0, "offline": 0, "other": 0}
        risk_counts = {"low": 0, "medium": 0, "high": 0, "unknown": 0}
        filtered_device_pks: list[int] = []
        for d in all_devices:
            if d.status == "online":
                status_counts["online"] += 1
            elif d.status == "offline":
                status_counts["offline"] += 1
            else:
                status_counts["other"] += 1
            rk = d.risk_level if d.risk_level in risk_counts else "unknown"
            risk_counts[rk] += 1

            if device_id and d.device_id.lower() != device_id.strip().lower():
                continue
            if device_type and d.device_type != device_type:
                continue
            if location and d.location != location:
                continue
            filtered_device_pks.append(d.id)

        # Initialize empty buckets & 7x24 heatmap
        series: list[dict[str, Any]] = []
        for i in range(bucket_count):
            b_start = win_start + timedelta(seconds=i * bucket_seconds)
            b_end = (
                win_end
                if i == bucket_count - 1
                else win_start + timedelta(seconds=(i + 1) * bucket_seconds)
            )
            series.append(
                {
                    "start_time": format_utc_iso(b_start),
                    "end_time": format_utc_iso(b_end),
                    "normal": 0,
                    "suspicious": 0,
                    "unavailable": 0,
                    "alerts": 0,
                }
            )
        heatmap: list[list[int]] = [[0] * 24 for _ in range(7)]

        if not filtered_device_pks:
            return {
                "window_start": format_utc_iso(win_start),
                "window_end": format_utc_iso(win_end),
                "total_readings": 0,
                "normal_readings": 0,
                "anomalous_readings": 0,
                "unavailable_readings": 0,
                "prev_total_readings": 0,
                "prev_anomalous_readings": 0,
                "total_alerts": 0,
                "active_alerts": 0,
                "acknowledged_alerts": 0,
                "resolved_alerts": 0,
                "prev_active_alerts": 0,
                "prev_resolved_alerts": 0,
                "alert_severity": {"high": 0, "medium": 0, "low": 0, "unknown": 0},
                "device_status_counts": status_counts,
                "device_risk_counts": risk_counts,
                "time_series": series,
                "affected_devices": [],
                "heatmap": heatmap,
                "recent_activity": [],
            }

        # 2. Telemetry rows in window joined 1-to-1 with detection
        total_readings = 0
        normal_readings = 0
        anomalous_readings = 0
        unavailable_readings = 0
        anom_by_device: dict[int, int] = {}

        # Note: if user filters explicitly by alert risk_level, telemetry readings
        # are unaffected unless no readings exist; risk filtering applies cleanly to alerts.
        telem_rows = db.execute(
            select(
                TelemetryEvent.device_id,
                TelemetryEvent.received_at,
                TelemetryDetection.anomaly_detected,
            )
            .outerjoin(
                TelemetryDetection,
                TelemetryDetection.telemetry_event_id == TelemetryEvent.id,
            )
            .where(
                TelemetryEvent.device_id.in_(filtered_device_pks),
                TelemetryEvent.received_at >= win_start,
                TelemetryEvent.received_at <= win_end,
            )
        ).all()

        for dev_pk, rec_at, is_anom in telem_rows:
            rec_utc = _ensure_utc(rec_at)
            total_readings += 1
            raw_idx = int((rec_utc - win_start).total_seconds() // bucket_seconds)
            idx = max(0, min(bucket_count - 1, raw_idx))

            if is_anom is True:
                anomalous_readings += 1
                series[idx]["suspicious"] += 1
                anom_by_device[dev_pk] = anom_by_device.get(dev_pk, 0) + 1
            elif is_anom is False:
                normal_readings += 1
                series[idx]["normal"] += 1
            else:
                unavailable_readings += 1
                series[idx]["unavailable"] += 1

            local_dt = rec_utc - tz_shift
            # Python weekday: Mon=0..Sun=6 -> convert to Sun=0..Sat=6
            day_idx = (local_dt.weekday() + 1) % 7
            heatmap[day_idx][local_dt.hour] += 1

        # Previous-period telemetry baseline counts
        prev_total_readings = (
            db.scalar(
                select(func.count(TelemetryEvent.id)).where(
                    TelemetryEvent.device_id.in_(filtered_device_pks),
                    TelemetryEvent.received_at >= prev_start,
                    TelemetryEvent.received_at < prev_end,
                )
            )
            or 0
        )
        prev_anomalous_readings = (
            db.scalar(
                select(func.count(TelemetryDetection.id))
                .join(
                    TelemetryEvent,
                    TelemetryEvent.id == TelemetryDetection.telemetry_event_id,
                )
                .where(
                    TelemetryEvent.device_id.in_(filtered_device_pks),
                    TelemetryEvent.received_at >= prev_start,
                    TelemetryEvent.received_at < prev_end,
                    TelemetryDetection.anomaly_detected.is_(True),
                )
            )
            or 0
        )

        # 3. Alerts in window (respecting optional risk_level filter)
        alert_filters = [
            SecurityAlert.owner_id == owner_id,
            SecurityAlert.device_id.in_(filtered_device_pks),
            SecurityAlert.created_at >= win_start,
            SecurityAlert.created_at <= win_end,
        ]
        prev_alert_filters = [
            SecurityAlert.owner_id == owner_id,
            SecurityAlert.device_id.in_(filtered_device_pks),
            SecurityAlert.created_at >= prev_start,
            SecurityAlert.created_at < prev_end,
        ]
        if risk_level:
            norm_risk = risk_level.strip().lower()
            alert_filters.append(SecurityAlert.risk_level == norm_risk)
            prev_alert_filters.append(SecurityAlert.risk_level == norm_risk)

        alert_rows = db.execute(
            select(
                SecurityAlert.device_id,
                SecurityAlert.risk_level,
                SecurityAlert.status,
                SecurityAlert.created_at,
            ).where(*alert_filters)
        ).all()

        total_alerts = 0
        active_alerts = 0
        acknowledged_alerts = 0
        resolved_alerts = 0
        severity_counts = {"high": 0, "medium": 0, "low": 0, "unknown": 0}
        affected_map: dict[int, dict[str, Any]] = {}

        for dev_pk, a_risk, a_status, a_created in alert_rows:
            total_alerts += 1
            if a_status == "active":
                active_alerts += 1
            elif a_status == "acknowledged":
                acknowledged_alerts += 1
            elif a_status == "resolved":
                resolved_alerts += 1

            sev_key = a_risk if a_risk in severity_counts else "unknown"
            severity_counts[sev_key] += 1

            created_utc = _ensure_utc(a_created)
            raw_idx = int((created_utc - win_start).total_seconds() // bucket_seconds)
            idx = max(0, min(bucket_count - 1, raw_idx))
            series[idx]["alerts"] += 1

            dev = device_by_pk.get(dev_pk)
            if dev is not None:
                entry = affected_map.get(dev_pk)
                if entry is None:
                    entry = {
                        "device_id": dev.device_id,
                        "device_name": dev.name,
                        "device_type": dev.device_type,
                        "alert_count": 0,
                        "high_count": 0,
                        "medium_count": 0,
                        "low_count": 0,
                        "anomalous_readings": anom_by_device.get(dev_pk, 0),
                    }
                    affected_map[dev_pk] = entry
                entry["alert_count"] += 1
                if a_risk == "high":
                    entry["high_count"] += 1
                elif a_risk == "medium":
                    entry["medium_count"] += 1
                elif a_risk == "low":
                    entry["low_count"] += 1

        # Include devices that have anomalous readings even with 0 alerts yet
        for dev_pk, anom_cnt in anom_by_device.items():
            if dev_pk not in affected_map and dev_pk in device_by_pk:
                dev = device_by_pk[dev_pk]
                affected_map[dev_pk] = {
                    "device_id": dev.device_id,
                    "device_name": dev.name,
                    "device_type": dev.device_type,
                    "alert_count": 0,
                    "high_count": 0,
                    "medium_count": 0,
                    "low_count": 0,
                    "anomalous_readings": anom_cnt,
                }

        affected_devices = sorted(
            affected_map.values(),
            key=lambda x: (x["high_count"], x["alert_count"], x["anomalous_readings"]),
            reverse=True,
        )[:10]

        prev_active_alerts = (
            db.scalar(
                select(func.count(SecurityAlert.id)).where(
                    *prev_alert_filters,
                    SecurityAlert.status.in_(("active", "acknowledged")),
                )
            )
            or 0
        )
        prev_resolved_alerts = (
            db.scalar(
                select(func.count(SecurityAlert.id)).where(
                    *prev_alert_filters,
                    SecurityAlert.status == "resolved",
                )
            )
            or 0
        )

        # 4. Recent activity (up to recent_limit newest records, 1 query)
        recent_rows = db.execute(
            select(TelemetryEvent, TelemetryDetection)
            .outerjoin(
                TelemetryDetection,
                TelemetryDetection.telemetry_event_id == TelemetryEvent.id,
            )
            .where(
                TelemetryEvent.device_id.in_(filtered_device_pks),
                TelemetryEvent.received_at >= win_start,
                TelemetryEvent.received_at <= win_end,
            )
            .order_by(TelemetryEvent.received_at.desc(), TelemetryEvent.id.desc())
            .limit(max(1, min(100, int(recent_limit))))
        ).all()

        recent_activity: list[dict[str, Any]] = []
        for evt, det in recent_rows:
            dev = device_by_pk.get(evt.device_id)
            recent_activity.append(
                {
                    "event_id": evt.event_id,
                    "device_id": evt.public_device_id,
                    "device_name": dev.name if dev else evt.public_device_id,
                    "device_type": dev.device_type if dev else "Unknown",
                    "location": dev.location if dev else "Unknown",
                    "timestamp": format_utc_iso(evt.timestamp),
                    "received_at": format_utc_iso(evt.received_at),
                    "sequence_number": evt.sequence_number,
                    "anomaly_detected": det.anomaly_detected if det else None,
                    "ml_anomaly": det.ml_anomaly if det else None,
                    "rule_anomaly": det.rule_anomaly if det else None,
                    "detection_method": det.detection_method if det else "unavailable",
                    "explanation": (
                        det.explanation
                        if det
                        else "Analysis unavailable for this reading."
                    ),
                    "anomaly_score": det.anomaly_score if det else None,
                    "model_version": det.model_version if det else None,
                }
            )

        return {
            "window_start": format_utc_iso(win_start),
            "window_end": format_utc_iso(win_end),
            "total_readings": total_readings,
            "normal_readings": normal_readings,
            "anomalous_readings": anomalous_readings,
            "unavailable_readings": unavailable_readings,
            "prev_total_readings": prev_total_readings,
            "prev_anomalous_readings": prev_anomalous_readings,
            "total_alerts": total_alerts,
            "active_alerts": active_alerts,
            "acknowledged_alerts": acknowledged_alerts,
            "resolved_alerts": resolved_alerts,
            "prev_active_alerts": prev_active_alerts,
            "prev_resolved_alerts": prev_resolved_alerts,
            "alert_severity": severity_counts,
            "device_status_counts": status_counts,
            "device_risk_counts": risk_counts,
            "time_series": series,
            "affected_devices": affected_devices,
            "heatmap": heatmap,
            "recent_activity": recent_activity,
        }
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to compute telemetry analytics.") from exc
