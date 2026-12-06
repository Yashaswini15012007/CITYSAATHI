from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.core.security import AUTH_COOKIE_NAME, generate_reset_token, hash_reset_token
from app.database.session import Base, get_db
from app.main import app
from app.models.user import PasswordResetToken, StudentProfile, User
from datetime import datetime, timedelta, timezone


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    db_file = tmp_path / "test_citysaathi.db"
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


def _valid_registration_payload() -> dict[str, str]:
    return {
        "full_name": "Aarav Sharma",
        "email": "aarav.sharma@student.edu.in",
        "phone_number": "9876543210",
        "password": "Password123",
        "confirm_password": "Password123",
        "college": "Anna University, Guindy",
        "home_state": "Bihar",
        "preferred_language": "Hindi",
    }


def test_registration_persists_user_and_profile_without_plaintext_password(
    db_session_factory,
) -> None:
    payload = _valid_registration_payload()
    with TestClient(app) as client:
        response = client.post("/api/auth/register", json=payload)

    assert response.status_code == 201
    data = response.json()
    assert data["token_type"] == "bearer"
    assert data["access_token"]
    assert data["user"]["email"] == "aarav.sharma@student.edu.in"
    assert data["user"]["phone_number"] == "+919876543210"
    assert data["profile"]["full_name"] == "Aarav Sharma"
    assert data["profile"]["college"] == "Anna University, Guindy"
    assert AUTH_COOKIE_NAME in response.cookies

    with db_session_factory() as db:
        user = db.scalar(select(User).where(User.email == "aarav.sharma@student.edu.in"))
        assert user is not None
        assert user.password_hash != payload["password"]
        assert user.password_hash.startswith("$2")
        profile = db.scalar(select(StudentProfile).where(StudentProfile.user_id == user.id))
        assert profile is not None
        assert profile.home_state == "Bihar"
        assert profile.preferred_language == "Hindi"


def test_duplicate_email_and_phone_rejected(db_session_factory) -> None:
    payload = _valid_registration_payload()
    with TestClient(app) as client:
        first = client.post("/api/auth/register", json=payload)
        assert first.status_code == 201

        dup_email = {**payload, "phone_number": "9876543211"}
        res_email = client.post("/api/auth/register", json=dup_email)
        assert res_email.status_code == 409
        assert "email" in res_email.json()["detail"].lower()

        dup_phone = {**payload, "email": "other@student.edu.in"}
        res_phone = client.post("/api/auth/register", json=dup_phone)
        assert res_phone.status_code == 409
        assert "phone" in res_phone.json()["detail"].lower()


def test_invalid_phone_and_mismatched_password_rejected(db_session_factory) -> None:
    with TestClient(app) as client:
        bad_phone = {**_valid_registration_payload(), "phone_number": "12345"}
        res_phone = client.post("/api/auth/register", json=bad_phone)
        assert res_phone.status_code == 422

        bad_confirm = {**_valid_registration_payload(), "confirm_password": "Different123"}
        res_confirm = client.post("/api/auth/register", json=bad_confirm)
        assert res_confirm.status_code == 422


def test_login_with_email_and_phone_and_invalid_credentials(db_session_factory) -> None:
    with TestClient(app) as client:
        reg = client.post("/api/auth/register", json=_valid_registration_payload())
        assert reg.status_code == 201

        # Incorrect password
        wrong_pw = client.post(
            "/api/auth/login",
            json={"identifier": "aarav.sharma@student.edu.in", "password": "WrongPassword1"},
        )
        assert wrong_pw.status_code == 401

        # Unknown account
        unknown = client.post(
            "/api/auth/login",
            json={"identifier": "nobody@student.edu.in", "password": "Password123"},
        )
        assert unknown.status_code == 401

        # Login with email
        email_login = client.post(
            "/api/auth/login",
            json={"identifier": "AARAV.SHARMA@student.edu.in", "password": "Password123"},
        )
        assert email_login.status_code == 200
        assert email_login.json()["user"]["email"] == "aarav.sharma@student.edu.in"

        # Login with phone number (10-digit, leading-zero, and +91 formatted)
        for phone_variant in ("9876543210", "09876543210", "+91 98765-43210"):
            phone_login = client.post(
                "/api/auth/login",
                json={"identifier": phone_variant, "password": "Password123"},
            )
            assert phone_login.status_code == 200
            assert phone_login.json()["access_token"]


def test_protected_routes_profile_update_and_logout(db_session_factory) -> None:
    with TestClient(app) as client:
        # Unauthenticated requests rejected
        assert client.get("/api/auth/me").status_code == 401
        assert client.get("/api/students/profile").status_code == 401

        reg = client.post("/api/auth/register", json=_valid_registration_payload())
        assert reg.status_code == 201
        token = reg.json()["access_token"]

        # Cookie-based authenticated /me
        me_resp = client.get("/api/auth/me")
        assert me_resp.status_code == 200
        assert me_resp.json()["profile"]["full_name"] == "Aarav Sharma"

        # Bearer-based profile read
        profile_resp = client.get(
            "/api/students/profile",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert profile_resp.status_code == 200
        assert profile_resp.json()["profile"]["college"] == "Anna University, Guindy"

        # Profile update persisted in SQLite
        update_resp = client.put(
            "/api/students/profile",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "full_name": "Aarav K. Sharma",
                "phone_number": "9876543299",
                "college": "IIT Madras",
                "home_state": "Jharkhand",
                "preferred_language": "English",
                "target_city": "Chennai",
            },
        )
        assert update_resp.status_code == 200
        updated = update_resp.json()
        assert updated["user"]["phone_number"] == "+919876543299"
        assert updated["profile"]["full_name"] == "Aarav K. Sharma"
        assert updated["profile"]["college"] == "IIT Madras"

        # Verify persisted in DB directly
        with db_session_factory() as db:
            persisted_user = db.scalar(
                select(User).where(User.email == "aarav.sharma@student.edu.in")
            )
            assert persisted_user is not None
            assert persisted_user.phone_number == "+919876543299"
            assert persisted_user.profile.college == "IIT Madras"

        # Logout clears cookie session
        logout_resp = client.post("/api/auth/logout")
        assert logout_resp.status_code == 200
        assert client.get("/api/auth/me").status_code == 401


def test_forgot_and_reset_password_flow(db_session_factory) -> None:
    with TestClient(app) as client:
        reg = client.post("/api/auth/register", json=_valid_registration_payload())
        assert reg.status_code == 201
        user_id = reg.json()["user"]["id"]

        forgot_resp = client.post(
            "/api/auth/forgot-password",
            json={"identifier": "aarav.sharma@student.edu.in"},
        )
        assert forgot_resp.status_code == 200

        with db_session_factory() as db:
            tokens = db.scalars(
                select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
            ).all()
            assert len(tokens) == 1

            raw_token = generate_reset_token()
            db.add(
                PasswordResetToken(
                    user_id=user_id,
                    token_hash=hash_reset_token(raw_token),
                    expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
                    used=False,
                )
            )
            db.commit()

        reset_resp = client.post(
            "/api/auth/reset-password",
            json={
                "token": raw_token,
                "new_password": "NewPassword456",
                "confirm_password": "NewPassword456",
            },
        )
        assert reset_resp.status_code == 200

        # Old password fails, new password succeeds
        old_login = client.post(
            "/api/auth/login",
            json={"identifier": "aarav.sharma@student.edu.in", "password": "Password123"},
        )
        assert old_login.status_code == 401

        new_login = client.post(
            "/api/auth/login",
            json={"identifier": "aarav.sharma@student.edu.in", "password": "NewPassword456"},
        )
        assert new_login.status_code == 200
