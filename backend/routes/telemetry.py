# ==============================================================================
# Telemetry REST API Routes (Authenticated & Owner-Scoped — Milestone 7.2)
# ==============================================================================

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy.orm import Session

from database.connection import get_db
from models.user import User
from routes.auth import get_current_user
from schemas.telemetry import (
    AccountTelemetrySummaryResponse,
    DeviceTelemetrySummaryResponse,
    LatestTelemetryResponse,
    TelemetryAnalyticsResponse,
    TelemetryHistoryResponse,
)
from services import telemetry_service
from services.device_service import DatabaseOperationError, DeviceNotFoundError

router = APIRouter(tags=["Telemetry"])


@router.get(
    "/devices/{device_id}/telemetry/latest",
    response_model=LatestTelemetryResponse,
    summary="Get latest accepted telemetry for one owned device",
    responses={401: {"description": "Authentication required."}, 404: {"description": "Device not found."}},
)
def get_latest_device_telemetry(
    device_id: str = Path(..., description="Public device ID, e.g. DEV-001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return telemetry_service.get_latest_telemetry(
            db,
            owner_id=current_user.id,
            device_id=device_id,
        )
    except DeviceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.get(
    "/devices/{device_id}/telemetry/summary",
    response_model=DeviceTelemetrySummaryResponse,
    summary="Get telemetry summary counts for one owned device",
    responses={401: {"description": "Authentication required."}, 404: {"description": "Device not found."}},
)
def get_device_telemetry_summary(
    device_id: str = Path(..., description="Public device ID, e.g. DEV-001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return telemetry_service.get_device_telemetry_summary(
            db,
            owner_id=current_user.id,
            device_id=device_id,
        )
    except DeviceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.get(
    "/devices/{device_id}/telemetry",
    response_model=TelemetryHistoryResponse,
    summary="Get paginated telemetry history (newest first) for one owned device",
    responses={401: {"description": "Authentication required."}, 404: {"description": "Device not found."}},
)
def get_device_telemetry_history(
    device_id: str = Path(..., description="Public device ID, e.g. DEV-001."),
    limit: int = Query(default=50, ge=1, le=200, description="Max records (1 to 200)."),
    offset: int = Query(default=0, ge=0, description="Pagination offset."),
    start_time: Optional[datetime] = Query(
        default=None, description="Inclusive start receipt timestamp (ISO-8601 UTC)."
    ),
    end_time: Optional[datetime] = Query(
        default=None, description="Inclusive end receipt timestamp (ISO-8601 UTC)."
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if start_time and end_time and start_time > end_time:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="start_time must be before or equal to end_time.",
        )
    try:
        return telemetry_service.list_telemetry_history(
            db,
            owner_id=current_user.id,
            device_id=device_id,
            limit=limit,
            offset=offset,
            start_time=start_time,
            end_time=end_time,
        )
    except DeviceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.get(
    "/telemetry/summary",
    response_model=AccountTelemetrySummaryResponse,
    summary="Get account-level telemetry summary across all owned devices",
    responses={401: {"description": "Authentication required."}},
)
def get_account_telemetry_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return telemetry_service.get_account_telemetry_summary(db, owner_id=current_user.id)
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc


@router.get(
    "/telemetry/analytics",
    response_model=TelemetryAnalyticsResponse,
    summary="Get aggregated telemetry, detection, and alert analytics across owned devices",
    responses={
        401: {"description": "Authentication required."},
        422: {"description": "Invalid time window."},
    },
)
def get_account_telemetry_analytics(
    start_time: Optional[datetime] = Query(
        default=None, description="Inclusive window start (ISO-8601 UTC)."
    ),
    end_time: Optional[datetime] = Query(
        default=None, description="Inclusive window end (ISO-8601 UTC)."
    ),
    device_id: Optional[str] = Query(default=None, description="Optional public device ID."),
    device_type: Optional[str] = Query(default=None, description="Optional device type."),
    location: Optional[str] = Query(default=None, description="Optional location."),
    risk_level: Optional[str] = Query(default=None, description="Optional alert risk level."),
    buckets: int = Query(default=12, ge=4, le=24),
    tz_offset_minutes: int = Query(default=0, ge=-840, le=840),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if start_time and end_time and start_time > end_time:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="start_time must be before or equal to end_time.",
        )
    try:
        return telemetry_service.get_account_analytics(
            db,
            owner_id=current_user.id,
            start_time=start_time,
            end_time=end_time,
            device_id=device_id,
            device_type=device_type,
            location=location,
            risk_level=risk_level,
            buckets=buckets,
            tz_offset_minutes=tz_offset_minutes,
        )
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
