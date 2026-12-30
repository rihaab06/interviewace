"""
InterviewAce Authentication & Password Security
===============================================
- Password hashing via bcrypt (with cryptographic scrypt + random salt fallback).
- Short-lived JWT HS256 access tokens stored in httpOnly cookies (plus Bearer fallback).
- Never stores plain-text passwords.
"""

import os
import json
import hmac
import time
import base64
import hashlib
from typing import Optional, Dict, Any

from app.config import settings

try:
    import bcrypt  # type: ignore
    HAS_BCRYPT = True
except ImportError:
    HAS_BCRYPT = False

try:
    import jwt  # type: ignore
    HAS_PYJWT = True
except ImportError:
    HAS_PYJWT = False


COOKIE_NAME = "interviewace_access_token"


def validate_password_strength(password: str) -> Optional[str]:
    """Validates password strength. Returns error message if weak, else None."""
    if len(password) < 8:
        return "Password must be at least 8 characters long."
    if not any(c.isdigit() for c in password):
        return "Password must include at least one number."
    if not any(c.isalpha() for c in password):
        return "Password must include at least one letter."
    return None


def hash_password(plain_password: str) -> str:
    if HAS_BCRYPT:
        hashed = bcrypt.hashpw(plain_password.encode("utf-8"), bcrypt.gensalt(rounds=12))
        return hashed.decode("utf-8")

    # Standard-library cryptographic scrypt fallback with 16-byte random salt
    salt = os.urandom(16)
    derived = hashlib.scrypt(
        plain_password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32
    )
    return f"scrypt${base64.b64encode(salt).decode('ascii')}${base64.b64encode(derived).decode('ascii')}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    if stored_hash.startswith("$2") and HAS_BCRYPT:
        try:
            return bcrypt.checkpw(plain_password.encode("utf-8"), stored_hash.encode("utf-8"))
        except Exception:
            return False

    if stored_hash.startswith("scrypt$"):
        try:
            _, salt_b64, hash_b64 = stored_hash.split("$", 2)
            salt = base64.b64decode(salt_b64)
            expected = base64.b64decode(hash_b64)
            actual = hashlib.scrypt(
                plain_password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32
            )
            return hmac.compare_digest(actual, expected)
        except Exception:
            return False

    return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    pad = "=" * ((4 - len(s) % 4) % 4)
    return base64.urlsafe_b64decode((s + pad).encode("ascii"))


def create_access_token(user_id: int, email: str, expires_minutes: Optional[int] = None) -> str:
    exp_mins = expires_minutes if expires_minutes is not None else settings.jwt_expire_minutes
    now = int(time.time())
    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "email": email,
        "iat": now,
        "exp": now + (exp_mins * 60),
    }

    if HAS_PYJWT:
        return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)

    header_b64 = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(settings.jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    if not token:
        return None

    if HAS_PYJWT:
        try:
            return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        except Exception:
            return None

    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(
            settings.jwt_secret.encode("utf-8"), signing_input, hashlib.sha256
        ).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(actual_sig, expected_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None
