"""
InterviewAce Authentication Routes (/auth/*)
============================================
Endpoints:
  - POST /auth/register : rate-limited, validates name/email/password strength, hashes password, sets httpOnly JWT cookie
  - POST /auth/login    : rate-limited, generic "Invalid email or password" failure, sets httpOnly JWT cookie
  - POST /auth/logout   : clears JWT cookie
  - GET  /auth/me       : returns current authenticated user (401 if unauthenticated)
  - DELETE /auth/me     : deletes account + cascades wipe of roles, topic progress, and sessions
"""

import re
from typing import Dict, Any, Optional, Tuple

from app.auth.security import (
    COOKIE_NAME,
    validate_password_strength,
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token,
)
from app.auth.rate_limit import SlidingWindowRateLimiter, auth_rate_limiter
from app.db.database import DatabaseManager, default_db
from app.llm.schemas import RegisterRequest, LoginRequest, UserResponse
from app.routes import ApiError

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def extract_token_from_request(
    cookie_token: Optional[str] = None,
    authorization_header: Optional[str] = None,
) -> Optional[str]:
    if cookie_token and cookie_token.strip():
        return cookie_token.strip()
    if authorization_header and authorization_header.lower().startswith("bearer "):
        return authorization_header.split(" ", 1)[1].strip()
    return None


def get_authenticated_user(
    db: DatabaseManager,
    cookie_token: Optional[str] = None,
    authorization_header: Optional[str] = None,
) -> Dict[str, Any]:
    token = extract_token_from_request(cookie_token, authorization_header)
    if not token:
        raise ApiError(401, "Authentication required.")
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise ApiError(401, "Invalid or expired authentication token.")
    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        raise ApiError(401, "Invalid authentication subject.")

    user = db.get_user_by_id(user_id)
    if not user:
        raise ApiError(401, "Account no longer exists.")
    return user


def handle_register(
    db: DatabaseManager,
    req: RegisterRequest,
    client_ip: str = "127.0.0.1",
    limiter: Optional[SlidingWindowRateLimiter] = None,
) -> Tuple[Dict[str, Any], str]:
    rl = limiter or auth_rate_limiter
    if not rl.is_allowed(f"register:{client_ip}"):
        raise ApiError(429, "Too many registration attempts. Please wait a minute and try again.")

    name = req.name.strip()
    email = req.email.strip().lower()
    if len(name) < 2:
        raise ApiError(400, "Name must be at least 2 characters long.")
    if not EMAIL_REGEX.match(email):
        raise ApiError(400, "Please enter a valid email address.")

    pw_err = validate_password_strength(req.password)
    if pw_err:
        raise ApiError(400, pw_err)

    if db.get_user_by_email(email):
        raise ApiError(409, "An account with this email already exists.")

    pw_hash = hash_password(req.password)
    user = db.create_user(name=name, email=email, password_hash=pw_hash)
    token = create_access_token(user_id=user["id"], email=user["email"])
    return {"user": user, "message": "Account created successfully."}, token


def handle_login(
    db: DatabaseManager,
    req: LoginRequest,
    client_ip: str = "127.0.0.1",
    limiter: Optional[SlidingWindowRateLimiter] = None,
) -> Tuple[Dict[str, Any], str]:
    rl = limiter or auth_rate_limiter
    if not rl.is_allowed(f"login:{client_ip}"):
        raise ApiError(429, "Too many login attempts. Please wait a minute and try again.")

    email = req.email.strip().lower()
    user_row = db.get_user_by_email(email)
    if not user_row or not verify_password(req.password, user_row["password_hash"]):
        # Generic error message prevents email enumeration
        raise ApiError(401, "Invalid email or password.")

    public_user = {
        "id": user_row["id"],
        "name": user_row["name"],
        "email": user_row["email"],
        "created_at": user_row["created_at"],
    }
    token = create_access_token(user_id=public_user["id"], email=public_user["email"])
    return {"user": public_user, "message": "Signed in successfully."}, token


def handle_delete_me(db: DatabaseManager, user: Dict[str, Any]) -> Dict[str, Any]:
    deleted = db.delete_user_and_all_data(user["id"])
    if not deleted:
        raise ApiError(404, "User account not found.")
    return {"deleted": True, "message": "Your account and all saved interview data have been deleted."}


try:
    from fastapi import APIRouter, HTTPException, Request, Response, Cookie, Header, Depends  # type: ignore

    router = APIRouter(prefix="/auth", tags=["Authentication"])

    def require_current_user(
        interviewace_access_token: Optional[str] = Cookie(default=None),
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        try:
            return get_authenticated_user(default_db, interviewace_access_token, authorization)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    def _set_auth_cookie(response: Response, token: str) -> None:
        from app.config import settings
        response.set_cookie(
            key=COOKIE_NAME,
            value=token,
            httponly=True,
            samesite="lax",
            secure=False,
            max_age=settings.jwt_expire_minutes * 60,
            path="/",
        )

    @router.post("/register")
    def register_route(payload: RegisterRequest, request: Request, response: Response):
        client_ip = request.client.host if request.client else "127.0.0.1"
        try:
            data, token = handle_register(default_db, payload, client_ip=client_ip)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)
        _set_auth_cookie(response, token)
        return data

    @router.post("/login")
    def login_route(payload: LoginRequest, request: Request, response: Response):
        client_ip = request.client.host if request.client else "127.0.0.1"
        try:
            data, token = handle_login(default_db, payload, client_ip=client_ip)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)
        _set_auth_cookie(response, token)
        return data

    @router.post("/logout")
    def logout_route(response: Response):
        response.delete_cookie(key=COOKIE_NAME, path="/")
        return {"message": "Signed out."}

    @router.get("/me", response_model=UserResponse)
    def me_route(current_user: Dict[str, Any] = Depends(require_current_user)):
        return current_user

    @router.delete("/me")
    def delete_me_route(response: Response, current_user: Dict[str, Any] = Depends(require_current_user)):
        try:
            res = handle_delete_me(default_db, current_user)
        except ApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)
        response.delete_cookie(key=COOKIE_NAME, path="/")
        return res

except ImportError:
    router = None  # type: ignore

    def require_current_user(*_args, **_kwargs):  # type: ignore
        raise ApiError(401, "FastAPI not active.")
