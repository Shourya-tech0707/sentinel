"""Synthetic Temperature Sensor virtual device.

Uses bounded gradual random walks so consecutive readings resemble continuous
environmental sensor activity rather than uncorrelated jumps.
"""

from __future__ import annotations

from typing import Any

from iot_simulator.devices.base_device import BaseDevice, clamp


class TemperatureSensor(BaseDevice):
    """Virtual temperature & humidity sensor with slow battery depletion.

    Demonstration assumptions (synthetic prototype ranges):
      - normal:   temperature_c 20.0–29.5°C, humidity_percent 42.0–66.0%
      - abnormal: temperature_c 38.0–58.0°C, humidity_percent 15.0–28.0% or 82.0–96.0%
      - battery_percent: always clamped strictly within [0.0, 100.0]
    """

    DEVICE_TYPE = "Temperature Sensor"

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._temperature_c = 24.5
        self._humidity_percent = 54.0
        self._battery_percent = 96.0

    def _reset_abnormal_state(self) -> None:
        self._temperature_c = clamp(self._rng.uniform(23.0, 26.5), 20.0, 29.5)
        self._humidity_percent = clamp(self._rng.uniform(49.0, 59.0), 42.0, 66.0)

    def generate_readings(self, elapsed_seconds: float = 0.0) -> dict[str, Any]:
        if self.simulation_mode == "abnormal":
            self._temperature_c = clamp(
                max(self._temperature_c, 40.0) + self._rng.uniform(-1.0, 3.8),
                38.0,
                58.0,
            )
            # Unexpected humidity shift outside the normal comfort band
            if self._humidity_percent < 55.0:
                self._humidity_percent = clamp(
                    min(self._humidity_percent, 24.0) + self._rng.uniform(-2.5, 1.5),
                    15.0,
                    28.0,
                )
            else:
                self._humidity_percent = clamp(
                    max(self._humidity_percent, 85.0) + self._rng.uniform(-1.5, 3.0),
                    82.0,
                    96.0,
                )
            drain = self._rng.uniform(0.06, 0.14)
        else:
            self._temperature_c = clamp(
                self._temperature_c + self._rng.uniform(-0.35, 0.35),
                20.0,
                29.5,
            )
            self._humidity_percent = clamp(
                self._humidity_percent + self._rng.uniform(-0.8, 0.8),
                42.0,
                66.0,
            )
            drain = self._rng.uniform(0.01, 0.03)

        self._battery_percent = clamp(self._battery_percent - drain, 0.0, 100.0)

        return {
            "temperature_c": round(self._temperature_c, 2),
            "humidity_percent": round(self._humidity_percent, 2),
            "battery_percent": round(self._battery_percent, 2),
        }
