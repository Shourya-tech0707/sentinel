"""Environment-based MQTT configuration for local development (Milestone B8).

Supports:
  - Separate read-only credentials for the backend subscriber (`sentinel_sub`).
  - Unique identity and individual credentials per simulated IoT device
    (e.g., `sentinel_dev_001` -> topic `sentinel/devices/DEV-001/telemetry`).
  - Never hardcodes real passwords or exposes credentials in logs/repr output.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from mqtt.topics import validate_topic_device_id

DEFAULT_BROKER_HOST = "127.0.0.1"
DEFAULT_BROKER_PORT = 1883
DEFAULT_KEEPALIVE_SECONDS = 60
DEFAULT_QOS = 1
DEFAULT_CONNECT_TIMEOUT_SECONDS = 5.0
DEFAULT_PUBLISH_TIMEOUT_SECONDS = 5.0
DEFAULT_MAX_QUEUE_SIZE = 200
DEFAULT_RECONNECT_MIN_DELAY = 1
DEFAULT_RECONNECT_MAX_DELAY = 15
DEFAULT_MAX_PAYLOAD_BYTES = 8192
DEFAULT_DEDUP_MAX_SIZE = 2048


def _load_dotenv_file(path: Path) -> dict[str, str]:
    """Minimal safe .env parser (no external python-dotenv dependency needed)."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        values[key.strip()] = val.strip().strip('"').strip("'")
    return values


def _get_env(name: str, dotenv: dict[str, str], default: str = "") -> str:
    return os.environ.get(name, dotenv.get(name, default))


def device_env_prefix(device_id: str) -> str:
    """Return the environment variable prefix for one validated device ID.

    Example: 'DEV-001' -> 'SENTINEL_MQTT_DEV_001'
    """
    clean_id = validate_topic_device_id(device_id)
    normalized = clean_id.upper().replace("-", "_")
    return f"SENTINEL_MQTT_{normalized}"


def default_device_username(device_id: str) -> str:
    """Return the conventional unique MQTT username for one validated device ID.

    Example: 'DEV-001' -> 'sentinel_dev_001'
    """
    clean_id = validate_topic_device_id(device_id)
    return f"sentinel_{clean_id.lower().replace('-', '_')}"


@dataclass(frozen=True)
class MqttSettings:
    """Safe MQTT client settings loaded from environment variables or mqtt/.env."""

    host: str = DEFAULT_BROKER_HOST
    port: int = DEFAULT_BROKER_PORT
    keepalive: int = DEFAULT_KEEPALIVE_SECONDS
    qos: int = DEFAULT_QOS
    retain: bool = False
    connect_timeout: float = DEFAULT_CONNECT_TIMEOUT_SECONDS
    publish_timeout: float = DEFAULT_PUBLISH_TIMEOUT_SECONDS
    max_queue_size: int = DEFAULT_MAX_QUEUE_SIZE
    reconnect_min_delay: int = DEFAULT_RECONNECT_MIN_DELAY
    reconnect_max_delay: int = DEFAULT_RECONNECT_MAX_DELAY
    max_payload_bytes: int = DEFAULT_MAX_PAYLOAD_BYTES
    dedup_max_size: int = DEFAULT_DEDUP_MAX_SIZE
    username: Optional[str] = None
    password: Optional[str] = field(default=None, repr=False)
    client_id: str = "sentinel-mqtt-client"
    bound_device_id: Optional[str] = None

    def __post_init__(self) -> None:
        if not self.host or any(ch.isspace() for ch in self.host):
            raise ValueError("MQTT broker host must be a non-empty hostname or IP.")
        if isinstance(self.port, bool) or not (1 <= int(self.port) <= 65535):
            raise ValueError("MQTT broker port must be between 1 and 65535.")
        if self.qos not in (0, 1, 2):
            raise ValueError("MQTT QoS must be 0, 1, or 2.")
        if self.max_queue_size < 1:
            raise ValueError("max_queue_size must be >= 1.")
        if self.max_payload_bytes < 64:
            raise ValueError("max_payload_bytes must be >= 64.")
        if self.dedup_max_size < 1:
            raise ValueError("dedup_max_size must be >= 1.")
        if self.bound_device_id is not None:
            validate_topic_device_id(self.bound_device_id)


def _read_broker_endpoint(dotenv: dict[str, str]) -> tuple[str, int]:
    host = _get_env("SENTINEL_MQTT_HOST", dotenv, DEFAULT_BROKER_HOST)
    port_raw = _get_env("SENTINEL_MQTT_PORT", dotenv, str(DEFAULT_BROKER_PORT))
    try:
        port = int(port_raw)
    except ValueError as exc:
        raise ValueError(f"Invalid SENTINEL_MQTT_PORT: {port_raw!r}") from exc
    return host, port


def load_mqtt_settings(
    *,
    role: str,
    env_file: Optional[str | Path] = None,
    client_id: Optional[str] = None,
) -> MqttSettings:
    """Load MQTT settings for either 'publisher' or 'subscriber' role."""
    if role not in ("publisher", "subscriber"):
        raise ValueError("role must be 'publisher' or 'subscriber'.")

    default_env = Path(__file__).resolve().parent / ".env"
    dotenv = _load_dotenv_file(Path(env_file) if env_file else default_env)
    host, port = _read_broker_endpoint(dotenv)

    prefix = "SENTINEL_MQTT_PUB" if role == "publisher" else "SENTINEL_MQTT_SUB"
    username = _get_env(f"{prefix}_USERNAME", dotenv, "") or None
    password = _get_env(f"{prefix}_PASSWORD", dotenv, "") or None

    default_cid = "sentinel-simulator-pub" if role == "publisher" else "sentinel-monitor-sub"
    resolved_cid = client_id or _get_env(f"{prefix}_CLIENT_ID", dotenv, default_cid)

    return MqttSettings(
        host=host,
        port=port,
        qos=1,
        retain=False,
        username=username,
        password=password,
        client_id=resolved_cid,
    )


def load_device_mqtt_settings(
    device_id: str,
    *,
    env_file: Optional[str | Path] = None,
    client_id: Optional[str] = None,
    require_credentials: bool = True,
) -> MqttSettings:
    """Load unique individual MQTT credentials bound strictly to one device_id.

    Looks up:
      SENTINEL_MQTT_<DEV_ID>_USERNAME (defaults to sentinel_<dev_id>)
      SENTINEL_MQTT_<DEV_ID>_PASSWORD (required when require_credentials=True)
    """
    clean_id = validate_topic_device_id(device_id)
    default_env = Path(__file__).resolve().parent / ".env"
    dotenv = _load_dotenv_file(Path(env_file) if env_file else default_env)
    host, port = _read_broker_endpoint(dotenv)

    prefix = device_env_prefix(clean_id)
    username = _get_env(f"{prefix}_USERNAME", dotenv, default_device_username(clean_id))
    password = _get_env(f"{prefix}_PASSWORD", dotenv, "") or None

    if require_credentials and (not username or not password):
        raise ValueError(
            f"Missing individual MQTT credentials for device '{clean_id}'. "
            f"Set {prefix}_USERNAME and {prefix}_PASSWORD in mqtt/.env or run "
            f"`python -m mqtt.setup_device_auth`."
        )

    resolved_cid = client_id or _get_env(
        f"{prefix}_CLIENT_ID",
        dotenv,
        f"sentinel-device-{clean_id.lower()}",
    )

    return MqttSettings(
        host=host,
        port=port,
        qos=1,
        retain=False,
        username=username,
        password=password,
        client_id=resolved_cid,
        bound_device_id=clean_id,
    )
