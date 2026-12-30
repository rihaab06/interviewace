"""
InterviewAce Text-Only Interviewer Routes (/interview/*)
======================================================
Provides ephemeral question/follow-up/rubric-summary endpoints.
Never receives video, images, or facial labels.
"""

from app.config import settings
from app.llm.client import MockLLMClient, GeminiLLMClient, BaseLLMClient
from app.llm.schemas import (
    InterviewSetupRequest,
    CandidateAnswerRequest,
    InterviewerAction,
    InterviewSummaryRequest,
    InterviewSummaryResponse,
)
from app.session_manager import SessionManager


def create_default_llm_client() -> BaseLLMClient:
    if settings.gemini_api_key and settings.llm_provider.lower() != "mock":
        return GeminiLLMClient(api_key=settings.gemini_api_key)
    return MockLLMClient()


session_manager = SessionManager(llm_client=create_default_llm_client())

try:
    from fastapi import APIRouter, HTTPException  # type: ignore

    router = APIRouter(prefix="/interview", tags=["AI Interviewer"])

    @router.post("/start")
    def start_interview(request: InterviewSetupRequest):
        return session_manager.create_session(request)

    @router.post("/answer", response_model=InterviewerAction)
    def submit_answer(request: CandidateAnswerRequest):
        return session_manager.process_answer(
            session_id=request.session_id,
            raw_transcript=request.transcript,
        )

    @router.post("/summary", response_model=InterviewSummaryResponse)
    def get_summary(request: InterviewSummaryRequest):
        try:
            return session_manager.generate_summary(session_id=request.session_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="Interview session not found.")

except ImportError:
    router = None  # type: ignore
