"""Synthetic Smart Energy Meter virtual device.

Documented simplified single-phase electrical model (demonstration assumption):
  - Power factor (pf): fixed at 0.95 (resistive-inductive household/light commercial assumption)
  - Active power:      power_w    = voltage_v * current_a * 0.95
  - Cumulative energy: energy_kwh += (power_w * elapsed_seconds) / 3_600_000.0
  - First active reading (or first reading after offline downtime) uses reporting_interval
    as elapsed_seconds so offline time is never counted as active consumption.

Does NOT interact with real electrical meters or power systems.
"""

from __future__ import annotations

from typing import Any

from iot_simulator.devices.base_device import BaseDevice, clamp

POWER_FACTOR = 0.95


class SmartEnergyMeter(BaseDevice):
    """Virtual smart energy meter with mathematically consistent V, I, P, and kWh.

    Demonstration assumptions (synthetic prototype ranges, not utility specs):
      - normal:   voltage_v 222–238 V, current_a 2.0–8.5 A  (~420–1920 W)
      - abnormal: voltage_v 208–248 V, current_a 18.0–36.0 A (~3550–8480 W spike)
    """

    DEVICE_TYPE = "Smart Energy Meter"

    def __init__(self, *args: Any, initial_energy_kwh: float = 124.5, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._voltage_v = 230.0
        self._current_a = 4.5
        self._energy_kwh = max(0.0, float(initial_energy_kwh))

    def _reset_abnormal_state(self) -> None:
        self._voltage_v = clamp(self._rng.uniform(227.0, 233.0), 222.0, 238.0)
        self._current_a = clamp(self._rng.uniform(3.8, 5.5), 2.0, 8.5)

    def generate_readings(self, elapsed_seconds: float = 0.0) -> dict[str, Any]:
        if self.simulation_mode == "abnormal":
            self._voltage_v = clamp(
                self._voltage_v + self._rng.uniform(-4.5, 4.5),
                208.0,
                248.0,
            )
            self._current_a = clamp(
                max(self._current_a, 20.0) + self._rng.uniform(-1.5, 4.2),
                18.0,
                36.0,
            )
        else:
            self._voltage_v = clamp(
                self._voltage_v + self._rng.uniform(-1.2, 1.2),
                222.0,
                238.0,
            )
            self._current_a = clamp(
                self._current_a + self._rng.uniform(-0.35, 0.38),
                2.0,
                8.5,
            )

        voltage_v = round(self._voltage_v, 2)
        current_a = round(self._current_a, 2)
        power_w = round(voltage_v * current_a * POWER_FACTOR, 2)

        dt_seconds = max(0.0, float(elapsed_seconds))
        self._energy_kwh += (power_w * dt_seconds) / 3_600_000.0

        return {
            "voltage_v": voltage_v,
            "current_a": current_a,
            "power_w": power_w,
            "energy_kwh": round(self._energy_kwh, 6),
        }
