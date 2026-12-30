"""
Idempotent Demo Data Seeder for InterviewAce
============================================
Creates a single demo account (`demo@interviewace.local` / `DemoPass123`)
with sample Software Engineer progress ONLY if that demo user does not
already exist. Never deletes or overwrites real user accounts.

Usage:
  python seed_demo.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.auth.security import hash_password
from app.db.database import DatabaseManager, default_db
from app.llm.schemas import QuestionFeedback, RubricScores
from app.services.progress_service import save_session_and_evaluate_progression
from app.services.roadmap_service import resolve_roadmap_for_role

DEMO_EMAIL = "demo@interviewace.local"
DEMO_PASSWORD = "DemoPass123"
DEMO_NAME = "Demo Candidate"


def seed_demo_data(db: DatabaseManager = default_db) -> bool:
    """
    Idempotently seed demo user and sample role sessions.
    Returns True if created, False if demo user already existed (no changes made).
    """
    existing = db.get_user_by_email(DEMO_EMAIL)
    if existing is not None:
        return False

    pw_hash = hash_password(DEMO_PASSWORD)
    user = db.create_user(name=DEMO_NAME, email=DEMO_EMAIL, password_hash=pw_hash)
    user_id = user["id"]

    canonical_name, is_custom, roadmap = resolve_roadmap_for_role("Software Engineer")
    role = db.create_user_role(
        user_id=user_id,
        role_name=canonical_name,
        is_custom=is_custom,
        roadmap_dict=roadmap,
    )
    role_id = role["id"]

    # Seed two completed Beginner sessions (scores + feedback + numeric facial summary, NO transcripts)
    sample_topics = roadmap["Beginner"][:2]
    for idx, topic in enumerate(sample_topics):
        save_session_and_evaluate_progression(
            db,
            user_id=user_id,
            role_id=role_id,
            level="Beginner",
            topic=topic,
            feedback_items=[
                QuestionFeedback(
                    question_index=0,
                    question_text=f"Foundational {topic} interview question #{idx + 1}",
                    strengths=["Clear explanation of core concepts", "Concise framing"],
                    improvements=["Add a concrete edge-case example"],
                    better_answer="Define the core data structure, compare complexity trade-offs, and walk through one example.",
                    rubric=RubricScores(relevance=4, structure=4, specificity=3, clarity=5),
                )
            ],
            facial_summary={
                "dominant_signal": "Engaged / Neutral",
                "engaged_pct": 74.0,
                "nervous_pct": 18.0,
                "disengaged_pct": 8.0,
                "frames_analyzed": 45,
            },
        )

    return True


def main() -> None:
    created = seed_demo_data(default_db)
    if created:
        print(
            f"Demo account seeded cleanly into {default_db.db_path} "
            f"({DEMO_EMAIL} / {DEMO_PASSWORD})."
        )
    else:
        print(f"Demo account ({DEMO_EMAIL}) already exists in {default_db.db_path}; nothing modified.")


if __name__ == "__main__":
    main()
