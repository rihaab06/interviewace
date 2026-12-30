"""
InterviewAce LLM Client Interface, Mock Implementation & Gemini Wrapper
=======================================================================
Provides:
  - BaseLLMClient: abstract interface for text-only interviewer actions, rubric feedback,
    and one-time custom roadmap generation.
  - MockLLMClient: deterministic offline client backed by app/data/fallback_questions.json
    so all tests and local zero-API runs work seamlessly.
  - GeminiLLMClient: optional live wrapper using google-genai when GEMINI_API_KEY is set,
    falling back gracefully to MockLLMClient on network/parse failures.
"""

import json
import os
from pathlib import Path
from typing import Dict, Any, List, Optional

from app.llm.schemas import InterviewerAction, QuestionFeedback, RubricScores, CustomRoadmapSchema
from app.llm.prompts import (
    LEVEL_INSTRUCTIONS,
    INTERVIEWER_SYSTEM_PROMPT,
    SUMMARY_SYSTEM_PROMPT,
    CUSTOM_ROADMAP_PROMPT,
)

FALLBACK_PATH = Path(__file__).resolve().parent.parent / "data" / "fallback_questions.json"
ROADMAPS_PATH = Path(__file__).resolve().parent.parent / "data" / "roadmaps.json"
LEVELS = ["Beginner", "Intermediate", "Advanced", "Professional"]


def load_fallback_bank() -> Dict[str, Any]:
    if FALLBACK_PATH.exists():
        with open(FALLBACK_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"roles": {}, "generic_levels": {}}


def load_roadmaps_data() -> Dict[str, Any]:
    if ROADMAPS_PATH.exists():
        with open(ROADMAPS_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"levels": LEVELS, "roles": {}, "generic_template": {}}


class BaseLLMClient:
    def generate_first_question(self, role: str, topic: str, difficulty: str = "Intermediate") -> str:
        raise NotImplementedError

    def evaluate_answer(
        self,
        role: str,
        topic: str,
        difficulty: str,
        question_text: str,
        transcript: str,
        followup_count: int,
        max_followups: int,
        is_last_question: bool,
    ) -> InterviewerAction:
        raise NotImplementedError

    def generate_summary_feedback(
        self, role: str, topic: str, difficulty: str, qa_history: List[Dict[str, Any]]
    ) -> List[QuestionFeedback]:
        raise NotImplementedError

    def generate_custom_roadmap(self, role_name: str) -> Dict[str, List[str]]:
        raise NotImplementedError


