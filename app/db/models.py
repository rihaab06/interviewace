"""
InterviewAce SQLAlchemy ORM Models & Schema DDL
===============================================
Tables:
  - users: id, name, email (unique), password_hash, created_at
  - user_roles: id, user_id (FK -> users.id), role_name, current_level, is_custom, roadmap_json, created_at
  - role_topic_progress: id, user_role_id (FK -> user_roles.id), level, topic, covered, best_score
  - sessions: id, user_role_id (FK -> user_roles.id), level, topic, content_score,
              rubric_json, facial_summary_json, feedback_json, created_at

Privacy invariant:
  - Never stores video, images, raw facial frames, or raw answer transcripts.
  - Cascade deletes wipe all user roles, topic progress, and sessions on account deletion.
"""

from datetime import datetime, timezone

SCHEMA_VERSION = "0001_initial_schema"

SCHEMA_DDL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    role_name TEXT NOT NULL,
    current_level TEXT NOT NULL DEFAULT 'Beginner',
    is_custom INTEGER NOT NULL DEFAULT 0,
    roadmap_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS role_topic_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_role_id INTEGER NOT NULL,
    level TEXT NOT NULL,
    topic TEXT NOT NULL,
    covered INTEGER NOT NULL DEFAULT 0,
    best_score REAL NOT NULL DEFAULT 0.0,
    FOREIGN KEY (user_role_id) REFERENCES user_roles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_role_id INTEGER NOT NULL,
    level TEXT NOT NULL,
    topic TEXT NOT NULL,
    content_score REAL NOT NULL,
    rubric_json TEXT NOT NULL,
    facial_summary_json TEXT NOT NULL,
    feedback_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_role_id) REFERENCES user_roles(id) ON DELETE CASCADE
);
"""

try:
    from sqlalchemy import (
        Column,
        Integer,
        String,
        Float,
        Boolean,
        Text,
        DateTime,
        ForeignKey,
    )
    from sqlalchemy.orm import declarative_base, relationship

    Base = declarative_base()

    class SchemaMigration(Base):
        __tablename__ = "schema_migrations"
        version = Column(String(100), primary_key=True)
        description = Column(String(255), nullable=False)
        applied_at = Column(String(64), nullable=False)

    class User(Base):
        __tablename__ = "users"
        id = Column(Integer, primary_key=True, index=True)
        name = Column(String(120), nullable=False)
        email = Column(String(255), unique=True, index=True, nullable=False)
        password_hash = Column(String(255), nullable=False)
        created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

        roles = relationship("UserRole", back_populates="user", cascade="all, delete-orphan")

    class UserRole(Base):
        __tablename__ = "user_roles"
        id = Column(Integer, primary_key=True, index=True)
        user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
        role_name = Column(String(150), nullable=False)
        current_level = Column(String(40), default="Beginner", nullable=False)
        is_custom = Column(Boolean, default=False, nullable=False)
        roadmap_json = Column(Text, nullable=False)
        created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

        user = relationship("User", back_populates="roles")
        topic_progress = relationship("RoleTopicProgress", back_populates="user_role", cascade="all, delete-orphan")
        sessions = relationship("SessionRecord", back_populates="user_role", cascade="all, delete-orphan")

    class RoleTopicProgress(Base):
        __tablename__ = "role_topic_progress"
        id = Column(Integer, primary_key=True, index=True)
        user_role_id = Column(Integer, ForeignKey("user_roles.id", ondelete="CASCADE"), nullable=False, index=True)
        level = Column(String(40), nullable=False)
        topic = Column(String(200), nullable=False)
        covered = Column(Boolean, default=False, nullable=False)
        best_score = Column(Float, default=0.0, nullable=False)

        user_role = relationship("UserRole", back_populates="topic_progress")

    class SessionRecord(Base):
        __tablename__ = "sessions"
        id = Column(Integer, primary_key=True, index=True)
        user_role_id = Column(Integer, ForeignKey("user_roles.id", ondelete="CASCADE"), nullable=False, index=True)
        level = Column(String(40), nullable=False)
        topic = Column(String(200), nullable=False)
        content_score = Column(Float, nullable=False)
        rubric_json = Column(Text, nullable=False)
        facial_summary_json = Column(Text, nullable=False)
        feedback_json = Column(Text, nullable=False)
        created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

        user_role = relationship("UserRole", back_populates="sessions")

    HAS_SQLALCHEMY = True
except ImportError:
    HAS_SQLALCHEMY = False
    Base = None  # type: ignore
    SchemaMigration = None  # type: ignore
    User = None  # type: ignore
    UserRole = None  # type: ignore
    RoleTopicProgress = None  # type: ignore
    SessionRecord = None  # type: ignore
