"""SENTINEL AI-Based Anomaly Detection Engine (Milestone B9).

Combines per-device scikit-learn Isolation Forest models trained on normal
synthetic simulator telemetry with simple, explainable rule-based checks.

No paid APIs, no cloud dependencies, no fabricated metrics, no risk scores,
and no automatic security alerts.
"""

from ai_engine.config import MODEL_VERSION, SUPPORTED_DEVICE_TYPES
from ai_engine.detector import AnomalyDetector, DetectionResult

__all__ = [
    "MODEL_VERSION",
    "SUPPORTED_DEVICE_TYPES",
    "AnomalyDetector",
    "DetectionResult",
]
