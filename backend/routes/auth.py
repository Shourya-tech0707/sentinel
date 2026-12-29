# ==============================================================================
# Authentication Routes & Reusable Current-User Dependency
# ==============================================================================

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from database.connection import get_db
from models.user import User
from schemas.auth import AuthMessageResponse, UserLogin, UserRegister, UserResponse
from security.sessions import (
    SESSION_COOKIE_NAME,
    clear_auth_cookies,
    enforce_csrf_protection,
    generate_csrf_token,
    login_rate_limiter,
    set_auth_cookies,
)
from services import auth_service
from services.auth_service import (
    AuthDatabaseError,
    DuplicateEmailError,
    InvalidCredentialsError,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Read HttpOnly session cookie, validate digest & expiry in SQLite, return User."""
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    user = auth_service.get_user_by_session_token(db, raw_token)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user


def _client_ip(request: Request) -> str:
    return request.client.host if request.client and request.client.host else "unknown"


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new account",
    responses={
        409: {"description": "Email already registered."},
        422: {"description": "Invalid input or password outside 15–128 characters."},
        503: {"description": "Database unavailable."},
    },
)
def register(payload: UserRegister, db: Session = Depends(get_db)):
    try:
        user = auth_service.register_user(db, payload)
        return user.to_safe_dict()
    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except AuthDatabaseError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post(
    "/login",
    response_model=UserResponse,
    summary="Sign in and start a server-managed session",
    description="Sets an HttpOnly session cookie and readable CSRF token cookie. Never returns tokens in JSON.",
    responses={
        401: {"description": "Invalid email or password (generic message)."},
        429: {"description": "Too many failed attempts — temporary cooldown active."},
        503: {"description": "Database unavailable."},
    },
)
def login(
    payload: UserLogin,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    ip_addr = _client_ip(request)
    login_rate_limiter.check_allowed(email_norm, ip_addr)

    try:
        user = auth_service.authenticate_user(db, payload.email, payload.password)
    except InvalidCredentialsError as exc:
        login_rate_limiter.record_failure(email_norm, ip_addr)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        ) from exc
    except AuthDatabaseError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    login_rate_limiter.record_success(email_norm, ip_addr)
    try:
        raw_session_token = auth_service.create_session(db, user.id)
    except AuthDatabaseError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    set_auth_cookies(response, raw_session_token, generate_csrf_token())
    return user.to_safe_dict()


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get the currently authenticated user",
    responses={401: {"description": "Session missing, invalid, or expired."}},
)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user.to_safe_dict()


@router.post(
    "/logout",
    response_model=AuthMessageResponse,
    summary="Log out and invalidate the active session",
    responses={
        401: {"description": "Session missing, invalid, or expired."},
        403: {"description": "CSRF check failed."},
    },
)
def logout(
    request: Request,
    response: Response,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    enforce_csrf_protection(request)
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    auth_service.revoke_session_token(db, raw_token)
    clear_auth_cookies(response)
    return {"message": "Signed out successfully."}
