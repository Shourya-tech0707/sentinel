"""Serve the account-only web build and API from the same HTTPS origin."""
import os
from pathlib import Path
from contextlib import asynccontextmanager

from starlette.applications import Starlette
from starlette.responses import FileResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from main import app as api, lifespan

web = Path(__file__).resolve().parents[1] / "web"
domain = os.getenv("RAILWAY_PUBLIC_DOMAIN")
if domain:
    os.environ.setdefault("SENTINEL_ALLOWED_ORIGINS", "https://" + domain)
if not os.getenv("SENTINEL_ALLOWED_ORIGINS"):
    raise RuntimeError("Configure the public HTTPS origin before starting SENTINEL.")


async def index(request):
    return FileResponse(web / "index.html", headers={"Cache-Control": "no-cache"})


from services.virtual_readings import private_broker, router

if os.getenv("SENTINEL_PRIVATE_BROKER") == "1":
    api.include_router(router)


@asynccontextmanager
async def hosted_lifespan(_):
    if os.getenv("SENTINEL_PRIVATE_BROKER") == "1":
        # Warm each trained pipeline before accepting the first MQTT request.
        from services.telemetry_service import _get_default_detector
        from iot_simulator.config import SUPPORTED_DEVICE_TYPES, DeviceConfig
        from iot_simulator.devices import create_device
        detector = _get_default_detector()
        for kind in SUPPORTED_DEVICE_TYPES:
            sensor = create_device(DeviceConfig("startup", "Startup check", kind))
            sensor.start()
            result = detector.predict(kind, sensor.generate_telemetry()["readings"])
            if result.ml_anomaly is None:
                raise RuntimeError(f"Model unavailable for {kind}")
    with private_broker():
        async with lifespan(api):
            yield


app = Starlette(
    lifespan=hosted_lifespan,
    routes=[
        Mount("/api", app=api),
        *[Route(path, index) for path in ("/", "/login", "/dashboard")],
        Mount("/", app=StaticFiles(directory=web)),
    ],
)
