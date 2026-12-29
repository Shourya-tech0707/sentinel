"""Strict telemetry message validation & bounded QoS 1 deduplication.

IMPORTANT:
  Structural validation is strictly separated from anomaly/risk detection.
  Unusual-but-valid readings (e.g. high temperature spikes or high failed access
  counts) MUST be accepted so future anomaly detection can inspect them.
"""

from __future__ import annotations

import json
import math
import uuid
from collections import OrderedDict
from datetime import datetime, timezone
from typing import Any, Optional

from mqtt.config import DEFAULT_DEDUP_MAX_SIZE, DEFAULT_MAX_PAYLOAD_BYTES
from mqtt.topics import parse_telemetry_topic, validate_topic_device_id

SUPPORTED_SCHEMA_VERSION = "1.0"
EXPECTED_EVENT_TYPE = "telemetry"

REQUIRED_TOP_LEVEL_KEYS: frozenset[str] = frozenset(
    {
        "schema_version",
        "event_id",
        "device_id",
        "device_type",
        "timestamp",
        "sequence_number",
        "event_type",
        "reporting_interval",
        "readings",
    }
)

# Exact expected measurement names and types per device type (no range rejection!)
DEVICE_READING_SPECS: dict[str, dict[str, str]] = {
    "Smart Camera": {
        "motion_detected": "bool",
        "data_transfer_kb": "number",
        "cpu_usage_percent": "number",
        "temperature_c": "number",
    },
    "Smart Lock": {
        "lock_state": "lock_state",
        "battery_percent": "number",
        "successful_access_count": "int",
        "failed_access_count": "int",
    },
    "Temperature Sensor": {
        "temperature_c": "number",
        "humidity_percent": "number",
        "battery_percent": "number",
    },
    "Smart Energy Meter": {
        "voltage_v": "number",
        "current_a": "number",
        "power_w": "number",
        "energy_kwh": "number",
    },
    "Industrial Sensor": {
        "vibration_mm_s": "number",
        "temperature_c": "number",
        "operating_load_percent": "number",
    },
}

SUPPORTED_DEVICE_TYPES: tuple[str, ...] = tuple(DEVICE_READING_SPECS.keys())


def _reject_non_finite_constant(token: str) -> Any:
    raise ValueError(f"Non-finite JSON constant not allowed: {token}")


def _validate_utc_iso_timestamp(value: Any) -> str:
    if not isinstance(value, str) or not value:
        raise ValueError("timestamp must be a non-empty ISO-8601 UTC string.")
    if not (value.endswith("Z") or value.endswith("+00:00")):
        raise ValueError("timestamp must explicitly use UTC ('Z' or '+00:00').")
    iso_candidate = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        parsed = datetime.fromisoformat(iso_candidate)
    except ValueError as exc:
        raise ValueError("timestamp is not a valid ISO-8601 datetime.") from exc
    if parsed.tzinfo is None or parsed.utcoffset() != timezone.utc.utcoffset(parsed):
        raise ValueError("timestamp must be in UTC timezone.")
    return value


def _validate_reading_value(key: str, value: Any, expected_kind: str) -> None:
    if expected_kind == "bool":
        if not isinstance(value, bool):
            raise ValueError(f"Reading '{key}' must be a boolean.")
    elif expected_kind == "int":
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError(f"Reading '{key}' must be an integer.")
    elif expected_kind == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"Reading '{key}' must be a finite number.")
        if not math.isfinite(value):
            raise ValueError(f"Reading '{key}' must be finite (no NaN/Infinity).")
    elif expected_kind == "lock_state":
        if value not in ("locked", "unlocked"):
            raise ValueError("Reading 'lock_state' must be 'locked' or 'unlocked'.")
    else:  # pragma: no cover - defensive
        raise ValueError(f"Unknown reading spec kind: {expected_kind!r}")


