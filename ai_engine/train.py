"""Train per-device anomaly detection models on normal telemetry (v2.0.0).

Usage (from SENTINEL root):
  .\\backend\\.venv\\Scripts\\python.exe -m ai_engine.train
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

_ROOT_DIR = str(Path(__file__).resolve().parents[1])
if _ROOT_DIR not in sys.path:
    sys.path.insert(0, _ROOT_DIR)

from ai_engine.config import (  # noqa: E402
    DEVICE_FEATURES,
    IFOREST_CONTAMINATION,
    IFOREST_N_ESTIMATORS,
    IFOREST_RANDOM_STATE,
    MODEL_VERSION,
    MODELS_DIR,
    SUPPORTED_DEVICE_TYPES,
    TRAIN_SAMPLES_PER_DEVICE,
    TRAIN_SEED,
    model_path,
)
from ai_engine.dataset import extract_feature_vector, generate_training_data  # noqa: E402
from ai_engine.features import DeviationFeatureTransformer  # noqa: E402


def _build_pipeline(device_type: str):
    """Build an unsupervised normal-only anomaly detection pipeline.

    Continuous sensors use DeviationFeatureTransformer + IsolationForest.
    Smart Lock's stationary access counters are low-cardinality discrete counts
    ({0, 1} in normal data), where tree-based splits cannot extrapolate past the
    training maximum; StandardScaler + RBF OneClassSVM handles discrete distance
    cleanly using the exact same scikit-learn predict/decision_function API.
    """
    from sklearn.ensemble import IsolationForest
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler
    from sklearn.svm import OneClassSVM

    if device_type == "Smart Lock":
        return (
            Pipeline(
                [
                    ("scaler", StandardScaler()),
                    ("model", OneClassSVM(kernel="rbf", nu=0.005, gamma=0.5)),
                ]
            ),
            "OneClassSVM",
        )

    return (
        Pipeline(
            [
                ("deviation", DeviationFeatureTransformer()),
                (
                    "model",
                    IsolationForest(
                        n_estimators=IFOREST_N_ESTIMATORS,
                        contamination=IFOREST_CONTAMINATION,
                        random_state=IFOREST_RANDOM_STATE,
                    ),
                ),
            ]
        ),
        "IsolationForest",
    )


def train_device_model(
    device_type: str,
    *,
    models_dir: Optional[Path] = None,
    n_samples: int = TRAIN_SAMPLES_PER_DEVICE,
    seed: int = TRAIN_SEED,
) -> dict:
    """Train and persist one leakage-free unsupervised anomaly pipeline."""
    import joblib
    import numpy as np

    raw_rows = generate_training_data(device_type, n_samples=n_samples, seed=seed)
    X = np.array([extract_feature_vector(device_type, r) for r in raw_rows], dtype=float)

    pipeline, estimator_name = _build_pipeline(device_type)
    pipeline.fit(X)

    target_dir = models_dir if models_dir is not None else MODELS_DIR
    target_dir.mkdir(parents=True, exist_ok=True)
    out_file = model_path(device_type, target_dir)

    artifact = {
        "model_version": MODEL_VERSION,
        "estimator": estimator_name,
        "device_type": device_type,
        "features": list(DEVICE_FEATURES[device_type]),
        "n_train_samples": len(raw_rows),
        "train_seed": seed,
        "trained_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "pipeline": pipeline,
    }
    joblib.dump(artifact, out_file)

    return {
        "device_type": device_type,
        "model_version": MODEL_VERSION,
        "estimator": estimator_name,
        "features": list(DEVICE_FEATURES[device_type]),
        "n_train_samples": len(raw_rows),
        "artifact_path": str(out_file),
    }


def train_all_models(
    *,
    models_dir: Optional[Path] = None,
    n_samples: int = TRAIN_SAMPLES_PER_DEVICE,
    seed: int = TRAIN_SEED,
) -> list[dict]:
    """Train and persist anomaly detection models for all 5 SENTINEL device types."""
    results: list[dict] = []
    for device_type in SUPPORTED_DEVICE_TYPES:
        results.append(
            train_device_model(
                device_type,
                models_dir=models_dir,
                n_samples=n_samples,
                seed=seed,
            )
        )
    return results


def main() -> int:
    print(f"[SENTINEL AI] Training per-device anomaly models ({MODEL_VERSION})...")
    summary = train_all_models()
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
