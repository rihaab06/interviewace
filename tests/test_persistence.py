"""
Persistence & Migration Tests for InterviewAce SQLite Storage
=============================================================
Verifies that users, hashed passwords, custom role roadmaps, topic progress,
and session scores persist permanently across full DB connection close & reopen.

Run with: python3 -m unittest tests/test_persistence.py -v
"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.security import hash_password, verify_password
from app.config import _resolve_sqlite_url, BASE_DIR
from app.db.database import DatabaseManager
from app.db.models import SCHEMA_VERSION
from app.llm.schemas import QuestionFeedback, RubricScores
from app.services.progress_service import save_session_and_evaluate_progression
from app.services.roadmap_service import resolve_roadmap_for_role
from seed_demo import DEMO_EMAIL, seed_demo_data


class TestDatabasePersistence(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = str(Path(self.tmpdir.name) / "data" / "interviewace.db")

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_relative_database_url_resolves_to_absolute_project_path(self):
        resolved = _resolve_sqlite_url("sqlite:///./data/interviewace.db")
        expected = f"sqlite:///{(BASE_DIR / 'data' / 'interviewace.db').resolve()}"
        self.assertEqual(resolved, expected)

    def test_data_persists_across_connection_close_and_reopen(self):
        # 1. Initialize DB in missing data/ folder, create user + custom role + session
        db1 = DatabaseManager(db_path=self.db_path)
        self.assertTrue(Path(self.db_path).exists())
        self.assertIn(SCHEMA_VERSION, db1.get_schema_versions())

        # Verify PRAGMA foreign_keys=ON
        with db1.connect() as conn:
            fk_row = conn.execute("PRAGMA foreign_keys").fetchone()
            self.assertEqual(fk_row[0], 1)

        user = db1.create_user(
            name="Persistent User",
            email="persist@example.com",
            password_hash=hash_password("PersistPass99"),
        )
        user_id = user["id"]

        # Create custom role with generated roadmap
        canonical_name, is_custom, custom_roadmap = resolve_roadmap_for_role("Python Developer")
        role = db1.create_user_role(
            user_id=user_id,
            role_name=canonical_name,
            is_custom=is_custom,
            roadmap_dict=custom_roadmap,
        )
        role_id = role["id"]
        first_topic = custom_roadmap["Beginner"][0]

        save_session_and_evaluate_progression(
            db1,
            user_id=user_id,
            role_id=role_id,
            level="Beginner",
            topic=first_topic,
            feedback_items=[
                QuestionFeedback(
                    question_index=0,
                    question_text="What is the difference between a list and a tuple?",
                    strengths=["Accurate mutability distinction"],
                    improvements=["Mention memory/hashability trade-offs"],
                    better_answer="Lists are mutable sequences; tuples are immutable and hashable when elements are immutable.",
                    rubric=RubricScores(relevance=5, structure=4, specificity=4, clarity=5),
                )
            ],
            facial_summary={
                "dominant_signal": "Engaged / Neutral",
                "engaged_pct": 80.0,
                "nervous_pct": 12.0,
                "disengaged_pct": 8.0,
            },
        )

        # Dispose/close first DatabaseManager completely (simulating app restart)
        if db1.engine is not None:
            db1.engine.dispose()
        del db1

        # 2. Reopen brand new DatabaseManager on the same file
        db2 = DatabaseManager(db_path=self.db_path)

        # Assert user & password hash persisted
        reopened_user = db2.get_user_by_email("persist@example.com")
        self.assertIsNotNone(reopened_user)
        self.assertEqual(reopened_user["name"], "Persistent User")
        self.assertTrue(verify_password("PersistPass99", reopened_user["password_hash"]))

        # Assert custom role + generated roadmap persisted
        roles = db2.list_user_roles(user_id)
        self.assertEqual(len(roles), 1)
        self.assertEqual(roles[0]["role_name"], "Python Developer")
        self.assertTrue(roles[0]["is_custom"])
        self.assertEqual(roles[0]["roadmap"], custom_roadmap)
        self.assertEqual(roles[0]["sessions_count"], 1)

        # Assert topic coverage & best score persisted
        role_detail = db2.get_user_role(user_id, role_id)
        self.assertIsNotNone(role_detail)
        topic_row = next(t for t in role_detail["topics"] if t["topic"] == first_topic)
        self.assertTrue(topic_row["covered"])
        self.assertEqual(topic_row["best_score"], 90.0)

        # Assert session feedback + numeric facial summary persisted
        sessions = db2.list_sessions_for_role(user_id, role_id)
        self.assertEqual(len(sessions), 1)
        self.assertEqual(sessions[0]["content_score"], 90.0)
        self.assertEqual(sessions[0]["facial_summary"]["engaged_pct"], 80.0)

        # 3. Verify idempotent demo seeder does NOT touch real user and only seeds demo once
        first_seed = seed_demo_data(db2)
        self.assertTrue(first_seed)
        second_seed = seed_demo_data(db2)
        self.assertFalse(second_seed)
        self.assertIsNotNone(db2.get_user_by_email("persist@example.com"))
        self.assertIsNotNone(db2.get_user_by_email(DEMO_EMAIL))

        if db2.engine is not None:
            db2.engine.dispose()


if __name__ == "__main__":
    unittest.main()
