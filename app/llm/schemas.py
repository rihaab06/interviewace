"""
InterviewAce Pydantic Schemas
=============================
Defines structured request and response contracts for:
  - Text-only AI interviewer loop & 4-dimension rubric feedback
  - Authentication (register, login, user profile)
  - Job roles, level-based roadmaps, topic progress, and saved session records
Provides full Pydantic v2 support with standard-library dataclass fallback.
"""

from typing import List, Literal, Optional, Dict, Any

try:
    from pydantic import BaseModel, Field
    HAS_PYDANTIC = True
except ImportError:
    HAS_PYDANTIC = False
    from dataclasses import dataclass, field, asdict


if HAS_PYDANTIC:
    class RubricScores(BaseModel):
        relevance: int = Field(default=3, ge=1, le=5)
        structure: int = Field(default=3, ge=1, le=5)
        specificity: int = Field(default=3, ge=1, le=5)
        clarity: int = Field(default=3, ge=1, le=5)

    class InterviewSetupRequest(BaseModel):
        role: str = "Software Engineer"
        topic: str = "Python"
        level: Literal["Beginner", "Intermediate", "Advanced", "Professional"] = "Intermediate"
        difficulty: Optional[Literal["Beginner", "Intermediate", "Advanced", "Professional"]] = None
        num_questions: int = Field(default=3, ge=1, le=6)
        max_followups: int = Field(default=1, ge=0, le=3)

    class CandidateAnswerRequest(BaseModel):
        session_id: str
        transcript: str

    class InterviewerAction(BaseModel):
        action: Literal["follow_up", "next_question", "end"]
        question: str
        reason: str
        question_index: int = 0
        followup_count: int = 0
        is_fallback: bool = False

    class QuestionFeedback(BaseModel):
        question_index: int
        question_text: str
        candidate_answer: str = ""
        strengths: List[str]
        improvements: List[str]
        better_answer: str
        rubric: RubricScores = Field(default_factory=RubricScores)

    class InterviewSummaryRequest(BaseModel):
        session_id: str

    class InterviewSummaryResponse(BaseModel):
        session_id: str
        role: str
        topic: str
        difficulty: str
        level: str = "Intermediate"
        total_questions: int
        total_followups: int
        content_score: float = 0.0
        rubric_average: Dict[str, float] = Field(default_factory=dict)
        feedback_per_question: List[QuestionFeedback]
        is_fallback: bool = False
        notice: str = "Content feedback is AI-generated based strictly on candidate transcripts and may be imperfect."

    # --- Auth Schemas ---
    class RegisterRequest(BaseModel):
        name: str = Field(..., min_length=2, max_length=120)
        email: str = Field(..., min_length=5, max_length=255)
        password: str = Field(..., min_length=8, max_length=128)

    class LoginRequest(BaseModel):
        email: str = Field(..., min_length=5, max_length=255)
        password: str = Field(..., min_length=1, max_length=128)

    class UserResponse(BaseModel):
        id: int
        name: str
        email: str
        created_at: str

    # --- Role & Progress Schemas ---
    class CustomRoadmapSchema(BaseModel):
        Beginner: List[str] = Field(..., min_length=4, max_length=4)
        Intermediate: List[str] = Field(..., min_length=4, max_length=4)
        Advanced: List[str] = Field(..., min_length=4, max_length=4)
        Professional: List[str] = Field(..., min_length=4, max_length=4)

    class AddRoleRequest(BaseModel):
        role_name: str = Field(..., min_length=2, max_length=120)

    class TopicProgressItem(BaseModel):
        id: int
        level: str
        topic: str
        covered: bool
        best_score: float

    class UserRoleResponse(BaseModel):
        id: int
        user_id: int
        role_name: str
        current_level: str
        is_custom: bool
        roadmap: Dict[str, List[str]]
        total_topics: int
        covered_topics: int
        progress_percent: float
        sessions_count: int
        last_practiced_at: Optional[str] = None
        created_at: str

    class SaveSessionRequest(BaseModel):
        level: Literal["Beginner", "Intermediate", "Advanced", "Professional"]
        topic: str = Field(..., min_length=1, max_length=200)
        feedback_per_question: List[QuestionFeedback]
        facial_summary: Dict[str, Any] = Field(default_factory=dict)

    class SessionRecordResponse(BaseModel):
        id: int
        user_role_id: int
        level: str
        topic: str
        content_score: float
        rubric: Dict[str, float]
        facial_summary: Dict[str, Any]
        feedback: List[Dict[str, Any]]
        created_at: str

