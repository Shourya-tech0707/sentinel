# ==============================================================================
# SQLAlchemy ORM Model — Security Alerts (Milestone B10)
# ==============================================================================
# Persistent, owner-scoped alerts generated from explainable risk assessments.
# No automatic device shutdown/isolation, no email/SMS, no fabricated scores.

from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from database.connection import Base
from models.device import format_utc_iso


class SecurityAlert(Base):
    """Persistent security alert generated from validated telemetry risk assessment."""

    __tablename__ = "security_alerts"
    __table_args__ = (
        Index("ix_alerts_owner_status", "owner_id", "status"),
        Index("ix_alerts_device_key_status", "device_id", "alert_key", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[str] = mapped_column(
        String(32),
        unique=True,
        nullable=False,
        index=True,
    )
    owner_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    device_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("devices.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    public_device_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    device_name: Mapped[str] = mapped_column(String(60), nullable=False)
    device_type: Mapped[str] = mapped_column(String(40), nullable=False)

    alert_key: Mapped[str] = mapped_column(String(96), nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # low|medium|high|unknown
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    recommended_action: Mapped[str] = mapped_column(String(300), nullable=False)
    detection_method: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="active",
        index=True,
    )  # active | acknowledged | resolved
    occurrence_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    def to_api_dict(self) -> dict:
        """Safe API dict (never exposes internal DB primary keys or credentials)."""
        return {
            "alert_id": self.alert_id,
            "device_id": self.public_device_id,
            "device_name": self.device_name,
            "device_type": self.device_type,
            "risk_level": self.risk_level,
            "reason": self.reason,
            "recommended_action": self.recommended_action,
            "detection_method": self.detection_method,
            "status": self.status,
            "occurrence_count": self.occurrence_count,
            "timestamp": format_utc_iso(self.created_at),
            "last_seen_at": format_utc_iso(self.last_seen_at),
            "acknowledged_at": format_utc_iso(self.acknowledged_at),
            "resolved_at": format_utc_iso(self.resolved_at),
        }
