from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import StudentProfileData, UserResponse
from app.schemas.student import (
    StudentProfileDetailResponse,
    StudentProfileUpdateRequest,
)


class StudentService:
    """Manages reading and updating authenticated student profiles."""

    def __init__(self, db: Session) -> None:
        self.repo = UserRepository(db)

    def get_profile(self, user: User) -> StudentProfileDetailResponse:
        if user.profile is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )
        return StudentProfileDetailResponse(
            user=UserResponse.model_validate(user),
            profile=StudentProfileData.model_validate(user.profile),
        )

    def update_profile(
        self, user: User, payload: StudentProfileUpdateRequest
    ) -> StudentProfileDetailResponse:
        if user.profile is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )

        if payload.phone_number and payload.phone_number != user.phone_number:
            existing = self.repo.get_by_phone(payload.phone_number)
            if existing and existing.id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another account already uses this phone number.",
                )
            try:
                user = self.repo.update_user_phone(user, payload.phone_number)
            except IntegrityError as exc:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another account already uses this phone number.",
                ) from exc

        updated_profile = self.repo.update_profile(
            user.profile,
            full_name=payload.full_name,
            college=payload.college,
            home_state=payload.home_state,
            preferred_language=payload.preferred_language,
            target_city=payload.target_city,
        )
        return StudentProfileDetailResponse(
            user=UserResponse.model_validate(user),
            profile=StudentProfileData.model_validate(updated_profile),
        )
