# ==============================================================================
# Device Management Service (Owner-Scoped SQLite + SQLAlchemy 2.x)
# ==============================================================================
# Every read, list, search, summary, update, and delete is strictly filtered by
# owner_id derived from the authenticated session.
# Legacy unowned devices (owner_id IS NULL) remain safely preserved and
# inaccessible via the API until explicitly migrated.

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from models.device import Device, DeviceIdSequence
from schemas.device import DeviceCreate, DeviceUpdate


class DeviceNotFoundError(Exception):
    """Raised when no device belonging to this user matches device_id."""


class DuplicateDeviceError(Exception):
    """Raised when THIS owner already has a device with the same name & location."""


class DatabaseOperationError(Exception):
    """Raised when an unexpected database failure occurs (safe message only)."""


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _allocate_next_device_id(db: Session) -> str:
    """Atomically increment persistent global DEV-XXX sequence counter."""
    seq = db.get(DeviceIdSequence, 1)
    if seq is None:
        seq = DeviceIdSequence(id=1, last_number=1)
        db.add(seq)
        db.flush()
        next_num = 1
    else:
        seq.last_number += 1
        db.flush()
        next_num = seq.last_number
    return f"DEV-{next_num:03d}"


def list_devices(
    db: Session,
    owner_id: int,
    search: Optional[str] = None,
    device_type: Optional[str] = None,
    status: Optional[str] = None,
) -> list[dict]:
    """Query ONLY devices owned by owner_id with optional parameterized filters."""
    try:
        stmt = (
            select(Device)
            .where(Device.owner_id == owner_id)
            .order_by(Device.id.asc())
        )

        if device_type and device_type.strip():
            stmt = stmt.where(
                func.lower(Device.device_type) == device_type.strip().lower()
            )
        if status and status.strip():
            stmt = stmt.where(func.lower(Device.status) == status.strip().lower())
        if search and search.strip():
            pattern = f"%{search.strip().lower()}%"
            stmt = stmt.where(
                or_(
                    func.lower(Device.device_id).like(pattern),
                    func.lower(Device.name).like(pattern),
                    func.lower(Device.device_type).like(pattern),
                    func.lower(Device.location).like(pattern),
                )
            )

        rows = db.scalars(stmt).all()
        return [row.to_dict() for row in rows]
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to retrieve devices right now.") from exc


def get_summary(db: Session, owner_id: int) -> dict:
    """Compute live summary counts strictly for owner_id."""
    try:
        total = (
            db.scalar(select(func.count(Device.id)).where(Device.owner_id == owner_id)) or 0
        )
        online = (
            db.scalar(
                select(func.count(Device.id)).where(
                    Device.owner_id == owner_id,
                    Device.status == "online",
                )
            )
            or 0
        )
        offline = (
            db.scalar(
                select(func.count(Device.id)).where(
                    Device.owner_id == owner_id,
                    Device.status == "offline",
                )
            )
            or 0
        )
        high_risk = (
            db.scalar(
                select(func.count(Device.id)).where(
                    Device.owner_id == owner_id,
                    Device.risk_level.in_(("high", "critical")),
                )
            )
            or 0
        )
        return {
            "total_devices": total,
            "online_devices": online,
            "offline_devices": offline,
            "high_risk_devices": high_risk,
        }
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to compute device summary right now.") from exc


def get_device(db: Session, owner_id: int, device_id: str) -> dict:
    """Fetch one device belonging to owner_id; returns NotFound for other owners too."""
    try:
        row = db.scalar(
            select(Device).where(
                Device.device_id == device_id,
                Device.owner_id == owner_id,
            )
        )
        if row is None:
            raise DeviceNotFoundError(f"Device '{device_id}' was not found.")
        return row.to_dict()
    except DeviceNotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseOperationError("Unable to retrieve device right now.") from exc


def create_device(db: Session, owner_id: int, payload: DeviceCreate) -> dict:
    """Persist a new offline device assigned to owner_id from the session."""
    name_norm = payload.name.strip().lower()
    loc_norm = payload.location.strip().lower()

    try:
        existing = db.scalar(
            select(Device).where(
                Device.owner_id == owner_id,
                Device.name_normalized == name_norm,
                Device.location_normalized == loc_norm,
            )
        )
        if existing is not None:
            raise DuplicateDeviceError(
                f"A device named '{payload.name}' already exists in '{payload.location}' "
                f"(ID: {existing.device_id})."
            )

        device_id = _allocate_next_device_id(db)
        now = _utc_now()

        record = Device(
            device_id=device_id,
            owner_id=owner_id,
            name=payload.name,
            name_normalized=name_norm,
            device_type=payload.device_type,
            location=payload.location,
            location_normalized=loc_norm,
            status="offline",
            health="unknown",
            risk_level="unknown",
            reporting_interval=payload.reporting_interval,
            created_at=now,
            updated_at=now,
            last_seen=None,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record.to_dict()
    except DuplicateDeviceError:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateDeviceError(
            f"A device named '{payload.name}' already exists in '{payload.location}'."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError("Unable to register device right now.") from exc


def update_device(
    db: Session,
    owner_id: int,
    device_id: str,
    payload: DeviceUpdate,
) -> dict:
    """Partially update a device owned by owner_id."""
    try:
        record = db.scalar(
            select(Device).where(
                Device.device_id == device_id,
                Device.owner_id == owner_id,
            )
        )
        if record is None:
            raise DeviceNotFoundError(f"Device '{device_id}' was not found.")

        updates = payload.model_dump(exclude_unset=True)
        next_name = updates.get("name", record.name)
        next_location = updates.get("location", record.location)
        next_name_norm = next_name.strip().lower()
        next_loc_norm = next_location.strip().lower()

        duplicate = db.scalar(
            select(Device).where(
                Device.owner_id == owner_id,
                Device.name_normalized == next_name_norm,
                Device.location_normalized == next_loc_norm,
                Device.device_id != device_id,
            )
        )
        if duplicate is not None:
            raise DuplicateDeviceError(
                f"Another device named '{next_name}' already exists in '{next_location}' "
                f"(ID: {duplicate.device_id})."
            )

        if "name" in updates:
            record.name = next_name
            record.name_normalized = next_name_norm
        if "location" in updates:
            record.location = next_location
            record.location_normalized = next_loc_norm
        if "device_type" in updates:
            record.device_type = updates["device_type"]
        if "reporting_interval" in updates:
            record.reporting_interval = updates["reporting_interval"]

        record.updated_at = _utc_now()
        db.commit()
        db.refresh(record)
        return record.to_dict()
    except (DeviceNotFoundError, DuplicateDeviceError):
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateDeviceError(
            "Another device with that name already exists in the specified location."
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError("Unable to update device right now.") from exc


def delete_device(db: Session, owner_id: int, device_id: str) -> str:
    """Delete a device owned by owner_id without reusing its ID."""
    try:
        record = db.scalar(
            select(Device).where(
                Device.device_id == device_id,
                Device.owner_id == owner_id,
            )
        )
        if record is None:
            raise DeviceNotFoundError(f"Device '{device_id}' was not found.")
        db.delete(record)
        db.commit()
        return device_id
    except DeviceNotFoundError:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseOperationError("Unable to remove device right now.") from exc
