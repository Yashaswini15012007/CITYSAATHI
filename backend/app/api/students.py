from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.student import (
    StudentProfileDetailResponse,
    StudentProfileUpdateRequest,
)
from app.services.student_service import StudentService

router = APIRouter(prefix="/students", tags=["Students"])


@router.get(
    "/profile",
    response_model=StudentProfileDetailResponse,
    summary="Fetch the authenticated student's profile",
)
def get_student_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentProfileDetailResponse:
    return StudentService(db).get_profile(current_user)


@router.put(
    "/profile",
    response_model=StudentProfileDetailResponse,
    summary="Update the authenticated student's profile",
)
def update_student_profile(
    payload: StudentProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StudentProfileDetailResponse:
    return StudentService(db).update_profile(current_user, payload)
