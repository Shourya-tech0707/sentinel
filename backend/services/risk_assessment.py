# ==============================================================================
# Explainable Risk Assessment Module (Milestone B10)
# ==============================================================================
# Combines B9.1 ML anomaly findings, rule-based findings, reading severity, and
# repeated suspicious activity into plain-English risk levels:
#   low | medium | high | unknown
#
# Key safety principle:
#   An isolated ML-only anomaly is rated LOW (not HIGH) to account for normal
#   false positives from unsupervised Isolation Forest models.
#   Unavailable predictions are rated UNKNOWN (never silently marked normal).
#   No automatic device shutdown or isolation is performed.

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

VALID_RISK_LEVELS: tuple[str, ...] = ("low", "medium", "high", "unknown")


@dataclass(frozen=True)
class RiskAssessmentResult:
    """Plain-English risk decision ready for device updates & alert generation."""

    risk_level: str  # 'low' | 'medium' | 'high' | 'unknown'
    reason: str
    recommended_action: str
    alert_key: str
    should_alert: bool


def _is_severe_reading(device_type: str, readings: dict[str, Any]) -> bool:
    """Check whether reading values strongly exceed prototype demonstration norms."""
    if not isinstance(readings, dict):
        return False

    try:
        if device_type == "Smart Camera":
            return (
                float(readings.get("data_transfer_kb", 0)) > 1500.0
                or float(readings.get("cpu_usage_percent", 0)) > 90.0
                or float(readings.get("temperature_c", 0)) > 60.0
            )
        if device_type == "Smart Lock":
            return (
                int(readings.get("failed_access_count", 0)) >= 6
                or float(readings.get("battery_percent", 100)) < 10.0
            )
        if device_type == "Temperature Sensor":
            temp = float(readings.get("temperature_c", 25))
            hum = float(readings.get("humidity_percent", 50))
            return temp > 48.0 or temp < 10.0 or hum > 90.0 or hum < 20.0
        if device_type == "Smart Energy Meter":
            volt = float(readings.get("voltage_v", 230))
            return (
                float(readings.get("current_a", 0)) > 24.0
                or float(readings.get("power_w", 0)) > 5000.0
                or volt < 205.0
                or volt > 250.0
            )
        if device_type == "Industrial Sensor":
            return (
                float(readings.get("vibration_mm_s", 0)) > 9.0
                or float(readings.get("temperature_c", 50)) > 88.0
                or float(readings.get("operating_load_percent", 50)) > 95.0
            )
    except (TypeError, ValueError):
        return False
    return False


def _recommended_action(device_type: str, risk_level: str) -> str:
    """Provide a calm, practical next step for non-technical users."""
    urgency = "Check right away: " if risk_level == "high" else "When convenient: "
    actions = {
        "Smart Camera": (
            f"{urgency}verify the camera area is clear and confirm no unexpected video streaming or overheating."
        ),
        "Smart Lock": (
            f"{urgency}check the door is physically secure and review who recently tried to unlock it."
        ),
        "Temperature Sensor": (
            f"{urgency}check the room or storage area for overheating, airflow issues, or a loose sensor."
        ),
        "Smart Energy Meter": (
            f"{urgency}inspect connected appliances or machinery for an unusual power draw or overload."
        ),
        "Industrial Sensor": (
            f"{urgency}inspect the equipment for unusual vibration, heat buildup, or excessive load."
        ),
    }
    return actions.get(device_type, f"{urgency}inspect this device and verify its recent activity.")


def _build_alert_key(device_type: str, triggered_rules: tuple[str, ...], ml_only: bool) -> str:
    slug = device_type.lower().replace(" ", "_")
    if triggered_rules:
        primary = sorted(triggered_rules)[0]
        return f"{slug}:{primary}"
    if ml_only:
        return f"{slug}:repeated_ml_anomaly"
    return f"{slug}:unusual_activity"


def assess_risk(
    *,
    device_type: str,
    device_name: str,
    readings: dict[str, Any],
    anomaly_detected: bool | None,
    ml_anomaly: bool | None,
    rule_anomaly: bool | None,
    detection_method: str,
    triggered_rules: tuple[str, ...] = (),
    recent_suspicious_count: int = 0,
) -> RiskAssessmentResult:
    """Assess explainable device risk from detection output and recent history."""
    # 1. Insufficient / unavailable detection data -> UNKNOWN (never mark low/normal!)
    if anomaly_detected is None or detection_method == "unavailable":
        return RiskAssessmentResult(
            risk_level="unknown",
            reason=(
                f"Risk cannot be assessed for {device_name} right now because monitoring "
                "or model analysis data is unavailable."
            ),
            recommended_action="Check that device readings and anomaly models are available.",
            alert_key=f"{device_type.lower().replace(' ', '_')}:unavailable",
            should_alert=False,
        )

    # 2. Normal reading -> LOW risk, no alert
    if not anomaly_detected:
        return RiskAssessmentResult(
            risk_level="low",
            reason=f"{device_name} is reporting readings within its expected normal pattern.",
            recommended_action="No action needed.",
            alert_key="",
            should_alert=False,
        )

    severe = _is_severe_reading(device_type, readings)
    both_flagged = bool(ml_anomaly) and bool(rule_anomaly)
    ml_only = bool(ml_anomaly) and not bool(rule_anomaly)
    alert_key = _build_alert_key(device_type, triggered_rules, ml_only)
    repeat_note = (
        f" Similar unusual activity was seen {recent_suspicious_count + 1} times recently."
        if recent_suspicious_count >= 1
        else ""
    )

    # 3. High risk: confirmed severe/repeated problem (NEVER an isolated ML-only blip!)
    if (
        (both_flagged and (severe or recent_suspicious_count >= 1))
        or (bool(rule_anomaly) and severe and recent_suspicious_count >= 1)
        or (recent_suspicious_count >= 3)
    ):
        if both_flagged and severe:
            reason = (
                f"{device_name} reported a strong unusual reading flagged by both smart detection "
                f"and safety checks.{repeat_note}"
            )
        elif both_flagged:
            reason = (
                f"{device_name} showed repeated unusual activity flagged by both smart detection "
                f"and safety checks.{repeat_note}"
            )
        else:
            reason = (
                f"{device_name} has repeatedly reported unusual readings over a short period.{repeat_note}"
            )
        return RiskAssessmentResult(
            risk_level="high",
            reason=reason,
            recommended_action=_recommended_action(device_type, "high"),
            alert_key=alert_key,
            should_alert=True,
        )

    # 4. Isolated ML-only anomaly -> LOW risk (accounts for false positives!)
    if ml_only and recent_suspicious_count == 0:
        return RiskAssessmentResult(
            risk_level="low",
            reason=(
                f"{device_name} had a single minor unusual pattern noticed by smart detection, "
                "with no safety limits crossed. This can occasionally be a normal variation."
            ),
            recommended_action="No immediate action needed. SENTINEL will alert if the pattern repeats.",
            alert_key=alert_key,
            should_alert=False,
        )

    # 5. Medium risk: rule triggered, combined first-time event, or repeated ML-only pattern
    if ml_only:
        reason = (
            f"{device_name} has shown an unusual pattern multiple times in a row.{repeat_note}"
        )
    elif both_flagged:
        reason = (
            f"{device_name} reported an unusual reading noticed by both smart detection and basic checks."
        )
    else:
        reason = (
            f"{device_name} reported a reading outside its expected normal range.{repeat_note}"
        )
    return RiskAssessmentResult(
        risk_level="medium",
        reason=reason,
        recommended_action=_recommended_action(device_type, "medium"),
        alert_key=alert_key,
        should_alert=True,
    )
