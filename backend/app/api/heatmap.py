from datetime import date
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.database.session import get_db
from app.models.user import User
from app.schemas.heatmap import (
    AnonymizedReportItem,
    HeatmapOverviewResponse,
    OverchargeReportCreateRequest,
    OverchargeReportModerationRequest,
)
from app.services.heatmap_service import HeatmapService
from app.tracking.rate_limiter import moderation_rate_limiter

router = APIRouter(prefix="/heatmap", tags=["Overcharge Heatmap"])


def verify_moderator_key(
    request: Request,
    x_moderator_key: str | None = Header(default=None),
) -> None:
    client_ip = request.client.host if request.client else "unknown"
    if not moderation_rate_limiter.allow(f"mod:{client_ip}"):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many moderation authentication attempts.",
        )
    settings = get_settings()
    if not x_moderator_key or not secrets.compare_digest(
        x_moderator_key, settings.moderator_api_key
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Valid moderator credentials required.",
        )


@router.post(
    "/reports",
    response_model=AnonymizedReportItem,
    status_code=status.HTTP_201_CREATED,
    summary="Submit an unverified auto overcharge report",
)
def submit_overcharge_report(
    payload: OverchargeReportCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnonymizedReportItem:
    return HeatmapService(db).submit_report(current_user.id, payload)


@router.get(
    "/reports",
    response_model=HeatmapOverviewResponse,
    summary="Retrieve aggregated heatmap hotspots and anonymized overcharge reports",
)
def get_heatmap_reports(
    area: str | None = Query(default=None, max_length=80),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    status_filter: Literal["unverified", "reviewed"] | None = Query(default=None, alias="status"),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HeatmapOverviewResponse:
    return HeatmapService(db).get_heatmap_overview(
        area=area,
        start_date=start_date,
        end_date=end_date,
        status_filter=status_filter,
    )


@router.get(
    "/my-reports",
    response_model=list[AnonymizedReportItem],
    summary="List overcharge reports submitted by the current student",
)
def get_my_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AnonymizedReportItem]:
    return HeatmapService(db).get_my_reports(current_user.id)


@router.patch(
    "/reports/{report_id}/moderation",
    response_model=AnonymizedReportItem,
    dependencies=[Depends(verify_moderator_key)],
    summary="Update moderation status of a submitted overcharge report",
)
def moderate_overcharge_report(
    report_id: int,
    payload: OverchargeReportModerationRequest,
    db: Session = Depends(get_db),
) -> AnonymizedReportItem:
    return HeatmapService(db).moderate_report(report_id, payload.moderation_status)
