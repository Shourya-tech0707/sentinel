"""Synthetic Smart Lock virtual device.

Generates fictional numerical access counts only. Does NOT test credentials,
generate/store PINs or passwords, or interact with real locks.
"""

from __future__ import annotations

from typing import Any

from iot_simulator.devices.base_device import BaseDevice, clamp


class SmartLock(BaseDevice):
    """Virtual smart lock tracking state, battery, and fictional access counters.

    Demonstration assumptions (synthetic prototype ranges, not security standards):
      - normal:   mostly 'locked', occasional unlock, failed_access_count 0–1 per interval
      - abnormal: repeated lock_state toggles, elevated failed_access_count 4–12 per interval
      - battery_percent: always clamped strictly within [0.0, 100.0]
    """

    DEVICE_TYPE = "Smart Lock"

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._lock_state = "locked"
        self._battery_percent = 94.0

    def _reset_abnormal_state(self) -> None:
        self._lock_state = "locked"

    def generate_readings(self, elapsed_seconds: float = 0.0) -> dict[str, Any]:
        if self.simulation_mode == "abnormal":
            # Unusual lock state changes and high synthetic failed-access counts
            self._lock_state = "unlocked" if self._lock_state == "locked" else "locked"
            successful_access_count = self._rng.randint(0, 1)
            failed_access_count = self._rng.randint(4, 12)
            drain = self._rng.uniform(0.08, 0.22)
        else:
            # Mostly locked with occasional authorized unlock events
            if self._lock_state == "unlocked":
                self._lock_state = "locked" if self._rng.random() < 0.85 else "unlocked"
                successful_access_count = 0
            elif self._rng.random() < 0.14:
                self._lock_state = "unlocked"
                successful_access_count = 1
            else:
                successful_access_count = 0
            failed_access_count = 1 if self._rng.random() < 0.06 else 0
            drain = self._rng.uniform(0.01, 0.04)

        self._battery_percent = clamp(self._battery_percent - drain, 0.0, 100.0)

        return {
            "lock_state": self._lock_state,
            "battery_percent": round(self._battery_percent, 2),
            "successful_access_count": int(successful_access_count),
            "failed_access_count": int(failed_access_count),
        }
