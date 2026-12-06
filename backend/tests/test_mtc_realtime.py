from datetime import datetime, timedelta, timezone
from pathlib import Path
import zipfile

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.database.session import Base, get_db
from app.main import app
from app.services.mtc_gtfs_store import MtcGtfsStore
from app.services.mtc_realtime_service import MtcRealtimeService


# Recorded/compact GTFS + GTFS-RT TEST FIXTURES (used exclusively for automated offline unit tests)
def _build_fixture_gtfs_store(tmp_path: Path) -> MtcGtfsStore:
    zip_path = tmp_path / "fixture_mtc.zip"
    with zipfile.ZipFile(zip_path, "w") as zf:
        zf.writestr(
            "feed_info.txt",
            "feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version\n"
            "Reclaim Chennai Test Fixture,https://maps.reclaimchennai.city,en,20260101,20271231,fixture-2026-11-27\n",
        )
        zf.writestr(
            "routes.txt",
            "route_id,route_short_name,route_long_name,route_type,agency_id\n"
            "21G,21G,ISLAND GROUND To KILAMBAKKAM BUS TERMINUS,3,MTC\n"
            "52B,52B,CHROMPET To BROADWAY,3,MTC\n",
        )
        zf.writestr(
            "stops.txt",
            "stop_id,stop_name,stop_lat,stop_lon\n"
            "S00100,Chennai Central,13.0827,80.2707\n"
            "S00159,Guindy Estate,13.0086,80.2127\n"
            "S00200,Tambaram,12.9249,80.1000\n",
        )
        zf.writestr(
            "trips.txt",
            "trip_id,route_id,service_id,direction_id,shape_id,trip_headsign,service_tier,vehicle_number,wheelchair_accessible,vehicle_fuel\n"
            "TRIP-21G-1,21G,Regular,0,SHP-21G,KILAMBAKKAM BUS TERMINUS,DELUXE,J1291,0,diesel\n"
            "TRIP-52B-1,52B,Regular,1,SHP-21G,BROADWAY,ORDINARY,J1292,0,diesel\n",
        )
        zf.writestr(
            "stop_times.txt",
            "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n"
            "TRIP-21G-1,11:30:00,11:31:00,S00100,1\n"
            "TRIP-21G-1,12:05:00,12:06:00,S00159,2\n"
            "TRIP-52B-1,12:15:00,12:16:00,S00159,1\n"
            "TRIP-52B-1,12:55:00,12:56:00,S00100,2\n",
        )
        zf.writestr(
            "shapes.txt",
            "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n"
            "SHP-21G,13.0827,80.2707,1\n"
            "SHP-21G,13.0086,80.2127,2\n"
            "SHP-21G,12.9249,80.1000,3\n",
        )
    store = MtcGtfsStore(data_dir=tmp_path)
    store.build_from_zip(zip_path)
    store.ensure_initialized(allow_download=False)
    return store


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_mtc_rt.db"
    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine
    )
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestingSessionLocal
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def _auth_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Karthik Subramanian",
            "email": "karthik.live@student.edu.in",
            "phone_number": "9876542222",
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "Anna University",
            "home_state": "Karnataka",
            "preferred_language": "English",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_live_feed_matching_trip_updates_and_unmatched_vehicles(tmp_path: Path) -> None:
    store = _build_fixture_gtfs_store(tmp_path)
    now = datetime(2026, 11, 27, 6, 30, 0, tzinfo=timezone.utc)
    fresh_epoch = str(int((now - timedelta(seconds=25)).timestamp()))

    settings = get_settings()

    def fixture_fetcher(url: str):
        if url == settings.mtc_rt_vehicle_positions_url:
            return {
                "header": {"timestamp": fresh_epoch},
                "entity": [
                    {
                        # Matched vehicle WITH live TripUpdate
                        "id": "J1291",
                        "vehicle": {
                            "trip": {"tripId": "TRIP-21G-1", "routeId": "21G"},
                            "position": {"latitude": 13.04, "longitude": 80.23, "bearing": 195.0},
                            "timestamp": fresh_epoch,
                            "vehicle": {"id": "J1291", "label": "J1291"},
                        },
                    },
                    {
                        # Matched vehicle WITHOUT TripUpdate -> scheduled static fallback
                        "id": "J1292",
                        "vehicle": {
                            "trip": {"tripId": "TRIP-52B-1", "routeId": "52B"},
                            "position": {"latitude": 13.01, "longitude": 80.21},
                            "timestamp": fresh_epoch,
                            "vehicle": {"id": "J1292", "label": "J1292"},
                        },
                    },
                    {
                        # Unmatched vehicle with GPS coordinates only (Scenario 3)
                        "id": "K0402",
                        "vehicle": {
                            "position": {"latitude": 13.0048, "longitude": 80.2124},
                            "timestamp": fresh_epoch,
                            "vehicle": {"id": "K0402", "label": "K0402"},
                        },
                    },
                ],
            }
        if url == settings.mtc_rt_trip_updates_url:
            return {
                "entity": [
                    {
                        "id": "tu-J1291",
                        "tripUpdate": {
                            "trip": {"tripId": "TRIP-21G-1", "routeId": "21G"},
                            "vehicle": {"id": "J1291"},
                            "stopTimeUpdate": [
                                {
                                    "stopSequence": 2,
                                    "stopId": "S00159",
                                    "arrival": {
                                        "delay": 180,
                                        "time": str(int((now + timedelta(minutes=8)).timestamp())),
                                    },
                                }
                            ],
                        },
                    }
                ]
            }
        return {"feed_time": int(fresh_epoch), "vehicles": 3}

    svc = MtcRealtimeService(store, fetcher=fixture_fetcher, now_fn=lambda: now)

    # Filtered matched only (include_unmatched=False)
    ov = svc.get_live_overview(include_unmatched=False)
    assert ov.feed_status == "LIVE"
    assert ov.total_vehicles_received == 3
    assert ov.matched_vehicles_count == 2
    assert ov.unmatched_vehicles_count == 1
    assert ov.is_unofficial_third_party is True
    assert "mtcbus.tn.gov.in" in ov.official_mtc_url
    assert len(ov.vehicles) == 2

    bus_21g = next(v for v in ov.vehicles if v.route_number == "21G")
    assert bus_21g.prediction_status == "live_trip_update"
    assert bus_21g.next_stops[0].stop_name == "Guindy Estate"
    assert bus_21g.next_stops[0].delay_seconds == 180

    bus_52b = next(v for v in ov.vehicles if v.route_number == "52B")
    assert bus_52b.prediction_status == "scheduled_static_only"
    assert len(bus_52b.scheduled_stops) == 2

    # Unmatched vehicles explicitly included never fabricate route or trip
    ov_all = svc.get_live_overview(include_unmatched=True)
    unmatched = next(v for v in ov_all.vehicles if v.vehicle_id == "K0402")
    assert unmatched.is_matched_to_trip is False
    assert unmatched.route_number is None
    assert unmatched.trip_id is None
    assert unmatched.prediction_status == "unmatched_vehicle"

    # Route detail endpoint returns shape + matched vehicles
    detail = svc.get_live_route_detail("21G")
    assert detail is not None
    assert len(detail.polyline) == 3
    assert len(detail.vehicles) == 1


