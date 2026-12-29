# ==============================================================================
# Password Security Helpers (Argon2id via pwdlib)
# ==============================================================================
# Uses pwdlib's recommended Argon2id configuration — never stores plaintext
# passwords, never truncates passwords, and never implements custom crypto.

from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError

# Recommended Argon2id settings managed by pwdlib
_password_hasher = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash safely."""
    if not plain_password or not stored_hash:
        return False
    try:
        return _password_hasher.verify(plain_password, stored_hash)
    except (UnknownHashError, ValueError, TypeError):
        return False
