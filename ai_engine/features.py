"""Leakage-free deviation feature transformer for Isolation Forest (B9.1).

Fits mean and standard deviation strictly on normal training telemetry, then
maps any reading vector x to:
  [|z_1|, |z_2|, ..., |z_k|, L2_norm(z), max(|z|)]

Why:
  When normal training readings pile up against a clipped simulator boundary
  (e.g. Smart Camera data_transfer_kb reaching 420 KB in 36.3% of training rows),
  vanilla IsolationForest can exhibit boundary saturation and miss extreme
  out-of-range spikes. Explicit standardized deviation magnitudes eliminate
  that masking without manipulating datasets or hardcoding predictions.
"""

from __future__ import annotations

import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin


class DeviationFeatureTransformer(BaseEstimator, TransformerMixin):
    """Transforms numerical telemetry into absolute standardized deviations + aggregates."""

    def fit(self, X: np.ndarray, y: np.ndarray | None = None) -> "DeviationFeatureTransformer":
        arr = np.asarray(X, dtype=float)
        if arr.ndim != 2 or arr.shape[0] < 1:
            raise ValueError("X must be a non-empty 2D array.")
        self.mean_ = arr.mean(axis=0)
        std = arr.std(axis=0)
        # Guard against zero-variance training columns
        self.scale_ = np.where(std > 1e-9, std, 1.0)
        self.n_features_in_ = arr.shape[1]
        return self

    def transform(self, X: np.ndarray) -> np.ndarray:
        arr = np.asarray(X, dtype=float)
        if arr.ndim != 2 or arr.shape[1] != self.n_features_in_:
            raise ValueError(
                f"Expected 2D array with {self.n_features_in_} features, got shape {arr.shape}."
            )
        abs_z = np.abs((arr - self.mean_) / self.scale_)
        l2_norm = np.sqrt((abs_z ** 2).sum(axis=1, keepdims=True))
        max_dev = abs_z.max(axis=1, keepdims=True)
        return np.hstack([abs_z, l2_norm, max_dev])
