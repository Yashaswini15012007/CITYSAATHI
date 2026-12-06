from collections import defaultdict
from datetime import date, datetime, timezone
import hashlib

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.heatmap import OverchargeReport
from app.repositories.heatmap_repository import HeatmapRepository
from app.schemas.heatmap import (
    AnonymizedReportItem,
    HeatmapHotspot,
    HeatmapOverviewResponse,
    OverchargeReportCreateRequest,
)

HEATMAP_DISCLAIMER = (
    "Reports marked 'Unverified' are student-submitted and not yet moderator-reviewed. "
    "Individual reports do not represent confirmed incidents."
)


def compute_dedup_fingerprint(
    *,
    user_id: int,
    area: str,
    latitude: float,
    longitude: float,
    distance_km: float,
    driver_quoted_fare: float,
) -> str:
    raw = (
        f"{user_id}:{area.strip().lower()}:{round(latitude, 3)}:"
        f"{round(longitude, 3)}:{round(distance_km, 1)}:{round(driver_quoted_fare, 0)}"
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class HeatmapService:
    """Handles overcharge report submission, deduplication, privacy sanitization, and aggregation."""

    def __init__(self, db: Session) -> None:
        self.repo = HeatmapRepository(db)

    def _to_anonymized_item(self, row: OverchargeReport) -> AnonymizedReportItem:
        is_verified = row.moderation_status == "reviewed"
        badge = (
            "Reviewed report"
            if is_verified
            else "Unverified (not a confirmed incident)"
        )
        return AnonymizedReportItem(
            id=row.id,
            location_name=row.location_name,
            area=row.area,
            latitude=row.latitude,
            longitude=row.longitude,
            distance_km=row.distance_km,
            estimated_fare=row.estimated_fare,
            driver_quoted_fare=row.driver_quoted_fare,
            difference_amount=row.difference_amount,
            description=row.description,
            evidence_note=row.evidence_note,
            moderation_status=row.moderation_status,
            is_verified=is_verified,
            incident_badge=badge,
            incident_date=row.incident_date,
            created_at=row.created_at,
        )

    def submit_report(
        self, user_id: int, payload: OverchargeReportCreateRequest
    ) -> AnonymizedReportItem:
        fingerprint = compute_dedup_fingerprint(
            user_id=user_id,
            area=payload.area,
            latitude=payload.latitude,
            longitude=payload.longitude,
            distance_km=payload.distance_km,
            driver_quoted_fare=payload.driver_quoted_fare,
        )
        if self.repo.find_recent_duplicate(user_id=user_id, fingerprint=fingerprint):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate overcharge report detected for this location and quote within 24 hours.",
            )

        diff = round(payload.driver_quoted_fare - payload.estimated_fare, 2)
        incident_dt = payload.incident_date or datetime.now(timezone.utc).date()

        created = self.repo.create_report(
            user_id=user_id,
            location_name=payload.location_name,
            area=payload.area,
            latitude=round(payload.latitude, 5),
            longitude=round(payload.longitude, 5),
            distance_km=round(payload.distance_km, 2),
            estimated_fare=round(payload.estimated_fare, 2),
            driver_quoted_fare=round(payload.driver_quoted_fare, 2),
            difference_amount=diff,
            description=payload.description,
            evidence_note=payload.evidence_note,
            dedup_fingerprint=fingerprint,
            incident_date=incident_dt,
        )
        return self._to_anonymized_item(created)

    def get_heatmap_overview(
        self,
        *,
        area: str | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
        status_filter: str | None = None,
    ) -> HeatmapOverviewResponse:
        rows = self.repo.list_public_reports(
            area=area,
            start_date=start_date,
            end_date=end_date,
            status=status_filter,
        )

        # Group by area to build aggregated heatmap density hotspots
        grouped: dict[str, list[OverchargeReport]] = defaultdict(list)
        for row in rows:
            grouped[row.area].append(row)

        max_count = max((len(items) for items in grouped.values()), default=1)
        hotspots: list[HeatmapHotspot] = []

        for area_name, items in sorted(grouped.items(), key=lambda kv: -len(kv[1])):
            count = len(items)
            unverified_cnt = sum(1 for i in items if i.moderation_status == "unverified")
            reviewed_cnt = sum(1 for i in items if i.moderation_status == "reviewed")
            avg_lat = round(sum(i.latitude for i in items) / count, 5)
            avg_lng = round(sum(i.longitude for i in items) / count, 5)
            avg_est = round(sum(i.estimated_fare for i in items) / count, 2)
            avg_quote = round(sum(i.driver_quoted_fare for i in items) / count, 2)
            avg_excess = round(sum(i.difference_amount for i in items) / count, 2)
            max_excess = round(max(i.difference_amount for i in items), 2)
            intensity = round(min(1.0, max(0.25, count / max(max_count, 3))), 2)
            is_confirmed = reviewed_cnt >= 2 or count >= 3
            status_label = (
                "Multiple reports / Reviewed pattern"
                if is_confirmed
                else "Unverified single/low-count report"
            )
            hotspots.append(
                HeatmapHotspot(
                    area=area_name,
                    latitude=avg_lat,
                    longitude=avg_lng,
                    report_count=count,
                    unverified_count=unverified_cnt,
                    reviewed_count=reviewed_cnt,
                    avg_estimated_fare=avg_est,
                    avg_quoted_fare=avg_quote,
                    avg_excess_amount=avg_excess,
                    max_excess_amount=max_excess,
                    intensity=intensity,
                    is_confirmed_pattern=is_confirmed,
                    status_label=status_label,
                )
            )

        all_rows = self.repo.list_public_reports()
        available_areas = sorted({r.area for r in all_rows})
        total = len(rows)
        unverified_total = sum(1 for r in rows if r.moderation_status == "unverified")
        reviewed_total = sum(1 for r in rows if r.moderation_status == "reviewed")
        avg_excess_all = (
            round(sum(r.difference_amount for r in rows) / total, 2) if total else 0.0
        )

        return HeatmapOverviewResponse(
            total_reports=total,
            unverified_reports=unverified_total,
            reviewed_reports=reviewed_total,
            avg_excess_amount=avg_excess_all,
            available_areas=available_areas,
            disclaimer=HEATMAP_DISCLAIMER,
            hotspots=hotspots,
            reports=[self._to_anonymized_item(r) for r in rows],
        )

    def get_my_reports(self, user_id: int) -> list[AnonymizedReportItem]:
        rows = self.repo.list_user_reports(user_id)
        return [self._to_anonymized_item(r) for r in rows]

    def moderate_report(
        self, report_id: int, moderation_status: str
    ) -> AnonymizedReportItem:
        report = self.repo.get_by_id(report_id)
        if report is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Overcharge report not found.",
            )
        updated = self.repo.update_moderation_status(report, moderation_status)
        return self._to_anonymized_item(updated)