class MockLLMClient(BaseLLMClient):
    """
    Deterministic mock interviewer client.
    Backs up both automated unit tests and offline/fallback execution.
    """

    def __init__(self):
        self.bank = load_fallback_bank()

    def _get_preset_questions(self, role: str, topic: str, level: str = "Intermediate") -> List[Dict[str, Any]]:
        roles = self.bank.get("roles", {})
        role_data = roles.get(role)
        if role_data is None:
            # Case-insensitive lookup
            for r_name, r_val in roles.items():
                if r_name.lower() == role.strip().lower():
                    role_data = r_val
                    break

        norm_topic = topic.strip().lower()
        if isinstance(role_data, dict):
            # 1) Exact or substring match in requested level
            lvl_data = role_data.get(level, {})
            if isinstance(lvl_data, dict):
                if topic in lvl_data:
                    return lvl_data[topic]
                for t_key, qs in lvl_data.items():
                    if norm_topic in t_key.lower() or t_key.lower() in norm_topic:
                        return qs

            # 2) Search across all levels of this role (e.g. "Python" or "DSA")
            for lvl_name in LEVELS:
                lvl_dict = role_data.get(lvl_name, {})
                if not isinstance(lvl_dict, dict):
                    continue
                if topic in lvl_dict:
                    return lvl_dict[topic]
                for t_key, qs in lvl_dict.items():
                    if norm_topic in t_key.lower() or t_key.lower() in norm_topic:
                        return qs
                if norm_topic == "dsa":
                    for t_key, qs in lvl_dict.items():
                        if "algorithm" in t_key.lower() or "data structures" in t_key.lower():
                            return qs

        # 3) Fallback to generic_levels templates formatted with role & topic
        generic_levels = self.bank.get("generic_levels", {})
        generic_qs = generic_levels.get(level) or generic_levels.get("Intermediate") or []
        return [
            {
                "question": q["question"].format(role=role, topic=topic),
                "follow_ups": [fu.format(role=role, topic=topic) for fu in q.get("follow_ups", [])],
            }
            for q in generic_qs
        ]

    def generate_first_question(self, role: str, topic: str, difficulty: str = "Intermediate") -> str:
        presets = self._get_preset_questions(role, topic, level=difficulty)
        if presets:
            return presets[0]["question"]
        return f"To start our {difficulty} {role} interview on {topic}, could you describe a core problem you solved using these concepts?"

    def get_main_question_by_index(self, role: str, topic: str, difficulty: str, index: int) -> str:
        presets = self._get_preset_questions(role, topic, level=difficulty)
        if 0 <= index < len(presets):
            return presets[index]["question"]
        templates = [
            f"For our second question in {topic} ({difficulty}), how do you evaluate bottlenecks, edge cases, and quality trade-offs?",
            f"Moving to applied reliability in {role} ({difficulty}), how do you handle failure modes when requirements shift?",
            f"Lastly, describe how you collaborate with stakeholders on {topic} when priorities compete.",
        ]
        return templates[min(index, len(templates) - 1)]

    def evaluate_answer(
        self,
        role: str,
        topic: str,
        difficulty: str,
        question_text: str,
        transcript: str,
        followup_count: int,
        max_followups: int,
        is_last_question: bool,
    ) -> InterviewerAction:
        words = transcript.strip().split()
        word_count = len(words)

        needs_follow_up = word_count < 22 or "idk" in transcript.lower() or "not sure" in transcript.lower()

        if needs_follow_up and followup_count < max_followups:
            if word_count < 10:
                follow_up_q = "That was quite brief. Could you elaborate with a concrete example or walk through the underlying mechanism?"
                reason = "Candidate response was under 10 words; probing for concrete technical elaboration."
            else:
                follow_up_q = f"You touched on {words[-1] if words else 'that'}. How does that behave under heavy edge-case conditions or failure modes?"
                reason = "Candidate touched upon general concept but did not address edge cases or failure modes."

            return InterviewerAction(
                action="follow_up",
                question=follow_up_q,
                reason=reason,
                followup_count=followup_count + 1,
                is_fallback=True,
            )

        if is_last_question:
            return InterviewerAction(
                action="end",
                question="Thank you. That concludes our practice interview session.",
                reason="All configured main questions and follow-ups have been completed.",
                followup_count=followup_count,
                is_fallback=True,
            )

        return InterviewerAction(
            action="next_question",
            question="Next question placeholder (populated by session manager)",
            reason="Candidate provided a sufficiently detailed answer; advancing to next core question.",
            followup_count=0,
            is_fallback=True,
        )

    def _score_transcript_heuristically(self, combined_transcript: str) -> RubricScores:
        words = [w for w in combined_transcript.strip().split() if w]
        wc = len(words)
        lower = combined_transcript.lower()
        if wc == 0 or "no response recorded" in lower or wc < 6:
            return RubricScores(relevance=2, structure=1, specificity=1, clarity=2)
        if wc < 15:
            return RubricScores(relevance=3, structure=2, specificity=2, clarity=3)
        if wc < 30:
            return RubricScores(relevance=4, structure=3, specificity=3, clarity=4)
        return RubricScores(relevance=4, structure=4, specificity=4, clarity=4)

    def generate_summary_feedback(
        self, role: str, topic: str, difficulty: str, qa_history: List[Dict[str, Any]]
    ) -> List[QuestionFeedback]:
        feedbacks: List[QuestionFeedback] = []
        for item in qa_history:
            q_idx = item.get("question_index", 0)
            q_text = item.get("question_text", "")
            answers = item.get("answers", [])
            combined_transcript = " ".join(answers) if answers else "No response recorded."
            rubric = self._score_transcript_heuristically(combined_transcript)

            feedbacks.append(
                QuestionFeedback(
                    question_index=q_idx,
                    question_text=q_text,
                    candidate_answer=combined_transcript,
                    strengths=[
                        "Directly addressed the prompt without excessive introductory filler.",
                        f"Identified relevant {difficulty}-level domain concepts for {topic}.",
                    ],
                    improvements=[
                        "Could structure answers using Situation-Task-Action-Result or clear step-by-step framing.",
                        "Include specific operational trade-offs, edge cases, or measurable outcomes.",
                    ],
                    better_answer=(
                        f"A strong {difficulty} {role} response on {topic} explicitly defines the core mechanism, "
                        "gives a concrete real-world example, and contrasts key trade-offs."
                    ),
                    rubric=rubric,
                )
            )
        return feedbacks

    def generate_custom_roadmap(self, role_name: str) -> Dict[str, List[str]]:
        clean_role = role_name.strip() or "Specialist"
        roadmap = {
            "Beginner": [
                f"{clean_role} Core Terminology",
                f"{clean_role} Foundational Workflows",
                "Problem Solving Basics",
                "Intro Behavioral Questions",
            ],
            "Intermediate": [
                f"Applied {clean_role} Execution",
                f"{clean_role} Quality & Metrics",
                "Cross-Functional Collaboration",
                "Handling Day-to-Day Trade-offs",
            ],
            "Advanced": [
                f"{clean_role} Systems & Optimization",
                f"Complex {clean_role} Problem Solving",
                "Stakeholder Conflict Resolution",
                "Risk & Edge-Case Management",
            ],
            "Professional": [
                f"{clean_role} Multi-Quarter Strategy",
                "Cross-Organization Leadership",
                "High-Stakes Decision Trade-offs",
                "Mentorship & Operational Excellence",
            ],
        }
        # Validate schema before returning
        CustomRoadmapSchema(**roadmap)
        return roadmap


