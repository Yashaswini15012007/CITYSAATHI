from abc import ABC, abstractmethod

from fastapi import HTTPException, status
from sqlalchemy import desc, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.transport import (
    BusStop,
    RouteStop,
    SavedBusRoute,
    TransportRoute,
)
from app.schemas.transport import (
    BusStopResponse,
    RouteMatchSummary,
    RouteStopDetail,
    SaveBusRouteRequest,
    SavedBusRouteResponse,
    TransferRouteAlternative,
    TransportRouteDetailResponse,
    TransportSearchResponse,
)
from app.services.chennai_bus_seed import (
    DEMO_DATA_SOURCE,
    DEMO_LAST_UPDATED,
    seed_chennai_bus_data,
)

DEMO_DISCLAIMER = (
    "Demonstration dataset only — not live GPS or real-time MTC bus arrival data. "
    "Schedules represent sample static reference intervals."
)


class TransportDataAdapter(ABC):
    """Abstract transport provider adapter so live GTFS/API providers can be swapped in."""

    @abstractmethod
    def search_stops(self, query: str, limit: int = 10) -> list[BusStopResponse]:
        raise NotImplementedError

    @abstractmethod
    def search_routes(
        self,
        origin_stop_name: str,
        destination_stop_name: str,
        service_type: str | None = None,
    ) -> TransportSearchResponse:
        raise NotImplementedError

    @abstractmethod
    def get_route_details(self, route_id: int) -> TransportRouteDetailResponse:
        raise NotImplementedError


