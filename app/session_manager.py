"""
InterviewAce Ephemeral In-Memory Session Manager
================================================
Stores active interview sessions in RAM. Enforces turn limits and transcript caps.
Computes 0-100 content scores from the 4-dimension rubric returned on summary.
"""

import uuid
import time
from typing import Dict, Any, Optional, List

from app.llm.schemas import InterviewSetupRequest, InterviewerAction, InterviewSummaryResponse
from app.llm.client import MockLLMClient, BaseLLMClient
from app.services.progress_service import compute_session_content_score

MAX_TRANSCRIPT_CHARS = 2500
MAX_TURNS_PER_SESSION = 15


class InterviewSession:
    def __init__(self, session_id: str, config: InterviewSetupRequest, initial_question: str):
        self.session_id = session_id
        self.role = config.role
        self.topic = config.topic
        self.level = config.difficulty or config.level or "Intermediate"
        self.difficulty = self.level
        self.num_questions = config.num_questions
        self.max_followups = config.max_followups

        self.current_question_index = 0
        self.current_followup_count = 0
        self.turn_count = 0
        self.is_completed = False
        self.created_at = time.time()

        self.history: List[Dict[str, Any]] = [
            {
                "question_index": 0,
                "question_text": initial_question,
                "answers": [],
                "followup_questions": [],
            }
        ]


class SessionManager:
    def __init__(self, llm_client: Optional[BaseLLMClient] = None):
        self._sessions: Dict[str, InterviewSession] = {}
        self.llm_client = llm_client or MockLLMClient()

    def create_session(self, config: InterviewSetupRequest) -> Dict[str, Any]:
        session_id = f"sess_{uuid.uuid4().hex[:8]}"
        effective_level = config.difficulty or config.level or "Intermediate"
        initial_question = self.llm_client.generate_first_question(
            role=config.role, topic=config.topic, difficulty=effective_level
        )

        session = InterviewSession(session_id, config, initial_question)
        self._sessions[session_id] = session

        return {
            "session_id": session_id,
            "role": session.role,
            "topic": session.topic,
            "level": session.level,
            "difficulty": session.difficulty,
            "total_questions": session.num_questions,
            "question_index": 0,
            "question": initial_question,
            "is_followup": False,
            "followup_count": 0,
        }

    def get_session(self, session_id: str) -> Optional[InterviewSession]:
        return self._sessions.get(session_id)

    def process_answer(self, session_id: str, raw_transcript: str) -> InterviewerAction:
        session = self.get_session(session_id)
        if not session:
            return InterviewerAction(
                action="end",
                question="Session expired or not found.",
                reason="Session ID not found in memory.",
                is_fallback=True,
            )

        if session.is_completed or session.turn_count >= MAX_TURNS_PER_SESSION:
            return InterviewerAction(
                action="end",
                question="Practice interview completed.",
                reason="Maximum turns reached or session closed.",
                is_fallback=True,
            )

        sanitized_transcript = raw_transcript.strip()[:MAX_TRANSCRIPT_CHARS]
        session.turn_count += 1

        current_entry = session.history[-1]
        current_entry["answers"].append(sanitized_transcript)

        is_last = session.current_question_index >= session.num_questions - 1

        action_decision = self.llm_client.evaluate_answer(
            role=session.role,
            topic=session.topic,
            difficulty=session.level,
            question_text=current_entry["question_text"],
            transcript=sanitized_transcript,
            followup_count=session.current_followup_count,
            max_followups=session.max_followups,
            is_last_question=is_last,
        )

        if action_decision.action == "follow_up":
            session.current_followup_count += 1
            current_entry["followup_questions"].append(action_decision.question)
            action_decision.question_index = session.current_question_index
            action_decision.followup_count = session.current_followup_count
            return action_decision

        elif action_decision.action == "next_question":
            session.current_question_index += 1
            session.current_followup_count = 0

            if isinstance(self.llm_client, MockLLMClient):
                next_q = self.llm_client.get_main_question_by_index(
                    role=session.role,
                    topic=session.topic,
                    difficulty=session.level,
                    index=session.current_question_index,
                )
            else:
                next_q = self.llm_client.generate_first_question(
                    role=session.role,
                    topic=session.topic,
                    difficulty=session.level,
                )

            session.history.append(
                {
                    "question_index": session.current_question_index,
                    "question_text": next_q,
                    "answers": [],
                    "followup_questions": [],
                }
            )

            action_decision.question = next_q
            action_decision.question_index = session.current_question_index
            action_decision.followup_count = 0
            return action_decision

        else:
            session.is_completed = True
            action_decision.question_index = session.current_question_index
            return action_decision

    def generate_summary(self, session_id: str) -> InterviewSummaryResponse:
        session = self.get_session(session_id)
        if not session:
            raise KeyError(f"Session '{session_id}' not found.")

        feedbacks = self.llm_client.generate_summary_feedback(
            role=session.role,
            topic=session.topic,
            difficulty=session.level,
            qa_history=session.history,
        )

        content_score, rubric_avg = compute_session_content_score(feedbacks)
        total_followups = sum(len(item.get("followup_questions", [])) for item in session.history)

        return InterviewSummaryResponse(
            session_id=session.session_id,
            role=session.role,
            topic=session.topic,
            difficulty=session.difficulty,
            level=session.level,
            total_questions=len(session.history),
            total_followups=total_followups,
            content_score=content_score,
            rubric_average=rubric_avg,
            feedback_per_question=feedbacks,
            is_fallback=isinstance(self.llm_client, MockLLMClient),
        )
