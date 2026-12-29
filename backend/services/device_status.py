# ==============================================================================
# Automatic Device Connectivity Status Service (Milestone 7.2)
# ==============================================================================
# Determines online/offline strictly from backend receipt time (`last_seen`)
# and the device's registered `reporting_interval` — never from untrusted
# device-generated timestamps and never overwriting `isolated`.
#
# Formula: offline_timeout_seconds = max(15, reporting_interval * 3)

from __future__ import annotations

import os
import threading
from datetime import datetime, timezone
from typing import Callable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.device import Device

DEFAULT_MIN_OFFLINE_SECONDS = 15
DEFAULT_INTERVAL_MULTIPLIER = 3
DEFAULT_STATUS_CHECK_INTERVAL_SECONDS = 2.0


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_offline_timeout_seconds(
    reporting_interval: int,
    *,
    min_seconds: int = DEFAULT_MIN_OFFLINE_SECONDS,
    multiplier: int = DEFAULT_INTERVAL_MULTIPLIER,
) -> int:
    """Calculate offline threshold in seconds from the registered reporting interval."""
    return max(min_seconds, int(reporting_interval) * multiplier)


def evaluate_offline_devices(
    db: Session,
    *,
    now: Optional[datetime] = None,
    min_seconds: int = DEFAULT_MIN_OFFLINE_SECONDS,
    multiplier: int = DEFAULT_INTERVAL_MULTIPLIER,
) -> int:
    """Mark online devices offline if backend receipt age exceeds their threshold.

    - Skips devices already offline or isolated.
    - Preserves health and risk_level verbatim (never marks compromised/healthy).
    - Commits only when at least one device actually transitions.
    """
    current = _ensure_utc(now or datetime.now(timezone.utc))
    online_devices = db.scalars(
        select(Device).where(Device.status == "online")
    ).all()

    changed = 0
    for dev in online_devices:
        # Never overwrite future isolation state
        if dev.status == "isolated":
            continue
        if dev.last_seen is None:
            dev.status = "offline"
            dev.updated_at = current
            changed += 1
            continue

        last_seen_utc = _ensure_utc(dev.last_seen)
        timeout_sec = compute_offline_timeout_seconds(
            dev.reporting_interval,
            min_seconds=min_seconds,
            multiplier=multiplier,
        )
        elapsed = (current - last_seen_utc).total_seconds()
        if elapsed > timeout_sec:
            dev.status = "offline"
            dev.updated_at = current
            changed += 1

    if changed > 0:
        db.commit()
    return changed


class DeviceStatusMonitor:
    """Lightweight single background thread running periodic offline checks."""

    def __init__(
        self,
        session_factory: Callable[[], Session],
        *,
        check_interval_seconds: Optional[float] = None,
    ) -> None:
        env_interval = os.environ.get("SENTINEL_STATUS_CHECK_SECONDS")
        self.check_interval = (
            check_interval_seconds
            if check_interval_seconds is not None
            else (float(env_interval) if env_interval else DEFAULT_STATUS_CHECK_INTERVAL_SECONDS)
        )
        self._session_factory = session_factory
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def run_once(self) -> int:
        db = self._session_factory()
        try:
            return evaluate_offline_devices(db)
        except Exception:
            db.rollback()
            return 0
        finally:
            db.close()

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        # Run immediately on startup so stale online devices are reconciled after restart
        self.run_once()

        def _loop() -> None:
            while not self._stop_event.wait(timeout=self.check_interval):
                self.run_once()

        self._thread = threading.Thread(
            target=_loop,
            name="sentinel-device-status-monitor",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._thread = None
