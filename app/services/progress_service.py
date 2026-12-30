"""
InterviewAce Progression & Rubric Scoring Service
=================================================
Config-driven progression rules loaded from config.yaml:
  - 4-dimension rubric (relevance, structure, specificity, clarity; 1-5 -> 0-100%)
  - Topic coverage threshold (>= 60% by default)
  - Level unlock rule: all topics in level covered AND average of last N=3 sessions >= 70%
    (or immediate unlock if all topics covered in < N sessions when enabled)
  - Strict separation: facial delivery signals NEVER affect pass/fail or content score.
  - Strict privacy: answer transcripts and video/image blobs are NEVER stored in SQLite.
"""

from typing import Dict, Any, List, Optional, Tuple

from app.config import settings
from app.db.database import DatabaseManager

FACIAL_SIGNAL_DISCLAIMER = (
    "Facial reaction signal - from our own trained model, a heuristic proxy for delivery, "
    "not an emotion or psychological assessment."
)


def compute_session_content_score(
    feedback_items: List[Any],
    progression_cfg: Optional[Dict[str, Any]] = None,
) -> Tuple[float, Dict[str, float]]:
    cfg = progression_cfg or settings.progression
    dims: List[str] = list(cfg.get("rubric_dimensions", ["relevance", "structure", "specificity", "clarity"]))
    scale_max: float = float(cfg.get("rubric_scale_max", 5))

    if not feedback_items:
        return 0.0, {d: 0.0 for d in dims}

    dim_totals = {d: 0.0 for d in dims}
    q_scores: List[float] = []

    for item in feedback_items:
        if hasattr(item, "model_dump"):
            item_dict = item.model_dump()
        elif hasattr(item, "__dict__"):
            item_dict = dict(item.__dict__)
        else:
            item_dict = dict(item)

        rubric = item_dict.get("rubric") or {}
        if hasattr(rubric, "model_dump"):
            rubric = rubric.model_dump()
        elif hasattr(rubric, "__dict__"):
            rubric = dict(rubric.__dict__)

        q_dim_sum = 0.0
        for d in dims:
            raw_val = rubric.get(d, 3)
            clamped = max(1.0, min(scale_max, float(raw_val)))
            dim_totals[d] += clamped
            q_dim_sum += clamped

        q_pct = (q_dim_sum / (len(dims) * scale_max)) * 100.0
        q_scores.append(q_pct)

    n = len(feedback_items)
    avg_rubric = {d: round(dim_totals[d] / n, 2) for d in dims}
    overall_score = round(sum(q_scores) / n, 2)
    return overall_score, avg_rubric


