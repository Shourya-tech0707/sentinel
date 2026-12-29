"""Synthetic Smart Camera virtual device.

Generates numerical telemetry only. Does NOT access physical cameras,
microphones, networks, or create real network traffic.
"""

from __future__ import annotations

from typing import Any

from iot_simulator.devices.base_device import BaseDevice, clamp


class SmartCamera(BaseDevice):
    """Virtual smart camera with gradual CPU, temperature, and transfer variations.

    Demonstration assumptions (synthetic prototype ranges, not hardware specs):
      - normal:   data_transfer_kb 120–420 KB, cpu_usage_percent 18–52%, temperature_c 34–47°C
      - abnormal: data_transfer_kb 900–2200 KB, cpu_usage_percent 78–98%, temperature_c 50–68°C
    """

    DEVICE_TYPE = "Smart Camera"

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._data_transfer_kb = 230.0
        self._cpu_usage_percent = 31.0
        self._temperature_c = 39.5

    def _reset_abnormal_state(self) -> None:
        self._data_transfer_kb = clamp(self._rng.uniform(190.0, 290.0), 120.0, 420.0)
        self._cpu_usage_percent = clamp(self._rng.uniform(26.0, 40.0), 18.0, 52.0)
        self._temperature_c = clamp(self._rng.uniform(37.0, 43.0), 34.0, 47.0)

    def generate_readings(self, elapsed_seconds: float = 0.0) -> dict[str, Any]:
        if self.simulation_mode == "abnormal":
            self._data_transfer_kb = clamp(
                max(self._data_transfer_kb, 1150.0) + self._rng.uniform(-120.0, 260.0),
                900.0,
                2200.0,
            )
            self._cpu_usage_percent = clamp(
                max(self._cpu_usage_percent, 84.0) + self._rng.uniform(-3.0, 5.0),
                78.0,
                98.0,
            )
            self._temperature_c = clamp(
                max(self._temperature_c, 53.0) + self._rng.uniform(-0.8, 2.2),
                50.0,
                68.0,
            )
            motion_detected = self._rng.random() < 0.70
        else:
            motion_detected = self._rng.random() < 0.18
            transfer_delta = self._rng.uniform(-22.0, 26.0) + (65.0 if motion_detected else 0.0)
            self._data_transfer_kb = clamp(self._data_transfer_kb + transfer_delta, 120.0, 420.0)
            self._cpu_usage_percent = clamp(
                self._cpu_usage_percent + self._rng.uniform(-3.5, 4.0) + (6.0 if motion_detected else -1.5),
                18.0,
                52.0,
            )
            self._temperature_c = clamp(
                self._temperature_c + self._rng.uniform(-0.5, 0.6),
                34.0,
                47.0,
            )

        return {
            "motion_detected": bool(motion_detected),
            "data_transfer_kb": round(self._data_transfer_kb, 2),
            "cpu_usage_percent": round(self._cpu_usage_percent, 2),
            "temperature_c": round(self._temperature_c, 2),
        }