def validate_telemetry_payload(
    raw_payload: bytes | str,
    topic: str,
    *,
    max_payload_bytes: int = DEFAULT_MAX_PAYLOAD_BYTES,
) -> dict[str, Any]:
    """Parse and strictly validate an incoming MQTT telemetry payload.

    Raises ValueError with a safe, secret-free description on any problem.
    """
    topic_device_id = parse_telemetry_topic(topic)

    if isinstance(raw_payload, bytes):
        if len(raw_payload) > max_payload_bytes:
            raise ValueError(f"Payload exceeds maximum size limit ({max_payload_bytes} bytes).")
        try:
            text = raw_payload.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError("Payload is not valid UTF-8.") from exc
    elif isinstance(raw_payload, str):
        encoded_len = len(raw_payload.encode("utf-8"))
        if encoded_len > max_payload_bytes:
            raise ValueError(f"Payload exceeds maximum size limit ({max_payload_bytes} bytes).")
        text = raw_payload
    else:
        raise ValueError("Payload must be bytes or UTF-8 string.")

    try:
        data = json.loads(text, parse_constant=_reject_non_finite_constant)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Malformed JSON payload: {exc.msg}.") from exc

    if not isinstance(data, dict):
        raise ValueError("Telemetry payload must be a JSON object.")

    keys = set(data.keys())
    missing = REQUIRED_TOP_LEVEL_KEYS - keys
    if missing:
        raise ValueError(f"Missing required field(s): {', '.join(sorted(missing))}.")
    extra = keys - REQUIRED_TOP_LEVEL_KEYS
    if extra:
        raise ValueError(f"Unexpected field(s) not allowed in telemetry: {', '.join(sorted(extra))}.")

    if data["schema_version"] != SUPPORTED_SCHEMA_VERSION:
        raise ValueError(f"Unsupported schema_version: {data['schema_version']!r}.")

    if data["event_type"] != EXPECTED_EVENT_TYPE:
        raise ValueError(f"Unsupported event_type: {data['event_type']!r}.")

    event_id = data["event_id"]
    if not isinstance(event_id, str):
        raise ValueError("event_id must be a UUID string.")
    try:
        uuid.UUID(event_id)
    except ValueError as exc:
        raise ValueError("event_id is not a valid UUID.") from exc

    payload_device_id = validate_topic_device_id(data["device_id"])
    if payload_device_id != topic_device_id:
        raise ValueError("Payload device_id does not match MQTT topic device_id.")

    device_type = data["device_type"]
    if device_type not in DEVICE_READING_SPECS:
        raise ValueError(f"Unsupported device_type: {device_type!r}.")

    seq = data["sequence_number"]
    if isinstance(seq, bool) or not isinstance(seq, int) or seq < 1:
        raise ValueError("sequence_number must be a positive integer.")

    interval = data["reporting_interval"]
    if isinstance(interval, bool) or not isinstance(interval, int) or not (1 <= interval <= 3600):
        raise ValueError("reporting_interval must be an integer between 1 and 3600.")

    _validate_utc_iso_timestamp(data["timestamp"])

    readings = data["readings"]
    if not isinstance(readings, dict) or not readings:
        raise ValueError("readings must be a non-empty JSON object.")

    spec = DEVICE_READING_SPECS[device_type]
    missing_readings = set(spec.keys()) - set(readings.keys())
    if missing_readings:
        raise ValueError(
            f"Missing reading(s) for {device_type}: {', '.join(sorted(missing_readings))}."
        )
    extra_readings = set(readings.keys()) - set(spec.keys())
    if extra_readings:
        raise ValueError(
            f"Unexpected reading(s) for {device_type}: {', '.join(sorted(extra_readings))}."
        )

    for key, expected_kind in spec.items():
        _validate_reading_value(key, readings[key], expected_kind)

    return data


class EventDeduplicator:
    """Bounded FIFO in-memory cache detecting duplicate QoS 1 event_ids."""

    def __init__(self, max_size: int = DEFAULT_DEDUP_MAX_SIZE) -> None:
        if max_size < 1:
            raise ValueError("max_size must be >= 1.")
        self._max_size = max_size
        self._seen: OrderedDict[str, None] = OrderedDict()

    def is_duplicate_and_record(self, event_id: str) -> bool:
        """Return True if event_id was already seen recently; otherwise record it."""
        if event_id in self._seen:
            return True
        self._seen[event_id] = None
        while len(self._seen) > self._max_size:
            self._seen.popitem(last=False)
        return False

    def __len__(self) -> int:
        return len(self._seen)

    def clear(self) -> None:
        self._seen.clear()
