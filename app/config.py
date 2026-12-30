"""
InterviewAce Backend Configuration Loader
=========================================
Loads progression rules, rubric definitions, and security settings from
config.yaml and environment variables (.env).
"""

import os
from pathlib import Path
from typing import Dict, Any, List

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
ENV_PATH = BASE_DIR / ".env"
CONFIG_YAML_PATH = BASE_DIR / "config.yaml"


def _load_dotenv_file(env_path: Path) -> None:
    """Load key=value pairs from .env into os.environ (without overwriting existing env vars)."""
    if not env_path.exists():
        return
    try:
        from dotenv import load_dotenv  # type: ignore
        load_dotenv(dotenv_path=env_path, override=False)
        return
    except ImportError:
        pass

    with open(env_path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


_load_dotenv_file(ENV_PATH)

DEFAULT_PROGRESSION: Dict[str, Any] = {
    "levels": ["Beginner", "Intermediate", "Advanced", "Professional"],
    "topics_per_level": 4,
    "topic_pass_score": 60.0,
    "level_completion_avg_score": 70.0,
    "level_avg_window_sessions": 3,
    "allow_immediate_unlock_below_window": True,
    "store_transcripts": False,
    "facial_affects_pass_fail": False,
    "rubric_dimensions": ["relevance", "structure", "specificity", "clarity"],
    "rubric_scale_max": 5,
}


def _parse_minimal_yaml_progression(path: Path) -> Dict[str, Any]:
    """Lightweight fallback parser for config.yaml if PyYAML is not installed."""
    if not path.exists():
        return dict(DEFAULT_PROGRESSION)

    try:
        import yaml  # type: ignore
        with open(path, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}
        prog = dict(DEFAULT_PROGRESSION)
        prog.update(data.get("progression", {}))
        return prog
    except ImportError:
        # Parse progression keys directly from config.yaml text
        prog = dict(DEFAULT_PROGRESSION)
        in_progression = False
        current_list_key = None
        parsed_lists: Dict[str, List[str]] = {}

        with open(path, "r", encoding="utf-8") as f:
            for raw_line in f:
                line = raw_line.split("#", 1)[0].rstrip()
                if not line.strip():
                    continue
                if line.strip() == "progression:":
                    in_progression = True
                    continue
                if in_progression:
                    if not line.startswith(" "):
                        break
                    stripped = line.strip()
                    if stripped.startswith("- ") and current_list_key:
                        val = stripped[2:].strip().strip('"').strip("'")
                        parsed_lists.setdefault(current_list_key, []).append(val)
                    elif ":" in stripped:
                        k, v = stripped.split(":", 1)
                        k = k.strip()
                        v = v.strip().strip('"').strip("'")
                        if not v:
                            current_list_key = k
                            parsed_lists[k] = []
                        else:
                            current_list_key = None
                            if v.lower() in ("true", "false"):
                                prog[k] = v.lower() == "true"
                            else:
                                try:
                                    prog[k] = int(v) if "." not in v else float(v)
                                except ValueError:
                                    prog[k] = v
        for k, vals in parsed_lists.items():
            if vals:
                prog[k] = vals
        return prog


def _resolve_sqlite_url(raw_url: str) -> str:
    """Convert relative sqlite:/// paths into an absolute path rooted at BASE_DIR."""
    default_db_file = (DATA_DIR / "interviewace.db").resolve()
    if not raw_url:
        return f"sqlite:///{default_db_file}"
    if raw_url == "sqlite:///:memory:" or raw_url == ":memory:":
        return "sqlite:///:memory:"
    if raw_url.startswith("sqlite:///"):
        raw_path = raw_url[len("sqlite:///"):]
        p = Path(raw_path)
        if not p.is_absolute():
            p = (BASE_DIR / p).resolve()
        return f"sqlite:///{p}"
    return raw_url


class AppSettings:
    def __init__(self):
        self.progression: Dict[str, Any] = _parse_minimal_yaml_progression(CONFIG_YAML_PATH)
        self.jwt_secret: str = os.getenv(
            "JWT_SECRET",
            "dev-insecure-jwt-secret-change-in-prod-interviewace",
        )
        self.jwt_algorithm: str = "HS256"
        # Default 7 days (10080 minutes) so users remain logged in across browser restarts
        self.jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "10080"))
        self.frontend_origin: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
        default_url = f"sqlite:///{(DATA_DIR / 'interviewace.db').resolve()}"
        self.database_url: str = _resolve_sqlite_url(os.getenv("DATABASE_URL", default_url))
        self.gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
        self.llm_provider: str = os.getenv("LLM_PROVIDER", "gemini")

    @property
    def sqlite_path(self) -> str:
        url = self.database_url
        if url == "sqlite:///:memory:":
            return ":memory:"
        if url.startswith("sqlite:///"):
            path = Path(url.replace("sqlite:///", "", 1))
            path.parent.mkdir(parents=True, exist_ok=True)
            return str(path)
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        return str((DATA_DIR / "interviewace.db").resolve())


settings = AppSettings()
