# ==============================================================================
# Authentication & Session Service
# ==============================================================================
# Never logs plaintext passwords, password hashes, or session tokens.

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from models.session import AuthSession
from models.user import User
from schemas.auth import UserRegister
from security.passwords import hash_password, verify_password
from security.sessions import (
    generate_session_token,
    hash_session_token,
    session_expiry_utc,
)

# Pre-computed dummy Argon2id hash used when an email is unknown so login
# response timing looks similar to wrong-password checks.
_DUMMY_HASH = hash_password("sentinel-dummy-passphrase-timing-shield")


class DuplicateEmailError(Exception):
    """Raised when an account already exists for the normalized email."""


class InvalidCredentialsError(Exception):
    """Generic error raised for incorrect password OR unknown email."""


class AuthDatabaseError(Exception):
    """Safe wrapper for unexpected database errors."""


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def register_user(db: Session, payload: UserRegister) -> User:
    """Create a new active user with an Argon2id-hashed passphrase."""
    email_norm = payload.email.strip().lower()
    try:
        existing = db.scalar(select(User).where(User.email_normalized == email_norm))
        if existing is not None:
            raise DuplicateEmailError("An account with this email address already exists.")

        now = _utc_now()
        user = User(
            name=payload.name,
            email=payload.email,
            email_normalized=email_norm,
            password_hash=hash_password(payload.password),
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    except DuplicateEmailError:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateEmailError("An account with this email address already exists.") from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise AuthDatabaseError("Unable to create account right now.") from exc


def authenticate_user(db: Session, email: str, password: str) -> User:
    """Verify email + password and return the active User, or raise generic error."""
    email_norm = email.strip().lower()
    try:
        user = db.scalar(select(User).where(User.email_normalized == email_norm))
        if user is None:
            verify_password(password, _DUMMY_HASH)
            raise InvalidCredentialsError("Invalid email or password.")
        if not user.is_active or not verify_password(password, user.password_hash):
            raise InvalidCredentialsError("Invalid email or password.")
        return user
    except InvalidCredentialsError:
        raise
    except SQLAlchemyError as exc:
        raise AuthDatabaseError("Unable to sign in right now.") from exc


def create_session(db: Session, user_id: int) -> str:
    """Create a server-side session record and return the raw opaque token once."""
    raw_token = generate_session_token()
    token_digest = hash_session_token(raw_token)
    now = _utc_now()
    expires = session_expiry_utc()

    try:
        sess = AuthSession(
            user_id=user_id,
            token_hash=token_digest,
            created_at=now,
            expires_at=expires,
        )
        db.add(sess)
        db.commit()
        return raw_token
    except SQLAlchemyError as exc:
        db.rollback()
        raise AuthDatabaseError("Unable to create session right now.") from exc


def get_user_by_session_token(db: Session, raw_token: Optional[str]) -> Optional[User]:
    """Validate raw token digest against SQLite sessions table & check expiry."""
    if not raw_token:
        return None
    digest = hash_session_token(raw_token)
    now = _utc_now()

    try:
        sess = db.scalar(select(AuthSession).where(AuthSession.token_hash == digest))
        if sess is None:
            return None
        if _as_utc(sess.expires_at) <= now:
            # Clean up expired session row lazily
            db.delete(sess)
            db.commit()
            return None
        user = db.get(User, sess.user_id)
        if user is None or not user.is_active:
            return None
        return user
    except SQLAlchemyError:
        db.rollback()
        return None


def revoke_session_token(db: Session, raw_token: Optional[str]) -> None:
    """Invalidate a session row by its token digest on logout."""
    if not raw_token:
        return
    digest = hash_session_token(raw_token)
    try:
        sess = db.scalar(select(AuthSession).where(AuthSession.token_hash == digest))
        if sess is not None:
            db.delete(sess)
            db.commit()
    except SQLAlchemyError:
        db.rollback()
