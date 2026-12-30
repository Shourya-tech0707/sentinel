"""Run after building web/ and training the models. Uses an isolated SQLite database."""
import os
from pathlib import Path
import socket
import sys
import tempfile
import time
import uuid

from fastapi.testclient import TestClient


def account(client):
    user = {"email": uuid.uuid4().hex + "@sentinel.test", "password": uuid.uuid4().hex}
    assert client.post("/api/auth/register", json=dict(user, name="Test User")).status_code == 201
    assert client.post("/api/auth/login", json=user).status_code == 200
    client.headers["x-csrf-token"] = client.cookies["sentinel_csrf"]


def check():
    root = Path(__file__).resolve().parents[1]
    sys.path[:0] = [str(root / "backend"), str(root)]
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with tempfile.TemporaryDirectory() as tmp:
        origin = "https://sentinel.test"
        os.environ.update(SENTINEL_DB_PATH=str(Path(tmp) / "test.db"),
                          SENTINEL_ALLOWED_ORIGINS=origin, SENTINEL_COOKIE_SECURE="true",
                          SENTINEL_PRIVATE_BROKER="1", SENTINEL_MQTT_PORT=str(port))
        from hosted import app
        from database.connection import engine
        from iot_simulator.config import SUPPORTED_DEVICE_TYPES
        try:
            with TestClient(app, base_url=origin, headers={"origin": origin}) as c:
                account(c)
                for _ in range(60):
                    if c.get("/api/health").json()["mqtt"] == "connected":
                        break
                    time.sleep(0.2)
                else:
                    raise RuntimeError("Broker did not connect")
                for kind in SUPPORTED_DEVICE_TYPES:
                    device = dict(name=kind, device_type=kind, location="Lab", reporting_interval=30)
                    response = c.post("/api/devices", json=device)
                    assert response.status_code == 201, response.text
                    path = "/api/devices/" + response.json()["device_id"]
                    route = path + "/virtual-reading?mode="
                    assert c.post(route + "normal", headers={"origin": "https://other.test"}).status_code == 403
                    for mode in ["normal", "abnormal"]:
                        start = time.monotonic()
                        result = c.post(route + mode)
                        assert result.status_code == 200, result.text
                        prediction = result.json()
                        print(kind, mode, round(time.monotonic()-start, 2), prediction["ml_anomaly"],
                              prediction["rule_anomaly"])
                        assert prediction["ml_anomaly"] is not None
                        time.sleep(3.05)
                    assert c.get(path + "/telemetry/latest").json()["has_telemetry"]
                alerts = c.get("/api/alerts")
                print("Alerts", alerts.status_code, str(alerts.json())[:90])
                assert alerts.status_code == 200 and alerts.json()["total"] > 0
                account(c)
                assert c.post(route + "normal").status_code == 404
                print("Cross-account access denied")
        finally:
            engine.dispose()


if __name__ == "__main__":
    check()
