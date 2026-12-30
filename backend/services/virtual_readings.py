"""Short, owner-initiated virtual device readings through a private MQTT broker."""
from contextlib import contextmanager
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from database.connection import SessionLocal, get_db
from models.telemetry import TelemetryDetection, TelemetryEvent
from routes.auth import get_current_user
from routes.devices import get_device
from security.sessions import enforce_csrf_protection
from services.telemetry_service import DeviceMapping
from iot_simulator.config import DeviceConfig
from iot_simulator.devices import create_device
from mqtt.publisher import MqttPublisher

router = APIRouter()
_slots = threading.BoundedSemaphore(3)
_guard = threading.Lock()
_recent = {}


@contextmanager
def private_broker():
    if os.getenv("SENTINEL_PRIVATE_BROKER") != "1":
        yield
        return
    port = int(os.getenv("SENTINEL_MQTT_PORT", "1883"))
    os.environ.update(SENTINEL_MQTT_HOST="127.0.0.1", SENTINEL_MQTT_ENABLED="true",
                      SENTINEL_MQTT_DEVICE_MAPPINGS="")
    with tempfile.TemporaryDirectory(prefix="sentinel-") as tmp:
        folder = Path(tmp)
        passwords = folder / "passwd"
        acl = folder / "acl"
        config = folder / "broker.conf"
        with passwords.open("w", encoding="ascii", newline="\n") as f:
            for role in ("PUB", "SUB"):
                password = secrets.token_hex(32)
                os.environ[f"SENTINEL_MQTT_{role}_USERNAME"] = role
                os.environ[f"SENTINEL_MQTT_{role}_PASSWORD"] = password
                f.write(f"{role}:{password}\n")
        subprocess.run(["mosquitto_passwd", "-U", str(passwords)], check=True)
        acl.write_text("user PUB\ntopic write sentinel/devices/+/telemetry\n"
                       "user SUB\ntopic read sentinel/devices/+/telemetry\n", encoding="ascii")
        config.write_text(f"listener {port} 127.0.0.1\nallow_anonymous false\n"
                          f"password_file {passwords}\nacl_file {acl}\n"
                          "persistence false\nconnection_messages false\n", encoding="ascii")
        if os.name == "posix" and os.getuid() == 0:
            for path in (folder, passwords, acl, config):
                shutil.chown(path, user="mosquitto", group="mosquitto")
        proc = subprocess.Popen(["mosquitto", "-c", str(config)])
        try:
            yield
        finally:
            proc.terminate()
            proc.wait(timeout=5)


@router.post("/devices/{device_id}/virtual-reading", tags=["Telemetry"])
def send_reading(request: Request, mode: Literal["normal", "abnormal"],
                 device: dict = Depends(get_device), user=Depends(get_current_user),
                 db: Session = Depends(get_db)):
    enforce_csrf_protection(request)
    service = request.app.state.mqtt_ingestion
    if service.get_mqtt_state() != "connected":
        raise HTTPException(503, "MQTT is reconnecting. Try again shortly.")
    owner = user.id
    db.close()
    with _guard:
        now = time.monotonic()
        for key in list(_recent):
            if _recent[key] <= now:
                del _recent[key]
        if owner in _recent or not _slots.acquire(blocking=False):
            raise HTTPException(429, "Wait a few seconds before sending another reading.")
        _recent[owner] = now + 3
    try:
        source = "V-" + secrets.token_hex(10)
        sensor = create_device(DeviceConfig(source, device["name"], device["device_type"],
                                            device["reporting_interval"], secrets.randbits(32)))
        sensor.start()
        sensor.set_mode(mode)
        message = sensor.generate_telemetry()
        target = DeviceMapping(device["device_id"], device["device_type"])
        from mqtt.config import load_mqtt_settings
        pub = MqttPublisher(load_mqtt_settings(role="publisher", client_id=source))
        with service.authorize_event(message, target):
            try:
                if not pub.connect() or not pub.publish(message).acknowledged:
                    raise HTTPException(503, "MQTT delivery was not confirmed.")
            finally:
                pub.disconnect()
            # Only confirm success after the subscriber has committed the ML result.
            for _ in range(100):
                with SessionLocal() as reader:
                    result = reader.scalar(select(TelemetryDetection).join(
                        TelemetryEvent, TelemetryDetection.telemetry_event_id == TelemetryEvent.id
                    ).where(TelemetryEvent.event_id == message["event_id"],
                            TelemetryEvent.public_device_id == device["device_id"]))
                    if result is not None:
                        return result.to_api_dict()
                time.sleep(0.1)
        raise HTTPException(504, "Processing is delayed. Check device history before retrying.")
    finally:
        _slots.release()
