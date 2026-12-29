# ==============================================================================
# Device Management REST API Routes (Authenticated & Owner-Scoped)
# ==============================================================================
# Every route requires a valid authenticated session.
# owner_id is ALWAYS derived from the session — never accepted from the client.
# State-changing routes (POST, PATCH, DELETE) also enforce CSRF protection.

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from sqlalchemy.orm import Session

from database.connection import get_db
from models.user import User
from routes.auth import get_current_user
from schemas.device import (
    DeleteDeviceResponse,
    DeviceCreate,
    DeviceResponse,
    DeviceSummaryResponse,
    DeviceUpdate,
)
from security.sessions import enforce_csrf_protection
from services import device_service
from services.device_service import (
    DatabaseOperationError,
    DeviceNotFoundError,
    DuplicateDeviceError,
)

router = APIRouter(prefix="/devices", tags=["Devices"])


@router.get(
    "",
    response_model=list[DeviceResponse],
    summary="List the authenticated user's devices",
    responses={
        401: {"description": "Authentication required."},
        503: {"description": "Database unavailable."},
    },
)
def list_devices(
    search: Optional[str] = Query(
        default=None,
        description="Search your devices by ID, name, type, or location.",
    ),
    device_type: Optional[str] = Query(
        default=None,
        description="Filter by exact device type.",
    ),
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        description="Filter by operational status.",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return device_service.list_devices(
            db,
            owner_id=current_user.id,
            search=search,
            device_type=device_type,
            status=status_filter,
        )
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get(
    "/summary",
    response_model=DeviceSummaryResponse,
    summary="Get summary counts for the authenticated user's devices",
    responses={
        401: {"description": "Authentication required."},
        503: {"description": "Database unavailable."},
    },
)
def get_device_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return device_service.get_summary(db, owner_id=current_user.id)
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get(
    "/{device_id}",
    response_model=DeviceResponse,
    summary="Get one device owned by the authenticated user",
    responses={
        401: {"description": "Authentication required."},
        404: {"description": "Device not found (also returned for another user's device)."},
        503: {"description": "Database unavailable."},
    },
)
def get_device(
    device_id: str = Path(..., description="Unique device ID, e.g. DEV-001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return device_service.get_device(db, owner_id=current_user.id, device_id=device_id)
    except DeviceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post(
    "",
    response_model=DeviceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new device owned by the authenticated user",
    responses={
        401: {"description": "Authentication required."},
        403: {"description": "CSRF check failed."},
        409: {"description": "Duplicate device name in the same location for this user."},
        422: {"description": "Validation error or forbidden extra/system fields."},
        503: {"description": "Database unavailable."},
    },
)
def create_device(
    payload: DeviceCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    enforce_csrf_protection(request)
    try:
        return device_service.create_device(db, owner_id=current_user.id, payload=payload)
    except DuplicateDeviceError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.patch(
    "/{device_id}",
    response_model=DeviceResponse,
    summary="Update a device owned by the authenticated user",
    responses={
        401: {"description": "Authentication required."},
        403: {"description": "CSRF check failed."},
        404: {"description": "Device not found."},
        409: {"description": "Duplicate device name in the same location for this user."},
        422: {"description": "Empty update, null value, or invalid field."},
        503: {"description": "Database unavailable."},
    },
)
def update_device(
    payload: DeviceUpdate,
    request: Request,
    device_id: str = Path(..., description="Unique device ID, e.g. DEV-001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    enforce_csrf_protection(request)
    try:
        return device_service.update_device(
            db,
            owner_id=current_user.id,
            device_id=device_id,
            payload=payload,
        )
    except DeviceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except DuplicateDeviceError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.delete(
    "/{device_id}",
    response_model=DeleteDeviceResponse,
    summary="Remove a device owned by the authenticated user",
    responses={
        401: {"description": "Authentication required."},
        403: {"description": "CSRF check failed."},
        404: {"description": "Device not found."},
        503: {"description": "Database unavailable."},
    },
)
def delete_device(
    request: Request,
    device_id: str = Path(..., description="Unique device ID, e.g. DEV-001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    enforce_csrf_protection(request)
    try:
        removed_id = device_service.delete_device(
            db,
            owner_id=current_user.id,
            device_id=device_id,
        )
        return {
            "message": f"Device '{removed_id}' has been removed successfully.",
            "device_id": removed_id,
        }
    except DeviceNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
