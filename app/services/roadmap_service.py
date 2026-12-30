"""
InterviewAce Roadmap Service
============================
Loads preset role roadmaps from app/data/roadmaps.json and generates/validates
custom role roadmaps (4 levels x 4 topics = 16 topics) once via the LLM client,
with deterministic generic_template fallback on API/validation failure.
"""

from typing import Dict, Any, List, Tuple, Optional

from app.llm.client import BaseLLMClient, MockLLMClient, load_roadmaps_data
from app.llm.schemas import CustomRoadmapSchema

REQUIRED_LEVELS = ["Beginner", "Intermediate", "Advanced", "Professional"]


def get_preset_roles() -> List[Dict[str, Any]]:
    data = load_roadmaps_data()
    roles_dict = data.get("roles", {})
    presets: List[Dict[str, Any]] = []
    for role_name, info in roles_dict.items():
        presets.append(
            {
                "role_name": role_name,
                "description": info.get("description", ""),
                "levels": info.get("levels", {}),
            }
        )
    return presets


def validate_roadmap_structure(raw: Any, topics_per_level: int = 4) -> Optional[Dict[str, List[str]]]:
    if not isinstance(raw, dict):
        return None
    cleaned: Dict[str, List[str]] = {}
    for lvl in REQUIRED_LEVELS:
        items = raw.get(lvl)
        if not isinstance(items, list) or len(items) != topics_per_level:
            return None
        trimmed = [str(x).strip() for x in items if str(x).strip()]
        if len(trimmed) != topics_per_level:
            return None
        cleaned[lvl] = trimmed

    try:
        if topics_per_level == 4:
            CustomRoadmapSchema(**cleaned)
    except Exception:
        return None
    return cleaned


def resolve_roadmap_for_role(
    role_name: str,
    llm_client: Optional[BaseLLMClient] = None,
    topics_per_level: int = 4,
) -> Tuple[str, bool, Dict[str, List[str]]]:
    """
    Returns (canonical_role_name, is_custom, roadmap_dict).
    Checks presets case-insensitively first; for custom roles, calls LLM once
    and falls back to generic_template if the LLM fails or returns invalid data.
    """
    clean_input = role_name.strip()
    data = load_roadmaps_data()
    presets = data.get("roles", {})

    for preset_name, info in presets.items():
        if preset_name.lower() == clean_input.lower():
            return preset_name, False, info["levels"]

    # Custom role -> try LLM generation once
    if llm_client is not None:
        try:
            generated = llm_client.generate_custom_roadmap(clean_input)
            validated = validate_roadmap_structure(generated, topics_per_level=topics_per_level)
            if validated is not None:
                return clean_input, True, validated
        except Exception:
            pass

    # Fallback to generic_template from roadmaps.json
    generic = data.get("generic_template")
    validated_generic = validate_roadmap_structure(generic, topics_per_level=topics_per_level)
    if validated_generic is not None:
        return clean_input, True, validated_generic

    # Ultimate safe default via MockLLMClient
    return clean_input, True, MockLLMClient().generate_custom_roadmap(clean_input)
