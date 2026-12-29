"""Virtual IoT device implementations and simple factory helper."""

from __future__ import annotations

from datetime import datetime
from typing import Callable, Optional

from iot_simulator.config import DeviceConfig, validate_device_type
from iot_simulator.devices.base_device import BaseDevice
from iot_simulator.devices.energy_meter import SmartEnergyMeter
from iot_simulator.devices.industrial_sensor import IndustrialSensor
from iot_simulator.devices.smart_camera import SmartCamera
from iot_simulator.devices.smart_lock import SmartLock
from iot_simulator.devices.temperature_sensor import TemperatureSensor

DEVICE_CLASS_MAP: dict[str, type[BaseDevice]] = {
    "Smart Camera": SmartCamera,
    "Smart Lock": SmartLock,
    "Temperature Sensor": TemperatureSensor,
    "Smart Energy Meter": SmartEnergyMeter,
    "Industrial Sensor": IndustrialSensor,
}


def create_device(
    config: DeviceConfig,
    *,
    clock: Optional[Callable[[], datetime]] = None,
) -> BaseDevice:
    """Instantiate the matching virtual device subclass from a DeviceConfig."""
    device_type = validate_device_type(config.device_type)
    cls = DEVICE_CLASS_MAP[device_type]
    return cls(
        device_id=config.device_id,
        device_name=config.device_name,
        reporting_interval=config.reporting_interval,
        seed=config.seed,
        clock=clock,
    )


__all__ = [
    "BaseDevice",
    "SmartCamera",
    "SmartLock",
    "TemperatureSensor",
    "SmartEnergyMeter",
    "IndustrialSensor",
    "DEVICE_CLASS_MAP",
    "create_device",
]
