from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class BusStop(Base):
    """Chennai MTC bus stop reference model."""

    __tablename__ = "bus_stops"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False, index=True)
    area: Mapped[str] = mapped_column(String(100), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    is_major_hub: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    route_stops: Mapped[list["RouteStop"]] = relationship(
        back_populates="stop",
        cascade="all, delete-orphan",
    )


class TransportRoute(Base):
    """Chennai MTC bus route model with explicit demonstration/source metadata."""

    __tablename__ = "transport_routes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    bus_number: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    route_name: Mapped[str] = mapped_column(String(180), nullable=False)
    service_type: Mapped[str] = mapped_column(String(40), nullable=False)
    origin_name: Mapped[str] = mapped_column(String(140), nullable=False)
    destination_name: Mapped[str] = mapped_column(String(140), nullable=False)
    operating_hours: Mapped[str] = mapped_column(String(100), nullable=False)
    frequency_info: Mapped[str] = mapped_column(String(120), nullable=False)
    data_source: Mapped[str] = mapped_column(String(140), nullable=False)
    is_live_data: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_updated: Mapped[str] = mapped_column(String(40), nullable=False)

    route_stops: Mapped[list["RouteStop"]] = relationship(
        back_populates="route",
        order_by="RouteStop.stop_sequence",
        cascade="all, delete-orphan",
    )


class RouteStop(Base):
    """Ordered stop sequence along a transport route."""

    __tablename__ = "route_stops"
    __table_args__ = (
        UniqueConstraint("route_id", "stop_sequence", name="uq_route_stop_sequence"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    route_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("transport_routes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    stop_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("bus_stops.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    stop_sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    approx_minutes_from_start: Mapped[int | None] = mapped_column(Integer, nullable=True)

    route: Mapped["TransportRoute"] = relationship(back_populates="route_stops")
    stop: Mapped["BusStop"] = relationship(back_populates="route_stops")


class SavedBusRoute(Base):
    """Student-bookmarked MTC bus routes."""

    __tablename__ = "saved_bus_routes"
    __table_args__ = (
        UniqueConstraint("user_id", "route_id", name="uq_user_saved_bus_route"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    route_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("transport_routes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    boarding_stop_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    destination_stop_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    route: Mapped["TransportRoute"] = relationship()