def sanitize_facial_summary(raw_facial: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Keep strictly numeric/label delivery summary metrics; never store frames or images."""
    if not isinstance(raw_facial, dict):
        return {}
    allowed_keys = {
        "dominant_signal",
        "engaged_pct",
        "nervous_pct",
        "disengaged_pct",
        "frames_analyzed",
        "avg_confidence",
        "avg_latency_ms",
        "trend_note",
    }
    sanitized: Dict[str, Any] = {}
    for k, v in raw_facial.items():
        if k in allowed_keys and isinstance(v, (int, float, str, bool)):
            sanitized[k] = v
    return sanitized


def sanitize_feedback_for_storage(
    feedback_items: List[Any],
    store_transcripts: bool = False,
) -> List[Dict[str, Any]]:
    cleaned: List[Dict[str, Any]] = []
    for item in feedback_items:
        if hasattr(item, "model_dump"):
            d = item.model_dump()
        elif hasattr(item, "__dict__"):
            d = dict(item.__dict__)
        else:
            d = dict(item)

        rubric = d.get("rubric") or {}
        if hasattr(rubric, "model_dump"):
            rubric = rubric.model_dump()
        elif hasattr(rubric, "__dict__"):
            rubric = dict(rubric.__dict__)

        entry: Dict[str, Any] = {
            "question_index": int(d.get("question_index", 0)),
            "question_text": str(d.get("question_text", "")),
            "strengths": list(d.get("strengths", [])),
            "improvements": list(d.get("improvements", [])),
            "better_answer": str(d.get("better_answer", "")),
            "rubric": rubric,
        }
        if store_transcripts and "candidate_answer" in d:
            entry["candidate_answer"] = str(d["candidate_answer"])
        cleaned.append(entry)
    return cleaned


def _evaluate_level_status(
    levels: List[str],
    current_level: str,
    topics_by_level: Dict[str, List[Dict[str, Any]]],
    sessions_all: List[Dict[str, Any]],
    cfg: Dict[str, Any],
) -> Dict[str, str]:
    current_idx = levels.index(current_level) if current_level in levels else 0
    statuses: Dict[str, str] = {}
    for idx, lvl in enumerate(levels):
        if idx < current_idx:
            statuses[lvl] = "Completed"
        elif idx == current_idx:
            statuses[lvl] = "Current"
        else:
            statuses[lvl] = "Locked"

    # Check if final level (Professional) itself has met completion criteria
    final_lvl = levels[-1]
    if current_level == final_lvl:
        final_topics = topics_by_level.get(final_lvl, [])
        all_cov = bool(final_topics) and all(t["covered"] for t in final_topics)
        final_sessions = [s for s in sessions_all if s["level"] == final_lvl]
        final_sessions_desc = list(reversed(final_sessions))
        window_n = int(cfg.get("level_avg_window_sessions", 3))
        if len(final_sessions_desc) >= window_n:
            scores = [s["content_score"] for s in final_sessions_desc[:window_n]]
        elif cfg.get("allow_immediate_unlock_below_window", True) and final_sessions_desc:
            scores = [s["content_score"] for s in final_sessions_desc]
        else:
            scores = []
        if all_cov and scores and (sum(scores) / len(scores)) >= float(cfg.get("level_completion_avg_score", 70.0)):
            statuses[final_lvl] = "Completed"
    return statuses


def build_role_detail_view(
    db: DatabaseManager,
    user_id: int,
    role_id: int,
    progression_cfg: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    cfg = progression_cfg or settings.progression
    levels: List[str] = list(cfg.get("levels", ["Beginner", "Intermediate", "Advanced", "Professional"]))

    role = db.get_user_role(user_id, role_id)
    if not role:
        return None

    sessions_all = db.list_sessions_for_role(user_id, role_id)
    topics_by_level: Dict[str, List[Dict[str, Any]]] = {lvl: [] for lvl in levels}
    for t in role.get("topics", []):
        topics_by_level.setdefault(t["level"], []).append(t)

    statuses = _evaluate_level_status(levels, role["current_level"], topics_by_level, sessions_all, cfg)

    roadmap_levels = []
    for lvl in levels:
        lvl_topics = topics_by_level.get(lvl, [])
        covered_cnt = sum(1 for t in lvl_topics if t["covered"])
        roadmap_levels.append(
            {
                "level": lvl,
                "status": statuses[lvl],
                "covered_count": covered_cnt,
                "total_count": len(lvl_topics),
                "topics": lvl_topics,
            }
        )

    score_history = [
        {
            "session_id": s["id"],
            "level": s["level"],
            "topic": s["topic"],
            "content_score": s["content_score"],
            "created_at": s["created_at"],
        }
        for s in sessions_all
    ]

    facial_history = [
        {
            "session_id": s["id"],
            "level": s["level"],
            "topic": s["topic"],
            "created_at": s["created_at"],
            "facial_summary": s["facial_summary"],
        }
        for s in sessions_all
        if s.get("facial_summary")
    ]

    return {
        **role,
        "roadmap_levels": roadmap_levels,
        "score_history": score_history,
        "facial_history": facial_history,
        "facial_disclaimer": FACIAL_SIGNAL_DISCLAIMER,
        "recent_sessions": list(reversed(sessions_all)),
        "progression_rules": {
            "topic_pass_score": float(cfg.get("topic_pass_score", 60.0)),
            "level_completion_avg_score": float(cfg.get("level_completion_avg_score", 70.0)),
            "level_avg_window_sessions": int(cfg.get("level_avg_window_sessions", 3)),
            "facial_affects_pass_fail": bool(cfg.get("facial_affects_pass_fail", False)),
        },
    }


def save_session_and_evaluate_progression(
    db: DatabaseManager,
    user_id: int,
    role_id: int,
    level: str,
    topic: str,
    feedback_items: List[Any],
    facial_summary: Optional[Dict[str, Any]] = None,
    progression_cfg: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    cfg = progression_cfg or settings.progression
    levels: List[str] = list(cfg.get("levels", ["Beginner", "Intermediate", "Advanced", "Professional"]))

    role = db.get_user_role(user_id, role_id)
    if not role:
        raise LookupError("Role not found for this user.")

    if level not in levels:
        raise ValueError(f"Unknown level '{level}'.")

    current_level = role["current_level"]
    if levels.index(level) > levels.index(current_level):
        raise PermissionError(f"Level '{level}' is locked. Current unlocked level is '{current_level}'.")

    content_score, avg_rubric = compute_session_content_score(feedback_items, cfg)
    clean_facial = sanitize_facial_summary(facial_summary)
    store_transcripts = bool(cfg.get("store_transcripts", False))
    clean_feedback = sanitize_feedback_for_storage(feedback_items, store_transcripts=store_transcripts)

    saved_session = db.insert_session(
        user_id=user_id,
        role_id=role_id,
        level=level,
        topic=topic,
        content_score=content_score,
        rubric_dict=avg_rubric,
        facial_summary_dict=clean_facial,
        feedback_list=clean_feedback,
    )

    topic_pass_threshold = float(cfg.get("topic_pass_score", 60.0))
    topic_covered = content_score >= topic_pass_threshold
    db.update_topic_progress(
        role_id=role_id,
        level=level,
        topic=topic,
        score=content_score,
        pass_threshold=topic_pass_threshold,
    )

    # Evaluate progression on the user's active current_level
    updated_role = db.get_user_role(user_id, role_id)
    current_lvl_topics = [t for t in updated_role["topics"] if t["level"] == current_level]  # type: ignore
    all_topics_covered = bool(current_lvl_topics) and all(t["covered"] for t in current_lvl_topics)

    # list_sessions_for_role with level filter returns newest first (ORDER BY created_at DESC, id DESC)
    lvl_sessions_desc = db.list_sessions_for_role(user_id, role_id, level=current_level)
    window_n = int(cfg.get("level_avg_window_sessions", 3))
    allow_immediate = bool(cfg.get("allow_immediate_unlock_below_window", True))

    if len(lvl_sessions_desc) >= window_n:
        window_scores = [s["content_score"] for s in lvl_sessions_desc[:window_n]]
    elif allow_immediate and len(lvl_sessions_desc) > 0:
        window_scores = [s["content_score"] for s in lvl_sessions_desc]
    else:
        window_scores = []

    current_level_avg = round(sum(window_scores) / len(window_scores), 2) if window_scores else 0.0
    required_avg = float(cfg.get("level_completion_avg_score", 70.0))

    level_completed = False
    unlocked_level: Optional[str] = None

    if all_topics_covered and window_scores and current_level_avg >= required_avg:
        level_completed = True
        cur_idx = levels.index(current_level)
        if cur_idx + 1 < len(levels):
            next_level = levels[cur_idx + 1]
            db.update_user_role_level(user_id, role_id, next_level)
            unlocked_level = next_level

    final_role_view = build_role_detail_view(db, user_id, role_id, cfg)

    return {
        "session": saved_session,
        "content_score": content_score,
        "rubric_average": avg_rubric,
        "topic_covered": topic_covered,
        "level_completed": level_completed,
        "unlocked_level": unlocked_level,
        "current_level_avg": current_level_avg,
        "facial_disclaimer": FACIAL_SIGNAL_DISCLAIMER,
        "role": final_role_view,
    }