class DatabaseDemonstrationTransportAdapter(TransportDataAdapter):
    """SQLAlchemy-backed Chennai MTC demonstration adapter."""

    def __init__(self, db: Session) -> None:
        self.db = db
        seed_chennai_bus_data(self.db)

    def _to_stop_detail(self, rs: RouteStop) -> RouteStopDetail:
        return RouteStopDetail(
            stop_id=rs.stop.id,
            code=rs.stop.code,
            name=rs.stop.name,
            area=rs.stop.area,
            latitude=rs.stop.latitude,
            longitude=rs.stop.longitude,
            stop_sequence=rs.stop_sequence,
            approx_minutes_from_start=rs.approx_minutes_from_start,
        )

    def _resolve_stop(self, query: str, role: str) -> BusStop:
        trimmed = query.strip()
        if len(trimmed) < 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid {role} bus stop: enter at least 2 characters.",
            )

        exact = self.db.scalar(
            select(BusStop).where(
                or_(
                    BusStop.name.ilike(trimmed),
                    BusStop.code.ilike(trimmed),
                )
            )
        )
        if exact is not None:
            return exact

        partial = self.db.scalar(
            select(BusStop)
            .where(
                or_(
                    BusStop.name.ilike(f"%{trimmed}%"),
                    BusStop.area.ilike(f"%{trimmed}%"),
                )
            )
            .order_by(desc(BusStop.is_major_hub), BusStop.name)
        )
        if partial is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown {role} bus stop '{trimmed}'. Choose a stop from suggestions.",
            )
        return partial

    def _build_route_match(
        self,
        route: TransportRoute,
        start_seq: int,
        end_seq: int,
    ) -> RouteMatchSummary:
        segment = [
            self._to_stop_detail(rs)
            for rs in route.route_stops
            if start_seq <= rs.stop_sequence <= end_seq
        ]
        boarding = segment[0]
        dest = segment[-1]
        intermediate = segment[1:-1]
        polyline = [[st.latitude, st.longitude] for st in segment]
        return RouteMatchSummary(
            route_id=route.id,
            bus_number=route.bus_number,
            route_name=route.route_name,
            service_type=route.service_type,
            boarding_stop=boarding,
            destination_stop=dest,
            intermediate_stops=intermediate,
            operating_hours=route.operating_hours,
            frequency_info=route.frequency_info,
            data_source=route.data_source,
            is_live_data=route.is_live_data,
            last_updated=route.last_updated,
            polyline=polyline,
        )

    def _load_all_routes(self, service_type: str | None = None) -> list[TransportRoute]:
        stmt = select(TransportRoute).options(
            joinedload(TransportRoute.route_stops).joinedload(RouteStop.stop)
        )
        if service_type and service_type != "All":
            stmt = stmt.where(TransportRoute.service_type.ilike(service_type.strip()))
        return list(self.db.scalars(stmt).unique().all())

    def search_stops(self, query: str, limit: int = 10) -> list[BusStopResponse]:
        trimmed = query.strip()
        stmt = select(BusStop)
        if trimmed:
            term = f"%{trimmed}%"
            stmt = stmt.where(
                or_(
                    BusStop.name.ilike(term),
                    BusStop.area.ilike(term),
                    BusStop.code.ilike(term),
                )
            )
        stmt = stmt.order_by(desc(BusStop.is_major_hub), BusStop.name).limit(limit)
        stops = self.db.scalars(stmt).all()
        return [BusStopResponse.model_validate(s) for s in stops]

    def search_routes(
        self,
        origin_stop_name: str,
        destination_stop_name: str,
        service_type: str | None = None,
    ) -> TransportSearchResponse:
        origin = self._resolve_stop(origin_stop_name, "starting")
        destination = self._resolve_stop(destination_stop_name, "destination")

        if origin.id == destination.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Starting and destination bus stops cannot be the same.",
            )

        routes = self._load_all_routes(service_type)
        direct_routes: list[RouteMatchSummary] = []
        direct_route_ids: set[int] = set()

        for route in routes:
            seq_by_stop = {rs.stop_id: rs.stop_sequence for rs in route.route_stops}
            if origin.id in seq_by_stop and destination.id in seq_by_stop:
                s_orig = seq_by_stop[origin.id]
                s_dest = seq_by_stop[destination.id]
                if s_orig < s_dest:
                    direct_routes.append(self._build_route_match(route, s_orig, s_dest))
                    direct_route_ids.add(route.id)

        # Find 1-transfer alternatives (up to 4) across routes serving origin and destination
        all_routes = routes if not service_type or service_type == "All" else self._load_all_routes(None)
        first_legs: list[tuple[TransportRoute, int, RouteStop]] = []
        second_legs: list[tuple[TransportRoute, RouteStop, int]] = []

        for route in all_routes:
            seq_by_stop = {rs.stop_id: rs for rs in route.route_stops}
            if origin.id in seq_by_stop:
                orig_seq = seq_by_stop[origin.id].stop_sequence
                for rs in route.route_stops:
                    if rs.stop_sequence > orig_seq and rs.stop_id != destination.id:
                        first_legs.append((route, orig_seq, rs))
            if destination.id in seq_by_stop:
                dest_seq = seq_by_stop[destination.id].stop_sequence
                for rs in route.route_stops:
                    if rs.stop_sequence < dest_seq and rs.stop_id != origin.id:
                        second_legs.append((route, rs, dest_seq))

        alternatives: list[TransferRouteAlternative] = []
        seen_pairs: set[tuple[int, int, int]] = set()
        for r1, s1_start, hub_rs1 in first_legs:
            for r2, hub_rs2, s2_end in second_legs:
                if r1.id == r2.id or hub_rs1.stop_id != hub_rs2.stop_id:
                    continue
                if r1.id in direct_route_ids and r2.id in direct_route_ids:
                    continue
                pair_key = (r1.id, r2.id, hub_rs1.stop_id)
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)
                leg1 = self._build_route_match(r1, s1_start, hub_rs1.stop_sequence)
                leg2 = self._build_route_match(r2, hub_rs2.stop_sequence, s2_end)
                alternatives.append(
                    TransferRouteAlternative(
                        transfer_stop=BusStopResponse.model_validate(hub_rs1.stop),
                        first_leg=leg1,
                        second_leg=leg2,
                        summary=(
                            f"Take {r1.bus_number} to {hub_rs1.stop.name}, "
                            f"then transfer to {r2.bus_number} toward {destination.name}."
                        ),
                    )
                )
                if len(alternatives) >= 4:
                    break
            if len(alternatives) >= 4:
                break

        return TransportSearchResponse(
            data_source=DEMO_DATA_SOURCE,
            is_live_data=False,
            last_updated=DEMO_LAST_UPDATED,
            disclaimer=DEMO_DISCLAIMER,
            origin_stop=BusStopResponse.model_validate(origin),
            destination_stop=BusStopResponse.model_validate(destination),
            direct_routes=direct_routes,
            alternative_routes=alternatives,
        )

    def get_route_details(self, route_id: int) -> TransportRouteDetailResponse:
        stmt = (
            select(TransportRoute)
            .options(joinedload(TransportRoute.route_stops).joinedload(RouteStop.stop))
            .where(TransportRoute.id == route_id)
        )
        route = self.db.scalars(stmt).unique().first()
        if route is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Transport route not found.",
            )
        stops = [self._to_stop_detail(rs) for rs in route.route_stops]
        polyline = [[s.latitude, s.longitude] for s in stops]
        return TransportRouteDetailResponse(
            route_id=route.id,
            bus_number=route.bus_number,
            route_name=route.route_name,
            service_type=route.service_type,
            origin_name=route.origin_name,
            destination_name=route.destination_name,
            operating_hours=route.operating_hours,
            frequency_info=route.frequency_info,
            data_source=route.data_source,
            is_live_data=route.is_live_data,
            last_updated=route.last_updated,
            stops=stops,
            polyline=polyline,
        )

    def list_saved_routes(self, user_id: int) -> list[SavedBusRouteResponse]:
        stmt = (
            select(SavedBusRoute)
            .options(joinedload(SavedBusRoute.route))
            .where(SavedBusRoute.user_id == user_id)
            .order_by(desc(SavedBusRoute.created_at))
        )
        rows = self.db.scalars(stmt).all()
        return [
            SavedBusRouteResponse(
                id=row.id,
                route_id=row.route_id,
                bus_number=row.route.bus_number,
                route_name=row.route.route_name,
                service_type=row.route.service_type,
                boarding_stop_name=row.boarding_stop_name,
                destination_stop_name=row.destination_stop_name,
                data_source=row.route.data_source,
                is_live_data=row.route.is_live_data,
                last_updated=row.route.last_updated,
                created_at=row.created_at,
            )
            for row in rows
        ]

    def save_route(
        self, user_id: int, payload: SaveBusRouteRequest
    ) -> SavedBusRouteResponse:
        route = self.db.get(TransportRoute, payload.route_id)
        if route is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Transport route not found.",
            )
        existing = self.db.scalar(
            select(SavedBusRoute).where(
                SavedBusRoute.user_id == user_id,
                SavedBusRoute.route_id == payload.route_id,
            )
        )
        if existing is not None:
            return SavedBusRouteResponse(
                id=existing.id,
                route_id=existing.route_id,
                bus_number=route.bus_number,
                route_name=route.route_name,
                service_type=route.service_type,
                boarding_stop_name=existing.boarding_stop_name,
                destination_stop_name=existing.destination_stop_name,
                data_source=route.data_source,
                is_live_data=route.is_live_data,
                last_updated=route.last_updated,
                created_at=existing.created_at,
            )

        record = SavedBusRoute(
            user_id=user_id,
            route_id=payload.route_id,
            boarding_stop_name=payload.boarding_stop_name,
            destination_stop_name=payload.destination_stop_name,
        )
        self.db.add(record)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Route already saved.",
            ) from exc
        self.db.refresh(record)
        return SavedBusRouteResponse(
            id=record.id,
            route_id=record.route_id,
            bus_number=route.bus_number,
            route_name=route.route_name,
            service_type=route.service_type,
            boarding_stop_name=record.boarding_stop_name,
            destination_stop_name=record.destination_stop_name,
            data_source=route.data_source,
            is_live_data=route.is_live_data,
            last_updated=route.last_updated,
            created_at=record.created_at,
        )

    def delete_saved_route(self, user_id: int, route_id: int) -> None:
        record = self.db.scalar(
            select(SavedBusRoute).where(
                SavedBusRoute.user_id == user_id,
                SavedBusRoute.route_id == route_id,
            )
        )
        if record is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Saved route not found.",
            )
        self.db.delete(record)
        self.db.commit()
