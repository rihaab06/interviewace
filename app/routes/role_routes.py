"""
InterviewAce Job Role, Roadmap & Progress Routes (/roles/*, /my-roles/*)
=========================================================================
All /my-roles endpoints enforce strict ownership via current_user["id"].
"""

from typing import Dict, Any, List, Optional

from app.config import settings
from app.db.database import DatabaseManager, default_db
from app.llm.client import BaseLLMClient, MockLLMClient
from app.llm.schemas import AddRoleRequest, SaveSessionRequest
from app.routes import ApiError
from app.services.roadmap_service import get_preset_roles, resolve_roadmap_for_role
from app.services.progress_service import (
    build_role_detail_view,
    save_session_and_evaluate_progression,
)


def handle_list_presets() -> Dict[str, Any]:
    return {"presets": get_preset_roles(), "levels": settings.progression.get("levels", [])}


def handle_list_my_roles(db: DatabaseManager, user_id: int) -> Dict[str, Any]:
    roles = db.list_user_roles(user_id)
    return {"roles": roles}


def handle_create_role(
    db: DatabaseManager,
    user_id: int,
    req: AddRoleRequest,
    llm_client: Optional[BaseLLMClient] = None,
) -> Dict[str, Any]:
    role_name = req.role_name.strip()
    if len(role_name) < 2:
        raise ApiError(400, "Job role name must be at least 2 characters.")

    existing = db.list_user_roles(user_id)
    for r in existing:
        if r["role_name"].lower() == role_name.lower():
            raise ApiError(409, f"You are already preparing for '{r['role_name']}'.")

    topics_per_level = int(settings.progression.get("topics_per_level", 4))
    canonical_name, is_custom, roadmap = resolve_roadmap_for_role(
        role_name, llm_client=llm_client or MockLLMClient(), topics_per_level=topics_per_level
    )
    created = db.create_user_role(
        user_id=user_id,
        role_name=canonical_name,
        is_custom=is_custom,
        roadmap_dict=roadmap,
    )
    detail = build_role_detail_view(db, user_id, created["id"], settings.progression)
    return {"role": detail}


def handle_get_my_role(db: DatabaseManager, user_id: int, role_id: int) -> Dict[str, Any]:
    detail = build_role_detail_view(db, user_id, role_id, settings.progression)
    if not detail:
        raise ApiError(404, "Job role not found.")
    return {"role": detail}


def handle_delete_my_role(db: DatabaseManager, user_id: int, role_id: int) -> Dict[str, Any]:
    deleted = db.delete_user_role(user_id, role_id)
    if not deleted:
        raise ApiError(404, "Job role not found.")
    return {"deleted": True, "role_id": role_id}


def handle_save_session(
    db: DatabaseManager,
    user_id: int,
    role_id: int,
    req: SaveSessionRequest,
) -> Dict[str, Any]:
    try:
        return save_session_and_evaluate_progression(
            db=db,
            user_id=user_id,
            role_id=role_id,
            level=req.level,
            topic=req.topic,
            feedback_items=req.feedback_per_question,
            facial_summary=req.facial_summary,
            progression_cfg=settings.progression,
        )
    except LookupError as exc:
        raise ApiError(404, str(exc))
    except PermissionError as exc:
        raise ApiError(403, str(exc))
    except ValueError as exc:
        raise ApiError(400, str(exc))


def handle_list_role_sessions(db: DatabaseManager, user_id: int, role_id: int) -> Dict[str, Any]:
    role = db.get_user_role(user_id, role_id)
    if not role:
        raise ApiError(404, "Job role not found.")
    sessions = db.list_sessions_for_role(user_id, role_id)
    return {"sessions": list(reversed(sessions))}


try:
    from fastapi import APIRouter, HTTPException, Depends  # type: ignore
    from app.routes.auth_routes import require_current_user

    router = APIRouter(tags=["Roles & Progress"])

    def _get_llm_client() -> BaseLLMClient:
        if settings.gemini_api_key and settings.llm_provider.lower() != "mock":
            from app.llm.client import GeminiLLMClient
            return GeminiLLMClient(api_key=settings.gemini_api_key)
        return MockLLMClient()

    @router.get("/roles/presets")
    def presets_route():
        return handle_list_presets()

    @router.get("/my-roles")
    def list_roles_route(current_user: Dict[str, Any] = Depends(require_current_user)):
        return handle_list_my_roles(default_db, current_user["id"])

    @router.post("/my-roles")
    def create_role_route(
        payload: AddRoleRequest,
        current_user: Dict[str, Any] = Depends(require_current_user),
    ):
        try:
            return handle_create_role(default_db, current_user["id"], payload, llm_client=_get_llm_client())
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    @router.get("/my-roles/{role_id}")
    def get_role_route(role_id: int, current_user: Dict[str, Any] = Depends(require_current_user)):
        try:
            return handle_get_my_role(default_db, current_user["id"], role_id)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    @router.delete("/my-roles/{role_id}")
    def delete_role_route(role_id: int, current_user: Dict[str, Any] = Depends(require_current_user)):
        try:
            return handle_delete_my_role(default_db, current_user["id"], role_id)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    @router.post("/my-roles/{role_id}/sessions")
    def save_session_route(
        role_id: int,
        payload: SaveSessionRequest,
        current_user: Dict[str, Any] = Depends(require_current_user),
    ):
        try:
            return handle_save_session(default_db, current_user["id"], role_id, payload)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    @router.get("/my-roles/{role_id}/sessions")
    def list_sessions_route(role_id: int, current_user: Dict[str, Any] = Depends(require_current_user)):
        try:
            return handle_list_role_sessions(default_db, current_user["id"], role_id)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

except ImportError:
    router = None  # type: ignore
