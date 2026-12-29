# ==============================================================================
# Safe Database Schema Migration (Milestone B9 -> Milestone B10)
# ==============================================================================
# Idempotently adds `security_alerts` table & indexes without altering or
# deleting any existing users, sessions, devices, telemetry_events, or detections.

from datetime import datetime, timezone
from pathlib import Path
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
    backup_path = target_dir / f"{db_path.stem}.b10.backup.{stamp}.db"
    src = sqlite3.connect(db_path)
    dst = sqlite3.connect(backup_path)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    chk = sqlite3.connect(backup_path)
    try:
        res = chk.execute("PRAGMA integrity_check").fetchone()[0]
        if res != "ok":
            raise RuntimeError(f"Backup integrity check failed: {res}")
    finally:
        chk.close()
    return backup_path


def migrate_database(db_path: Path, create_backup: bool = True) -> dict:
    before = inspect_database(db_path)
    backup_path = backup_database(db_path) if (create_backup and before["exists"]) else None
    if not before["exists"]:
        return {"migrated": False, "reason": "database_not_created_yet", "backup": None}

    conn = sqlite3.connect(db_path)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("BEGIN")
        had_table = "security_alerts" in before["tables"]

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS security_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                alert_id VARCHAR(32) NOT NULL UNIQUE,
                owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
                public_device_id VARCHAR(32) NOT NULL,
                device_name VARCHAR(60) NOT NULL,
                device_type VARCHAR(40) NOT NULL,
                alert_key VARCHAR(96) NOT NULL,
                risk_level VARCHAR(16) NOT NULL,
                reason VARCHAR(500) NOT NULL,
                recommended_action VARCHAR(300) NOT NULL,
                detection_method VARCHAR(24) NOT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'active',
                occurrence_count INTEGER NOT NULL DEFAULT 1,
                created_at DATETIME NOT NULL,
                last_seen_at DATETIME NOT NULL,
                acknowledged_at DATETIME NULL,
                resolved_at DATETIME NULL
            )
            """
        )
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_security_alerts_alert_id ON security_alerts (alert_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_security_alerts_owner_id ON security_alerts (owner_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_security_alerts_device_id ON security_alerts (device_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_security_alerts_public_device_id ON security_alerts (public_device_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_security_alerts_risk_level ON security_alerts (risk_level)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_security_alerts_status ON security_alerts (status)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_alerts_owner_status ON security_alerts (owner_id, status)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS ix_alerts_device_key_status ON security_alerts (device_id, alert_key, status)"
        )
        conn.execute("COMMIT")

        after = inspect_database(db_path)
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


if __name__ == "__main__":
    default_db = Path(__file__).resolve().parent / "sentinel.db"
    target = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else default_db
    print("Inspecting:", target)
    print("Migration result:", migrate_database(target, create_backup=True))