def test_empty_vehicles_and_stale_or_delayed_timestamps(tmp_path: Path) -> None:
    store = _build_fixture_gtfs_store(tmp_path)
    now = datetime(2026, 11, 27, 6, 30, 0, tzinfo=timezone.utc)
    settings = get_settings()

    # Scenario 2: Live feed responds 200 with 0 vehicles -> must NOT show green LIVE
    svc_empty = MtcRealtimeService(
        store,
        fetcher=lambda _u: {"header": {"timestamp": str(int(now.timestamp()))}, "entity": []},
        now_fn=lambda: now,
    )
    ov_empty = svc_empty.get_live_overview()
    assert ov_empty.feed_status == "UNAVAILABLE"
    assert ov_empty.total_vehicles_received == 0

    # Scenario 6a: Delayed timestamp (7 minutes old -> DELAYED)
    delayed_ts = str(int((now - timedelta(minutes=7)).timestamp()))
    svc_delayed = MtcRealtimeService(
        store,
        fetcher=lambda u: {
            "entity": [
                {
                    "id": "J1291",
                    "vehicle": {
                        "trip": {"tripId": "TRIP-21G-1", "routeId": "21G"},
                        "position": {"latitude": 13.04, "longitude": 80.23},
                        "timestamp": delayed_ts,
                        "vehicle": {"id": "J1291"},
                    },
                }
            ]
        }
        if u == settings.mtc_rt_vehicle_positions_url
        else {},
        now_fn=lambda: now,
    )
    assert svc_delayed.get_live_overview().feed_status == "DELAYED"

    # Scenario 6b: Stale timestamp (45 minutes old -> UNAVAILABLE, hides stale live markers)
    stale_ts = str(int((now - timedelta(minutes=45)).timestamp()))
    svc_stale = MtcRealtimeService(
        store,
        fetcher=lambda u: {
            "entity": [
                {
                    "id": "J1291",
                    "vehicle": {
                        "trip": {"tripId": "TRIP-21G-1", "routeId": "21G"},
                        "position": {"latitude": 13.04, "longitude": 80.23},
                        "timestamp": stale_ts,
                        "vehicle": {"id": "J1291"},
                    },
                }
            ]
        }
        if u == settings.mtc_rt_vehicle_positions_url
        else {},
        now_fn=lambda: now,
    )
    ov_stale = svc_stale.get_live_overview()
    assert ov_stale.feed_status == "UNAVAILABLE"
    assert ov_stale.vehicles == []


def test_offline_interruption_falls_back_gracefully_to_static_gtfs_and_api_routes(
    db_session_factory, tmp_path: Path
) -> None:
    store = _build_fixture_gtfs_store(tmp_path)

    def broken_fetcher(_url: str):
        raise httpx.ConnectError("Network interrupted")

    svc = MtcRealtimeService(store, fetcher=broken_fetcher)
    ov = svc.get_live_overview()
    assert ov.feed_status == "UNAVAILABLE"
    assert ov.vehicles == []

    # Static GTFS search still works seamlessly when live RT endpoint is offline (Scenario 9)
    stops = svc.search_gtfs_stops("Guindy")
    assert len(stops) == 1 and stops[0].stop_name == "Guindy Estate"
    routes = svc.search_gtfs_routes("Chennai Central", "Guindy")
    assert len(routes) == 1
    assert routes[0].route_short_name == "21G"
    assert routes[0].is_live_data is False

    # End-to-end FastAPI endpoints using patched realtime service singleton
    with TestClient(app) as client:
        headers = _auth_headers(client)
        from app.api import transport as transport_api

        orig_getter = transport_api.get_mtc_realtime_service
        transport_api.get_mtc_realtime_service = lambda: svc
        try:
            live_res = client.get("/api/transport/live/overview", headers=headers)
            assert live_res.status_code == 200
            assert live_res.json()["feed_status"] == "UNAVAILABLE"

            gtfs_res = client.get(
                "/api/transport/gtfs/routes/search?origin=Chennai+Central&destination=Guindy",
                headers=headers,
            )
            assert gtfs_res.status_code == 200
            assert gtfs_res.json()[0]["route_short_name"] == "21G"
        finally:
            transport_api.get_mtc_realtime_service = orig_getter
