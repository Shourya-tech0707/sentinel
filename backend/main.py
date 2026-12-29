# ==============================================================================
# SENTINEL Backend — Milestone 7.2 (MQTT Telemetry Ingestion & Persistence)
# ==============================================================================
# Initializes FastAPI v0.5.0, ensures SQLite tables exist safely on startup,
# starts optional MQTT ingestion & automatic connectivity evaluation, registers
# Auth/Device/Telemetry routes, and exposes enriched /health status.

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from database.connection import SessionLocal, check_db_connection, get_db, init_db
from routes.alerts import router as alerts_router
from routes.auth import router as auth_router
from routes.devices import router as devices_router
from routes.telemetry import router as telemetry_router
from services.device_status import DeviceStatusMonitor
from services.mqtt_ingestion import MqttIngestionService

API_VERSION = "0.6.0"


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    """Initialize missing DB tables safely and manage MQTT/status background tasks."""
    init_db()

    ingestion = MqttIngestionService(SessionLocal)
    status_monitor = DeviceStatusMonitor(SessionLocal)
    app_instance.state.mqtt_ingestion = ingestion
    app_instance.state.device_status_monitor = status_monitor

    status_monitor.start()
    ingestion.start()
    try:
        yield
    finally:
        ingestion.stop()
        status_monitor.stop()


app = FastAPI(
    title="SENTINEL API",
    description="AI-Powered IoT Security Monitoring Platform",
    version=API_VERSION,
    lifespan=lifespan,
)

# Safe constraint metadata keys allowed inside 422 validation error details.
# Sensitive fields (`input`, raw request bodies, passwords, tokens) are NEVER echoed.
_SAFE_CTX_KEYS = {"min_length", "max_length", "ge", "le", "gt", "lt"}


@app.exception_handler(RequestValidationError)
async def sanitized_validation_exception_handler(
    _request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """Return helpful 422 validation details without echoing submitted input values."""
    safe_errors = []
    for err in exc.errors():
        raw_ctx = err.get("ctx")
        safe_entry = {
            "type": err.get("type", "value_error"),
            "loc": list(err.get("loc", ())),
            "msg": str(err.get("msg", "Invalid input.")),
        }
        if isinstance(raw_ctx, dict):
            filtered_ctx = {
                key: value
                for key, value in raw_ctx.items()
                if key in _SAFE_CTX_KEYS and isinstance(value, (int, float))
            }
            if filtered_ctx:
                safe_entry["ctx"] = filtered_ctx
        safe_errors.append(safe_entry)

    return JSONResponse(
        status_code=422,
        content={"detail": safe_errors},
    )

app.include_router(auth_router)
app.include_router(devices_router)
app.include_router(telemetry_router)
app.include_router(alerts_router)


@app.get("/", tags=["General"])
def read_root():
    """Welcome endpoint confirming the SENTINEL backend API is running."""
    return {
        "project": "SENTINEL",
        "message": "Welcome to SENTINEL Backend",
        "version": API_VERSION,
    }


@app.get(
    "/health",
    tags=["General"],
    responses={503: {"description": "Database disconnected."}},
)
def health_check(request: Request, db: Session = Depends(get_db)):
    """Lightweight service, SQLite connectivity, and MQTT ingestion state check."""
    ingestion = getattr(request.app.state, "mqtt_ingestion", None)
    mqtt_state = ingestion.get_mqtt_state() if ingestion is not None else "disabled"

    if check_db_connection(db):
        return {
            "service": "SENTINEL",
            "status": "healthy",
            "database": "connected",
            "mqtt": mqtt_state,
        }
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "service": "SENTINEL",
            "status": "unhealthy",
            "database": "disconnected",
            "mqtt": mqtt_state,
        },
    )
