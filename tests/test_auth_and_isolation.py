"""
Unit Tests for Phase 8b: Authentication, Rate Limiting, User Isolation & Cascade Delete
=====================================================================================
Run with: python3 -m unittest tests/test_auth_and_isolation.py -v
"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.rate_limit import SlidingWindowRateLimiter
from app.auth.security import (
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token,
)
from app.db.database import DatabaseManager
from app.llm.schemas import (
    RegisterRequest,
    LoginRequest,
    AddRoleRequest,
    SaveSessionRequest,
    QuestionFeedback,
    RubricScores,
)
from app.routes import ApiError
from app.routes.auth_routes import (
    handle_register,
    handle_login,
    get_authenticated_user,
    handle_delete_me,
)
from app.routes.role_routes import (
    handle_create_role,
    handle_get_my_role,
    handle_delete_my_role,
    handle_list_role_sessions,
    handle_save_session,
)


class TestAuthAndIsolation(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self.tmpdir.name) / "test_auth.db")
        self.db = DatabaseManager(db_path=self.db_path)
        self.limiter = SlidingWindowRateLimiter(max_attempts=10, window_seconds=60)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_password_hashing_and_jwt_lifecycle(self):
        pw_hash = hash_password("SecurePass123")
        self.assertNotIn("SecurePass123", pw_hash)
        self.assertTrue(verify_password("SecurePass123", pw_hash))
        self.assertFalse(verify_password("WrongPass123", pw_hash))

        token = create_access_token(user_id=42, email="alice@example.com", expires_minutes=10)
        payload = decode_access_token(token)
        self.assertIsNotNone(payload)
        self.assertEqual(payload["sub"], "42")

        # Tampered token rejected
        tampered = token[:-4] + "XXXX"
        self.assertIsNone(decode_access_token(tampered))

        # Expired token rejected
        expired = create_access_token(user_id=42, email="alice@example.com", expires_minutes=-1)
        self.assertIsNone(decode_access_token(expired))

    def test_register_validation_and_duplicate_email(self):
        # Weak password rejected
        with self.assertRaises(ApiError) as ctx:
            handle_register(
                self.db,
                RegisterRequest(name="Alice", email="alice@example.com", password="weak"),
                limiter=self.limiter,
            )
        self.assertEqual(ctx.exception.status_code, 400)

        # Valid registration succeeds and hashes password
        res, token = handle_register(
            self.db,
            RegisterRequest(name="Alice", email="Alice@Example.com", password="Password1"),
            limiter=self.limiter,
        )
        self.assertEqual(res["user"]["email"], "alice@example.com")
        raw_user = self.db.get_user_by_email("alice@example.com")
        self.assertIsNotNone(raw_user)
        self.assertNotEqual(raw_user["password_hash"], "Password1")

        # Duplicate email rejected (case-insensitive)
        with self.assertRaises(ApiError) as dup:
            handle_register(
                self.db,
                RegisterRequest(name="Alice Two", email="alice@example.com", password="Password2"),
                limiter=self.limiter,
            )
        self.assertEqual(dup.exception.status_code, 409)

        # Token grants authenticated user access
        me = get_authenticated_user(self.db, cookie_token=token)
        self.assertEqual(me["email"], "alice@example.com")

    def test_login_generic_errors_and_unauthenticated_block(self):
        handle_register(
            self.db,
            RegisterRequest(name="Bob", email="bob@example.com", password="StrongPass9"),
            limiter=self.limiter,
        )

        # Wrong password and unknown email produce identical generic message
        with self.assertRaises(ApiError) as e1:
            handle_login(
                self.db,
                LoginRequest(email="bob@example.com", password="WrongPassword9"),
                limiter=self.limiter,
            )
        with self.assertRaises(ApiError) as e2:
            handle_login(
                self.db,
                LoginRequest(email="nobody@example.com", password="WrongPassword9"),
                limiter=self.limiter,
            )
        self.assertEqual(e1.exception.status_code, 401)
        self.assertEqual(e2.exception.status_code, 401)
        self.assertEqual(e1.exception.detail, e2.exception.detail)
        self.assertEqual(e1.exception.detail, "Invalid email or password.")

        # Protected check rejects missing token
        with self.assertRaises(ApiError) as unauth:
            get_authenticated_user(self.db, cookie_token=None, authorization_header=None)
        self.assertEqual(unauth.exception.status_code, 401)

    def test_rate_limiter_blocks_brute_force(self):
        rl = SlidingWindowRateLimiter(max_attempts=10, window_seconds=60)
        for _ in range(10):
            with self.assertRaises(ApiError) as exc:
                handle_login(
                    self.db,
                    LoginRequest(email="x@example.com", password="bad"),
                    client_ip="10.0.0.5",
                    limiter=rl,
                )
            self.assertEqual(exc.exception.status_code, 401)

        # 11th attempt blocked with 429
        with self.assertRaises(ApiError) as blocked:
            handle_login(
                self.db,
                LoginRequest(email="x@example.com", password="bad"),
                client_ip="10.0.0.5",
                limiter=rl,
            )
        self.assertEqual(blocked.exception.status_code, 429)

    def test_cross_user_isolation_and_cascade_account_delete(self):
        res_a, _ = handle_register(
            self.db,
            RegisterRequest(name="User A", email="a@example.com", password="Password1"),
            limiter=self.limiter,
        )
        res_b, _ = handle_register(
            self.db,
            RegisterRequest(name="User B", email="b@example.com", password="Password1"),
            limiter=self.limiter,
        )
        user_a = res_a["user"]
        user_b = res_b["user"]

        created = handle_create_role(self.db, user_a["id"], AddRoleRequest(role_name="Software Engineer"))
        role_a_id = created["role"]["id"]

        fb = [
            QuestionFeedback(
                question_index=0,
                question_text="Explain Python copies.",
                candidate_answer="SECRET_ANSWER",
                strengths=["Clear"],
                improvements=["More detail"],
                better_answer="Model answer.",
                rubric=RubricScores(relevance=4, structure=4, specificity=4, clarity=4),
            )
        ]
        handle_save_session(
            self.db,
            user_a["id"],
            role_a_id,
            SaveSessionRequest(
                level="Beginner",
                topic="Programming Basics",
                feedback_per_question=fb,
                facial_summary={"dominant_signal": "Engaged / Neutral", "engaged_pct": 85.0},
            ),
        )

        # User B cannot read, list sessions, post sessions, or delete User A's role
        with self.assertRaises(ApiError) as r_get:
            handle_get_my_role(self.db, user_b["id"], role_a_id)
        self.assertEqual(r_get.exception.status_code, 404)

        with self.assertRaises(ApiError) as r_sess:
            handle_list_role_sessions(self.db, user_b["id"], role_a_id)
        self.assertEqual(r_sess.exception.status_code, 404)

        with self.assertRaises(ApiError) as r_post:
            handle_save_session(
                self.db,
                user_b["id"],
                role_a_id,
                SaveSessionRequest(
                    level="Beginner",
                    topic="Programming Basics",
                    feedback_per_question=fb,
                    facial_summary={},
                ),
            )
        self.assertEqual(r_post.exception.status_code, 404)

        with self.assertRaises(ApiError) as r_del:
            handle_delete_my_role(self.db, user_b["id"], role_a_id)
        self.assertEqual(r_del.exception.status_code, 404)

        # User A deletes their own account -> cascade deletes user_roles, role_topic_progress, sessions
        del_res = handle_delete_me(self.db, user_a)
        self.assertTrue(del_res["deleted"])

        with self.db.connect() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users WHERE id = ?", (user_a["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM user_roles WHERE user_id = ?", (user_a["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM role_topic_progress WHERE user_role_id = ?", (role_a_id,)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM sessions WHERE user_role_id = ?", (role_a_id,)).fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
