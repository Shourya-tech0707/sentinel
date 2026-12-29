# ==============================================================================
# Security Alert Pydantic Schemas (Milestone B10)
# ==============================================================================

from typing import Optional

from pydantic import BaseModel


class SecurityAlertResponse(BaseModel):
    alert_id: str
    device_id: str
    device_name: str
    device_type: str
    risk_level: str
    reason: str
    recommended_action: str
    detection_method: str
    status: str
    occurrence_count: int
    timestamp: str
    last_seen_at: str
    acknowledged_at: Optional[str] = None
    resolved_at: Optional[str] = None


class AlertListResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[SecurityAlertResponse]


class AlertSummaryResponse(BaseModel):
    total_alerts: int
    active_alerts: int
    acknowledged_alerts: int
    resolved_alerts: int
    high_risk_alerts: int
    medium_risk_alerts: int
    low_risk_alerts: int
