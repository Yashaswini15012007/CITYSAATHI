from datetime import datetime, timezone
import json
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.ai.gemini_client import clear_gemini_health_cache
from app.ai.tts_service import clear_tts_cache
from app.core.config import get_settings
from app.database.session import Base, get_db
from app.main import app
from app.models.talk import TalkDailyUsage, TalkMessage
from app.repositories.talk_repository import resolve_usage_date_str


@pytest.fixture()
def db_session_factory(tmp_path: Path):
    clear_gemini_health_cache()
    db_file = tmp_path / "test_talk.db"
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
        clear_gemini_health_cache()
        test_engine.dispose()


def _auth_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Rhea Nair",
            "email": "rhea.talk@student.edu.in",
            "phone_number": "9876545555",
            "password": "Password123",
            "confirm_password": "Password123",
            "college": "Anna University",
            "home_state": "Kerala",
            "preferred_language": "English",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _mock_gemini_model_ok(model: str = "gemini-2.5-flash"):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "name": f"models/{model}",
        "supportedGenerationMethods": ["generateContent"],
    }
    return mock_resp


def _mock_gemini_http_response(translated_text: str, phonetic_text: str | None = None):
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {
                            "text": json.dumps(
                                {
                                    "translated_text": translated_text,
                                    "phonetic_text": phonetic_text,
                                }
                            )
                        }
                    ]
                }
            }
        ]
    }
    return mock_resp


