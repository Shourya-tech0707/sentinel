"""AnomalyDetector combining per-device ML models and explainable rules (v2.0.0).

Uses Isolation Forest (with DeviationFeatureTransformer) for continuous sensors
and One-Class SVM (with StandardScaler) for Smart Lock discrete access counts.

Graceful degradation policy:
  - Missing readings, non-finite values, unsupported device types, or missing/
    corrupted model files NEVER crash ingestion.
  - When ML prediction is unavailable, `ml_anomaly` is None (never silently
    classified as normal!).
  - When both ML and rules are unavailable, `anomaly_detected` is None and
    `detection_method` is 'unavailable'.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from ai_engine.config import DEVICE_FEATURES, MODEL_VERSION, MODELS_DIR, model_path
from ai_engine.dataset import extract_feature_vector
from ai_engine.rules import evaluate_rules


@dataclass(frozen=True)
class DetectionResult:
    """Structured output returned by AnomalyDetector.predict()."""

    anomaly_detected: Optional[bool]
    anomaly_score: Optional[float]
    explanation: str
    detection_method: str  # 'ml+rule' | 'ml' | 'rule' | 'none' | 'unavailable'
    model_version: Optional[str]
    ml_anomaly: Optional[bool] = None
    rule_anomaly: Optional[bool] = None
    triggered_rules: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "anomaly_detected": self.anomaly_detected,
            "anomaly_score": self.anomaly_score,
            "explanation": self.explanation,
            "detection_method": self.detection_method,
            "model_version": self.model_version,
            "ml_anomaly": self.ml_anomaly,
            "rule_anomaly": self.rule_anomaly,
            "triggered_rules": list(self.triggered_rules),
        }


_ESTIMATOR_LABELS = {
    "IsolationForest": "Isolation Forest",
    "OneClassSVM": "One-Class SVM",
}


class AnomalyDetector:
    """Loads per-device ML artifacts lazily and combines them with explainable rules."""

    def __init__(self, models_dir: Optional[Path] = None) -> None:
        self.models_dir = models_dir if models_dir is not None else MODELS_DIR
        self._cache: dict[str, Optional[dict[str, Any]]] = {}

    def _load_artifact(self, device_type: str) -> Optional[dict[str, Any]]:
        if device_type in self._cache:
            return self._cache[device_type]

        artifact_file = model_path(device_type, self.models_dir)
        if not artifact_file.is_file():
            self._cache[device_type] = None
            return None

        try:
            import joblib

            artifact = joblib.load(artifact_file)
            if not isinstance(artifact, dict) or "pipeline" not in artifact:
                self._cache[device_type] = None
                return None
            self._cache[device_type] = artifact
            return artifact
        except Exception:
            self._cache[device_type] = None
            return None

    def clear_cache(self) -> None:
        self._cache.clear()

    def predict(self, device_type: str, readings: dict[str, Any]) -> DetectionResult:
        """Analyze one telemetry reading dictionary without raising on bad input."""
        if device_type not in DEVICE_FEATURES:
            return DetectionResult(
                anomaly_detected=None,
                anomaly_score=None,
                explanation=f"Detection unavailable: unsupported device type '{device_type}'.",
                detection_method="unavailable",
                model_version=None,
            )

        # 1. Validate required numerical features upfront (rejects missing/NaN/Inf/bad types)
        try:
            vector = extract_feature_vector(device_type, readings)
        except ValueError as exc:
            return DetectionResult(
                anomaly_detected=None,
                anomaly_score=None,
                explanation=f"Detection unavailable: invalid or missing readings ({exc})",
                detection_method="unavailable",
                model_version=None,
            )

        # 2. Run transparent rule-based checks
        rule_res = evaluate_rules(device_type, readings)

        # 3. Run per-device ML model if artifact is available
        artifact = self._load_artifact(device_type)
        ml_anomaly: Optional[bool] = None
        anomaly_score: Optional[float] = None
        loaded_version: Optional[str] = None
        estimator_label = "ML"

        if artifact is not None:
            try:
                import numpy as np

                pipeline = artifact["pipeline"]
                X = np.array([vector], dtype=float)
                pred = int(pipeline.predict(X)[0])  # -1 = anomaly, 1 = normal
                # Invert decision_function so higher score = MORE anomalous
                raw_score = float(-pipeline.decision_function(X)[0])
                ml_anomaly = pred == -1
                anomaly_score = round(raw_score, 4)
                loaded_version = str(artifact.get("model_version", MODEL_VERSION))
                raw_est = str(artifact.get("estimator", "IsolationForest"))
                estimator_label = _ESTIMATOR_LABELS.get(raw_est, raw_est)
            except Exception:
                ml_anomaly = None
                anomaly_score = None
                loaded_version = None
                estimator_label = "ML"

        # 4. Combine ML & rule verdicts transparently (never mask missing ML as normal!)
        if ml_anomaly is None:
            if rule_res.anomaly_detected:
                return DetectionResult(
                    anomaly_detected=True,
                    anomaly_score=None,
                    explanation=(
                        f"Rule check flagged unusual reading(s): {'; '.join(rule_res.reasons)}. "
                        f"ML model unavailable for {device_type}."
                    ),
                    detection_method="rule",
                    model_version=None,
                    ml_anomaly=None,
                    rule_anomaly=True,
                    triggered_rules=rule_res.triggered_rules,
                )
            return DetectionResult(
                anomaly_detected=None,
                anomaly_score=None,
                explanation=(
                    f"Detection incomplete: ML model unavailable for {device_type} "
                    f"(rules did not trigger; not classified as normal)."
                ),
                detection_method="unavailable",
                model_version=None,
                ml_anomaly=None,
                rule_anomaly=False,
                triggered_rules=(),
            )

        if ml_anomaly and rule_res.anomaly_detected:
            return DetectionResult(
                anomaly_detected=True,
                anomaly_score=anomaly_score,
                explanation=(
                    f"ML ({estimator_label} score {anomaly_score:+.4f}) and rule checks "
                    f"both flagged this reading: {'; '.join(rule_res.reasons)}."
                ),
                detection_method="ml+rule",
                model_version=loaded_version,
                ml_anomaly=True,
                rule_anomaly=True,
                triggered_rules=rule_res.triggered_rules,
            )

        if ml_anomaly:
            return DetectionResult(
                anomaly_detected=True,
                anomaly_score=anomaly_score,
                explanation=(
                    f"ML ({estimator_label} score {anomaly_score:+.4f}) flagged an unusual "
                    f"combination of readings (no static rule threshold exceeded)."
                ),
                detection_method="ml",
                model_version=loaded_version,
                ml_anomaly=True,
                rule_anomaly=False,
                triggered_rules=(),
            )

        if rule_res.anomaly_detected:
            return DetectionResult(
                anomaly_detected=True,
                anomaly_score=anomaly_score,
                explanation=(
                    f"Rule check flagged unusual reading(s): {'; '.join(rule_res.reasons)}. "
                    f"ML ({estimator_label} score {anomaly_score:+.4f}) did not flag it."
                ),
                detection_method="rule",
                model_version=loaded_version,
                ml_anomaly=False,
                rule_anomaly=True,
                triggered_rules=rule_res.triggered_rules,
            )

        return DetectionResult(
            anomaly_detected=False,
            anomaly_score=anomaly_score,
            explanation=(
                f"Within expected synthetic baseline "
                f"(ML {estimator_label} score {anomaly_score:+.4f}; no rules triggered)."
            ),
            detection_method="none",
            model_version=loaded_version,
            ml_anomaly=False,
            rule_anomaly=False,
            triggered_rules=(),
        )
