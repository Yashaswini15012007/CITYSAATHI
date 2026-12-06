from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database.session import Base, get_db
from app.main import app
from app.models.transport import BusStop, SavedBusRoute, TransportRoute


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_ride.db"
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
            "full_name": "Divya Krishnan",
            "email": "divya@student.edu.in",
            "phone_number": "9876541111",
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "Anna University",
            "home_state": "Andhra Pradesh",
            "preferred_language": "Telugu",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_stop_search_direct_routes_and_metadata(db_session_factory) -> None:
    with TestClient(app) as client:
        headers = _auth_headers(client)

        # Stop search
        stops = client.get("/api/transport/stops?q=Anna+University", headers=headers)
        assert stops.status_code == 200
        assert any("Anna University" in s["name"] for s in stops.json())

        # Direct route search: Chennai Central -> Anna University / CEG
        search = client.get(
            "/api/transport/routes/search",
            params={
                "origin": "Chennai Central",
                "destination": "Anna University / CEG",
            },
            headers=headers,
        )
        assert search.status_code == 200
        body = search.json()
        assert body["is_live_data"] is False
        assert "Demonstration" in body["data_source"]
        assert body["last_updated"] == "2026-11-01"

        bus_numbers = {r["bus_number"] for r in body["direct_routes"]}
        assert {"A1", "23C", "5C"}.issubset(bus_numbers)

        first_route = body["direct_routes"][0]
        assert len(first_route["intermediate_stops"]) >= 2
        assert len(first_route["polyline"]) >= 4

        # Route details endpoint
        details = client.get(
            f"/api/transport/routes/{first_route['route_id']}",
            headers=headers,
        )
        assert details.status_code == 200
        assert details.json()["is_live_data"] is False
        assert len(details.json()["stops"]) >= 5

        # Verify database seeded
        with db_session_factory() as db:
            assert len(db.scalars(select(BusStop)).all()) >= 20
            assert len(db.scalars(select(TransportRoute)).all()) >= 8


def test_alternative_transfer_routes_and_saved_routes_crud(
    db_session_factory,
) -> None:
    with TestClient(app) as client:
        headers = _auth_headers(client)

        # Koyambedu CMBT -> Tambaram requires 1-transfer (M70/570 to Guindy + 21G/18A to Tambaram)
        search = client.get(
            "/api/transport/routes/search",
            params={"origin": "Koyambedu CMBT", "destination": "Tambaram"},
            headers=headers,
        )
        assert search.status_code == 200
        body = search.json()
        assert body["direct_routes"] == []
        assert len(body["alternative_routes"]) >= 1
        alt = body["alternative_routes"][0]
        assert alt["transfer_stop"]["name"] == "Guindy"

        # Save route -> list -> delete
        route_id = alt["first_leg"]["route_id"]
        save_res = client.post(
            "/api/transport/saved-routes",
            headers=headers,
            json={
                "route_id": route_id,
                "boarding_stop_name": "Koyambedu CMBT",
                "destination_stop_name": "Guindy",
            },
        )
        assert save_res.status_code == 201
        assert save_res.json()["bus_number"] == alt["first_leg"]["bus_number"]

        saved_list = client.get("/api/transport/saved-routes", headers=headers)
        assert saved_list.status_code == 200
        assert len(saved_list.json()) == 1

        with db_session_factory() as db:
            assert len(db.scalars(select(SavedBusRoute)).all()) == 1

        del_res = client.delete(
            f"/api/transport/saved-routes/{route_id}", headers=headers
        )
        assert del_res.status_code == 200
        assert client.get("/api/transport/saved-routes", headers=headers).json() == []


def test_invalid_stops_and_empty_results(db_session_factory) -> None:
    with TestClient(app) as client:
        headers = _auth_headers(client)

        unknown = client.get(
            "/api/transport/routes/search",
            params={"origin": "NonExistentStop999", "destination": "Guindy"},
            headers=headers,
        )
        assert unknown.status_code == 422

        same = client.get(
            "/api/transport/routes/search",
            params={"origin": "Guindy", "destination": "Guindy"},
            headers=headers,
        )
        assert same.status_code == 422

        # Reverse direction with no matching direct or forward 1-transfer route
        empty = client.get(
            "/api/transport/routes/search",
            params={"origin": "Kilambakkam KCBT", "destination": "Chennai Central"},
            headers=headers,
        )
        assert empty.status_code == 200
        assert empty.json()["direct_routes"] == []
        assert empty.json()["alternative_routes"] == []

        not_found = client.get("/api/transport/routes/99999", headers=headers)
        assert not_found.status_code == 404
