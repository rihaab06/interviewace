"""
Unit Tests for Phase 8b: Roadmaps, Rubric Scoring, Level Unlocks & Privacy
==========================================================================
Run with: python3 -m unittest tests/test_progress_and_levels.py -v
"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.rate_limit import SlidingWindowRateLimiter
from app.config import settings
from app.db.database import DatabaseManager
from app.llm.client import BaseLLMClient, MockLLMClient
from app.llm.schemas import (
    RegisterRequest,
    AddRoleRequest,
    QuestionFeedback,
    RubricScores,
    SaveSessionRequest,
)
from app.routes import ApiError
from app.routes.auth_routes import handle_register
from app.routes.role_routes import handle_create_role, handle_save_session
from app.services.roadmap_service import resolve_roadmap_for_role, get_preset_roles
from app.services.progress_service import (
    compute_session_content_score,
    save_session_and_evaluate_progression,
    FACIAL_SIGNAL_DISCLAIMER,
)


class FailingLLMClient(BaseLLMClient):
    def generate_custom_roadmap(self, role_name: str):
        raise RuntimeError("Simulated LLM outage")


def make_feedback(relevance: int, structure: int, specificity: int, clarity: int, secret_transcript: str = ""):
    return [
        QuestionFeedback(
            question_index=0,
            question_text="Describe your approach.",
            candidate_answer=secret_transcript,
            strengths=["Focused answer."],
            improvements=["Add metrics."],
            better_answer="Strong example answer.",
            rubric=RubricScores(
                relevance=relevance,
                structure=structure,
                specificity=specificity,
                clarity=clarity,
            ),
        )
    ]


class TestProgressAndLevels(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db = DatabaseManager(db_path=str(Path(self.tmpdir.name) / "test_prog.db"))
        self.limiter = SlidingWindowRateLimiter(max_attempts=20, window_seconds=60)
        res, _ = handle_register(
            self.db,
            RegisterRequest(name="Student", email="student@example.com", password="Password1"),
            limiter=self.limiter,
        )
        self.user = res["user"]

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_preset_and_custom_roadmap_with_fallback(self):
        presets = get_preset_roles()
        self.assertGreaterEqual(len(presets), 5)

        name, is_custom, roadmap = resolve_roadmap_for_role("software engineer", llm_client=MockLLMClient())
        self.assertEqual(name, "Software Engineer")
        self.assertFalse(is_custom)
        self.assertEqual(len(roadmap["Beginner"]), 4)
        self.assertEqual(len(roadmap["Professional"]), 4)

        # Custom role via MockLLMClient
        c_name, c_custom, c_roadmap = resolve_roadmap_for_role("Robotics Engineer", llm_client=MockLLMClient())
        self.assertEqual(c_name, "Robotics Engineer")
        self.assertTrue(c_custom)
        self.assertEqual(sum(len(v) for v in c_roadmap.values()), 16)

        # Custom role when LLM throws -> falls back gracefully to generic_template
        f_name, f_custom, f_roadmap = resolve_roadmap_for_role("Quantum Architect", llm_client=FailingLLMClient())
        self.assertEqual(f_name, "Quantum Architect")
        self.assertTrue(f_custom)
        self.assertEqual(len(f_roadmap["Beginner"]), 4)
        self.assertEqual(len(f_roadmap["Advanced"]), 4)

    def test_rubric_score_math_and_privacy_stripping(self):
        score_60, avg_60 = compute_session_content_score(make_feedback(3, 3, 3, 3))
        self.assertEqual(score_60, 60.0)
        self.assertEqual(avg_60["relevance"], 3.0)

        score_80, _ = compute_session_content_score(make_feedback(4, 4, 4, 4))
        self.assertEqual(score_80, 80.0)

        created = handle_create_role(self.db, self.user["id"], AddRoleRequest(role_name="Software Engineer"))
        role_id = created["role"]["id"]

        # Submit session with raw transcript & unwanted raw_frame blob -> both must be stripped before SQLite storage
        save_res = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role_id,
            level="Beginner",
            topic="Programming Basics",
            feedback_items=make_feedback(4, 4, 4, 4, secret_transcript="MY_PRIVATE_CANDIDATE_TRANSCRIPT_TEXT"),
            facial_summary={
                "dominant_signal": "Disengaged",
                "engaged_pct": 10.0,
                "disengaged_pct": 80.0,
                "raw_frame_base64": "SHOULD_BE_STRIPPED",
            },
            progression_cfg=settings.progression,
        )

        # Facial summary must NOT penalize score or topic coverage
        self.assertEqual(save_res["content_score"], 80.0)
        self.assertTrue(save_res["topic_covered"])
        self.assertEqual(save_res["facial_disclaimer"], FACIAL_SIGNAL_DISCLAIMER)

        sessions = self.db.list_sessions_for_role(self.user["id"], role_id)
        self.assertEqual(len(sessions), 1)
        stored_fb = sessions[0]["feedback"][0]
        self.assertNotIn("candidate_answer", stored_fb)
        self.assertNotIn("raw_frame_base64", sessions[0]["facial_summary"])

    def test_level_unlock_requires_all_topics_and_70_avg(self):
        created = handle_create_role(self.db, self.user["id"], AddRoleRequest(role_name="Software Engineer"))
        role_id = created["role"]["id"]
        beginner_topics = created["role"]["roadmap"]["Beginner"]

        # 1. Fail a topic (< 60%): score = 40%
        res_fail = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role_id,
            level="Beginner",
            topic=beginner_topics[0],
            feedback_items=make_feedback(2, 2, 2, 2),
        )
        self.assertFalse(res_fail["topic_covered"])

        # 2. Cover all 4 topics cleanly at 60% (avg = 60% < 70%) -> level must NOT unlock!
        for t in beginner_topics:
            r = save_session_and_evaluate_progression(
                db=self.db,
                user_id=self.user["id"],
                role_id=role_id,
                level="Beginner",
                topic=t,
                feedback_items=make_feedback(3, 3, 3, 3),  # 60%
            )
            self.assertTrue(r["topic_covered"])
            self.assertFalse(r["level_completed"])

        # Locked level cannot be practiced yet
        with self.assertRaises(ApiError) as locked_err:
            handle_save_session(
                self.db,
                self.user["id"],
                role_id,
                SaveSessionRequest(
                    level="Intermediate",
                    topic="Algorithms & Complexity",
                    feedback_per_question=make_feedback(4, 4, 4, 4),
                    facial_summary={},
                ),
            )
        self.assertEqual(locked_err.exception.status_code, 403)

        # 3. Last 3 sessions currently [60, 60, 60]. Add two 80% sessions -> last 3 = [60, 80, 80] = 73.33% >= 70%
        r_boost1 = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role_id,
            level="Beginner",
            topic=beginner_topics[0],
            feedback_items=make_feedback(4, 4, 4, 4),  # 80% -> last3 = [60,60,80]=66.67%
        )
        self.assertFalse(r_boost1["level_completed"])

        r_boost2 = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role_id,
            level="Beginner",
            topic=beginner_topics[1],
            feedback_items=make_feedback(4, 4, 4, 4),  # 80% -> last3 = [60,80,80]=73.33% >= 70%
        )
        self.assertTrue(r_boost2["level_completed"])
        self.assertEqual(r_boost2["unlocked_level"], "Intermediate")
        self.assertEqual(r_boost2["role"]["current_level"], "Intermediate")

        # Verify level statuses: Beginner=Completed, Intermediate=Current, Advanced=Locked
        statuses = {lvl["level"]: lvl["status"] for lvl in r_boost2["role"]["roadmap_levels"]}
        self.assertEqual(statuses["Beginner"], "Completed")
        self.assertEqual(statuses["Intermediate"], "Current")
        self.assertEqual(statuses["Advanced"], "Locked")

        # 4. Redoing completed level (Beginner) does NOT downgrade current_level
        redo = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role_id,
            level="Beginner",
            topic=beginner_topics[0],
            feedback_items=make_feedback(4, 4, 4, 4),
        )
        self.assertEqual(redo["role"]["current_level"], "Intermediate")

    def test_immediate_unlock_when_all_topics_covered_below_window(self):
        custom_roadmap = {
            "Beginner": ["Topic A", "Topic B"],
            "Intermediate": ["Topic C", "Topic D"],
            "Advanced": ["Topic E", "Topic F"],
            "Professional": ["Topic G", "Topic H"],
        }
        role = self.db.create_user_role(
            user_id=self.user["id"],
            role_name="Compact Role",
            is_custom=True,
            roadmap_dict=custom_roadmap,
        )
        cfg = dict(settings.progression)
        cfg["level_avg_window_sessions"] = 3
        cfg["allow_immediate_unlock_below_window"] = True

        # Cover both topics in 2 sessions (< 3 window) with mean 80% -> immediate unlock
        r1 = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role["id"],
            level="Beginner",
            topic="Topic A",
            feedback_items=make_feedback(4, 4, 4, 4),
            progression_cfg=cfg,
        )
        self.assertFalse(r1["level_completed"])

        r2 = save_session_and_evaluate_progression(
            db=self.db,
            user_id=self.user["id"],
            role_id=role["id"],
            level="Beginner",
            topic="Topic B",
            feedback_items=make_feedback(4, 4, 4, 4),
            progression_cfg=cfg,
        )
        self.assertTrue(r2["level_completed"])
        self.assertEqual(r2["unlocked_level"], "Intermediate")


if __name__ == "__main__":
    unittest.main()
