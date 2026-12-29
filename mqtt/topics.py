"""Centralized MQTT topic generation and validation for SENTINEL.

Standard telemetry topic format (Milestone 7.1):
    sentinel/devices/{device_id}/telemetry

Subscriber wildcard topic:
    sentinel/devices/+/telemetry

Reserved future sub-topics (NOT implemented yet):
    sentinel/devices/{device_id}/status
    sentinel/devices/{device_id}/commands
"""

from __future__ import annotations

import re

TELEMETRY_PREFIX = "sentinel/devices"
TELEMETRY_SUFFIX = "telemetry"
TELEMETRY_SUBSCRIBE_TOPIC = f"{TELEMETRY_PREFIX}/+/{TELEMETRY_SUFFIX}"

MAX_DEVICE_ID_LENGTH = 32
_ALLOWED_DEVICE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$")


def validate_topic_device_id(device_id: str) -> str:
    """Reject device IDs containing MQTT separators, wildcards, whitespace, or emails."""
    if not isinstance(device_id, str):
        raise ValueError("device_id must be a string.")
    if not device_id or device_id != device_id.strip():
        raise ValueError("device_id cannot be empty or contain surrounding whitespace.")
    if len(device_id) > MAX_DEVICE_ID_LENGTH:
        raise ValueError(f"device_id cannot exceed {MAX_DEVICE_ID_LENGTH} characters.")
    if any(ch in device_id for ch in ("/", "+", "#", "@", "\x00")):
        raise ValueError("device_id contains forbidden MQTT or sensitive characters.")
    if not _ALLOWED_DEVICE_ID_RE.match(device_id):
        raise ValueError(
            "device_id may only contain letters, digits, hyphens, and underscores."
        )
    return device_id


def build_telemetry_topic(device_id: str) -> str:
    """Build the standardized telemetry topic for a validated device ID."""
    clean_id = validate_topic_device_id(device_id)
    return f"{TELEMETRY_PREFIX}/{clean_id}/{TELEMETRY_SUFFIX}"


def parse_telemetry_topic(topic: str) -> str:
    """Extract and validate device_id from a received telemetry topic."""
    if not isinstance(topic, str) or not topic:
        raise ValueError("Topic must be a non-empty string.")
    if any(ch in topic for ch in ("+", "#", "@", "\x00")):
        raise ValueError("Telemetry topic cannot contain wildcards or sensitive characters.")

    parts = topic.split("/")
    if len(parts) != 4:
        raise ValueError(f"Malformed telemetry topic structure: {topic!r}")
    if parts[0] != "sentinel" or parts[1] != "devices" or parts[3] != TELEMETRY_SUFFIX:
        raise ValueError(f"Unexpected telemetry topic prefix/suffix: {topic!r}")

    return validate_topic_device_id(parts[2])
