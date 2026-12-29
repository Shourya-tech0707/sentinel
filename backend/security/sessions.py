# ==============================================================================
# Session, Cookie, CSRF & Login Rate-Limit Helpers
# ==============================================================================
# Sessions are server-managed in SQLite:
#   - Random unpredictable token generated via Python's `secrets` module.
#   - Only a SHA-256 digest of the token is stored in the database.
#   - Raw token is sent ONLY in an HttpOnly cookie (never in JSON responses).
#   - Development uses localhost cookie defaults; production HTTPS enables
#     SENTINEL_COOKIE_SECURE=true via environment variables.

from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import secrets
from threading import Lock
from typing import Optional
from urllib.parse import urlparse

from fastapi import HTTPException, Request, Response, status

SESSION_COOKIE_NAME = "sentinel_session"
CSRF_COOKIE_NAME = "sentinel_csrf"
CSRF_HEADER_NAME = "x-csrf-token"
SESSION_DURATION_HOURS = 24

DEFAULT_ALLOWED_ORIGINS = {
    "http://127.0.0.1:8000",
    "http://localhost:8000",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
}


def is_cookie_secure() -> bool:
    """Require Secure cookies in production HTTPS environments."""
    return os.environ.get("SENTINEL_COOKIE_SECURE", "false").strip().lower() in (
        "1",
        "true",
        "yes",
    )


def get_allowed_origins() -> set[str]:
    """Return allowed browser origins for CSRF Origin/Referer checks."""
    raw = os.environ.get("SENTINEL_ALLOWED_ORIGINS", "")
    if not raw.strip():
        return set(DEFAULT_ALLOWED_ORIGINS)
    return {item.strip().rstrip("/") for item in raw.split(",") if item.strip()}


def generate_session_token() -> str:
    """Generate a cryptographically unpredictable opaque session token."""
    return secrets.token_urlsafe(32)


def generate_csrf_token() -> str:
    """Generate an unpredictable anti-CSRF token."""
    return secrets.token_urlsafe(24)


def hash_session_token(raw_token: str) -> str:
    """Return the SHA-256 hex digest stored in the sessions table."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def session_expiry_utc() -> datetime:
    """Return timezone-aware UTC expiry timestamp 24 hours from now."""
    return datetime.now(timezone.utc) + timedelta(hours=SESSION_DURATION_HOURS)


def set_auth_cookies(response: Response, raw_session_token: str, csrf_token: str) -> None:
    """Attach HttpOnly session cookie + readable CSRF cookie to a login response."""
    secure = is_cookie_secure()
    max_age = SESSION_DURATION_HOURS * 60 * 60

    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_session_token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    """Clear authentication and CSRF cookies on logout."""
    secure = is_cookie_secure()
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )


def _extract_origin(url_value: str) -> Optional[str]:
    parsed = urlparse(url_value)
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}".rstrip("/")


def enforce_csrf_protection(request: Request) -> None:
    """
    CSRF guard for state-changing cookie-authenticated requests:
      1. If `Origin` is present -> MUST be in allowed origins (else 403).
      2. Else if `Referer` is present -> its origin MUST be allowed (else 403).
      3. If `X-CSRF-Token` header is supplied -> MUST match `sentinel_csrf` cookie.
      4. If NEITHER Origin nor Referer is present -> MUST supply a valid
         matching `X-CSRF-Token` header (double-submit defense).
    """
    allowed = get_allowed_origins()
    origin_header = request.headers.get("origin")
    referer_header = request.headers.get("referer")
    csrf_header = request.headers.get(CSRF_HEADER_NAME)
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)

    if origin_header:
        normalized = origin_header.strip().rstrip("/")
        if normalized not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cross-origin request rejected.",
            )
    elif referer_header:
        ref_origin = _extract_origin(referer_header)
        if not ref_origin or ref_origin not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid request referer.",
            )

    if csrf_header is not None:
        if not csrf_cookie or not hmac.compare_digest(csrf_header, csrf_cookie):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid CSRF token.",
            )
    elif not origin_header and not referer_header:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing origin or CSRF token for state-changing request.",
        )


# ------------------------------------------------------------------------------
# Simple In-Memory Login Rate Limiter (single server process)
# ------------------------------------------------------------------------------
# NOTE: In-memory limits reset when Uvicorn restarts and are NOT shared across
# multiple worker processes. Use Redis or a gateway limiter in production.


class LoginRateLimiter:
    """Tracks failed login attempts per (email) and (client IP) with cooldown."""

    def __init__(
        self,
        max_failures: int = 5,
        window_seconds: int = 300,
        cooldown_seconds: int = 60,
    ) -> None:
        self.max_failures = max_failures
        self.window_seconds = window_seconds
        self.cooldown_seconds = cooldown_seconds
        self._lock = Lock()
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._cooldowns: dict[str, float] = {}

    def _keys(self, email_norm: str, client_ip: str) -> tuple[str, str]:
        return (f"acct:{email_norm}", f"ip:{client_ip}")

    def check_allowed(self, email_norm: str, client_ip: str) -> None:
        now = datetime.now(timezone.utc).timestamp()
        with self._lock:
            for key in self._keys(email_norm, client_ip):
                until = self._cooldowns.get(key)
                if until and until > now:
                    retry_after = max(1, int(until - now))
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"Too many failed login attempts. Try again in {retry_after} seconds.",
                        headers={"Retry-After": str(retry_after)},
                    )
                if until and until <= now:
                    self._cooldowns.pop(key, None)

    def record_failure(self, email_norm: str, client_ip: str) -> None:
        now = datetime.now(timezone.utc).timestamp()
        cutoff = now - self.window_seconds
        with self._lock:
            for key in self._keys(email_norm, client_ip):
                bucket = self._failures[key]
                while bucket and bucket[0] < cutoff:
                    bucket.popleft()
                bucket.append(now)
                if len(bucket) >= self.max_failures:
                    self._cooldowns[key] = now + self.cooldown_seconds
                    bucket.clear()

    def record_success(self, email_norm: str, client_ip: str) -> None:
        with self._lock:
            for key in self._keys(email_norm, client_ip):
                self._failures.pop(key, None)
                self._cooldowns.pop(key, None)

    def reset(self) -> None:
        """Clear rate limiter state (used ONLY by automated tests)."""
        with self._lock:
            self._failures.clear()
            self._cooldowns.clear()


login_rate_limiter = LoginRateLimiter()
