"""
Intentional Database Reset CLI for InterviewAce
===============================================
Removes the SQLite database file (plus WAL/SHM sidecar files) ONLY after explicit
interactive confirmation, then re-initializes empty tables cleanly.

Usage:
  python reset_db.py
"""

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.config import settings
from app.db.database import DatabaseManager


def reset_database_file(db_path: Path) -> None:
    for suffix in ("", "-wal", "-shm", "-journal"):
        candidate = Path(f"{db_path}{suffix}")
        if candidate.exists():
            os.remove(candidate)

    # Re-initialize fresh schema with foreign keys and schema version recorded
    DatabaseManager(db_path=str(db_path))


def main() -> None:
    parser = argparse.ArgumentParser(description="Intentionally reset the InterviewAce SQLite database.")
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Skip interactive prompt (for scripted automation only).",
    )
    args = parser.parse_args()

    target = Path(settings.sqlite_path).resolve()
    print(f"Target database file: {target}")

    if not args.yes:
        confirmation = input(
            'WARNING: This will permanently delete all accounts, roles, and session history.\n'
            'Type "RESET" to confirm: '
        ).strip()
        if confirmation != "RESET":
            print("Aborted. Database was NOT modified.")
            return

    reset_database_file(target)
    print(f"Database reset complete. Fresh schema initialized at: {target}")


if __name__ == "__main__":
    main()
