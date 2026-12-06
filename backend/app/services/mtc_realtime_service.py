from dataclasses import dataclass
from datetime import datetime, timezone
import logging
from math import asin, cos, radians, sin, sqrt
from threading import Lock
import time
from typing import Any, Callable

import httpx

from app.core.config import get_settings
from app.schemas.transport import (
    GtfsRouteSearchItem,
    GtfsStopResponse,
    LiveBusOverviewResponse,
    LiveBusVehicle,
    LiveFeedStatus,
    LiveRouteDetailResponse,
    LiveRouteSummary,
    LiveStopPrediction,
    ScheduledStopTimeItem,
)
from app.services.mtc_gtfs_store import MtcGtfsStore

logger = logging.getLogger("citysaathi.mtc_realtime")

LIVE_ATTRIBUTION = (
    "Chennai MTC / CUMTA / Chennai One source data via Reclaim Chennai "
    "(Third-party unofficial feed — not a direct official MTC API)"
)
OFFICIAL_MTC_URL = "https://mtcbus.tn.gov.in/"

_gtfs_store_singleton: MtcGtfsStore | None = None
_realtime_service_singleton: "MtcRealtimeService | None" = None


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) ** 2
    return 2 * r * asin(sqrt(a))


def _parse_epoch_ts(raw: object) -> datetime | None:
    if raw is None or raw == "":
        return None
    try:
        ts_val = int(float(str(raw).strip()))
    except (TypeError, ValueError):
        return None
    if ts_val <= 0:
        return None
    try:
        return datetime.fromtimestamp(ts_val, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


@dataclass
class _RealtimeSnapshot:
    fetched_monotonic: float
    last_successful_refresh_at: datetime | None
    feed_status: LiveFeedStatus
    status_reason: str
    feed_timestamp: datetime | None
    latest_vehicle_timestamp: datetime | None
    total_vehicles_received: int
    matched_vehicles_count: int
    unmatched_vehicles_count: int
    trip_updates_count: int
    vehicles: list[LiveBusVehicle]
    active_routes: list[LiveRouteSummary]


class MtcRealtimeService:
    """Backend-only cached aggregator combining Reclaim Chennai GTFS-RT and static GTFS."""

    def __init__(
        self,
        gtfs_store: MtcGtfsStore,
        *,
        fetcher: Callable[[str], dict[str, Any]] | None = None,
        now_fn: Callable[[], datetime] | None = None,
    ) -> None:
        self.gtfs_store = gtfs_store
        self._fetcher = fetcher
        self._now_fn = now_fn or (lambda: datetime.now(timezone.utc))
        self._lock = Lock()
        self._snapshot: _RealtimeSnapshot | None = None

    def clear_cache(self) -> None:
        with self._lock:
            self._snapshot = None

    def _http_fetch_json(self, url: str, timeout_s: float) -> dict[str, Any]:
        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                resp = httpx.get(
                    url,
                    timeout=timeout_s,
                    headers={"User-Agent": "CitySaathi/0.1.0 (Chennai Student Transit Companion)"},
                )
                resp.raise_for_status()
                payload = resp.json()
                if not isinstance(payload, dict):
                    raise ValueError("Expected JSON object payload")
                return payload
            except Exception as exc:
                last_exc = exc
                if attempt == 0:
                    time.sleep(0.25)
        assert last_exc is not None
        raise last_exc

    def _fetch_endpoint(self, url: str, timeout_s: float) -> dict[str, Any]:
        if self._fetcher is not None:
            payload = self._fetcher(url)
            if not isinstance(payload, dict):
                raise ValueError("Expected JSON object payload")
            return payload
        return self._http_fetch_json(url, timeout_s)

    def _refresh_snapshot(self) -> _RealtimeSnapshot:
        settings = get_settings()
        timeout_s = settings.mtc_rt_timeout_seconds
        now_utc = self._now_fn()

        try:
            vp_data = self._fetch_endpoint(settings.mtc_rt_vehicle_positions_url, timeout_s)
        except Exception as exc:
            logger.warning("Failed to fetch MTC live vehicle positions: %s", exc)
            prev_refresh = self._snapshot.last_successful_refresh_at if self._snapshot else None
            return _RealtimeSnapshot(
                fetched_monotonic=time.monotonic(),
                last_successful_refresh_at=prev_refresh,
                feed_status="UNAVAILABLE",
                status_reason="Live MTC feed is currently unreachable or timed out.",
                feed_timestamp=None,
                latest_vehicle_timestamp=None,
                total_vehicles_received=0,
                matched_vehicles_count=0,
                unmatched_vehicles_count=0,
                trip_updates_count=0,
                vehicles=[],
                active_routes=[],
            )

        tu_data: dict[str, Any] = {}
        try:
            tu_data = self._fetch_endpoint(settings.mtc_rt_trip_updates_url, timeout_s)
        except Exception as exc:
            logger.warning("MTC trip updates unavailable (continuing with vehicle positions): %s", exc)

        status_data: dict[str, Any] = {}
        try:
            status_data = self._fetch_endpoint(settings.mtc_rt_status_url, timeout_s)
        except Exception:
            status_data = {}

        vp_entities = vp_data.get("entity")
        tu_entities = tu_data.get("entity") if isinstance(tu_data, dict) else []
        if not isinstance(vp_entities, list):
            prev_refresh = self._snapshot.last_successful_refresh_at if self._snapshot else None
            return _RealtimeSnapshot(
                fetched_monotonic=time.monotonic(),
                last_successful_refresh_at=prev_refresh,
                feed_status="UNAVAILABLE",
                status_reason="Live MTC feed returned an invalid vehicle payload.",
                feed_timestamp=None,
                latest_vehicle_timestamp=None,
                total_vehicles_received=0,
                matched_vehicles_count=0,
                unmatched_vehicles_count=0,
                trip_updates_count=0,
                vehicles=[],
                active_routes=[],
            )

        # Ensure static GTFS index is available if bundled/cached locally (no forced 14MB fetch during RT poll)
        self.gtfs_store.ensure_initialized(allow_download=False)

        tu_by_trip: dict[str, dict[str, Any]] = {}
        tu_by_vehicle: dict[str, dict[str, Any]] = {}
        if isinstance(tu_entities, list):
            for ent in tu_entities:
                if not isinstance(ent, dict):
                    continue
                tu = ent.get("tripUpdate")
                if not isinstance(tu, dict):
                    continue
                trip_obj = tu.get("trip") or {}
                veh_obj = tu.get("vehicle") or {}
                tid = str(trip_obj.get("tripId") or "").strip()
                vid = str(veh_obj.get("id") or "").strip()
                if tid:
                    tu_by_trip[tid] = tu
                if vid:
                    tu_by_vehicle[vid] = tu

        # Pre-collect trip_ids and stop_ids for fast bulk SQLite lookup
        candidate_trip_ids: list[str] = []
        candidate_stop_ids: list[str] = []
        for ent in vp_entities:
            if not isinstance(ent, dict):
                continue
            v_wrap = ent.get("vehicle")
            if not isinstance(v_wrap, dict):
                continue
            veh_meta = v_wrap.get("vehicle") or {}
            vid = str(veh_meta.get("id") or ent.get("id") or "").strip()
            trip_meta = v_wrap.get("trip") or {}
            tid = str(trip_meta.get("tripId") or "").strip()
            if not tid and vid in tu_by_vehicle:
                tid = str((tu_by_vehicle[vid].get("trip") or {}).get("tripId") or "").strip()
            if tid:
                candidate_trip_ids.append(tid)
                tu_match = tu_by_trip.get(tid) or tu_by_vehicle.get(vid)
                if tu_match:
                    for stu in tu_match.get("stopTimeUpdate") or []:
                        sid = str((stu or {}).get("stopId") or "").strip()
                        if sid:
                            candidate_stop_ids.append(sid)

        gtfs_trips = self.gtfs_store.get_trips_bulk(candidate_trip_ids)
        gtfs_stops = self.gtfs_store.get_stops_bulk(candidate_stop_ids)

        vehicles: list[LiveBusVehicle] = []
        route_buckets: dict[str, dict[str, Any]] = {}
        latest_vehicle_ts: datetime | None = None
        matched_count = 0
        unmatched_count = 0

        for ent in vp_entities:
            if not isinstance(ent, dict):
                continue
            v_wrap = ent.get("vehicle")
            if not isinstance(v_wrap, dict):
                continue
            pos = v_wrap.get("position")
            if not isinstance(pos, dict):
                continue
            try:
                lat = float(pos["latitude"])
                lng = float(pos["longitude"])
            except (KeyError, TypeError, ValueError):
                continue
            if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
                continue

            bearing: float | None = None
            if pos.get("bearing") is not None:
                try:
                    bearing = round(float(pos["bearing"]), 1)
                except (TypeError, ValueError):
                    bearing = None

            veh_meta = v_wrap.get("vehicle") or {}
            vehicle_id = str(veh_meta.get("id") or ent.get("id") or "").strip() or "unknown"
            vehicle_label = str(veh_meta.get("label") or vehicle_id).strip()

            trip_meta = v_wrap.get("trip") or {}
            tu_match = tu_by_vehicle.get(vehicle_id)
            trip_id = str(trip_meta.get("tripId") or "").strip() or None
            raw_route_id = str(trip_meta.get("routeId") or "").strip() or None
            if not trip_id and tu_match:
                tu_trip = tu_match.get("trip") or {}
                trip_id = str(tu_trip.get("tripId") or "").strip() or None
                raw_route_id = raw_route_id or str(tu_trip.get("routeId") or "").strip() or None

            if trip_id and trip_id in tu_by_trip:
                tu_match = tu_by_trip[trip_id]

            pos_ts = _parse_epoch_ts(v_wrap.get("timestamp"))
            if pos_ts is None and tu_match:
                pos_ts = _parse_epoch_ts(tu_match.get("timestamp"))
            if pos_ts is not None and (latest_vehicle_ts is None or pos_ts > latest_vehicle_ts):
                latest_vehicle_ts = pos_ts

            gtfs_trip = gtfs_trips.get(trip_id) if trip_id else None
            effective_route_id = raw_route_id or (gtfs_trip.route_id if gtfs_trip else None)
            gtfs_route = self.gtfs_store.get_route(effective_route_id)

            is_matched = bool(effective_route_id or gtfs_trip or gtfs_route)
            if is_matched:
                matched_count += 1
            else:
                unmatched_count += 1

            route_number = (
                gtfs_route.route_short_name
                if gtfs_route
                else effective_route_id
            )
            route_name = gtfs_route.route_long_name if gtfs_route else None
            direction_id = gtfs_trip.direction_id if gtfs_trip else None
            direction_label = gtfs_trip.trip_headsign if gtfs_trip else None
            service_tier = gtfs_trip.service_tier if gtfs_trip else None

            next_stops: list[LiveStopPrediction] = []
            if is_matched and tu_match and isinstance(tu_match.get("stopTimeUpdate"), list):
                for stu in tu_match["stopTimeUpdate"][:5]:
                    if not isinstance(stu, dict):
                        continue
                    sid = str(stu.get("stopId") or "").strip()
                    if not sid:
                        continue
                    arr = stu.get("arrival") or stu.get("departure") or {}
                    arr_ts = _parse_epoch_ts(arr.get("time"))
                    delay_sec: int | None = None
                    if arr.get("delay") is not None:
                        try:
                            delay_sec = int(arr["delay"])
                        except (TypeError, ValueError):
                            delay_sec = None
                    stop_meta = gtfs_stops.get(sid)
                    try:
                        seq_val = int(stu.get("stopSequence") or 0)
                    except (TypeError, ValueError):
                        seq_val = 0
                    next_stops.append(
                        LiveStopPrediction(
                            stop_id=sid,
                            stop_name=stop_meta.stop_name if stop_meta else sid,
                            latitude=stop_meta.stop_lat if stop_meta else None,
                            longitude=stop_meta.stop_lon if stop_meta else None,
                            stop_sequence=seq_val,
                            predicted_arrival_at=arr_ts,
                            delay_seconds=delay_sec,
                        )
                    )

            scheduled_stops: list[ScheduledStopTimeItem] = []
            if not is_matched:
                prediction_status = "unmatched_vehicle"
            elif next_stops:
                prediction_status = "live_trip_update"
            elif trip_id and self.gtfs_store.is_ready():
                sched_rows = self.gtfs_store.get_trip_stop_times(trip_id, limit=4)
                scheduled_stops = [
                    ScheduledStopTimeItem(
                        stop_id=sr.stop_id,
                        stop_name=sr.stop_name,
                        stop_sequence=sr.stop_sequence,
                        scheduled_arrival=sr.arrival_time,
                        scheduled_departure=sr.departure_time,
                    )
                    for sr in sched_rows
                ]
                prediction_status = "scheduled_static_only" if scheduled_stops else "no_prediction"
            else:
                prediction_status = "no_prediction"

            vehicle_item = LiveBusVehicle(
                vehicle_id=vehicle_id,
                vehicle_label=vehicle_label,
                latitude=lat,
                longitude=lng,
                bearing=bearing,
                position_timestamp=pos_ts,
                is_matched_to_trip=is_matched,
                trip_id=trip_id,
                route_number=route_number,
                route_name=route_name,
                direction_id=direction_id,
                direction_label=direction_label,
                service_tier=service_tier,
                prediction_status=prediction_status,
                next_stops=next_stops,
                scheduled_stops=scheduled_stops,
            )
            vehicles.append(vehicle_item)

            if is_matched and route_number:
                bucket = route_buckets.setdefault(
                    route_number,
                    {
                        "route_number": route_number,
                        "route_name": route_name or f"Route {route_number}",
                        "live_vehicle_count": 0,
                        "with_trip_update_count": 0,
                    },
                )
                bucket["live_vehicle_count"] += 1
                if next_stops:
                    bucket["with_trip_update_count"] += 1

        feed_header_ts = _parse_epoch_ts((vp_data.get("header") or {}).get("timestamp"))
        status_feed_ts = _parse_epoch_ts(status_data.get("feed_time"))
        effective_feed_ts = latest_vehicle_ts or status_feed_ts or feed_header_ts

        # Freshness computed STRICTLY from actual vehicle position / feed GPS timestamps
        if len(vehicles) == 0:
            feed_status: LiveFeedStatus = "UNAVAILABLE"
            status_reason = "Live feed responded but currently reports 0 active vehicle positions."
        elif effective_feed_ts is None:
            feed_status = "UNAVAILABLE"
            status_reason = "Live vehicles lack valid GPS timestamps; cannot verify freshness."
        else:
            age_seconds = max(0.0, (now_utc - effective_feed_ts).total_seconds())
            if age_seconds <= settings.mtc_rt_live_max_age_seconds:
                feed_status = "LIVE"
                status_reason = (
                    f"Latest vehicle GPS update is {int(age_seconds)}s old "
                    f"(within {settings.mtc_rt_live_max_age_seconds}s live threshold)."
                )
            elif age_seconds <= settings.mtc_rt_delayed_max_age_seconds:
                feed_status = "DELAYED"
                status_reason = (
                    f"GPS data is {int(age_seconds // 60)}m {int(age_seconds % 60)}s old "
                    f"(older than {settings.mtc_rt_live_max_age_seconds}s live threshold)."
                )
            else:
                feed_status = "UNAVAILABLE"
                status_reason = (
                    f"GPS feed timestamp is stale ({int(age_seconds // 60)}m old); "
                    "showing static GTFS routes instead."
                )

        active_routes = [
            LiveRouteSummary(**b)
            for b in sorted(
                route_buckets.values(),
                key=lambda item: (-item["live_vehicle_count"], item["route_number"]),
            )
        ]

        return _RealtimeSnapshot(
            fetched_monotonic=time.monotonic(),
            last_successful_refresh_at=now_utc,
            feed_status=feed_status,
            status_reason=status_reason,
            feed_timestamp=feed_header_ts or status_feed_ts,
            latest_vehicle_timestamp=latest_vehicle_ts,
            total_vehicles_received=len(vehicles),
            matched_vehicles_count=matched_count,
            unmatched_vehicles_count=unmatched_count,
            trip_updates_count=len(tu_by_trip),
            vehicles=vehicles if feed_status != "UNAVAILABLE" else [],
            active_routes=active_routes if feed_status != "UNAVAILABLE" else [],
        )

    def _get_snapshot(self, *, force_refresh: bool = False) -> _RealtimeSnapshot:
        settings = get_settings()
        with self._lock:
            now_mono = time.monotonic()
            if (
                not force_refresh
                and self._snapshot is not None
                and (now_mono - self._snapshot.fetched_monotonic) < settings.mtc_rt_cache_ttl_seconds
            ):
                return self._snapshot
            snap = self._refresh_snapshot()
            self._snapshot = snap
            return snap

    def get_live_overview(
        self,
        *,
        route_number: str | None = None,
        lat: float | None = None,
        lng: float | None = None,
        radius_km: float = 3.0,
        include_unmatched: bool = False,
        limit: int = 120,
        force_refresh: bool = False,
    ) -> LiveBusOverviewResponse:
        settings = get_settings()
        snap = self._get_snapshot(force_refresh=force_refresh)

        filtered = snap.vehicles
        if route_number and route_number.strip():
            rq = route_number.strip().lower()
            filtered = [
                v
                for v in filtered
                if v.route_number and v.route_number.lower() == rq
            ]
        elif not include_unmatched:
            filtered = [v for v in filtered if v.is_matched_to_trip]

        if lat is not None and lng is not None:
            with_dist = [
                (_haversine_km(lat, lng, v.latitude, v.longitude), v)
                for v in filtered
            ]
            with_dist = [pair for pair in with_dist if pair[0] <= radius_km]
            with_dist.sort(key=lambda pair: pair[0])
            filtered = [pair[1] for pair in with_dist]

        nearby_stops: list[GtfsStopResponse] = []
        if lat is not None and lng is not None and self.gtfs_store.is_ready():
            stops = self.gtfs_store.find_nearby_stops(lat, lng, radius_km=min(radius_km, 2.0), limit=15)
            nearby_stops = [
                GtfsStopResponse(
                    stop_id=s.stop_id,
                    stop_name=s.stop_name,
                    stop_lat=s.stop_lat,
                    stop_lon=s.stop_lon,
                )
                for s in stops
            ]

        return LiveBusOverviewResponse(
            feed_status=snap.feed_status,
            status_reason=snap.status_reason,
            attribution=LIVE_ATTRIBUTION,
            official_mtc_url=OFFICIAL_MTC_URL,
            is_unofficial_third_party=True,
            gtfs_feed_version=self.gtfs_store.feed_version,
            feed_timestamp=snap.feed_timestamp,
            latest_vehicle_timestamp=snap.latest_vehicle_timestamp,
            last_successful_refresh_at=snap.last_successful_refresh_at,
            poll_interval_seconds=settings.mtc_rt_cache_ttl_seconds,
            total_vehicles_received=snap.total_vehicles_received,
            matched_vehicles_count=snap.matched_vehicles_count,
            unmatched_vehicles_count=snap.unmatched_vehicles_count,
            trip_updates_count=snap.trip_updates_count,
            active_routes=snap.active_routes[:100],
            vehicles=filtered[:limit],
            nearby_stops=nearby_stops,
        )

    def get_live_route_detail(
        self, route_code: str, *, direction_id: int | None = None
    ) -> LiveRouteDetailResponse | None:
        self.gtfs_store.ensure_initialized(allow_download=False)
        bundle = self.gtfs_store.get_route_detail_bundle(route_code, direction_id=direction_id)
        snap = self._get_snapshot()
        rq = route_code.strip().lower()
        matching_vehicles = [
            v
            for v in snap.vehicles
            if v.route_number and v.route_number.lower() == rq
            and (direction_id is None or v.direction_id == direction_id)
        ]

        if bundle is None and not matching_vehicles:
            return None

        route = bundle["route"] if bundle else None
        stops = (
            [
                GtfsStopResponse(
                    stop_id=s.stop_id,
                    stop_name=s.stop_name,
                    stop_lat=s.stop_lat,
                    stop_lon=s.stop_lon,
                    stop_sequence=s.stop_sequence,
                    scheduled_arrival=s.arrival_time,
                    scheduled_departure=s.departure_time,
                )
                for s in bundle["stops"]
            ]
            if bundle
            else []
        )

        return LiveRouteDetailResponse(
            route_id=route.route_id if route else route_code,
            route_number=route.route_short_name if route else route_code,
            route_name=route.route_long_name if route else f"MTC Route {route_code}",
            direction_id=bundle["direction_id"] if bundle else direction_id,
            trip_headsign=bundle["trip_headsign"] if bundle else None,
            service_tier=bundle["service_tier"] if bundle else None,
            feed_status=snap.feed_status,
            status_reason=snap.status_reason,
            attribution=LIVE_ATTRIBUTION,
            official_mtc_url=OFFICIAL_MTC_URL,
            gtfs_feed_version=self.gtfs_store.feed_version,
            latest_vehicle_timestamp=snap.latest_vehicle_timestamp,
            vehicles=matching_vehicles,
            stops=stops,
            polyline=bundle["polyline"] if bundle else [],
        )

    def search_gtfs_stops(self, query: str, limit: int = 12) -> list[GtfsStopResponse]:
        self.gtfs_store.ensure_initialized(allow_download=False)
        return [
            GtfsStopResponse(
                stop_id=s.stop_id,
                stop_name=s.stop_name,
                stop_lat=s.stop_lat,
                stop_lon=s.stop_lon,
            )
            for s in self.gtfs_store.search_stops(query, limit=limit)
        ]

    def search_gtfs_routes(self, origin: str, destination: str, limit: int = 10) -> list[GtfsRouteSearchItem]:
        self.gtfs_store.ensure_initialized(allow_download=False)
        rows = self.gtfs_store.search_routes_between_stops(origin, destination, limit=limit)
        return [GtfsRouteSearchItem(**r) for r in rows]


def get_mtc_gtfs_store() -> MtcGtfsStore:
    global _gtfs_store_singleton
    if _gtfs_store_singleton is None:
        settings = get_settings()
        _gtfs_store_singleton = MtcGtfsStore(gtfs_url=settings.mtc_gtfs_zip_url)
    return _gtfs_store_singleton


def get_mtc_realtime_service() -> MtcRealtimeService:
    global _realtime_service_singleton
    if _realtime_service_singleton is None:
        _realtime_service_singleton = MtcRealtimeService(gtfs_store=get_mtc_gtfs_store())
    return _realtime_service_singleton
