from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database.session import Base, get_db
from app.main import app
from app.models.companion import ParentTrackingStatus
from app.models.journey import Journey
from app.models.tracking import ParentShareSession
from app.tracking.rate_limiter import public_tracking_rate_limiter


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_tracking.db"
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
    public_tracking_rate_limiter.reset()
    try:
        yield TestingSessionLocal
    finally:
        app.dependency_overrides.clear()
        public_tracking_rate_limiter.reset()
        test_engine.dispose()


def _auth_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Sneha Gupta",
            "email": "sneha.track@student.edu.in",
            "phone_number": "9876546666",
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "IIT Madras",
            "home_state": "Madhya Pradesh",
            "preferred_language": "Hindi",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_opt_in_link_creation_public_view_location_updates_and_stop_sharing(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        headers = _auth_headers(client)

        # Opt-in must be explicit
        no_opt = client.post(
            "/api/tracking/share/start",
            headers=headers,
            json={
                "student_display_name": "Sneha",
                "starting_point": "Chennai Central",
                "destination": "IIT Madras Hostel",
                "opt_in_confirmed": False,
            },
        )
        assert no_opt.status_code == 422

        # Start sharing
        start = client.post(
            "/api/tracking/share/start",
            headers=headers,
            json={
                "student_display_name": "Sneha G.",
                "starting_point": "Chennai Central",
                "destination": "IIT Madras Hostel",
                "origin_lat": 13.0827,
                "origin_lng": 80.2707,
                "dest_lat": 12.9915,
                "dest_lng": 80.2336,
                "expires_in_minutes": 120,
                "opt_in_confirmed": True,
            },
        )
        assert start.status_code == 200, start.text
        session_data = start.json()
        token = session_data["share_token"]
        assert token and len(token) >= 32
        assert session_data["share_path"] == f"/track/{token}"

        # Location update
        loc_upd = client.post(
            "/api/tracking/share/location",
            headers=headers,
            json={
                "latitude": 13.0418,
                "longitude": 80.2341,
                "location_label": "Near T. Nagar",
            },
        )
        assert loc_upd.status_code == 200
        assert loc_upd.json()["latest_lat"] == 13.0418

        # Public unauthenticated view (no email/phone/user_id exposed)
        pub = client.get(f"/api/tracking/public/{token}")
        assert pub.status_code == 200
        pub_json = pub.json()
        assert pub_json["student_display_name"] == "Sneha G."
        assert pub_json["latest_lat"] == 13.0418
        assert pub_json["latest_location_label"] == "Near T. Nagar"
        assert "email" not in pub_json
        assert "phone_number" not in pub_json
        assert "user_id" not in pub_json

        # Invalid token -> 404
        assert client.get("/api/tracking/public/invalid-random-token").status_code == 404

        # Stop sharing -> revokes token & clears retained location
        stopped = client.post("/api/tracking/share/stop", headers=headers)
        assert stopped.status_code == 200
        assert stopped.json()["is_active"] is False
        assert stopped.json()["share_token"] is None
        assert stopped.json()["latest_lat"] is None

        # Revoked link fails & further location updates blocked
        assert client.get(f"/api/tracking/public/{token}").status_code == 404
        assert (
            client.post(
                "/api/tracking/share/location",
                headers=headers,
                json={"latitude": 13.01, "longitude": 80.23},
            ).status_code
            == 409
        )


def test_trip_completion_stops_updates_and_syncs_journey(db_session_factory) -> None:
    with TestClient(app) as client:
        headers = _auth_headers(client)

        journey_res = client.post(
            "/api/journeys",
            headers=headers,
            json={
                "origin_label": "Chennai Central",
                "origin_lat": 13.0827,
                "origin_lng": 80.2707,
                "destination_label": "Guindy Hostel",
                "destination_lat": 13.0108,
                "destination_lng": 80.2354,
                "selected_mode": "Auto",
                "journey_status": "In Progress",
            },
        )
        assert journey_res.status_code == 201
        jid = journey_res.json()["id"]

        share = client.post(
            "/api/tracking/share/start",
            headers=headers,
            json={
                "journey_id": jid,
                "student_display_name": "Sneha",
                "starting_point": "Chennai Central",
                "destination": "Guindy Hostel",
                "opt_in_confirmed": True,
            },
        )
        assert share.status_code == 200
        token = share.json()["share_token"]

        completed = client.post("/api/tracking/share/complete", headers=headers)
        assert completed.status_code == 200
        assert completed.json()["journey_status"] == "Completed"
        assert completed.json()["is_active"] is False
        assert completed.json()["latest_lat"] is None

        # No location updates allowed after completion
        after_upd = client.post(
            "/api/tracking/share/location",
            headers=headers,
            json={"latitude": 13.0, "longitude": 80.2},
        )
        assert after_upd.status_code == 409

        # Token is invalidated
        assert client.get(f"/api/tracking/public/{token}").status_code == 404

        with db_session_factory() as db:
            j_row = db.scalar(select(Journey).where(Journey.id == jid))
            assert j_row is not None and j_row.journey_status == "Completed"
            p_status = db.scalar(select(ParentTrackingStatus))
            assert p_status is not None and p_status.is_active is False


def test_expired_link_and_rate_limiting(db_session_factory) -> None:
    with TestClient(app) as client:
        headers = _auth_headers(client)

        start = client.post(
            "/api/tracking/share/start",
            headers=headers,
            json={
                "student_display_name": "Sneha",
                "starting_point": "Egmore",
                "destination": "Adyar",
                "opt_in_confirmed": True,
            },
        )
        token = start.json()["share_token"]
        sid = start.json()["id"]

        # Test rate limiting on valid token (limit is 30/min)
        for _ in range(30):
            assert client.get(f"/api/tracking/public/{token}").status_code == 200
        assert client.get(f"/api/tracking/public/{token}").status_code == 429

        # Reset limiter and force expiration in DB
        public_tracking_rate_limiter.reset()
        with db_session_factory() as db:
            row = db.get(ParentShareSession, sid)
            assert row is not None
            row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            db.add(row)
            db.commit()

        expired_res = client.get(f"/api/tracking/public/{token}")
        assert expired_res.status_code == 410

        with db_session_factory() as db:
            row = db.get(ParentShareSession, sid)
            assert row is not None and row.is_active is False and row.latest_lat is None
