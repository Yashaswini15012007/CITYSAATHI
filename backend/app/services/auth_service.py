from datetime import datetime, timedelta, timezone
import logging

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    generate_reset_token,
    hash_password,
    hash_reset_token,
    verify_password,
)
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    StudentProfileData,
    UserResponse,
    validate_and_normalize_email,
    validate_and_normalize_phone,
)

logger = logging.getLogger(__name__)


class AuthService:
    """Handles student registration, login, JWT issuance, and password resets."""

    def __init__(self, db: Session) -> None:
        self.repo = UserRepository(db)

    def _resolve_identifier(self, identifier: str) -> tuple[str | None, str | None]:
        trimmed = identifier.strip()
        if "@" in trimmed:
            try:
                return validate_and_normalize_email(trimmed), None
            except ValueError:
                return None, None
        try:
            return None, validate_and_normalize_phone(trimmed)
        except ValueError:
            return None, None

    def _build_auth_response(self, user: User) -> AuthResponse:
        if user.profile is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Student profile record is missing.",
            )
        token = create_access_token(subject=str(user.id))
        return AuthResponse(
            access_token=token,
            token_type="bearer",
            user=UserResponse.model_validate(user),
            profile=StudentProfileData.model_validate(user.profile),
        )

    def register(self, payload: RegisterRequest) -> AuthResponse:
        if self.repo.get_by_email(payload.email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email address already exists.",
            )
        if self.repo.get_by_phone(payload.phone_number):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this phone number already exists.",
            )

        password_hash = hash_password(payload.password)
        try:
            user = self.repo.create_user_with_profile(
                email=payload.email,
                phone_number=payload.phone_number,
                password_hash=password_hash,
                full_name=payload.full_name,
                college=payload.college,
                home_state=payload.home_state,
                preferred_language=payload.preferred_language,
            )
        except IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email or phone number is already registered.",
            ) from exc

        return self._build_auth_response(user)

    def login(self, payload: LoginRequest) -> AuthResponse:
        email, phone = self._resolve_identifier(payload.identifier)
        user = self.repo.get_by_email_or_phone(email, phone)
        if not user or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email/phone or password.",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This student account is inactive.",
            )
        return self._build_auth_response(user)

    def request_password_reset(self, payload: ForgotPasswordRequest) -> str:
        email, phone = self._resolve_identifier(payload.identifier)
        user = self.repo.get_by_email_or_phone(email, phone)
        if user and user.is_active:
            settings = get_settings()
            raw_token = generate_reset_token()
            expires_at = datetime.now(timezone.utc) + timedelta(
                minutes=settings.password_reset_expire_minutes
            )
            self.repo.create_reset_token(
                user_id=user.id,
                token_hash=hash_reset_token(raw_token),
                expires_at=expires_at,
            )
            if settings.environment == "development":
                logger.info("Development password reset token generated for user_id=%s", user.id)
        return "If an account matches that email or phone number, password reset instructions have been issued."

    def reset_password(self, payload: ResetPasswordRequest) -> str:
        token_hash = hash_reset_token(payload.token.strip())
        reset_record = self.repo.get_valid_reset_token(token_hash)
        if not reset_record:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired password reset token.",
            )
        user = self.repo.get_by_id(reset_record.user_id)
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account not found.",
            )
        self.repo.reset_password_with_token(
            user=user,
            reset_record=reset_record,
            new_password_hash=hash_password(payload.new_password),
        )
        return "Password has been reset successfully. You may now sign in."
