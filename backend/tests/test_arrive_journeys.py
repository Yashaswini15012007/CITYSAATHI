from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database.session import Base, get_db
from app.main import app
from app.models.companion import ParentTrackingStatus, TripHistory
from app.models.journey import Journey


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_arrive.db"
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


def _register_and_auth_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Siddharth Rao",
            "email": "siddharth@student.edu.in",
            "phone_number": "9876540001",
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "Anna University, Guindy",
            "home_state": "Telangana",
            "preferred_language": "Telugu",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_chennai_central_to_hostel_real_routing_and_lifecycle(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        headers = _register_and_auth_headers(client)

        # 1. Place search
        places_res = client.get("/api/journeys/places?q=Chennai+Central", headers=headers)
        assert places_res.status_code == 200
        assert len(places_res.json()) >= 1
        assert "Chennai Central" in places_res.json()[0]["label"]

        # 2. Plan Chennai Central -> Guindy Hostel via real OSRM routing API
        plan_res = client.post(
            "/api/journeys/plan",
            headers=headers,
            json={
                "origin": {"label": "Chennai Central Railway Station"},
                "destination": {"label": "Anna University / Guindy Hostel Zone"},
            },
        )
        assert plan_res.status_code == 200, plan_res.text
        plan = plan_res.json()
        assert plan["distance_km"] > 5.0
        assert plan["duration_minutes"] > 5.0
        assert len(plan["polyline"]) > 5
        assert plan["route_source"] == "OSRM (OpenStreetMap)"

        modes = {alt["mode"]: alt for alt in plan["alternatives"]}
        assert "auto" in modes
        assert modes["auto"]["information_type"] == "estimated"
        assert "bus" in modes
        assert modes["bus"]["information_type"] == "partial_confirmed"
        assert modes["bus"]["duration_minutes"] is None
        assert "metro" in modes
        assert modes["metro"]["information_type"] == "station_verified"
        assert modes["metro"]["duration_minutes"] is None
        assert "train" in modes
        # >4km trip should not include impractical walking option
        assert "walking" not in modes

        # 3. Save journey -> Start -> Share -> Complete
        save_res = client.post(
            "/api/journeys",
            headers=headers,
            json={
                "origin_label": plan["origin"]["label"],
                "origin_lat": plan["origin"]["lat"],
                "origin_lng": plan["origin"]["lng"],
                "destination_label": plan["destination"]["label"],
                "destination_lat": plan["destination"]["lat"],
                "destination_lng": plan["destination"]["lng"],
                "selected_mode": "auto",
                "journey_status": "Planned",
                "distance_km": plan["distance_km"],
                "duration_minutes": plan["duration_minutes"],
                "route_source": plan["route_source"],
                "polyline": plan["polyline"],
            },
        )
        assert save_res.status_code == 201
        journey_id = save_res.json()["id"]
        assert save_res.json()["journey_status"] == "Planned"

        # Start journey
        start_res = client.patch(
            f"/api/journeys/{journey_id}/status",
            headers=headers,
            json={"journey_status": "In Progress"},
        )
        assert start_res.status_code == 200
        assert start_res.json()["journey_status"] == "In Progress"
        assert start_res.json()["started_at"] is not None

        # Share journey & check public link + ParentTrackingStatus sync
        share_res = client.post(f"/api/journeys/{journey_id}/share", headers=headers)
        assert share_res.status_code == 200
        share_token = share_res.json()["journey"]["share_token"]
        assert share_token

        public_res = client.get(f"/api/journeys/shared/{share_token}")
        assert public_res.status_code == 200
        assert public_res.json()["destination_label"] == plan["destination"]["label"]

        # Complete journey
        comp_res = client.patch(
            f"/api/journeys/{journey_id}/status",
            headers=headers,
            json={"journey_status": "Completed"},
        )
        assert comp_res.status_code == 200
        assert comp_res.json()["journey_status"] == "Completed"
        assert comp_res.json()["completed_at"] is not None

        # Previous journeys list + TripHistory sync + ParentTrackingStatus in DB
        list_res = client.get("/api/journeys", headers=headers)
        assert list_res.status_code == 200
        assert len(list_res.json()) == 1

        with db_session_factory() as db:
            j_row = db.scalar(select(Journey).where(Journey.id == journey_id))
            assert j_row is not None and j_row.is_shared is True
            t_row = db.scalar(select(TripHistory).where(TripHistory.id == j_row.trip_history_id))
            assert t_row is not None and t_row.journey_status == "Completed"
            p_row = db.scalar(select(ParentTrackingStatus))
            assert p_row is not None and p_row.is_active is True


def test_arrive_failure_modes_never_invent_routes(db_session_factory) -> None:
    with TestClient(app) as client:
        headers = _register_and_auth_headers(client)

        # Too close origin & destination
        too_close = client.post(
            "/api/journeys/plan",
            headers=headers,
            json={
                "origin": {"label": "Point A", "lat": 13.0827, "lng": 80.2707},
                "destination": {"label": "Point B", "lat": 13.0827, "lng": 80.2707},
            },
        )
        assert too_close.status_code == 422

        # Routing provider unavailable -> 503 (never fabricated!)
        with patch(
            "app.services.routing_provider.httpx.get",
            side_effect=httpx.ConnectTimeout("Timed out"),
        ):
            unavailable = client.post(
                "/api/journeys/plan",
                headers=headers,
                json={
                    "origin": {"label": "Chennai Central", "lat": 13.0827, "lng": 80.2707},
                    "destination": {"label": "Guindy", "lat": 13.0108, "lng": 80.2354},
                },
            )
            assert unavailable.status_code == 503

        # Invalid/unknown destination when geocoder returns empty
        with patch(
            "app.services.routing_provider.httpx.get",
            side_effect=httpx.ConnectError("Offline"),
        ):
            bad_dest = client.post(
                "/api/journeys/plan",
                headers=headers,
                json={
                    "origin": {"label": "Chennai Central Railway Station"},
                    "destination": {"label": "UnresolvableFakePlaceXYZ999"},
                },
            )
            assert bad_dest.status_code == 422

        # Null-island invalid coordinates rejected -> 422
        null_island = client.post(
            "/api/journeys/plan",
            headers=headers,
            json={
                "origin": {"label": "Bad Origin", "lat": 0.0, "lng": 0.0},
                "destination": {"label": "Guindy", "lat": 13.0108, "lng": 80.2354},
            },
        )
        assert null_island.status_code == 422


def test_arrive_multiple_alternatives_step_instructions_and_no_route_404(
    db_session_factory,
) -> None:
    """Verify OSRM lon,lat ordering, genuine alternate routes, foot/bike profiles, and 404 NoRoute."""
    from unittest.mock import MagicMock

    def mock_get(url: str, params=None, headers=None, timeout=None):
        resp = MagicMock()
        resp.status_code = 200
        if "router.project-osrm.org" in url:
            assert "80.2707,13.0827;80.2609,13.0732" in url
            assert params.get("alternatives") == "true"
            assert params.get("steps") == "true"
            resp.json.return_value = {
                "code": "Ok",
                "routes": [
                    {
                        "distance": 2100.0,
                        "duration": 420.0,
                        "geometry": {
                            "coordinates": [[80.2707, 13.0827], [80.265, 13.078], [80.2609, 13.0732]]
                        },
                        "legs": [
                            {
                                "steps": [
                                    {
                                        "distance": 1100.0,
                                        "duration": 210.0,
                                        "name": "EVR Periyar Salai",
                                        "maneuver": {"type": "depart", "modifier": "straight"},
                                    },
                                    {
                                        "distance": 0.0,
                                        "duration": 0.0,
                                        "name": "",
                                        "maneuver": {"type": "arrive"},
                                    },
                                ]
                            }
                        ],
                    },
                    {
                        "distance": 1850.0,
                        "duration": 490.0,
                        "geometry": {
                            "coordinates": [[80.2707, 13.0827], [80.268, 13.074], [80.2609, 13.0732]]
                        },
                        "legs": [],
                    },
                ],
            }
            return resp
        if "routed-foot" in url:
            resp.json.return_value = {
                "code": "Ok",
                "routes": [
                    {
                        "distance": 1750.0,
                        "duration": 1350.0,
                        "geometry": {
                            "coordinates": [[80.2707, 13.0827], [80.266, 13.077], [80.2609, 13.0732]]
                        },
                        "legs": [],
                    }
                ],
            }
            return resp
        if "routed-bike" in url:
            resp.json.return_value = {
                "code": "Ok",
                "routes": [
                    {
                        "distance": 1900.0,
                        "duration": 520.0,
                        "geometry": {
                            "coordinates": [[80.2707, 13.0827], [80.264, 13.079], [80.2609, 13.0732]]
                        },
                        "legs": [],
                    }
                ],
            }
            return resp
        resp.json.return_value = []
        return resp

    with TestClient(app) as client:
        headers = _register_and_auth_headers(client)
        with patch("app.services.routing_provider.httpx.get", side_effect=mock_get):
            res = client.post(
                "/api/journeys/plan",
                headers=headers,
                json={
                    "origin": {"label": "Chennai Central Railway Station"},
                    "destination": {"label": "Chennai Egmore Railway Station"},
                },
            )
            assert res.status_code == 200, res.text
            body = res.json()
            assert len(body["polyline"]) == 3
            # Converted [lat, lng] cleanly
            assert body["polyline"][0] == [13.0827, 80.2707]

            auto_opts = [a for a in body["alternatives"] if a["mode"] == "auto"]
            assert len(auto_opts) == 2
            assert auto_opts[0]["distance_km"] == 2.1
            assert auto_opts[1]["distance_km"] == 1.85
            assert "Shortest Road Route" in auto_opts[1]["badge_label"]
            assert auto_opts[0]["steps"][0]["instruction"] == "Start on EVR Periyar Salai"

            modes = {a["mode"]: a for a in body["alternatives"]}
            assert "walking" in modes
            assert modes["walking"]["distance_km"] == 1.75
            assert modes["walking"]["polyline"] != auto_opts[0]["polyline"]
            assert "cycling" in modes
            assert modes["cycling"]["distance_km"] == 1.9

        # OSRM NoRoute -> 404 cleanly
        no_route_resp = MagicMock()
        no_route_resp.status_code = 200
        no_route_resp.json.return_value = {"code": "NoRoute", "routes": []}
        with patch("app.services.routing_provider.httpx.get", return_value=no_route_resp):
            nr = client.post(
                "/api/journeys/plan",
                headers=headers,
                json={
                    "origin": {"label": "Origin", "lat": 13.0827, "lng": 80.2707},
                    "destination": {"label": "Ocean", "lat": 13.0827, "lng": 80.45},
                },
            )
            assert nr.status_code == 404
