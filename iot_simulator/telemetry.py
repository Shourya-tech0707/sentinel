"""Standardized telemetry message builder, validator, publisher interface,
and optional disabled-by-default ground-truth recorder.

Separates telemetry GENERATION from telemetry DELIVERY so Milestone 7 can add
an MQTT publisher without rewriting any individual device class.
"""

from __future__ import annotations

import json
import math
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

SCHEMA_VERSION = "1.0"
EVENT_TYPE_TELEMETRY = "telemetry"

# Fields forbidden from operational telemetry so future ML/detection engines
# must infer unusual behaviour strictly from the raw readings.
FORBIDDEN_TELEMETRY_FIELDS: frozenset[str] = frozenset(
    {
        "is_anomaly",
        "anomaly_score",
        "risk_level",
        "attack_type",
        "suspicious",
        "simulation_mode",
        "expected_classification",
        "password",
        "pin",
        "token",
        "email",
    }
)


def format_utc_iso(dt: datetime) -> str:
    """Format a datetime as an ISO-8601 UTC string ending in 'Z'."""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def validate_readings(readings: dict[str, Any]) -> dict[str, Any]:
    """Validate that every reading value is JSON-safe, finite, and non-sensitive."""
    if not isinstance(readings, dict) or not readings:
        raise ValueError("readings must be a non-empty dictionary.")

    cleaned: dict[str, Any] = {}
    for key, value in readings.items():
        if key in FORBIDDEN_TELEMETRY_FIELDS:
            raise ValueError(f"Forbidden field {key!r} cannot be included in readings.")
        if isinstance(value, bool):
            cleaned[key] = value
        elif isinstance(value, (int, float)):
            if not math.isfinite(value):
                raise ValueError(f"Reading {key!r} must be a finite number (got {value!r}).")
            cleaned[key] = value
        elif isinstance(value, str):
            cleaned[key] = value
        else:
            raise ValueError(
                f"Reading {key!r} has unsupported JSON type {type(value).__name__}."
            )
    return cleaned


def build_telemetry_message(
    *,
    device_id: str,
    device_type: str,
    sequence_number: int,
    reporting_interval: int,
    readings: dict[str, Any],
    timestamp: Optional[datetime] = None,
) -> dict[str, Any]:
    """Build a schema v1.0 telemetry JSON dictionary with zero anomaly labels."""
    if sequence_number < 1:
        raise ValueError("sequence_number must be >= 1.")

    ts = timestamp if timestamp is not None else datetime.now(timezone.utc)
    safe_readings = validate_readings(readings)

    message: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "event_id": str(uuid.uuid4()),
        "device_id": device_id,
        "device_type": device_type,
        "timestamp": format_utc_iso(ts),
        "sequence_number": sequence_number,
        "event_type": EVENT_TYPE_TELEMETRY,
        "reporting_interval": reporting_interval,
        "readings": safe_readings,
    }

    # Final safety guard ensuring strict JSON serialization without NaN/Infinity
    json.dumps(message, allow_nan=False)
    return message


def serialize_telemetry(message: dict[str, Any], *, pretty: bool = False) -> str:
    """Serialize a telemetry message strictly (forbids NaN and Infinity)."""
    if pretty:
        return json.dumps(message, indent=2, allow_nan=False)
    return json.dumps(message, separators=(",", ":"), allow_nan=False)


class TelemetryPublisher:
    """Simple publisher interface (future Milestone 7 MQTT publisher will subclass this)."""

    def publish(self, message: dict[str, Any]) -> None:  # pragma: no cover - interface
        raise NotImplementedError


class ConsolePublisher(TelemetryPublisher):
    """Publishes telemetry messages to standard console output (default for M6)."""

    def __init__(
        self,
        output_fn: Callable[[str], None] = print,
        pretty: bool = False,
        compact: bool = False,
    ) -> None:
        self._output_fn = output_fn
        self._pretty = pretty
        self._compact = compact

    def publish(self, message: dict[str, Any]) -> None:
        if self._compact:
            line = (
                f"[{message['timestamp']}] {message['device_id']} "
                f"({message['device_type']}) #{message['sequence_number']} "
                f"{json.dumps(message['readings'], allow_nan=False)}"
            )
            self._output_fn(line)
        else:
            self._output_fn(serialize_telemetry(message, pretty=self._pretty))


class GroundTruthRecorder:
    """Optional separate recorder storing simulation labels ONLY for offline evaluation.

    Disabled by default. Never attaches labels to operational telemetry messages.
    """

    def __init__(self, file_path: Optional[str | Path] = None) -> None:
        self._path = Path(file_path) if file_path else None

    @property
    def enabled(self) -> bool:
        return self._path is not None

    def record(self, message: dict[str, Any], *, simulation_mode: str) -> None:
        if self._path is None:
            return
        self._path.parent.mkdir(parents=True, exist_ok=True)
        entry = {
            "event_id": message["event_id"],
            "device_id": message["device_id"],
            "timestamp": message["timestamp"],
            "sequence_number": message["sequence_number"],
            "mode_label": simulation_mode,
        }
        with self._path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, allow_nan=False) + "\n")
