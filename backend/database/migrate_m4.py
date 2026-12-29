# ==============================================================================
# Safe Database Schema Migration (Milestone 3 -> Milestone 4)
# ==============================================================================
# Safely migrates an existing SQLite database WITHOUT deleting or resetting rows:
#   1. Creates a verified timestamped backup copy (unless disabled for temp tests).
#   2. Creates `users` and `sessions` tables if missing.
#   3. Rebuilds `devices` table if `owner_id` column is missing:
#        - Adds nullable `owner_id` FK -> users.id (ON DELETE SET NULL).
#        - Changes UNIQUE constraint from (name_normalized, location_normalized)
#          to (owner_id, name_normalized, location_normalized).
#        - Preserves ALL existing device records, IDs, sequence, and timestamps.
#        - Existing unowned devices keep owner_id = NULL (legacy inaccessible state)
#          and are NEVER auto-assigned to the first registered user.

from datetime import datetime, timezone
from pathlib import Path
import shutil
import sqlite3
import sys


def inspect_database(db_path: Path) -> dict:
    if not db_path.exists():
        return {"exists": False, "tables": [], "device_count": 0, "has_owner_id": False, "sequence": []}

    conn = sqlite3.connect(db_path)
    try:
        tables = [
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            ).fetchall()
        ]
        device_count = 0
        has_owner_id = False
        if "devices" in tables:
            cols = [row[1] for row in conn.execute("PRAGMA table_info(devices)").fetchall()]
            has_owner_id = "owner_id" in cols
            device_count = conn.execute("SELECT COUNT(*) FROM devices").fetchone()[0]
        seq = (
            conn.execute("SELECT id, last_number FROM device_id_sequence").fetchall()
            if "device_id_sequence" in tables
            else []
        )
        return {
            "exists": True,
            "tables": tables,
            "device_count": device_count,
            "has_owner_id": has_owner_id,
            "sequence": seq,
        }
    finally:
        conn.close()


def backup_database(db_path: Path, backup_dir: Path | None = None) -> Path | None:
    if not db_path.exists():
        return None
    target_dir = backup_dir or db_path.parent / "backups"
    target_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = target_dir / f"{db_path.stem}.backup.{stamp}.db"
    # Use SQLite's online backup API for a consistent, verified copy
    src = sqlite3.connect(db_path)
    dst = sqlite3.connect(backup_path)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    # Verify backup opens cleanly and passes integrity_check
    chk = sqlite3.connect(backup_path)
    try:
        result = chk.execute("PRAGMA integrity_check").fetchone()[0]
        if result != "ok":
            raise RuntimeError(f"Backup integrity check failed: {result}")
    finally:
        chk.close()
    return backup_path


def migrate_database(db_path: Path, create_backup: bool = True) -> dict:
    """Apply Milestone 4 schema changes safely and idempotently."""
    before = inspect_database(db_path)
    backup_path = backup_database(db_path) if (create_backup and before["exists"]) else None

    if not before["exists"]:
        return {"migrated": False, "reason": "database_not_created_yet", "backup": None}

    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA foreign_keys=OFF")
        conn.execute("BEGIN")

        # 1. Ensure users table exists
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name VARCHAR(60) NOT NULL,
                email VARCHAR(254) NOT NULL,
                email_normalized VARCHAR(254) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                is_active BOOLEAN NOT NULL DEFAULT 1,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_normalized ON users (email_normalized)"
        )

        # 2. Ensure sessions table exists
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token_hash VARCHAR(64) NOT NULL UNIQUE,
                created_at DATETIME NOT NULL,
                expires_at DATETIME NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_sessions_token_hash ON sessions (token_hash)"
        )
        conn.execute("CREATE INDEX IF NOT EXISTS ix_sessions_user_id ON sessions (user_id)")

        # 3. Ensure device_id_sequence exists
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS device_id_sequence (
                id INTEGER PRIMARY KEY,
                last_number INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        migrated_devices = False
        if "devices" in before["tables"] and not before["has_owner_id"]:
            conn.execute(
                """
                CREATE TABLE devices_new (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id VARCHAR(32) NOT NULL UNIQUE,
                    owner_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
                    name VARCHAR(60) NOT NULL,
                    name_normalized VARCHAR(60) NOT NULL,
                    device_type VARCHAR(40) NOT NULL,
                    location VARCHAR(100) NOT NULL,
                    location_normalized VARCHAR(100) NOT NULL,
                    status VARCHAR(24) NOT NULL DEFAULT 'offline',
                    health VARCHAR(24) NOT NULL DEFAULT 'unknown',
                    risk_level VARCHAR(24) NOT NULL DEFAULT 'unknown',
                    reporting_interval INTEGER NOT NULL,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL,
                    last_seen DATETIME NULL,
                    CONSTRAINT uq_devices_owner_name_location UNIQUE (owner_id, name_normalized, location_normalized)
                )
                """
            )

            # Preserve every column verbatim; existing unowned rows get owner_id = NULL
            conn.execute(
                """
                INSERT INTO devices_new (
                    id, device_id, owner_id, name, name_normalized, device_type,
                    location, location_normalized, status, health, risk_level,
                    reporting_interval, created_at, updated_at, last_seen
                )
                SELECT
                    id, device_id, NULL, name, name_normalized, device_type,
                    location, location_normalized, status, health, risk_level,
                    reporting_interval, created_at, updated_at, last_seen
                FROM devices
                """
            )
            conn.execute("DROP TABLE devices")
            conn.execute("ALTER TABLE devices_new RENAME TO devices")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_devices_device_id ON devices (device_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_devices_owner_id ON devices (owner_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_devices_device_type ON devices (device_type)")
            conn.execute("CREATE INDEX IF NOT EXISTS ix_devices_status ON devices (status)")
            migrated_devices = True

        conn.execute("COMMIT")
        conn.execute("PRAGMA foreign_keys=ON")
        after = inspect_database(db_path)

        # Verify zero rows lost during migration
        if after["device_count"] != before["device_count"]:
            raise RuntimeError(
                f"Row count mismatch after migration: before={before['device_count']}, after={after['device_count']}"
            )

        return {
            "migrated": migrated_devices,
            "before": before,
            "after": after,
            "backup": str(backup_path) if backup_path else None,
        }
    except Exception:
        conn.execute("ROLLBACK")
        conn.execute("PRAGMA foreign_keys=ON")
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
