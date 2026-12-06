from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.database.session import Base, get_db
from app.main import app
from app.models.heatmap import OverchargeReport


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_heatmap.db"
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


def _register_user(client: TestClient, email: str, phone: str) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Vikram Aditya",
            "email": email,
            "phone_number": phone,
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "Anna University",
            "home_state": "Tamil Nadu",
            "preferred_language": "Tamil",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _valid_report_payload(**overrides) -> dict:
    base = {
        "location_name": "Chennai Central Auto Stand",
        "area": "Park Town",
        "latitude": 13.0827,
        "longitude": 80.2707,
        "distance_km": 6.0,
        "estimated_fare": 155.0,
        "driver_quoted_fare": 250.0,
        "description": "Quoted ₹250 instead of ₹155 meter fare at station exit.",
        "evidence_note": "Fare checker screenshot saved",
        "incident_date": date.today().isoformat(),
    }
    base.update(overrides)
    return base


def test_report_submission_storage_retrieval_filters_and_privacy(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        headers = _register_user(client, "vikram.h@student.edu.in", "9876548888")

        # Submit report -> defaults to unverified
        create_res = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(),
        )
        assert create_res.status_code == 201, create_res.text
        created = create_res.json()
        assert created["moderation_status"] == "unverified"
        assert created["is_verified"] is False
        assert created["difference_amount"] == 95.0
        assert "user_id" not in created
        assert "email" not in created

        # Duplicate spam within 24h rejected -> 409
        dup_res = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(),
        )
        assert dup_res.status_code == 409

        # Submit second report in different area & older date
        older_date = (date.today() - timedelta(days=10)).isoformat()
        second_res = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(
                location_name="Koyambedu Gate 2",
                area="Koyambedu",
                latitude=13.0694,
                longitude=80.2063,
                driver_quoted_fare=280.0,
                incident_date=older_date,
            ),
        )
        assert second_res.status_code == 201

        # Retrieve aggregated overview
        all_res = client.get("/api/heatmap/reports", headers=headers)
        assert all_res.status_code == 200
        overview = all_res.json()
        assert overview["total_reports"] == 2
        assert overview["unverified_reports"] == 2
        assert overview["reviewed_reports"] == 0
        assert len(overview["hotspots"]) == 2
        assert overview["hotspots"][0]["is_confirmed_pattern"] is False

        # Area filter
        area_res = client.get(
            "/api/heatmap/reports", params={"area": "Koyambedu"}, headers=headers
        )
        assert area_res.status_code == 200
        assert area_res.json()["total_reports"] == 1
        assert area_res.json()["reports"][0]["area"] == "Koyambedu"

        # Date filter (today only)
        date_res = client.get(
            "/api/heatmap/reports",
            params={"start_date": date.today().isoformat()},
            headers=headers,
        )
        assert date_res.status_code == 200
        assert date_res.json()["total_reports"] == 1
        assert date_res.json()["reports"][0]["area"] == "Park Town"

        # Verify persisted in SQLite
        with db_session_factory() as db:
            rows = db.scalars(select(OverchargeReport)).all()
            assert len(rows) == 2


def test_moderation_and_invalid_data_or_pii_rejected(db_session_factory) -> None:
    with TestClient(app) as client:
        headers = _register_user(client, "mod.h@student.edu.in", "9876548899")

        # Driver vehicle plate in description rejected (422)
        plate_res = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(
                description="Auto TN 01 AB 1234 asked for 300 rupees."
            ),
        )
        assert plate_res.status_code == 422

        # Phone number in description rejected (422)
        phone_res = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(
                description="Driver number 9876543210 asked extra."
            ),
        )
        assert phone_res.status_code == 422

        # Quote <= estimated fare rejected (422)
        not_overcharge = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(estimated_fare=155.0, driver_quoted_fare=150.0),
        )
        assert not_overcharge.status_code == 422

        # Create valid report then test moderation
        created = client.post(
            "/api/heatmap/reports",
            headers=headers,
            json=_valid_report_payload(),
        )
        assert created.status_code == 201
        rid = created.json()["id"]

        # Without moderator key -> 403
        no_mod = client.patch(
            f"/api/heatmap/reports/{rid}/moderation",
            json={"moderation_status": "reviewed"},
        )
        assert no_mod.status_code == 403

        # With moderator key -> reviewed
        mod_key = get_settings().moderator_api_key
        ok_mod = client.patch(
            f"/api/heatmap/reports/{rid}/moderation",
            headers={"X-Moderator-Key": mod_key},
            json={"moderation_status": "reviewed"},
        )
        assert ok_mod.status_code == 200
        assert ok_mod.json()["moderation_status"] == "reviewed"
        assert ok_mod.json()["is_verified"] is True

        # Rejecting removes report from public heatmap
        rej_mod = client.patch(
            f"/api/heatmap/reports/{rid}/moderation",
            headers={"X-Moderator-Key": mod_key},
            json={"moderation_status": "rejected"},
        )
        assert rej_mod.status_code == 200
        public_after = client.get("/api/heatmap/reports", headers=headers)
        assert public_after.json()["total_reports"] == 0
