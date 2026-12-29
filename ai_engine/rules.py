"""Simple, explainable rule-based checks per SENTINEL device type (B9).

These rules reflect the prototype simulator's documented demonstration bands
(NOT certified industrial safety limits or utility specifications).
Rule findings are reported separately from Isolation Forest ML findings.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class RuleCheckResult:
    """Outcome of running deterministic explainable rules on one telemetry dict."""

    anomaly_detected: bool
    triggered_rules: tuple[str, ...]
    reasons: tuple[str, ...]


def evaluate_rules(device_type: str, readings: dict[str, Any]) -> RuleCheckResult:
    """Check one reading dictionary against simple transparent demonstration rules."""
    triggered: list[str] = []
    reasons: list[str] = []

    if device_type == "Smart Camera":
        if readings["data_transfer_kb"] > 750.0:
            triggered.append("high_data_transfer")
            reasons.append(
                f"data transfer ({readings['data_transfer_kb']} KB) exceeds demo baseline (<= 750 KB)"
            )
        if readings["cpu_usage_percent"] > 70.0:
            triggered.append("high_cpu_usage")
            reasons.append(
                f"CPU usage ({readings['cpu_usage_percent']}%) exceeds demo baseline (<= 70%)"
            )
        if readings["temperature_c"] > 50.0:
            triggered.append("camera_overheat")
            reasons.append(
                f"camera temperature ({readings['temperature_c']} C) exceeds demo baseline (<= 50 C)"
            )

    elif device_type == "Smart Lock":
        if readings["failed_access_count"] >= 3:
            triggered.append("excessive_failed_access")
            reasons.append(
                f"failed access count ({readings['failed_access_count']}) is unusually high (>= 3)"
            )
        if readings["battery_percent"] < 15.0:
            triggered.append("low_lock_battery")
            reasons.append(
                f"battery level ({readings['battery_percent']}%) is critically low (< 15%)"
            )

    elif device_type == "Temperature Sensor":
        if readings["temperature_c"] > 34.0 or readings["temperature_c"] < 15.0:
            triggered.append("temperature_out_of_band")
            reasons.append(
                f"temperature ({readings['temperature_c']} C) is outside demo normal band (15–34 C)"
            )
        if readings["humidity_percent"] > 75.0 or readings["humidity_percent"] < 32.0:
            triggered.append("humidity_out_of_band")
            reasons.append(
                f"humidity ({readings['humidity_percent']}%) is outside demo normal band (32–75%)"
            )

    elif device_type == "Smart Energy Meter":
        if readings["current_a"] > 14.0:
            triggered.append("high_current_spike")
            reasons.append(
                f"current ({readings['current_a']} A) exceeds demo baseline (<= 14 A)"
            )
        if readings["power_w"] > 2800.0:
            triggered.append("high_power_spike")
            reasons.append(
                f"active power ({readings['power_w']} W) exceeds demo baseline (<= 2800 W)"
            )
        if readings["voltage_v"] < 215.0 or readings["voltage_v"] > 245.0:
            triggered.append("voltage_out_of_band")
            reasons.append(
                f"voltage ({readings['voltage_v']} V) is outside demo band (215–245 V)"
            )

    elif device_type == "Industrial Sensor":
        if readings["vibration_mm_s"] > 5.0:
            triggered.append("high_vibration")
            reasons.append(
                f"vibration ({readings['vibration_mm_s']} mm/s) exceeds demo baseline (<= 5.0 mm/s)"
            )
        if readings["temperature_c"] > 70.0:
            triggered.append("high_machinery_temp")
            reasons.append(
                f"temperature ({readings['temperature_c']} C) exceeds demo baseline (<= 70 C)"
            )
        if readings["operating_load_percent"] > 85.0:
            triggered.append("high_operating_load")
            reasons.append(
                f"operating load ({readings['operating_load_percent']}%) exceeds demo baseline (<= 85%)"
            )

    return RuleCheckResult(
        anomaly_detected=bool(triggered),
        triggered_rules=tuple(triggered),
        reasons=tuple(reasons),
    )
