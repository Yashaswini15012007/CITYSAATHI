from fastapi.testclient import TestClient

from app.main import app


def test_health_endpoint() -> None:
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["application_name"] == "CitySaathi"
    assert payload["status"] == "healthy"
    assert payload["api_version"] == "0.1.0"
    assert payload["database_status"] == "connected"
