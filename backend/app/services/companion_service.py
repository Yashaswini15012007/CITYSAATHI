from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User
from app.repositories.companion_repository import CompanionRepository
from app.repositories.tracking_repository import TrackingRepository, ensure_utc
from app.schemas.companion import (
    DashboardResponse,
    DashboardStudentSummary,
    FirstWeekSummaryResponse,
    FirstWeekTaskItem,
    ParentSharingSummary,
    SavedLocationCreate,
    SavedLocationResponse,
    SavedLocationUpdate,
    TravelStatisticsSummary,
    TripCreateRequest,
    TripResponse,
)
from app.services.first_week_catalog import FIRST_WEEK_CATALOG, VALID_TASK_KEYS


class CompanionService:
    """Business logic for Student Dashboard, Saved Locations, Trip History, and First-Week Companion."""

    def __init__(self, db: Session) -> None:
        self.repo = CompanionRepository(db)

    def get_first_week_summary(self, user_id: int) -> FirstWeekSummaryResponse:
        rows = self.repo.list_first_week_progress(user_id)
        by_key = {row.task_key: row for row in rows}

        tasks: list[FirstWeekTaskItem] = []
        completed_count = 0
        for item in FIRST_WEEK_CATALOG:
            progress = by_key.get(item.task_key)
            is_done = bool(progress and progress.completed)
            if is_done:
                completed_count += 1
            tasks.append(
                FirstWeekTaskItem(
                    day_key=item.day_key,
                    day_label=item.day_label,
                    task_key=item.task_key,
                    title=item.title,
                    description=item.description,
                    recommended_route=item.recommended_route,
                    recommended_category=item.recommended_category,
                    completed=is_done,
                    completed_at=progress.completed_at if progress else None,
                )
            )

        total = len(tasks)
        percent = int(round((completed_count / total) * 100)) if total else 0
        return FirstWeekSummaryResponse(
            total_tasks=total,
            completed_tasks=completed_count,
            completion_percent=percent,
            tasks=tasks,
        )

    def set_first_week_task(
        self, user_id: int, task_key: str, completed: bool
    ) -> FirstWeekSummaryResponse:
        definition = VALID_TASK_KEYS.get(task_key)
        if definition is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Unknown first-week task '{task_key}'.",
            )
        self.repo.upsert_first_week_task(
            user_id=user_id,
            day_key=definition.day_key,
            task_key=task_key,
            completed=completed,
        )
        return self.get_first_week_summary(user_id)

    def get_dashboard(self, user: User) -> DashboardResponse:
        if user.profile is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )

        all_locations = self.repo.list_locations(user.id)
        recent_trips = self.repo.list_trips(user.id, limit=5)
        first_week = self.get_first_week_summary(user.id)
        parent_row = self.repo.get_parent_tracking_status(user.id)
        stats_raw = self.repo.get_travel_statistics(user.id)

        share_session = TrackingRepository(self.repo.db).get_latest_session_for_user(user.id)
        session_active = bool(
            share_session
            and share_session.is_active
            and ensure_utc(share_session.expires_at) > datetime.now(timezone.utc)
        )
        is_parent_active = session_active or bool(parent_row and parent_row.is_active)

        first_name = user.profile.full_name.split()[0]
        welcome = (
            f"Welcome to {user.profile.target_city}, {first_name}. "
            "Your city may be new, but travelling shouldn't be difficult."
        )

        return DashboardResponse(
            student=DashboardStudentSummary(
                full_name=user.profile.full_name,
                email=user.email,
                phone_number=user.phone_number,
                college=user.profile.college,
                home_state=user.profile.home_state,
                preferred_language=user.profile.preferred_language,
                target_city=user.profile.target_city,
            ),
            welcome_message=welcome,
            saved_locations_count=len(all_locations),
            saved_locations=[
                SavedLocationResponse.model_validate(loc)
                for loc in all_locations[:6]
            ],
            recent_journeys=[
                TripResponse.model_validate(trip) for trip in recent_trips
            ],
            first_week=first_week,
            parent_sharing=ParentSharingSummary(
                is_active=is_parent_active,
                guardian_name=(
                    share_session.student_display_name
                    if session_active and share_session
                    else (parent_row.guardian_name if parent_row else None)
                ),
                last_checkpoint=(
                    share_session.latest_location_label
                    if session_active and share_session
                    else (parent_row.last_checkpoint if parent_row else None)
                ),
                share_token=share_session.share_token if session_active and share_session else None,
                destination=share_session.destination if session_active and share_session else None,
            ),
            travel_stats=TravelStatisticsSummary(**stats_raw),
        )

    def list_locations(
        self, user_id: int, *, category: str | None = None, search: str | None = None
    ) -> list[SavedLocationResponse]:
        items = self.repo.list_locations(user_id, category=category, search=search)
        return [SavedLocationResponse.model_validate(item) for item in items]

    def create_location(
        self, user_id: int, payload: SavedLocationCreate
    ) -> SavedLocationResponse:
        item = self.repo.create_location(
            user_id=user_id,
            name=payload.name,
            category=payload.category,
            address=payload.address,
            latitude=payload.latitude,
            longitude=payload.longitude,
            notes=payload.notes,
        )
        return SavedLocationResponse.model_validate(item)

    def update_location(
        self, user_id: int, location_id: int, payload: SavedLocationUpdate
    ) -> SavedLocationResponse:
        existing = self.repo.get_location(location_id, user_id)
        if existing is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Saved location not found.",
            )
        updated = self.repo.update_location(
            existing,
            name=payload.name,
            category=payload.category,
            address=payload.address,
            latitude=payload.latitude,
            longitude=payload.longitude,
            notes=payload.notes,
        )
        return SavedLocationResponse.model_validate(updated)

    def delete_location(self, user_id: int, location_id: int) -> None:
        existing = self.repo.get_location(location_id, user_id)
        if existing is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Saved location not found.",
            )
        self.repo.delete_location(existing)

    def list_trips(
        self, user_id: int, *, status_filter: str | None = None, search: str | None = None
    ) -> list[TripResponse]:
        items = self.repo.list_trips(user_id, status=status_filter, search=search)
        return [TripResponse.model_validate(item) for item in items]

    def create_trip(self, user_id: int, payload: TripCreateRequest) -> TripResponse:
        trip = self.repo.create_trip(
            user_id=user_id,
            journey_date=payload.journey_date or datetime.now(timezone.utc),
            starting_point=payload.starting_point,
            destination=payload.destination,
            transport_mode=payload.transport_mode,
            journey_status=payload.journey_status,
            notes=payload.notes,
        )
        return TripResponse.model_validate(trip)

    def update_trip_status(
        self, user_id: int, trip_id: int, journey_status: str
    ) -> TripResponse:
        trip = self.repo.get_trip(trip_id, user_id)
        if trip is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trip record not found.",
            )
        updated = self.repo.update_trip_status(trip, journey_status)
        return TripResponse.model_validate(updated)
