from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database.session import Base, get_db
from app.main import app
from app.models.companion import TripHistory
from app.tracking.rate_limiter import (
    auth_rate_limiter,
    moderation_rate_limiter,
    public_tracking_rate_limiter,
)


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_part11.db"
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
    auth_rate_limiter.reset()
    moderation_rate_limiter.reset()
    public_tracking_rate_limiter.reset()
    try:
        yield TestingSessionLocal
    finally:
        app.dependency_overrides.clear()
        auth_rate_limiter.reset()
        moderation_rate_limiter.reset()
        public_tracking_rate_limiter.reset()
        test_engine.dispose()


def _register_user(client: TestClient, suffix: str = "1") -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": f"Integration Student {suffix}",
            "email": f"int.{suffix}@student.edu.in",
            "phone_number": f"987654100{suffix}",
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "Anna University",
            "home_state": "Odisha",
            "preferred_language": "Hindi",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_security_headers_invalid_heatmap_filter_and_malformed_osrm_guard(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        headers = _register_user(client, "1")

        # 1. Security headers present on responses
        health_res = client.get("/api/health")
        assert health_res.status_code == 200
        assert health_res.headers.get("x-content-type-options") == "nosniff"
        assert health_res.headers.get("x-frame-options") == "DENY"
        assert health_res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"

        # 2. Invalid heatmap status query returns 422 instead of silent ignore
        bad_status = client.get("/api/heatmap/reports?status=rejected", headers=headers)
        assert bad_status.status_code == 422

        # 3. Malformed OSRM payload raises structured 503 instead of uncaught 500
        bad_osrm_resp = MagicMock()
        bad_osrm_resp.status_code = 200
        bad_osrm_resp.json.return_value = {
            "code": "Ok",
            "routes": [{"geometry": {"coordinates": [["bad"]]}, "distance": None}],
        }
        with patch("app.services.routing_provider.httpx.get", return_value=bad_osrm_resp):
            plan_res = client.post(
                "/api/journeys/plan",
                headers=headers,
                json={
                    "origin": {"label": "Chennai Central", "lat": 13.0827, "lng": 80.2707},
                    "destination": {"label": "Guindy", "lat": 13.0108, "lng": 80.2354},
                },
            )
            assert plan_res.status_code == 503


def test_standalone_parent_tracking_syncs_trip_history_and_completed_share_revokes(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        headers = _register_user(client, "2")

        # Standalone Parent Buddy session completes -> creates Completed TripHistory row
        start_res = client.post(
            "/api/tracking/share/start",
            headers=headers,
            json={
                "journey_id": None,
                "student_display_name": "IntStudent",
                "starting_point": "Chennai Airport",
                "destination": "Guindy Hostel",
                "opt_in_confirmed": True,
            },
        )
        assert start_res.status_code == 200

        complete_res = client.post("/api/tracking/share/complete", headers=headers)
        assert complete_res.status_code == 200

        with db_session_factory() as db:
            trips = list(db.scalars(select(TripHistory)).all())
            assert len(trips) == 1
            assert trips[0].starting_point == "Chennai Airport"
            assert trips[0].journey_status == "Completed"
            assert trips[0].transport_mode == "Tracked Arrival"

        # ARRIVE share token becomes 410 Gone after completion and cannot regress to Planned
        j_res = client.post(
            "/api/journeys",
            headers=headers,
            json={
                "origin_label": "Central",
                "origin_lat": 13.0827,
                "origin_lng": 80.2707,
                "destination_label": "Hostel",
                "destination_lat": 13.0108,
                "destination_lng": 80.2354,
                "selected_mode": "auto",
                "journey_status": "In Progress",
            },
        )
        assert j_res.status_code == 201
        jid = j_res.json()["id"]

        share_res = client.post(f"/api/journeys/{jid}/share", headers=headers)
        token = share_res.json()["journey"]["share_token"]
        assert client.get(f"/api/journeys/shared/{token}").status_code == 200

        done_res = client.patch(
            f"/api/journeys/{jid}/status",
            headers=headers,
            json={"journey_status": "Completed"},
        )
        assert done_res.status_code == 200
        assert client.get(f"/api/journeys/shared/{token}").status_code == 410

        regress_res = client.patch(
            f"/api/journeys/{jid}/status",
            headers=headers,
            json={"journey_status": "Planned"},
        )
        assert regress_res.status_code == 409