@pytest.mark.parametrize(
    ("direction", "source_lang", "target_lang", "input_text", "mocked_output"),
    [
        (
            "student_to_driver",
            "English",
            "Tamil",
            "Please take me to Saveetha University. How much will it cost?",
            "அண்ணா, தயவுசெய்து என்னை Saveetha University-க்கு அழைத்துச் செல்லுங்கள். கட்டணம் எவ்வளவு ஆகும்?",
        ),
        (
            "student_to_driver",
            "Telugu",
            "Tamil",
            "దయచేసి నన్ను అన్నా యూనివర్సిటీ వద్ద ఆపండి",
            "தயவுசெய்து என்னை அண்ணா பல்கலைக்கழகத்தில் நிறுத்துங்கள்",
        ),
        (
            "student_to_driver",
            "Hindi",
            "Tamil",
            "कृपया मुझे अन्ना यूनिवर्सिटी गेट पर छोड़ दीजिए",
            "தயவுசெய்து என்னை அண்ணா பல்கலைக்கழக கேட்டில் இறக்கி விடுங்கள்",
        ),
        (
            "driver_to_student",
            "Tamil",
            "English",
            "250 ரூபாய் ஆகும்",
            "It will cost 250 rupees",
        ),
        (
            "driver_to_student",
            "Tamil",
            "Telugu",
            "250 ரூபாய் ஆகும்",
            "250 రూపాయలు అవుతుంది",
        ),
        (
            "driver_to_student",
            "Tamil",
            "Hindi",
            "250 ரூபாய் ஆகும்",
            "250 रुपये लगेंगे",
        ),
    ],
)
def test_all_six_language_pairs_with_gemini_and_number_preservation(
    db_session_factory,
    monkeypatch,
    direction: str,
    source_lang: str,
    target_lang: str,
    input_text: str,
    mocked_output: str,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-fake-key-for-unit-mock")
    get_settings.cache_clear()

    try:
        with TestClient(app) as client:
            headers = _auth_headers(client)

            with (
                patch(
                    "app.ai.gemini_client.httpx.get",
                    return_value=_mock_gemini_model_ok(),
                ),
                patch(
                    "app.ai.gemini_client.httpx.post",
                    return_value=_mock_gemini_http_response(mocked_output, "phonetic"),
                ),
            ):
                status_res = client.get("/api/talk/status", headers=headers)
                assert status_res.status_code == 200
                assert status_res.json()["ai_status"] == "connected"
                assert status_res.json()["status_label"] == "AI Connected"
                assert status_res.json()["model_verified"] is True

                res = client.post(
                    "/api/talk/translate",
                    headers=headers,
                    json={
                        "direction": direction,
                        "source_language": source_lang,
                        "target_language": target_lang,
                        "text": input_text,
                    },
                )

            assert res.status_code == 200, res.text
            body = res.json()
            assert body["ai_configured"] is True
            assert body["ai_status"] == "connected"
            assert body["ai_usage_recorded"] is True
            assert body["used_today"] == 1
            assert body["message"]["translation_mode"] == "gemini_live"
            assert body["message"]["source_language"] == source_lang
            assert body["message"]["target_language"] == target_lang
            if "250" in input_text:
                assert "250" in body["message"]["translated_text"]
                assert 250.0 in body["detected_fare_amounts"]
            if "Saveetha University" in input_text:
                assert "Saveetha University" in body["message"]["translated_text"]
    finally:
        get_settings.cache_clear()


def test_number_preservation_fallback_edit_and_usage_isolation(
    db_session_factory, monkeypatch
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()

    try:
        with TestClient(app) as client:
            headers = _auth_headers(client)

            status_res = client.get("/api/talk/status", headers=headers)
            assert status_res.status_code == 200
            status_body = status_res.json()
            assert status_body["ai_configured"] is False
            assert status_body["ai_status"] == "manual_mode"
            assert status_body["status_label"] == "Manual Translation Mode"
            assert status_body["used_today"] == 0

            # Unconfigured Gemini uses manual/phrasebook fallback + extracts ₹250 + calls Part 7 fare engine
            res = client.post(
                "/api/talk/translate",
                headers=headers,
                json={
                    "direction": "driver_to_student",
                    "source_language": "Tamil",
                    "target_language": "English",
                    "text": "₹250 ஆகும்",
                    "distance_km": 6.0,
                    "journey_date": "2026-11-27",
                    "journey_time": "14:00",
                },
            )
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["ai_configured"] is False
            assert body["ai_usage_recorded"] is False
            assert body["used_today"] == 0  # Fallback NEVER increments AI usage count
            assert body["message"]["translation_mode"] == "demo_fallback"
            assert "250" in body["message"]["translated_text"]
            assert body["detected_fare_amounts"] == [250.0]
            assert body["fare_check"] is not None
            assert body["fare_check"]["estimated_fare"] == 155.0
            assert body["fare_check"]["comparison"]["excess_amount"] == 95.0

            # Student edits translation before showing to driver
            msg_id = body["message"]["id"]
            edit_res = client.patch(
                f"/api/talk/history/{msg_id}",
                headers=headers,
                json={"translated_text": "Edited driver quote note: Rs. 250"},
            )
            assert edit_res.status_code == 200
            assert edit_res.json()["translated_text"] == "Edited driver quote note: Rs. 250"

            # History persisted in SQLite
            hist = client.get("/api/talk/history", headers=headers)
            assert hist.status_code == 200
            assert len(hist.json()) == 1

            with db_session_factory() as db:
                assert len(db.scalars(select(TalkMessage)).all()) == 1
    finally:
        get_settings.cache_clear()


def test_gemini_error_states_usage_persistence_and_timezone_reset(
    db_session_factory, monkeypatch
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "invalid-or-test-key")
    monkeypatch.setenv("TALK_DAILY_LIMIT", "1")
    monkeypatch.setenv("TALK_TIMEZONE", "Asia/Kolkata")
    get_settings.cache_clear()

    # Verify IST date rollover logic around midnight UTC vs IST (+05:30)
    utc_before_ist_midnight = datetime(2026, 11, 27, 18, 20, 0, tzinfo=timezone.utc)  # 23:50 IST Nov 27
    utc_after_ist_midnight = datetime(2026, 11, 27, 18, 35, 0, tzinfo=timezone.utc)   # 00:05 IST Nov 28
    assert resolve_usage_date_str("Asia/Kolkata", utc_before_ist_midnight) == "2026-11-27"
    assert resolve_usage_date_str("Asia/Kolkata", utc_after_ist_midnight) == "2026-11-28"

    try:
        with TestClient(app) as client:
            headers = _auth_headers(client)

            # 1) Invalid API key on model verify -> AI Temporarily Unavailable (never AI Connected)
            invalid_resp = MagicMock()
            invalid_resp.status_code = 403
            invalid_resp.json.return_value = {"error": {"message": "API key not valid."}}
            with patch("app.ai.gemini_client.httpx.get", return_value=invalid_resp):
                st_res = client.get("/api/talk/status?force_verify=true", headers=headers)
                assert st_res.status_code == 200
                st_body = st_res.json()
                assert st_body["ai_configured"] is False
                assert st_body["ai_status"] == "temporarily_unavailable"
                assert st_body["status_label"] == "AI Temporarily Unavailable"
                assert "invalid" in st_body["notice"].lower() or "rejected" in st_body["notice"].lower()

            # 2) Valid model check, then timeout on generateContent -> 504 + usage NOT incremented + flips status unavailable
            clear_gemini_health_cache()
            with (
                patch("app.ai.gemini_client.httpx.get", return_value=_mock_gemini_model_ok()),
                patch("app.ai.gemini_client.httpx.post", side_effect=httpx.ReadTimeout("Timed out")),
            ):
                timeout_res = client.post(
                    "/api/talk/translate",
                    headers=headers,
                    json={
                        "direction": "student_to_driver",
                        "source_language": "English",
                        "target_language": "Tamil",
                        "text": "Stop here please",
                    },
                )
                assert timeout_res.status_code == 504

                post_fail_status = client.get("/api/talk/status", headers=headers).json()
                assert post_fail_status["ai_status"] == "temporarily_unavailable"
                assert post_fail_status["used_today"] == 0

            # 3) Upstream Gemini 429 Quota Error -> 429 & marks quota_exhausted cleanly
            clear_gemini_health_cache()
            quota_resp = MagicMock()
            quota_resp.status_code = 429
            quota_resp.json.return_value = {"error": {"message": "Quota exceeded"}}
            with (
                patch("app.ai.gemini_client.httpx.get", return_value=_mock_gemini_model_ok()),
                patch("app.ai.gemini_client.httpx.post", return_value=quota_resp),
            ):
                q_res = client.post(
                    "/api/talk/translate",
                    headers=headers,
                    json={
                        "direction": "student_to_driver",
                        "source_language": "English",
                        "target_language": "Tamil",
                        "text": "How much is the fare?",
                    },
                )
                assert q_res.status_code == 429
                st_quota = client.get("/api/talk/status", headers=headers).json()
                assert st_quota["quota_exhausted"] is True
                assert st_quota["used_today"] == 0

            # 4) Successful AI call increments TalkDailyUsage and preserves numbers even if omitted
            clear_gemini_health_cache()
            with (
                patch("app.ai.gemini_client.httpx.get", return_value=_mock_gemini_model_ok()),
                patch(
                    "app.ai.gemini_client.httpx.post",
                    return_value=_mock_gemini_http_response("செல்லலாம்"),
                ),
            ):
                ok_res = client.post(
                    "/api/talk/translate",
                    headers=headers,
                    json={
                        "direction": "student_to_driver",
                        "source_language": "English",
                        "target_language": "Tamil",
                        "text": "Can we go for 155 rupees?",
                    },
                )
                assert ok_res.status_code == 200
                assert "155" in ok_res.json()["message"]["translated_text"]
                assert ok_res.json()["used_today"] == 1

            # 5) Clearing conversation history does NOT wipe daily AI usage count
            del_res = client.delete("/api/talk/history", headers=headers)
            assert del_res.status_code == 200
            with db_session_factory() as db:
                usage_rows = list(db.scalars(select(TalkDailyUsage)).all())
                assert len(usage_rows) == 1
                assert usage_rows[0].ai_requests_count == 1

            # 6) Daily usage limit reached (1/1) -> 429
            limit_res = client.post(
                "/api/talk/translate",
                headers=headers,
                json={
                    "direction": "student_to_driver",
                    "source_language": "English",
                    "target_language": "Tamil",
                    "text": "Next message",
                },
            )
            assert limit_res.status_code == 429

            # 7) Manual Translation Mode works even when daily AI cap is reached
            manual_res = client.post(
                "/api/talk/translate",
                headers=headers,
                json={
                    "direction": "student_to_driver",
                    "source_language": "English",
                    "target_language": "Tamil",
                    "text": "Please stop here",
                    "manual_translation": "தயவுசெய்து இங்கே நிறுத்துங்கள்.",
                },
            )
            assert manual_res.status_code == 200
            assert manual_res.json()["message"]["translation_mode"] == "manual_mode"
            assert manual_res.json()["ai_usage_recorded"] is False
    finally:
        get_settings.cache_clear()


def test_talk_tts_audio_synthesis_fallback_and_error_handling(
    db_session_factory,
) -> None:
    clear_tts_cache()
    try:
        with TestClient(app) as client:
            headers = _auth_headers(client)

            # 1) Primary edge-tts returns playable MP3 bytes with ta-IN header
            async def fake_edge_ok(text: str, voice: str) -> bytes:
                assert "சென்னை" in text
                assert voice == "ta-IN-PallaviNeural"
                return b"ID3-FAKE-EDGE-MP3-DATA"

            with patch("app.ai.tts_service._synthesize_edge_tts", side_effect=fake_edge_ok):
                tts_res = client.post(
                    "/api/talk/tts",
                    headers=headers,
                    json={
                        "text": "[Demo Fallback] அண்ணா, நான் சென்னை சென்ட்ரல் ரயில் நிலையத்திற்குப் போகிறேன்.",
                        "language": "Tamil",
                    },
                )
            assert tts_res.status_code == 200
            assert tts_res.headers["content-type"].startswith("audio/mpeg")
            assert tts_res.headers["x-tts-locale"] == "ta-IN"
            assert tts_res.content == b"ID3-FAKE-EDGE-MP3-DATA"

            # 2) If edge-tts fails, verified gTTS fallback generates audio/mpeg cleanly
            clear_tts_cache()

            async def fake_edge_fail(text: str, voice: str) -> bytes:
                raise RuntimeError("WebSocket timeout")

            with (
                patch("app.ai.tts_service._synthesize_edge_tts", side_effect=fake_edge_fail),
                patch("app.ai.tts_service._synthesize_gtts", return_value=b"ID3-FAKE-GTTS-MP3"),
            ):
                fallback_res = client.post(
                    "/api/talk/tts",
                    headers=headers,
                    json={
                        "text": "அண்ணா, கட்டணம் எவ்வளவு ஆகும்?",
                        "language": "Tamil",
                    },
                )
            assert fallback_res.status_code == 200
            assert "gTTS" in fallback_res.headers["x-tts-provider"]
            assert fallback_res.content == b"ID3-FAKE-GTTS-MP3"

            # 3) If both providers fail, return explicit 503 error (never fake audio)
            clear_tts_cache()
            with (
                patch("app.ai.tts_service._synthesize_edge_tts", side_effect=fake_edge_fail),
                patch("app.ai.tts_service._synthesize_gtts", side_effect=RuntimeError("Offline")),
            ):
                err_res = client.post(
                    "/api/talk/tts",
                    headers=headers,
                    json={
                        "text": "தயவுசெய்து இங்கே நிறுத்துங்கள்.",
                        "language": "Tamil",
                    },
                )
            assert err_res.status_code == 503
            assert "unable to generate tamil speech audio" in err_res.json()["detail"].lower()

            # 4) Empty text rejected with 422
            bad_res = client.post(
                "/api/talk/tts",
                headers=headers,
                json={"text": "   ", "language": "Tamil"},
            )
            assert bad_res.status_code == 422
    finally:
        clear_tts_cache()
