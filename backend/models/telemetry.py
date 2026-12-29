# ==============================================================================
# SQLAlchemy ORM Model — Telemetry Events (Milestone 7.2)
# ==============================================================================
# Stores validated synthetic/real device telemetry linked strictly to registered
# devices via internal FK (devices.id).
#
# Deletion & retention policy:
#   ON DELETE CASCADE removes a device's telemetry rows automatically if that
#   device is deleted, preserving foreign-key integrity and avoiding orphan rows.
#   No automatic TTL/pruning runs during Milestone 7.2.

from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from database.connection import Base
from models.device import format_utc_iso


class TelemetryEvent(Base):
    """Persisted validated telemetry record for one registered IoT device."""

    __tablename__ = "telemetry_events"
    __table_args__ = (
        # Supports fast paginated newest-first history queries per device
        Index("ix_telemetry_device_received_at", "device_id", "received_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_id: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
        index=True,
    )
    device_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("devices.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    public_device_id: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        index=True,
    )
    schema_version: Mapped[str] = mapped_column(String(16), nullable=False)
    event_type: Mapped[str] = mapped_column(String(24), nullable=False)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True,
        default=lambda: datetime.now(timezone.utc),
    )
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    reporting_interval: Mapped[int] = mapped_column(Integer, nullable=False)
    readings: Mapped[dict] = mapped_column(JSON, nullable=False)

    def to_api_dict(self, device_type: str, detection: dict | None = None) -> dict:
        """Safe API representation (never exposes internal database PKs)."""
        return {
            "device_id": self.public_device_id,
            "device_type": device_type,
            "event_id": self.event_id,
            "schema_version": self.schema_version,
            "event_type": self.event_type,
            "timestamp": format_utc_iso(self.timestamp),
            "received_at": format_utc_iso(self.received_at),
            "sequence_number": self.sequence_number,
            "reporting_interval": self.reporting_interval,
            "readings": self.readings,
            "detection": detection,
        }


class TelemetryDetection(Base):
    """Persistent anomaly detection result linked 1-to-1 to a TelemetryEvent (B9).

    `anomaly_detected` is intentionally nullable so unavailable predictions are
    NEVER silently stored or treated as normal (False).
    """

    __tablename__ = "telemetry_detections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    telemetry_event_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("telemetry_events.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    device_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("devices.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    anomaly_detected: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    anomaly_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    ml_anomaly: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    rule_anomaly: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    detection_method: Mapped[str] = mapped_column(String(24), nullable=False)
    explanation: Mapped[str] = mapped_column(String(500), nullable=False)
    model_version: Mapped[str | None] = mapped_column(String(32), nullable=True)
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    def to_api_dict(self) -> dict:
        return {
            "anomaly_detected": self.anomaly_detected,
            "anomaly_score": self.anomaly_score,
            "ml_anomaly": self.ml_anomaly,
            "rule_anomaly": self.rule_anomaly,
            "detection_method": self.detection_method,
            "explanation": self.explanation,
            "model_version": self.model_version,
            "evaluated_at": format_utc_iso(self.evaluated_at),
        }
