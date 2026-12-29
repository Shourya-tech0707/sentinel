# ==============================================================================
# Device Pydantic Schemas (Validation & API Contracts)
# ==============================================================================
# Pydantic automatically checks incoming JSON data before our route code runs.
# Using extra="forbid" ensures callers cannot sneak in unexpected or
# system-managed fields such as device_id, status, health, or risk_level.

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# Exact device types supported by the SENTINEL React frontend
SUPPORTED_DEVICE_TYPES = (
    "Smart Camera",
    "Smart Lock",
    "Temperature Sensor",
    "Smart Energy Meter",
    "Industrial Sensor",
)

DeviceType = Literal[
    "Smart Camera",
    "Smart Lock",
    "Temperature Sensor",
    "Smart Energy Meter",
    "Industrial Sensor",
]

DeviceStatus = Literal["offline", "online", "starting", "restarting", "shutting_down", "isolated"]


def _reject_blank(value: str, field_label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} cannot be empty or contain only whitespace.")
    return cleaned


class DeviceCreate(BaseModel):
    """Fields a user may provide when registering a new device."""

    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        json_schema_extra={
            "example": {
                "name": "Farm Security Camera",
                "device_type": "Smart Camera",
                "location": "Main Entrance",
                "reporting_interval": 30,
            }
        },
    )

    name: str = Field(
        ...,
        min_length=2,
        max_length=60,
        description="Friendly device name (2 to 60 characters).",
    )
    device_type: DeviceType = Field(
        ...,
        description="One of the supported SENTINEL IoT device types.",
    )
    location: str = Field(
        ...,
        min_length=2,
        max_length=100,
        description="Where the device is installed (2 to 100 characters).",
    )
    reporting_interval: int = Field(
        ...,
        ge=1,
        le=3600,
        strict=True,
        description="Expected reporting interval in seconds (1 to 3600).",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _reject_blank(value, "Device name")

    @field_validator("location")
    @classmethod
    def validate_location(cls, value: str) -> str:
        return _reject_blank(value, "Location")


class DeviceUpdate(BaseModel):
    """Partial update schema — only supplied user-editable fields are updated."""

    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        json_schema_extra={
            "example": {
                "name": "North Gate Camera",
                "location": "North Entrance",
                "reporting_interval": 15,
            }
        },
    )

    name: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=60,
        description="Updated friendly device name (2 to 60 characters).",
    )
    device_type: Optional[DeviceType] = Field(
        default=None,
        description="Updated device type.",
    )
    location: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=100,
        description="Updated installation location (2 to 100 characters).",
    )
    reporting_interval: Optional[int] = Field(
        default=None,
        ge=1,
        le=3600,
        strict=True,
        description="Updated reporting interval in seconds (1 to 3600).",
    )

    @model_validator(mode="after")
    def reject_empty_or_null_updates(self) -> "DeviceUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: Optional[str]) -> Optional[str]:
        if value is not None:
            return _reject_blank(value, "Device name")
        return value

    @field_validator("location")
    @classmethod
    def validate_location(cls, value: Optional[str]) -> Optional[str]:
        if value is not None:
            return _reject_blank(value, "Location")
        return value


class DeviceResponse(BaseModel):
    """Complete device record returned by the API."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "device_id": "DEV-001",
                "name": "Farm Security Camera",
                "device_type": "Smart Camera",
                "location": "Main Entrance",
                "status": "offline",
                "health": "unknown",
                "risk_level": "unknown",
                "reporting_interval": 30,
                "created_at": "2026-12-28T00:00:00Z",
                "updated_at": "2026-12-28T00:00:00Z",
                "last_seen": None,
            }
        }
    )

    device_id: str = Field(..., description="Unique server-generated device identifier.")
    name: str
    device_type: DeviceType
    location: str
    status: DeviceStatus
    health: str
    risk_level: str
    reporting_interval: int
    created_at: str = Field(..., description="ISO-8601 UTC timestamp when registered.")
    updated_at: str = Field(..., description="ISO-8601 UTC timestamp when last updated.")
    last_seen: Optional[str] = Field(
        default=None,
        description="ISO-8601 UTC timestamp of last received activity, or null if never seen.",
    )


class DeviceSummaryResponse(BaseModel):
    """Live summary counts computed dynamically from registered devices."""

    total_devices: int
    online_devices: int
    offline_devices: int
    high_risk_devices: int


class DeleteDeviceResponse(BaseModel):
    """Confirmation message returned after deleting a device."""

    message: str
    device_id: str
