"""Synthetic Industrial Sensor virtual device.

NOTE: All numeric ranges below are illustrative demonstration assumptions ONLY.
They are NOT certified industrial safety limits or regulatory thresholds.
"""

from __future__ import annotations

from typing import Any

from iot_simulator.devices.base_device import BaseDevice, clamp


class IndustrialSensor(BaseDevice):
    """Virtual machinery monitoring sensor with gradual drift.

    Demonstration assumptions (NOT certified industrial safety limits):
      - normal:   vibration_mm_s 0.4–2.8 mm/s, temperature_c 40–62°C, operating_load_percent 35–78%
      - abnormal: vibration_mm_s 6.5–14.5 mm/s, temperature_c 78–105°C, operating_load_percent 82–100%
    """

    DEVICE_TYPE = "Industrial Sensor"

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._vibration_mm_s = 1.4
        self._temperature_c = 49.0
        self._operating_load_percent = 56.0

    def _reset_abnormal_state(self) -> None:
        self._vibration_mm_s = clamp(self._rng.uniform(1.0, 1.9), 0.4, 2.8)
        self._temperature_c = clamp(self._rng.uniform(46.0, 54.0), 40.0, 62.0)
        self._operating_load_percent = clamp(self._rng.uniform(48.0, 64.0), 35.0, 78.0)

    def generate_readings(self, elapsed_seconds: float = 0.0) -> dict[str, Any]:
        if self.simulation_mode == "abnormal":
            self._vibration_mm_s = clamp(
                max(self._vibration_mm_s, 7.2) + self._rng.uniform(-0.6, 2.1),
                6.5,
                14.5,
            )
            self._temperature_c = clamp(
                max(self._temperature_c, 81.0) + self._rng.uniform(-1.0, 4.0),
                78.0,
                105.0,
            )
            self._operating_load_percent = clamp(
                max(self._operating_load_percent, 85.0) + self._rng.uniform(-2.0, 4.0),
                82.0,
                100.0,
            )
        else:
            self._vibration_mm_s = clamp(
                self._vibration_mm_s + self._rng.uniform(-0.18, 0.2),
                0.4,
                2.8,
            )
            self._temperature_c = clamp(
                self._temperature_c + self._rng.uniform(-0.7, 0.75),
                40.0,
                62.0,
            )
            self._operating_load_percent = clamp(
                self._operating_load_percent + self._rng.uniform(-2.5, 2.8),
                35.0,
                78.0,
            )

        return {
            "vibration_mm_s": round(self._vibration_mm_s, 2),
            "temperature_c": round(self._temperature_c, 2),
            "operating_load_percent": round(self._operating_load_percent, 2),
        }