else:
    class _DataclassMixin:
        def dict(self) -> Dict[str, Any]:
            return asdict(self)  # type: ignore

        def model_dump(self) -> Dict[str, Any]:
            return asdict(self)  # type: ignore

    @dataclass
    class RubricScores(_DataclassMixin):
        relevance: int = 3
        structure: int = 3
        specificity: int = 3
        clarity: int = 3

        def __post_init__(self):
            for k in ("relevance", "structure", "specificity", "clarity"):
                val = getattr(self, k)
                if not isinstance(val, (int, float)) or val < 1 or val > 5:
                    raise ValueError(f"Rubric score '{k}' must be between 1 and 5.")
                setattr(self, k, int(val))

    @dataclass
    class InterviewSetupRequest(_DataclassMixin):
        role: str = "Software Engineer"
        topic: str = "Python"
        level: str = "Intermediate"
        difficulty: Optional[str] = None
        num_questions: int = 3
        max_followups: int = 1

    @dataclass
    class CandidateAnswerRequest(_DataclassMixin):
        session_id: str
        transcript: str

    @dataclass
    class InterviewerAction(_DataclassMixin):
        action: str
        question: str
        reason: str
        question_index: int = 0
        followup_count: int = 0
        is_fallback: bool = False

    @dataclass
    class QuestionFeedback(_DataclassMixin):
        question_index: int
        question_text: str
        candidate_answer: str = ""
        strengths: List[str] = field(default_factory=list)
        improvements: List[str] = field(default_factory=list)
        better_answer: str = ""
        rubric: RubricScores = field(default_factory=RubricScores)

    @dataclass
    class InterviewSummaryRequest(_DataclassMixin):
        session_id: str

    @dataclass
    class InterviewSummaryResponse(_DataclassMixin):
        session_id: str
        role: str
        topic: str
        difficulty: str
        level: str = "Intermediate"
        total_questions: int = 0
        total_followups: int = 0
        content_score: float = 0.0
        rubric_average: Dict[str, float] = field(default_factory=dict)
        feedback_per_question: List[QuestionFeedback] = field(default_factory=list)
        is_fallback: bool = False
        notice: str = "Content feedback is AI-generated based strictly on candidate transcripts and may be imperfect."

    @dataclass
    class RegisterRequest(_DataclassMixin):
        name: str
        email: str
        password: str

    @dataclass
    class LoginRequest(_DataclassMixin):
        email: str
        password: str

    @dataclass
    class UserResponse(_DataclassMixin):
        id: int
        name: str
        email: str
        created_at: str

    @dataclass
    class CustomRoadmapSchema(_DataclassMixin):
        Beginner: List[str]
        Intermediate: List[str]
        Advanced: List[str]
        Professional: List[str]

        def __post_init__(self):
            for lvl in ("Beginner", "Intermediate", "Advanced", "Professional"):
                items = getattr(self, lvl)
                if not isinstance(items, list) or len(items) != 4 or not all(isinstance(x, str) and x.strip() for x in items):
                    raise ValueError(f"Level '{lvl}' must contain exactly 4 non-empty topic strings.")

    @dataclass
    class AddRoleRequest(_DataclassMixin):
        role_name: str

    @dataclass
    class TopicProgressItem(_DataclassMixin):
        id: int
        level: str
        topic: str
        covered: bool
        best_score: float

    @dataclass
    class UserRoleResponse(_DataclassMixin):
        id: int
        user_id: int
        role_name: str
        current_level: str
        is_custom: bool
        roadmap: Dict[str, List[str]]
        total_topics: int
        covered_topics: int
        progress_percent: float
        sessions_count: int
        last_practiced_at: Optional[str] = None
        created_at: str = ""

    @dataclass
    class SaveSessionRequest(_DataclassMixin):
        level: str
        topic: str
        feedback_per_question: List[QuestionFeedback]
        facial_summary: Dict[str, Any] = field(default_factory=dict)

    @dataclass
    class SessionRecordResponse(_DataclassMixin):
        id: int
        user_role_id: int
        level: str
        topic: str
        content_score: float
        rubric: Dict[str, float]
        facial_summary: Dict[str, Any]
        feedback: List[Dict[str, Any]]
        created_at: str
