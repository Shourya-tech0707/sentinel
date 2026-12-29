# ==============================================================================
# SQLAlchemy ORM Models — Devices (with Owner FK) & Persistent ID Sequence
# ==============================================================================

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from database.connection import Base


def format_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    """Format a datetime consistently as an ISO-8601 UTC string ending in 'Z'."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


class Device(Base):
    """Persistent SQLite table storing registered IoT devices scoped to an owner."""

    __tablename__ = "devices"
    __table_args__ = (
        # Milestone 4: uniqueness is scoped per user (owner_id)
        UniqueConstraint(
            "owner_id",
            "name_normalized",
            "location_normalized",
            name="uq_devices_owner_name_location",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(
        String(32),
        unique=True,
        nullable=False,
        index=True,
    )
    # Nullable solely so legacy unowned M3 rows remain preserved and inaccessible
    owner_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    name_normalized: Mapped[str] = mapped_column(String(60), nullable=False)
    device_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(100), nullable=False)
    location_normalized: Mapped[str] = mapped_column(String(100), nullable=False)

    # System-managed fields — new devices begin offline with unknown health/risk
    status: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="offline",
        index=True,
    )
    health: Mapped[str] = mapped_column(String(24), nullable=False, default="unknown")
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False, default="unknown")
    reporting_interval: Mapped[int] = mapped_column(Integer, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    last_seen: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )

    def to_dict(self) -> dict:
        """Convert ORM row into a JSON-serializable dict matching DeviceResponse."""
        return {
            "device_id": self.device_id,
            "name": self.name,
            "device_type": self.device_type,
            "location": self.location,
            "status": self.status,
            "health": self.health,
            "risk_level": self.risk_level,
            "reporting_interval": self.reporting_interval,
            "created_at": format_utc_iso(self.created_at),
            "updated_at": format_utc_iso(self.updated_at),
            "last_seen": format_utc_iso(self.last_seen),
        }


class DeviceIdSequence(Base):
    """Stores the monotonically increasing counter so DEV-XXX IDs are never reused."""

    __tablename__ = "device_id_sequence"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
