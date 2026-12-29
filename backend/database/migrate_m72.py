# ==============================================================================
# Safe Database Schema Migration (Milestone 4 -> Milestone 7.2)
# ==============================================================================
# Safely adds the `telemetry_events` table and its indexes WITHOUT deleting or
# resetting any existing users, sessions, devices, or sequence counters.
#
# Rollback procedure:
#   1. Stop Uvicorn.
#   2. Copy the verified backup from backend/database/backups/*.db over
#      backend/database/sentinel.db.

from datetime import datetime, timezone
from pathlib import Path
import shutil
import sqlite3
import sys


def inspect_database(db_path: Path) -> dict:
    if not db_path.exists():
        return {"exists": False, "tables": [], "counts": {}}

    conn = sqlite3.connect(db_path)
    try:
        tables = sorted(
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            ).fetchall()
        )
        counts = {
            tbl: conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
            for tbl in tables
        }
        return {"exists": True, "tables": tables, "counts": counts}
    finally:
        conn.close()


def backup_database(db_path: Path, backup_dir: Path | None = None) -> Path | None:
    if not db_path.exists():
        return None
    target_dir = backup_dir or db_path.parent / "backups"
    target_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = target_dir / f"{db_path.stem}.m72.backup.{stamp}.db"
    src = sqlite3.connect(db_path)
    dst = sqlite3.connect(backup_path)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()

    chk = sqlite3.connect(backup_path)
    try:
        result = chk.execute("PRAGMA integrity_check").fetchone()[0]
        if result != "ok":
            raise RuntimeError(f"Backup integrity check failed: {result}")
    finally:
        chk.close()
    return backup_path


def migrate_database(db_path: Path, create_backup: bool = True) -> dict:
    """Idempotently add telemetry_events table & indexes without altering existing data."""
    before = inspect_database(db_path)
    backup_path = backup_database(db_path) if (create_backup and before["exists"]) else None

    if not before["exists"]:
        return {"migrated": False, "reason": "database_not_created_yet", "backup": None}

    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("BEGIN")

        had_table = "telemetry_events" in before["tables"]

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS telemetry_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_id VARCHAR(64) NOT NULL UNIQUE,
                device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
                public_device_id VARCHAR(32) NOT NULL,
                schema_version VARCHAR(16) NOT NULL,
                event_type VARCHAR(24) NOT NULL,
                timestamp DATETIME NOT NULL,
                received_at DATETIME NOT NULL,
                sequence_number INTEGER NOT NULL,
                reporting_interval INTEGER NOT NULL,
                readings JSON NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_telemetry_events_event_id ON telemetry_events (event_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_telemetry_events_device_id ON telemetry_events (device_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_telemetry_events_public_device_id ON telemetry_events (public_device_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_telemetry_events_received_at ON telemetry_events (received_at)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_telemetry_device_received_at ON telemetry_events (device_id, received_at)"
        )

        conn.execute("COMMIT")
        after = inspect_database(db_path)

        # Verify zero existing rows lost across all pre-existing tables
        for tbl, prev_count in before["counts"].items():
            if after["counts"].get(tbl) != prev_count:
                raise RuntimeError(
                    f"Row count mismatch on '{tbl}': before={prev_count}, after={after['counts'].get(tbl)}"
                )

        return {
            "migrated": not had_table,
            "before": before,
            "after": after,
            "backup": str(backup_path) if backup_path else None,
        }
    except Exception:
        conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def restore_backup(backup_path: Path, db_path: Path) -> None:
    """Rollback helper: restore verified backup over db_path."""
    shutil.copy2(backup_path, db_path)


if __name__ == "__main__":
    default_db = Path(__file__).resolve().parent / "sentinel.db"
    target = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else default_db
    print("Inspecting:", target)
    result = migrate_database(target, create_backup=True)
    print("Migration result:", result)
