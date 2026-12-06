from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.core.security import AUTH_COOKIE_NAME
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    CurrentUserResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    StudentProfileData,
    UserResponse,
)
from app.services.auth_service import AuthService
from app.tracking.rate_limiter import auth_rate_limiter

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _enforce_auth_rate_limit(request: Request, action: str) -> None:
    client_ip = request.client.host if request.client else "unknown"
    if not auth_rate_limiter.allow(f"{action}:{client_ip}"):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please wait a minute and try again.",
        )


def _set_auth_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_access_token_expire_minutes * 60,
        path="/",
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new student account",
)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    _enforce_auth_rate_limit(request, "register")
    auth_result = AuthService(db).register(payload)
    _set_auth_cookie(response, auth_result.access_token)
    return auth_result


@router.post(
    "/login",
    response_model=AuthResponse,
    summary="Sign in with email or phone number",
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    _enforce_auth_rate_limit(request, "login")
    auth_result = AuthService(db).login(payload)
    _set_auth_cookie(response, auth_result.access_token)
    return auth_result


@router.post(
    "/logout",
    response_model=MessageResponse,
    summary="Clear authentication session cookie",
)
def logout(response: Response) -> MessageResponse:
    settings = get_settings()
    response.delete_cookie(
        key=AUTH_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite=settings.cookie_samesite,
        secure=settings.cookie_secure,
    )
    return MessageResponse(message="Signed out successfully.")


@router.get(
    "/me",
    response_model=CurrentUserResponse,
    summary="Get the currently authenticated student",
)
def get_me(current_user: User = Depends(get_current_user)) -> CurrentUserResponse:
    if current_user.profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found.",
        )
    return CurrentUserResponse(
        user=UserResponse.model_validate(current_user),
        profile=StudentProfileData.model_validate(current_user.profile),
    )


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    summary="Request a password reset token",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    _enforce_auth_rate_limit(request, "forgot")
    msg = AuthService(db).request_password_reset(payload)
    return MessageResponse(message=msg)


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    summary="Reset password with a valid reset token",
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    _enforce_auth_rate_limit(request, "reset")
    msg = AuthService(db).reset_password(payload)
    return MessageResponse(message=msg)
