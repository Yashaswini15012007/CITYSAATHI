from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database.session import Base, get_db
from app.main import app
from app.models.companion import FirstWeekProgress, SavedLocation, TripHistory


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_companion.db"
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


def _register_student(
    client: TestClient, email: str, phone: str, full_name: str, college: str
) -> str:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "phone_number": phone,
            "password": "Password123",
            "confirm_password": "Password123",
            "college": college,
            "home_state": "Odisha",
            "preferred_language": "Odia",
        },
    )
    assert res.status_code == 201
    return res.json()["access_token"]


def test_saved_locations_crud_and_user_isolation(db_session_factory) -> None:
    with TestClient(app) as client:
        token_a = _register_student(
            client, "a@student.edu.in", "9876543210", "Ananya Das", "Anna University"
        )
        headers_a = {"Authorization": f"Bearer {token_a}"}

        # Create
        created = client.post(
            "/api/locations",
            headers=headers_a,
            json={
                "name": "Guindy Campus Main Gate",
                "category": "College",
                "address": "Sardar Patel Road, Guindy, Chennai",
                "latitude": 13.0108,
                "longitude": 80.2354,
                "notes": "Main engineering gate",
            },
        )
        assert created.status_code == 201
        loc_id = created.json()["id"]
        assert created.json()["category"] == "College"

        # Invalid category rejected
        bad_cat = client.post(
            "/api/locations",
            headers=headers_a,
            json={
                "name": "Random",
                "category": "InvalidCategory",
                "address": "Chennai",
            },
        )
        assert bad_cat.status_code == 422

        # List with category and search filter
        listed = client.get(
            "/api/locations?category=College&search=Guindy", headers=headers_a
        )
        assert listed.status_code == 200
        assert len(listed.json()) == 1

        # Update
        updated = client.put(
            f"/api/locations/{loc_id}",
            headers=headers_a,
            json={
                "name": "CEG Hostel Block",
                "category": "Hostel",
                "address": "Guindy, Chennai 600025",
                "latitude": 13.012,
                "longitude": 80.236,
                "notes": "First-year block",
            },
        )
        assert updated.status_code == 200
        assert updated.json()["name"] == "CEG Hostel Block"
        assert updated.json()["category"] == "Hostel"

        # Cross-user isolation
        token_b = _register_student(
            client, "b@student.edu.in", "9876543211", "Rohan Verma", "IIT Madras"
        )
        headers_b = {"Authorization": f"Bearer {token_b}"}
        forbidden_del = client.delete(f"/api/locations/{loc_id}", headers=headers_b)
        assert forbidden_del.status_code == 404

        # Verify persisted in SQLite
        with db_session_factory() as db:
            row = db.scalar(select(SavedLocation).where(SavedLocation.id == loc_id))
            assert row is not None
            assert row.name == "CEG Hostel Block"

        # Delete
        deleted = client.delete(f"/api/locations/{loc_id}", headers=headers_a)
        assert deleted.status_code == 200
        assert client.get("/api/locations", headers=headers_a).json() == []


def test_first_week_progress_trips_and_dashboard_aggregation(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        token = _register_student(
            client, "meera@student.edu.in", "9876543222", "Meera Iyer", "SRM Institute"
        )
        headers = {"Authorization": f"Bearer {token}"}

        # Initial first-week progress
        fw_init = client.get("/api/first-week", headers=headers)
        assert fw_init.status_code == 200
        assert fw_init.json()["total_tasks"] == 11
        assert fw_init.json()["completed_tasks"] == 0

        # Complete Day 0 and Day 2-3 tasks
        t1 = client.put(
            "/api/first-week/station_to_hostel",
            headers=headers,
            json={"completed": True},
        )
        assert t1.status_code == 200
        assert t1.json()["completed_tasks"] == 1

        t2 = client.put(
            "/api/first-week/discover_mess",
            headers=headers,
            json={"completed": True},
        )
        assert t2.status_code == 200
        assert t2.json()["completed_tasks"] == 2

        # Save a location and create a trip
        client.post(
            "/api/locations",
            headers=headers,
            json={
                "name": "Chennai Central",
                "category": "Railway station",
                "address": "Park Town, Chennai",
                "latitude": 13.0827,
                "longitude": 80.2707,
            },
        )
        trip_res = client.post(
            "/api/trips",
            headers=headers,
            json={
                "starting_point": "Chennai Central",
                "destination": "SRM Hostel, Kattankulathur",
                "transport_mode": "Suburban Rail",
                "journey_status": "Planned",
            },
        )
        assert trip_res.status_code == 201
        trip_id = trip_res.json()["id"]

        # Update trip status
        patch_res = client.patch(
            f"/api/trips/{trip_id}",
            headers=headers,
            json={"journey_status": "Completed"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["journey_status"] == "Completed"

        # Dashboard returns live DB aggregation
        dash = client.get("/api/dashboard", headers=headers)
        assert dash.status_code == 200
        body = dash.json()
        assert body["student"]["full_name"] == "Meera Iyer"
        assert body["student"]["college"] == "SRM Institute"
        assert body["saved_locations_count"] == 1
        assert len(body["recent_journeys"]) == 1
        assert body["recent_journeys"][0]["journey_status"] == "Completed"
        assert body["first_week"]["completed_tasks"] == 2
        assert body["parent_sharing"]["is_active"] is False
        assert body["travel_stats"]["total_trips"] == 1
        assert body["travel_stats"]["completed_trips"] == 1
        assert body["travel_stats"]["active_journeys"] == 0
        assert body["travel_stats"]["total_distance_km"] == 0.0

        with db_session_factory() as db:
            assert len(db.scalars(select(TripHistory)).all()) == 1
            assert len(db.scalars(select(FirstWeekProgress)).all()) == 2
