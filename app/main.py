"""
InterviewAce FastAPI Application
================================
Provides:
  - /auth/*        : cookie-based JWT auth & account deletion
  - /roles/presets : preset role roadmaps
  - /my-roles/*    : user-scoped job roles, topic progress, level unlocks, session scores
  - /interview/*   : level-calibrated text-only AI interviewer loop
"""

import os
from app.config import settings

try:
    from fastapi import FastAPI  # type: ignore
    from fastapi.middleware.cors import CORSMiddleware  # type: ignore
except ImportError:
    FastAPI = None  # type: ignore

from app.routes.interview_routes import session_manager  # noqa: F401 (kept exported for compatibility)

if FastAPI is not None:
    from app.routes.auth_routes import router as auth_router
    from app.routes.role_routes import router as role_router
    from app.routes.interview_routes import router as interview_router

    app = FastAPI(
        title="InterviewAce API",
        version="2.0.0",
        description="Authenticated role roadmaps, config-driven progress tracking, and text-only AI interviewer backend.",
    )

    allowed_origins = [
        origin.strip()
        for origin in settings.frontend_origin.split(",")
        if origin.strip()
    ] or ["http://localhost:3000"]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router)
    app.include_router(role_router)
    app.include_router(interview_router)

    @app.get("/health")
    def health_check():
        has_key = bool(os.getenv("GEMINI_API_KEY") or os.getenv("OPENAI_API_KEY"))
        return {
            "status": "healthy",
            "service": "InterviewAce API",
            "mode": "mock" if not has_key else "live",
            "has_llm_key": has_key,
            "store_transcripts": settings.progression.get("store_transcripts", False),
            "facial_affects_pass_fail": settings.progression.get("facial_affects_pass_fail", False),
        }
else:
    app = None