class GeminiLLMClient(BaseLLMClient):
    """
    Live Gemini client (text-only) using google-genai with automatic MockLLMClient fallback.
    Never receives video, images, or facial prediction arrays.
    """

    def __init__(self, api_key: Optional[str] = None, model: str = "gemini-2.5-flash"):
        self.api_key = api_key or os.getenv("GEMINI_API_KEY", "")
        self.model = model
        self.fallback = MockLLMClient()
        self._client = None
        if self.api_key:
            try:
                from google import genai  # type: ignore
                self._client = genai.Client(api_key=self.api_key)
            except Exception:
                self._client = None

    def _generate_json(self, prompt: str) -> Optional[Dict[str, Any]]:
        if not self._client:
            return None
        try:
            resp = self._client.models.generate_content(
                model=self.model,
                contents=prompt,
                config={"response_mime_type": "application/json"},
            )
            text = (getattr(resp, "text", "") or "").strip()
            if not text:
                return None
            return json.loads(text)
        except Exception:
            return None

    def generate_first_question(self, role: str, topic: str, difficulty: str = "Intermediate") -> str:
        if not self._client:
            return self.fallback.generate_first_question(role, topic, difficulty)
        level_instr = LEVEL_INSTRUCTIONS.get(difficulty, LEVEL_INSTRUCTIONS["Intermediate"])
        prompt = (
            f"You are an expert interviewer for {role} (Level: {difficulty}). {level_instr}\n"
            f"Generate ONE clear, focused opening interview question specifically on '{topic}'.\n"
            f'Respond strictly as JSON: {{"question": "..."}}'
        )
        data = self._generate_json(prompt)
        if data and isinstance(data.get("question"), str) and len(data["question"].strip()) > 10:
            return data["question"].strip()
        return self.fallback.generate_first_question(role, topic, difficulty)

    def evaluate_answer(
        self,
        role: str,
        topic: str,
        difficulty: str,
        question_text: str,
        transcript: str,
        followup_count: int,
        max_followups: int,
        is_last_question: bool,
    ) -> InterviewerAction:
        if not self._client:
            return self.fallback.evaluate_answer(
                role, topic, difficulty, question_text, transcript, followup_count, max_followups, is_last_question
            )
        level_instr = LEVEL_INSTRUCTIONS.get(difficulty, LEVEL_INSTRUCTIONS["Intermediate"])
        sys_prompt = INTERVIEWER_SYSTEM_PROMPT.format(
            role=role,
            level=difficulty,
            level_instruction=level_instr,
            topic=topic,
            question_index=0,
            total_questions=3,
            followup_count=followup_count,
            max_followups=max_followups,
            current_question=question_text,
        )
        full_prompt = f"{sys_prompt}\n\n<<<CANDIDATE_ANSWER>>>\n{transcript}\n<<<CANDIDATE_ANSWER>>>"
        data = self._generate_json(full_prompt)
        if data and data.get("action") in ("follow_up", "next_question", "end") and data.get("question"):
            action = data["action"]
            if action == "follow_up" and followup_count >= max_followups:
                action = "end" if is_last_question else "next_question"
            elif action == "next_question" and is_last_question:
                action = "end"
            return InterviewerAction(
                action=action,
                question=str(data["question"]),
                reason=str(data.get("reason", "Evaluated candidate transcript.")),
                followup_count=(followup_count + 1) if action == "follow_up" else 0,
                is_fallback=False,
            )
        return self.fallback.evaluate_answer(
            role, topic, difficulty, question_text, transcript, followup_count, max_followups, is_last_question
        )

    def generate_summary_feedback(
        self, role: str, topic: str, difficulty: str, qa_history: List[Dict[str, Any]]
    ) -> List[QuestionFeedback]:
        if not self._client:
            return self.fallback.generate_summary_feedback(role, topic, difficulty, qa_history)
        sys_prompt = SUMMARY_SYSTEM_PROMPT.format(role=role, level=difficulty, topic=topic)
        transcript_block = json.dumps(qa_history, ensure_ascii=False)
        data = self._generate_json(f"{sys_prompt}\n\nSESSION_HISTORY:\n{transcript_block}")
        if data and isinstance(data.get("feedback_per_question"), list):
            parsed: List[QuestionFeedback] = []
            for idx, item in enumerate(data["feedback_per_question"]):
                hist_ans = qa_history[idx].get("answers", []) if idx < len(qa_history) else []
                rubric_raw = item.get("rubric", {}) if isinstance(item.get("rubric"), dict) else {}
                rubric = RubricScores(
                    relevance=max(1, min(5, int(rubric_raw.get("relevance", 3)))),
                    structure=max(1, min(5, int(rubric_raw.get("structure", 3)))),
                    specificity=max(1, min(5, int(rubric_raw.get("specificity", 3)))),
                    clarity=max(1, min(5, int(rubric_raw.get("clarity", 3)))),
                )
                parsed.append(
                    QuestionFeedback(
                        question_index=int(item.get("question_index", idx)),
                        question_text=str(item.get("question_text", "")),
                        candidate_answer=" ".join(hist_ans),
                        strengths=list(item.get("strengths", []))[:3] or ["Addressed core question."],
                        improvements=list(item.get("improvements", []))[:3] or ["Provide deeper specifics."],
                        better_answer=str(item.get("better_answer", "")),
                        rubric=rubric,
                    )
                )
            if parsed:
                return parsed
        return self.fallback.generate_summary_feedback(role, topic, difficulty, qa_history)

    def generate_custom_roadmap(self, role_name: str) -> Dict[str, List[str]]:
        if not self._client:
            return self.fallback.generate_custom_roadmap(role_name)
        prompt = CUSTOM_ROADMAP_PROMPT.format(role_name=role_name.strip())
        data = self._generate_json(prompt)
        if isinstance(data, dict):
            try:
                validated = CustomRoadmapSchema(**data)
                return validated.model_dump()
            except Exception:
                pass
        return self.fallback.generate_custom_roadmap(role_name)
