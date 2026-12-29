# ==============================================================================
# Security Alert REST API Routes (Authenticated & Owner-Scoped — Milestone B10)
# ==============================================================================

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from sqlalchemy.orm import Session

from database.connection import get_db
from models.user import User
from routes.auth import get_current_user
from schemas.alert import AlertListResponse, AlertSummaryResponse, SecurityAlertResponse
from security.sessions import enforce_csrf_protection
from services import alert_service
from services.alert_service import AlertNotFoundError, InvalidAlertTransitionError
from services.device_service import DatabaseOperationError

router = APIRouter(prefix="/alerts", tags=["Alerts"])


@router.get(
    "",
    response_model=AlertListResponse,
    summary="List security alerts belonging to the authenticated user",
    responses={401: {"description": "Authentication required."}},
)
def list_alerts(
    status_filter: Optional[str] = Query(
        default=None, alias="status", description="Filter by active, acknowledged, or resolved."
    ),
    risk_level: Optional[str] = Query(
        default=None, description="Filter by low, medium, high, or unknown."
    ),
    device_id: Optional[str] = Query(
        default=None, description="Filter by public device ID, e.g. DEV-001."
    ),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return alert_service.list_alerts(
            db,
            owner_id=current_user.id,
            status=status_filter,
            risk_level=risk_level,
            device_id=device_id,
            limit=limit,
            offset=offset,
        )
    except DatabaseOperationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.get(
    "/summary",
    response_model=AlertSummaryResponse,
    summary="Get alert summary counts for the authenticated user",
    responses={401: {"description": "Authentication required."}},
)
def get_alert_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return alert_service.get_alert_summary(db, owner_id=current_user.id)
    except DatabaseOperationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.get(
    "/{alert_id}",
    response_model=SecurityAlertResponse,
    summary="Get one security alert belonging to the authenticated user",
    responses={401: {"description": "Authentication required."}, 404: {"description": "Alert not found."}},
)
def get_alert(
    alert_id: str = Path(..., description="Public alert ID, e.g. ALT-0001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return alert_service.get_alert(db, owner_id=current_user.id, alert_id=alert_id)
    except AlertNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.patch(
    "/{alert_id}/acknowledge",
    response_model=SecurityAlertResponse,
    summary="Acknowledge an active alert",
    responses={
        401: {"description": "Authentication required."},
        403: {"description": "CSRF check failed."},
        404: {"description": "Alert not found."},
        409: {"description": "Invalid alert transition."},
    },
)
def acknowledge_alert(
    request: Request,
    alert_id: str = Path(..., description="Public alert ID, e.g. ALT-0001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    enforce_csrf_protection(request)
    try:
        return alert_service.acknowledge_alert(db, owner_id=current_user.id, alert_id=alert_id)
    except AlertNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidAlertTransitionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.patch(
    "/{alert_id}/resolve",
    response_model=SecurityAlertResponse,
    summary="Resolve an alert and update device risk status",
    responses={
        401: {"description": "Authentication required."},
        403: {"description": "CSRF check failed."},
        404: {"description": "Alert not found."},
    },
)
def resolve_alert(
    request: Request,
    alert_id: str = Path(..., description="Public alert ID, e.g. ALT-0001."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    enforce_csrf_protection(request)
    try:
        return alert_service.resolve_alert(db, owner_id=current_user.id, alert_id=alert_id)
    except AlertNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DatabaseOperationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
