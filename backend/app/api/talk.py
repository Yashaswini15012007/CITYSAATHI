from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.ai.tts_service import TtsSynthesisError, synthesize_speech_audio
from app.api.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.talk import (
    TalkMessageEditRequest,
    TalkMessageResponse,
    TalkStatusResponse,
    TalkTranslateRequest,
    TalkTranslateResponse,
    TalkTtsRequest,
)
from app.services.talk_service import TalkService

router = APIRouter(prefix="/talk", tags=["TALK AI Communication"])


@router.get(
    "/status",
    response_model=TalkStatusResponse,
    summary="Get supported languages, verified AI state, TTS capability, and daily usage limits",
)
def get_talk_status(
    force_verify: bool = Query(default=False, description="Force fresh Gemini model check"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TalkStatusResponse:
    return TalkService(db).get_status(current_user.id, force_verify=force_verify)


@router.post(
    "/translate",
    response_model=TalkTranslateResponse,
    summary="Translate student-driver speech/text and preserve fare amounts",
)
def translate_message(
    payload: TalkTranslateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TalkTranslateResponse:
    return TalkService(db).translate(current_user.id, payload)


@router.post(
    "/tts",
    summary="Generate playable MP3 speech audio (Tamil ta-IN, Telugu te-IN, Hindi hi-IN, English en-IN)",
    responses={
        200: {"content": {"audio/mpeg": {}}},
        503: {"description": "Audio synthesis provider unavailable"},
    },
)
async def synthesize_talk_audio(
    payload: TalkTtsRequest,
    current_user: User = Depends(get_current_user),
) -> Response:
    _ = current_user
    try:
        audio = await synthesize_speech_audio(payload.text, payload.language)
    except TtsSynthesisError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to generate {payload.language} speech audio: {exc}",
        ) from exc

    return Response(
        content=audio.audio_bytes,
        media_type=audio.media_type,
        headers={
            "X-TTS-Provider": audio.provider,
            "X-TTS-Locale": audio.locale,
            "Cache-Control": "private, max-age=300",
        },
    )


@router.patch(
    "/history/{message_id}",
    response_model=TalkMessageResponse,
    summary="Update edited translated text before showing to the driver",
)
def edit_talk_message(
    message_id: int,
    payload: TalkMessageEditRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TalkMessageResponse:
    return TalkService(db).edit_translation(
        current_user.id, message_id, payload.translated_text
    )


@router.get(
    "/history",
    response_model=list[TalkMessageResponse],
    summary="Get student's persisted TALK conversation history",
)
def get_talk_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TalkMessageResponse]:
    return TalkService(db).list_history(current_user.id)


@router.delete(
    "/history",
    response_model=MessageResponse,
    summary="Clear student's TALK conversation history",
)
def clear_talk_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    removed = TalkService(db).clear_history(current_user.id)
    return MessageResponse(message=f"Cleared {removed} conversation message(s).")
