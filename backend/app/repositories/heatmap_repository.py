from datetime import date, datetime, timedelta, timezone

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.heatmap import OverchargeReport


class HeatmapRepository:
    """Data-access layer for auto overcharge reports and aggregations."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def find_recent_duplicate(
        self, *, user_id: int, fingerprint: str, within_hours: int = 24
    ) -> OverchargeReport | None:
        cutoff = datetime.now(timezone.utc) - timedelta(hours=within_hours)
        stmt = select(OverchargeReport).where(
            OverchargeReport.user_id == user_id,
            OverchargeReport.dedup_fingerprint == fingerprint,
            OverchargeReport.created_at >= cutoff,
        )
        return self.db.scalar(stmt)

    def create_report(
        self,
        *,
        user_id: int,
        location_name: str,
        area: str,
        latitude: float,
        longitude: float,
        distance_km: float,
        estimated_fare: float,
        driver_quoted_fare: float,
        difference_amount: float,
        description: str,
        evidence_note: str | None,
        dedup_fingerprint: str,
        incident_date: date,
    ) -> OverchargeReport:
        report = OverchargeReport(
            user_id=user_id,
            location_name=location_name,
            area=area,
            latitude=latitude,
            longitude=longitude,
            distance_km=distance_km,
            estimated_fare=estimated_fare,
            driver_quoted_fare=driver_quoted_fare,
            difference_amount=difference_amount,
            description=description,
            evidence_note=evidence_note,
            moderation_status="unverified",
            dedup_fingerprint=dedup_fingerprint,
            incident_date=incident_date,
        )
        self.db.add(report)
        self.db.commit()
        self.db.refresh(report)
        return report

    def list_public_reports(
        self,
        *,
        area: str | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
        status: str | None = None,
    ) -> list[OverchargeReport]:
        stmt = select(OverchargeReport).where(
            OverchargeReport.moderation_status != "rejected"
        )
        if area and area != "All":
            stmt = stmt.where(OverchargeReport.area.ilike(area.strip()))
        if start_date is not None:
            stmt = stmt.where(OverchargeReport.incident_date >= start_date)
        if end_date is not None:
            stmt = stmt.where(OverchargeReport.incident_date <= end_date)
        if status and status in {"unverified", "reviewed"}:
            stmt = stmt.where(OverchargeReport.moderation_status == status)

        stmt = stmt.order_by(desc(OverchargeReport.incident_date), desc(OverchargeReport.id))
        return list(self.db.scalars(stmt).all())

    def list_user_reports(self, user_id: int) -> list[OverchargeReport]:
        stmt = (
            select(OverchargeReport)
            .where(OverchargeReport.user_id == user_id)
            .order_by(desc(OverchargeReport.created_at), desc(OverchargeReport.id))
        )
        return list(self.db.scalars(stmt).all())

    def get_by_id(self, report_id: int) -> OverchargeReport | None:
        return self.db.get(OverchargeReport, report_id)

    def update_moderation_status(
        self, report: OverchargeReport, new_status: str
    ) -> OverchargeReport:
        report.moderation_status = new_status
        self.db.add(report)
        self.db.commit()
        self.db.refresh(report)
        return report
