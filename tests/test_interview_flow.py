"""
Unit Tests for InterviewAce Interview Logic & Mock LLM Flow
===========================================================
Executes full interview loop tests without any external API calls.
Can be executed with: python3 -m unittest tests/test_interview_flow.py
"""

import unittest
import sys
from pathlib import Path

# Add project root to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.llm.schemas import InterviewSetupRequest, CandidateAnswerRequest, InterviewerAction
from app.session_manager import SessionManager, MAX_TRANSCRIPT_CHARS
from app.llm.client import MockLLMClient

class TestInterviewFlow(unittest.TestCase):
    def setUp(self):
        self.mock_client = MockLLMClient()
        self.manager = SessionManager(llm_client=self.mock_client)

    def test_start_session(self):
        config = InterviewSetupRequest(
            role="Software Engineer",
            topic="Python",
            difficulty="Intermediate",
            num_questions=3,
            max_followups=1,
        )
        init_data = self.manager.create_session(config)

        self.assertIn("session_id", init_data)
        self.assertEqual(init_data["role"], "Software Engineer")
        self.assertEqual(init_data["topic"], "Python")
        self.assertEqual(init_data["question_index"], 0)
        self.assertTrue(len(init_data["question"]) > 10)
        self.assertIn("copy", init_data["question"].lower())

    def test_short_answer_triggers_followup(self):
        config = InterviewSetupRequest(
            role="Software Engineer",
            topic="Python",
            difficulty="Intermediate",
            num_questions=3,
            max_followups=1,
        )
        init_data = self.manager.create_session(config)
        session_id = init_data["session_id"]

        # Submit a brief 5-word answer
        brief_answer = "Shallow copy copies the container."
        action = self.manager.process_answer(session_id, brief_answer)

        self.assertEqual(action.action, "follow_up")
        self.assertEqual(action.followup_count, 1)
        self.assertTrue(len(action.question) > 10)
        self.assertTrue("under 10 words" in action.reason.lower() or "brief" in action.reason.lower())

    def test_max_followups_cap_enforced(self):
        config = InterviewSetupRequest(
            role="Software Engineer",
            topic="Python",
            difficulty="Intermediate",
            num_questions=3,
            max_followups=1, # At most 1 follow-up allowed
        )
        init_data = self.manager.create_session(config)
        session_id = init_data["session_id"]

        # Turn 1: Brief answer -> triggers follow-up 1
        action1 = self.manager.process_answer(session_id, "Very short response.")
        self.assertEqual(action1.action, "follow_up")
        self.assertEqual(action1.followup_count, 1)

        # Turn 2: Even with brief answer, max_followups is reached -> must advance to next question
        action2 = self.manager.process_answer(session_id, "Still brief.")
        self.assertEqual(action2.action, "next_question")
        self.assertEqual(action2.question_index, 1)
        self.assertEqual(action2.followup_count, 0)

    def test_complete_interview_lifecycle_to_end(self):
        config = InterviewSetupRequest(
            role="Software Engineer",
            topic="DSA",
            difficulty="Intermediate",
            num_questions=2,
            max_followups=0, # No follow-ups to test direct question stepping
        )
        init_data = self.manager.create_session(config)
        session_id = init_data["session_id"]

        # Detailed answer to Question 0
        ans1 = "We can insert all array elements into a hash set in O(n) time, and then for each element, check if element minus one exists to identify the sequence beginning."
        action1 = self.manager.process_answer(session_id, ans1)
        self.assertEqual(action1.action, "next_question")
        self.assertEqual(action1.question_index, 1)

        # Detailed answer to Question 1 (Final question)
        ans2 = "For the LRU cache, we combine a doubly linked list with a hash map pointing to list nodes so eviction and updates are both O(1)."
        action2 = self.manager.process_answer(session_id, ans2)
        self.assertEqual(action2.action, "end")

        # Verify summary generation
        summary = self.manager.generate_summary(session_id)
        self.assertEqual(summary.session_id, session_id)
        self.assertEqual(len(summary.feedback_per_question), 2)
        self.assertTrue(len(summary.feedback_per_question[0].strengths) >= 2)
        self.assertTrue(len(summary.feedback_per_question[0].improvements) >= 2)
        self.assertTrue(len(summary.feedback_per_question[0].better_answer) > 20)

    def test_transcript_safety_truncation(self):
        config = InterviewSetupRequest(
            role="Software Engineer",
            topic="Python",
            difficulty="Beginner",
            num_questions=1,
            max_followups=0,
        )
        init_data = self.manager.create_session(config)
        session_id = init_data["session_id"]

        # Oversized 5,000 char spam string
        long_spam = "A" * 5000
        action = self.manager.process_answer(session_id, long_spam)

        session = self.manager.get_session(session_id)
        recorded_ans = session.history[0]["answers"][0]
        self.assertLessEqual(len(recorded_ans), MAX_TRANSCRIPT_CHARS)

if __name__ == "__main__":
    unittest.main()
