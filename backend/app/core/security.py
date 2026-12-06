from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings

AUTH_COOKIE_NAME = "citysaathi_access_token"


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt with a fresh salt."""
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > 72:
        raise ValueError("Password exceeds maximum bcrypt length of 72 bytes.")
    return bcrypt.hashpw(password_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except ValueError:
        return False


ALLOWED_JWT_ALGORITHMS = {"HS256", "HS384", "HS512"}


def _validated_jwt_algorithm(algorithm: str) -> str:
    if algorithm not in ALLOWED_JWT_ALGORITHMS:
        raise ValueError(f"Unsupported JWT signing algorithm: {algorithm}")
    return algorithm


def create_access_token(subject: str, expires_delta: timedelta | None = None) -> str:
    """Create a signed JWT access token for the given user subject ID."""
    settings = get_settings()
    alg = _validated_jwt_algorithm(settings.jwt_algorithm)
    now = datetime.now(timezone.utc)
    expire = now + (
        expires_delta or timedelta(minutes=settings.jwt_access_token_expire_minutes)
    )
    payload: dict[str, Any] = {
        "sub": subject,
        "iat": now,
        "exp": expire,
        "jti": secrets.token_urlsafe(12),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=alg)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    alg = _validated_jwt_algorithm(settings.jwt_algorithm)
    return jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[alg],
    )


def generate_reset_token() -> str:
    """Generate a cryptographically random URL-safe reset token."""
    return secrets.token_urlsafe(32)


def hash_reset_token(raw_token: str) -> str:
    """Hash a password reset token with SHA-256 before database persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
