# ==============================================================================
# Telemetry Pydantic Schemas (Milestone 7.2 + B9 Detection Metadata)
# ==============================================================================

from typing import Any, Optional

from pydantic import BaseModel


class DetectionResultResponse(BaseModel):
    anomaly_detected: Optional[bool] = None
    anomaly_score: Optional[float] = None
    ml_anomaly: Optional[bool] = None
    rule_anomaly: Optional[bool] = None
    detection_method: str
    explanation: str
    model_version: Optional[str] = None
    evaluated_at: Optional[str] = None


class TelemetryItemResponse(BaseModel):
    device_id: str
    device_type: str
    event_id: str
    schema_version: str
    event_type: str
    timestamp: str
    received_at: str
    sequence_number: int
    reporting_interval: int
    readings: dict[str, Any]
    detection: Optional[DetectionResultResponse] = None


class LatestTelemetryResponse(BaseModel):
    device_id: str
    device_type: str
    has_telemetry: bool
    timestamp: Optional[str] = None
    received_at: Optional[str] = None
    sequence_number: Optional[int] = None
    readings: Optional[dict[str, Any]] = None
    detection: Optional[DetectionResultResponse] = None


class TelemetryHistoryResponse(BaseModel):
    device_id: str
    device_type: str
    total: int
    limit: int
    offset: int
    items: list[TelemetryItemResponse]


class DeviceTelemetrySummaryResponse(BaseModel):
    device_id: str
    device_type: str
    total_readings: int
    first_received_at: Optional[str] = None
    last_received_at: Optional[str] = None
    status: str
    reporting_interval: int


class AccountTelemetrySummaryResponse(BaseModel):
    total_telemetry_records: int
    reporting_devices: int
    online_devices: int
    offline_devices: int
    most_recent_received_at: Optional[str] = None


class AnalyticsBucketResponse(BaseModel):
    start_time: str
    end_time: str
    normal: int
    suspicious: int
    unavailable: int
    alerts: int


class AffectedDeviceAnalyticsResponse(BaseModel):
    device_id: str
    device_name: str
    device_type: str
    alert_count: int
    high_count: int
    medium_count: int
    low_count: int
    anomalous_readings: int


class RecentActivityItemResponse(BaseModel):
    event_id: str
    device_id: str
    device_name: str
    device_type: str
    location: str
    timestamp: str
    received_at: str
    sequence_number: int
    anomaly_detected: Optional[bool] = None
    ml_anomaly: Optional[bool] = None
    rule_anomaly: Optional[bool] = None
    detection_method: str
    explanation: str
    anomaly_score: Optional[float] = None
    model_version: Optional[str] = None


class TelemetryAnalyticsResponse(BaseModel):
    window_start: str
    window_end: str
    total_readings: int
    normal_readings: int
    anomalous_readings: int
    unavailable_readings: int
    prev_total_readings: int
    prev_anomalous_readings: int
    total_alerts: int
    active_alerts: int
    acknowledged_alerts: int
    resolved_alerts: int
    prev_active_alerts: int
    prev_resolved_alerts: int
    alert_severity: dict[str, int]
    device_status_counts: dict[str, int]
    device_risk_counts: dict[str, int]
    time_series: list[AnalyticsBucketResponse]
    affected_devices: list[AffectedDeviceAnalyticsResponse]
    heatmap: list[list[int]]
    recent_activity: list[RecentActivityItemResponse]
