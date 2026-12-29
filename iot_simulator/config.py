"""Configuration models, defaults, and validation for the SENTINEL IoT simulator.

All five default devices are standalone illustrative examples only. They do NOT
automatically correspond to registered SQLite devices and never modify the backend.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

SUPPORTED_DEVICE_TYPES: tuple[str, ...] = (
    "Smart Camera",
    "Smart Lock",
    "Temperature Sensor",
    "Smart Energy Meter",
    "Industrial Sensor",
)

SUPPORTED_MODES: tuple[str, ...] = ("normal", "abnormal", "offline")

MIN_REPORTING_INTERVAL = 1
MAX_REPORTING_INTERVAL = 3600
MAX_DEVICE_ID_LENGTH = 32
DEFAULT_REPORTING_INTERVAL = 5
DEFAULT_RANDOM_SEED = 42


@dataclass(frozen=True)
class DeviceConfig:
    """Configuration for one virtual IoT device instance."""

    device_id: str
    device_name: str
    device_type: str
    reporting_interval: int = DEFAULT_REPORTING_INTERVAL
    seed: Optional[int] = DEFAULT_RANDOM_SEED

    def __post_init__(self) -> None:
        validate_device_id(self.device_id)
        if not isinstance(self.device_name, str) or not self.device_name.strip():
            raise ValueError("device_name must be a non-empty string.")
        validate_device_type(self.device_type)
        validate_reporting_interval(self.reporting_interval)
        validate_seed(self.seed)


def validate_seed(seed: Any) -> Optional[int]:
    """Allow None or an integer random seed (reject booleans, floats, and strings)."""
    if seed is None:
        return None
    if isinstance(seed, bool) or not isinstance(seed, int):
        raise ValueError(f"seed must be an integer or null (got {seed!r}).")
    return seed


def validate_device_id(device_id: str) -> str:
    """Ensure device_id is a clean non-empty string compatible with backend length limits."""
    if not isinstance(device_id, str):
        raise ValueError("device_id must be a string.")
    cleaned = device_id.strip()
    if not cleaned:
        raise ValueError("device_id cannot be empty.")
    if len(cleaned) > MAX_DEVICE_ID_LENGTH:
        raise ValueError(f"device_id cannot exceed {MAX_DEVICE_ID_LENGTH} characters.")
    if any(ch.isspace() for ch in cleaned):
        raise ValueError("device_id cannot contain whitespace.")
    return cleaned


def validate_device_type(device_type: str) -> str:
    """Validate that device_type matches one of the five supported SENTINEL types."""
    if device_type not in SUPPORTED_DEVICE_TYPES:
        allowed = ", ".join(SUPPORTED_DEVICE_TYPES)
        raise ValueError(f"Unsupported device_type {device_type!r}. Must be one of: {allowed}.")
    return device_type


def validate_reporting_interval(interval: Any) -> int:
    """Validate reporting interval as an integer between 1 and 3600 seconds."""
    if isinstance(interval, bool) or not isinstance(interval, int):
        raise ValueError("reporting_interval must be an integer (seconds).")
    if interval < MIN_REPORTING_INTERVAL or interval > MAX_REPORTING_INTERVAL:
        raise ValueError(
            f"reporting_interval must be between {MIN_REPORTING_INTERVAL} and {MAX_REPORTING_INTERVAL} seconds."
        )
    return interval


def validate_mode(mode: str) -> str:
    """Validate simulation behaviour mode."""
    if mode not in SUPPORTED_MODES:
        allowed = ", ".join(SUPPORTED_MODES)
        raise ValueError(f"Unsupported mode {mode!r}. Must be one of: {allowed}.")
    return mode


def default_device_configs(
    reporting_interval: int = DEFAULT_REPORTING_INTERVAL,
    base_seed: Optional[int] = DEFAULT_RANDOM_SEED,
) -> list[DeviceConfig]:
    """Return the five standalone illustrative default virtual devices."""
    validate_reporting_interval(reporting_interval)

    def _seed_for(offset: int) -> Optional[int]:
        return None if base_seed is None else base_seed + offset

    return [
        DeviceConfig(
            device_id="DEV-001",
            device_name="Entrance Smart Camera",
            device_type="Smart Camera",
            reporting_interval=reporting_interval,
            seed=_seed_for(0),
        ),
        DeviceConfig(
            device_id="DEV-002",
            device_name="Main Door Smart Lock",
            device_type="Smart Lock",
            reporting_interval=reporting_interval,
            seed=_seed_for(1),
        ),
        DeviceConfig(
            device_id="DEV-003",
            device_name="Server Room Temp Sensor",
            device_type="Temperature Sensor",
            reporting_interval=reporting_interval,
            seed=_seed_for(2),
        ),
        DeviceConfig(
            device_id="DEV-004",
            device_name="Main Panel Energy Meter",
            device_type="Smart Energy Meter",
            reporting_interval=reporting_interval,
            seed=_seed_for(3),
        ),
        DeviceConfig(
            device_id="DEV-005",
            device_name="Factory Line Sensor",
            device_type="Industrial Sensor",
            reporting_interval=reporting_interval,
            seed=_seed_for(4),
        ),
    ]


def validate_unique_device_ids(configs: list[DeviceConfig]) -> list[DeviceConfig]:
    """Reject duplicate device IDs (case-insensitive) within a simulator instance."""
    seen: set[str] = set()
    for cfg in configs:
        key = cfg.device_id.strip().lower()
        if key in seen:
            raise ValueError(f"Duplicate device_id detected: {cfg.device_id!r}.")
        seen.add(key)
    return configs


def load_configs_from_json(path: str | Path) -> list[DeviceConfig]:
    """Load and validate virtual device configurations from a local JSON file.

    Expected JSON shape:
      {
        "devices": [
          {
            "device_id": "DEV-001",
            "device_name": "My Camera",
            "device_type": "Smart Camera",
            "reporting_interval": 5,
            "seed": 42
          }
        ]
      }
    """
    config_path = Path(path)
    try:
        text = config_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ValueError(f"Could not read config file '{config_path}': {exc}") from exc
    except UnicodeDecodeError as exc:
        raise ValueError(f"Config file '{config_path}' is not valid UTF-8 text.") from exc

    try:
        raw = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"Malformed JSON in config file '{config_path}' (line {exc.lineno}, column {exc.colno}): {exc.msg}."
        ) from exc

    if isinstance(raw, dict):
        if "devices" not in raw:
            raise ValueError("Config JSON object must contain a 'devices' list.")
        items = raw["devices"]
    else:
        items = raw

    if not isinstance(items, list) or not items:
        raise ValueError("Config JSON must contain a non-empty 'devices' list.")

    required_fields = ("device_id", "device_name", "device_type")
    configs: list[DeviceConfig] = []
    for idx, entry in enumerate(items, start=1):
        if not isinstance(entry, dict):
            raise ValueError(f"Device entry #{idx} in config JSON must be an object.")
        for field in required_fields:
            if field not in entry:
                raise ValueError(f"Device entry #{idx} is missing required field '{field}'.")
        try:
            configs.append(
                DeviceConfig(
                    device_id=entry["device_id"],
                    device_name=entry["device_name"],
                    device_type=entry["device_type"],
                    reporting_interval=entry.get("reporting_interval", DEFAULT_REPORTING_INTERVAL),
                    seed=entry.get("seed", DEFAULT_RANDOM_SEED),
                )
            )
        except ValueError as exc:
            raise ValueError(f"Device entry #{idx} is invalid: {exc}") from exc

    return validate_unique_device_ids(configs)
