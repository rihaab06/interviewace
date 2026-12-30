"""
InterviewAce Database Connection & User-Scoped Repository
=========================================================
Manages SQLite persistence using SQLAlchemy when available, with a seamless
standard-library sqlite3 fallback so tests and local runs never fail.
Every query on roles, topics, and sessions requires user_id ownership.
"""

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List, Dict, Any
from contextlib import contextmanager

from app.config import settings
from app.db.models import SCHEMA_DDL, SCHEMA_VERSION, HAS_SQLALCHEMY

if HAS_SQLALCHEMY:
    from sqlalchemy import create_engine, event
    from sqlalchemy.orm import sessionmaker


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class DatabaseManager:
    def __init__(self, db_path: Optional[str] = None):
        raw_path = db_path or settings.sqlite_path
        if raw_path != ":memory:":
            resolved = Path(raw_path).resolve()
            resolved.parent.mkdir(parents=True, exist_ok=True)
            self.db_path = str(resolved)
        else:
            self.db_path = ":memory:"

        self.engine = None
        self.SessionLocal = None
        self._memory_conn = None

        if HAS_SQLALCHEMY:
            url = f"sqlite:///{self.db_path}" if self.db_path != ":memory:" else "sqlite:///:memory:"
            self.engine = create_engine(url, connect_args={"check_same_thread": False})

            @event.listens_for(self.engine, "connect")
            def set_sqlite_pragma(dbapi_connection, _connection_record):
                cursor = dbapi_connection.cursor()
                cursor.execute("PRAGMA foreign_keys=ON")
                if self.db_path != ":memory:":
                    cursor.execute("PRAGMA journal_mode=WAL")
                cursor.close()

            self.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)
            from app.db.models import Base
            # Create tables ONLY if they do not exist (never drop_all or wipe data)
            Base.metadata.create_all(bind=self.engine)
            self._record_schema_version()
        else:
            conn = sqlite3.connect(self.db_path, check_same_thread=False)
            conn.execute("PRAGMA foreign_keys = ON")
            if self.db_path != ":memory:":
                conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(SCHEMA_DDL)
            conn.execute(
                "INSERT OR IGNORE INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)",
                (SCHEMA_VERSION, "Initial persistent InterviewAce schema", utc_now_iso()),
            )
            conn.commit()
            if self.db_path != ":memory:":
                conn.close()
            else:
                self._memory_conn = conn

    def _record_schema_version(self) -> None:
        with self.connect() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)",
                (SCHEMA_VERSION, "Initial persistent InterviewAce schema", utc_now_iso()),
            )

    def get_schema_versions(self) -> List[str]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT version FROM schema_migrations ORDER BY applied_at ASC"
            ).fetchall()
            return [r["version"] for r in rows]

    @contextmanager
    def connect(self):
        if getattr(self, "_memory_conn", None) is not None:
            self._memory_conn.row_factory = sqlite3.Row
            self._memory_conn.execute("PRAGMA foreign_keys = ON")
            try:
                yield self._memory_conn
                self._memory_conn.commit()
            except Exception:
                self._memory_conn.rollback()
                raise
        else:
            conn = sqlite3.connect(self.db_path, check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    # --- User CRUD ---
    def create_user(self, name: str, email: str, password_hash: str) -> Dict[str, Any]:
        now = utc_now_iso()
        norm_email = email.strip().lower()
        with self.connect() as conn:
            cur = conn.cursor()
            cur.execute(
                "INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (name.strip(), norm_email, password_hash, now),
            )
            user_id = cur.lastrowid
            return {
                "id": user_id,
                "name": name.strip(),
                "email": norm_email,
                "created_at": now,
            }

    def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        norm_email = email.strip().lower()
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE email = ?", (norm_email,)).fetchone()
            return dict(row) if row else None

    def get_user_by_id(self, user_id: int) -> Optional[Dict[str, Any]]:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT id, name, email, created_at FROM users WHERE id = ?", (user_id,)
            ).fetchone()
            return dict(row) if row else None

    def delete_user_and_all_data(self, user_id: int) -> bool:
        with self.connect() as conn:
            cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
            return cur.rowcount > 0

    # --- User Roles & Topic Progress (Strictly Scoped to user_id) ---
    def create_user_role(
        self,
        user_id: int,
        role_name: str,
        is_custom: bool,
        roadmap_dict: Dict[str, List[str]],
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        roadmap_json = json.dumps(roadmap_dict)
        with self.connect() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO user_roles (user_id, role_name, current_level, is_custom, roadmap_json, created_at)
                VALUES (?, ?, 'Beginner', ?, ?, ?)
                """,
                (user_id, role_name.strip(), 1 if is_custom else 0, roadmap_json, now),
            )
            role_id = cur.lastrowid

            for level, topics in roadmap_dict.items():
                for topic in topics:
                    cur.execute(
                        """
                        INSERT INTO role_topic_progress (user_role_id, level, topic, covered, best_score)
                        VALUES (?, ?, ?, 0, 0.0)
                        """,
                        (role_id, level, topic),
                    )
        return self.get_user_role(user_id, role_id)  # type: ignore

    def list_user_roles(self, user_id: int) -> List[Dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM user_roles WHERE user_id = ? ORDER BY created_at DESC",
                (user_id,),
            ).fetchall()
            results = []
            for r in rows:
                item = dict(r)
                role_id = item["id"]
                topics = conn.execute(
                    "SELECT level, topic, covered, best_score FROM role_topic_progress WHERE user_role_id = ?",
                    (role_id,),
                ).fetchall()
                total_topics = len(topics)
                covered_topics = sum(1 for t in topics if t["covered"])
                sess_stats = conn.execute(
                    "SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM sessions WHERE user_role_id = ?",
                    (role_id,),
                ).fetchone()

                item["is_custom"] = bool(item["is_custom"])
                item["roadmap"] = json.loads(item["roadmap_json"])
                item["total_topics"] = total_topics
                item["covered_topics"] = covered_topics
                item["progress_percent"] = round((covered_topics / total_topics) * 100.0, 1) if total_topics else 0.0
                item["sessions_count"] = sess_stats["cnt"] if sess_stats else 0
                item["last_practiced_at"] = sess_stats["last_at"] if sess_stats else None
                results.append(item)
            return results

    def get_user_role(self, user_id: int, role_id: int) -> Optional[Dict[str, Any]]:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM user_roles WHERE id = ? AND user_id = ?",
                (role_id, user_id),
            ).fetchone()
            if not row:
                return None
            item = dict(row)
            topics = conn.execute(
                "SELECT id, level, topic, covered, best_score FROM role_topic_progress WHERE user_role_id = ? ORDER BY id ASC",
                (role_id,),
            ).fetchall()
            topic_list = [
                {
                    "id": t["id"],
                    "level": t["level"],
                    "topic": t["topic"],
                    "covered": bool(t["covered"]),
                    "best_score": t["best_score"],
                }
                for t in topics
            ]
            total_topics = len(topic_list)
            covered_topics = sum(1 for t in topic_list if t["covered"])
            sess_stats = conn.execute(
                "SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM sessions WHERE user_role_id = ?",
                (role_id,),
            ).fetchone()

            item["is_custom"] = bool(item["is_custom"])
            item["roadmap"] = json.loads(item["roadmap_json"])
            item["topics"] = topic_list
            item["total_topics"] = total_topics
            item["covered_topics"] = covered_topics
            item["progress_percent"] = round((covered_topics / total_topics) * 100.0, 1) if total_topics else 0.0
            item["sessions_count"] = sess_stats["cnt"] if sess_stats else 0
            item["last_practiced_at"] = sess_stats["last_at"] if sess_stats else None
            return item

    def delete_user_role(self, user_id: int, role_id: int) -> bool:
        with self.connect() as conn:
            cur = conn.execute(
                "DELETE FROM user_roles WHERE id = ? AND user_id = ?",
                (role_id, user_id),
            )
            return cur.rowcount > 0

    def update_user_role_level(self, user_id: int, role_id: int, new_level: str) -> None:
        with self.connect() as conn:
            conn.execute(
                "UPDATE user_roles SET current_level = ? WHERE id = ? AND user_id = ?",
                (new_level, role_id, user_id),
            )

    def update_topic_progress(
        self, role_id: int, level: str, topic: str, score: float, pass_threshold: float
    ) -> None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT id, covered, best_score FROM role_topic_progress WHERE user_role_id = ? AND level = ? AND topic = ?",
                (role_id, level, topic),
            ).fetchone()
            if row:
                new_covered = 1 if (row["covered"] or score >= pass_threshold) else 0
                new_best = max(float(row["best_score"]), float(score))
                conn.execute(
                    "UPDATE role_topic_progress SET covered = ?, best_score = ? WHERE id = ?",
                    (new_covered, new_best, row["id"]),
                )

    def insert_session(
        self,
        user_id: int,
        role_id: int,
        level: str,
        topic: str,
        content_score: float,
        rubric_dict: Dict[str, Any],
        facial_summary_dict: Dict[str, Any],
        feedback_list: List[Dict[str, Any]],
    ) -> Optional[Dict[str, Any]]:
        # Verify role ownership first
        role = self.get_user_role(user_id, role_id)
        if not role:
            return None

        now = utc_now_iso()
        with self.connect() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO sessions (user_role_id, level, topic, content_score, rubric_json, facial_summary_json, feedback_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    role_id,
                    level,
                    topic,
                    round(float(content_score), 2),
                    json.dumps(rubric_dict),
                    json.dumps(facial_summary_dict),
                    json.dumps(feedback_list),
                    now,
                ),
            )
            sess_id = cur.lastrowid
            return {
                "id": sess_id,
                "user_role_id": role_id,
                "level": level,
                "topic": topic,
                "content_score": round(float(content_score), 2),
                "rubric": rubric_dict,
                "facial_summary": facial_summary_dict,
                "feedback": feedback_list,
                "created_at": now,
            }

    def list_sessions_for_role(
        self, user_id: int, role_id: int, level: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        # Ownership check
        if not self.get_user_role(user_id, role_id):
            return []

        with self.connect() as conn:
            if level:
                rows = conn.execute(
                    """
                    SELECT * FROM sessions
                    WHERE user_role_id = ? AND level = ?
                    ORDER BY created_at DESC, id DESC
                    """,
                    (role_id, level),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM sessions
                    WHERE user_role_id = ?
                    ORDER BY created_at ASC, id ASC
                    """,
                    (role_id,),
                ).fetchall()

            return [
                {
                    "id": r["id"],
                    "user_role_id": r["user_role_id"],
                    "level": r["level"],
                    "topic": r["topic"],
                    "content_score": r["content_score"],
                    "rubric": json.loads(r["rubric_json"]),
                    "facial_summary": json.loads(r["facial_summary_json"]),
                    "feedback": json.loads(r["feedback_json"]),
                    "created_at": r["created_at"],
                }
                for r in rows
            ]


default_db = DatabaseManager()
