from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.companion import (
    FirstWeekSummaryResponse,
    FirstWeekToggleRequest,
)
from app.services.companion_service import CompanionService

router = APIRouter(prefix="/first-week", tags=["First-Week Companion"])


@router.get(
    "",
    response_model=FirstWeekSummaryResponse,
    summary="Get First Seven Days checklist and progress",
)
def get_first_week_progress(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FirstWeekSummaryResponse:
    return CompanionService(db).get_first_week_summary(current_user.id)


@router.put(
    "/{task_key}",
    response_model=FirstWeekSummaryResponse,
    summary="Toggle completion status of a first-week task",
)
def toggle_first_week_task(
    task_key: str,
    payload: FirstWeekToggleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FirstWeekSummaryResponse:
    return CompanionService(db).set_first_week_task(
        current_user.id, task_key, payload.completed
    )
