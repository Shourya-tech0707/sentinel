"""Reusable BaseDevice class for all SENTINEL virtual IoT device types."""

from __future__ import annotations

import random
from datetime import datetime, timezone
from typing import Any, Callable, Optional

from iot_simulator.config import (
    DEFAULT_REPORTING_INTERVAL,
    validate_device_id,
    validate_device_type,
    validate_mode,
    validate_reporting_interval,
)
from iot_simulator.telemetry import build_telemetry_message


def clamp(value: float, low: float, high: float) -> float:
    """Keep a floating-point sensor value cleanly bounded within [low, high]."""
    return max(low, min(high, value))


class BaseDevice:
    """Simple base class encapsulating shared state and telemetry packaging.

    Subclasses only need to override ``generate_readings()`` to produce their
    device-specific synthetic sensor dictionary.
    """

    DEVICE_TYPE: str = ""

    def __init__(
        self,
        device_id: str,
        device_name: str,
        *,
        device_type: Optional[str] = None,
        reporting_interval: int = DEFAULT_REPORTING_INTERVAL,
        seed: Optional[int] = None,
        clock: Optional[Callable[[], datetime]] = None,
    ) -> None:
        self.device_id = validate_device_id(device_id)
        if not isinstance(device_name, str) or not device_name.strip():
            raise ValueError("device_name must be a non-empty string.")
        self.device_name = device_name.strip()

        resolved_type = device_type if device_type is not None else self.DEVICE_TYPE
        self.device_type = validate_device_type(resolved_type)
        self.reporting_interval = validate_reporting_interval(reporting_interval)

        # Dedicated RNG per device keeps each device reproducible and independent
        self._rng = random.Random(seed)
        self._clock: Callable[[], datetime] = clock or (lambda: datetime.now(timezone.utc))

        self.operational_status: str = "offline"
        self.simulation_mode: str = "normal"
        self.sequence_number: int = 0
        self.latest_telemetry: Optional[dict[str, Any]] = None
        self._last_timestamp: Optional[datetime] = None

    def start(self) -> None:
        """Start emitting telemetry (switches out of offline mode if needed)."""
        was_offline = self.operational_status == "offline"
        if self.simulation_mode == "offline":
            self.simulation_mode = "normal"
        if was_offline:
            # Never count offline downtime as elapsed active time
            self._last_timestamp = None
        self.operational_status = "online"

    def stop(self) -> None:
        """Stop emitting telemetry and mark the device offline."""
        self.operational_status = "offline"
        self._last_timestamp = None

    def set_mode(self, mode: str) -> None:
        """Manually switch simulation behaviour: 'normal', 'abnormal', or 'offline'."""
        valid = validate_mode(mode)
        self.simulation_mode = valid
        if valid == "offline":
            self.operational_status = "offline"
            self._last_timestamp = None

    def restore_normal(self) -> None:
        """Restore normal reading behaviour and bring offline devices back online."""
        was_offline = self.operational_status == "offline"
        self.simulation_mode = "normal"
        self.operational_status = "online"
        if was_offline:
            # Reset last timestamp so offline downtime is never counted as active energy
            self._last_timestamp = None
        self._reset_abnormal_state()

    def _reset_abnormal_state(self) -> None:
        """Optional hook for subclasses to smoothly snap state back toward normal baseline."""

    def _next_timestamp_and_elapsed(self) -> tuple[datetime, float]:
        """Return current UTC timestamp and elapsed seconds since previous reading."""
        now = self._clock()
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)
        else:
            now = now.astimezone(timezone.utc)

        if self._last_timestamp is None:
            elapsed = float(self.reporting_interval)
        else:
            delta = (now - self._last_timestamp).total_seconds()
            elapsed = max(0.0, delta)
        self._last_timestamp = now
        return now, elapsed

    def generate_readings(self, elapsed_seconds: float = 0.0) -> dict[str, Any]:
        """Subclasses override this to return synthetic device-specific readings."""
        raise NotImplementedError("Subclasses must implement generate_readings().")

    def generate_telemetry(self) -> Optional[dict[str, Any]]:
        """Generate the next standardized telemetry message, or None when offline.

        Notice that simulation_mode is NEVER included inside the returned JSON.
        """
        if self.operational_status != "online" or self.simulation_mode == "offline":
            return None

        timestamp, elapsed = self._next_timestamp_and_elapsed()
        readings = self.generate_readings(elapsed_seconds=elapsed)
        self.sequence_number += 1

        message = build_telemetry_message(
            device_id=self.device_id,
            device_type=self.device_type,
            sequence_number=self.sequence_number,
            reporting_interval=self.reporting_interval,
            readings=readings,
            timestamp=timestamp,
        )
        self.latest_telemetry = message
        return message

    def status_snapshot(self) -> dict[str, Any]:
        """Compact internal status dictionary for the terminal menu (NOT telemetry)."""
        return {
            "device_id": self.device_id,
            "device_name": self.device_name,
            "device_type": self.device_type,
            "operational_status": self.operational_status,
            "simulation_mode": self.simulation_mode,
            "reporting_interval": self.reporting_interval,
            "sequence_number": self.sequence_number,
        }
