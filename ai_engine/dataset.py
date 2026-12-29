"""Reproducible synthetic dataset generator reusing iot_simulator devices (B9).

Strictly separates:
  - Training data: normal behaviour ONLY (no anomaly labels leaked to IsolationForest).
  - Unseen test data: completely different random seed, containing both normal
    and abnormal examples for honest offline evaluation.
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

# Ensure SENTINEL root is importable when invoked as a script or module
_ROOT_DIR = str(Path(__file__).resolve().parents[1])
if _ROOT_DIR not in sys.path:
    sys.path.insert(0, _ROOT_DIR)

from ai_engine.config import (  # noqa: E402
    DEVICE_FEATURES,
    SUPPORTED_DEVICE_TYPES,
    TEST_ABNORMAL_PER_DEVICE,
    TEST_NORMAL_PER_DEVICE,
    TEST_SEED,
    TRAIN_EPISODE_LENGTHS,
    TRAIN_SAMPLES_PER_DEVICE,
    TRAIN_SEED,
)
from iot_simulator.devices import DEVICE_CLASS_MAP  # noqa: E402


class _StepClock:
    def __init__(self, start: datetime, step_seconds: int = 5) -> None:
        self._now = start
        self._step = timedelta(seconds=step_seconds)

    def __call__(self) -> datetime:
        ts = self._now
        self._now += self._step
        return ts


def _generate_rows(
    device_type: str,
    *,
    count: int,
    mode: str,
    seed: int,
    episode_lengths: tuple[int, ...] = TRAIN_EPISODE_LENGTHS,
) -> list[dict[str, Any]]:
    cls = DEVICE_CLASS_MAP[device_type]
    rows: list[dict[str, Any]] = []
    remaining = count
    ep_idx = 0
    base_time = datetime(2026, 1, 1, 0, 0, 0, tzinfo=timezone.utc)

    while remaining > 0:
        planned = episode_lengths[ep_idx % len(episode_lengths)]
        batch = min(planned, remaining)
        dev = cls(
            device_id=f"SYN-{ep_idx + 1:03d}",
            device_name=f"Synthetic {device_type}",
            reporting_interval=5,
            seed=seed + ep_idx * 97,
            clock=_StepClock(base_time + timedelta(hours=ep_idx)),
        )
        dev.start()
        dev.set_mode(mode)
        for _ in range(batch):
            msg = dev.generate_telemetry()
            assert msg is not None
            rows.append(msg["readings"])
        remaining -= batch
        ep_idx += 1
    return rows


def generate_continuous_episode(
    device_type: str,
    *,
    n_steps: int,
    mode: str,
    seed: int,
) -> list[dict[str, Any]]:
    """Generate one uninterrupted continuous episode (no resets)."""
    if device_type not in SUPPORTED_DEVICE_TYPES:
        raise ValueError(f"Unsupported device_type: {device_type!r}")
    return _generate_rows(
        device_type,
        count=n_steps,
        mode=mode,
        seed=seed,
        episode_lengths=(n_steps,),
    )


def generate_recovery_episode(
    device_type: str,
    *,
    n_normal_before: int = 100,
    n_abnormal: int = 40,
    n_normal_after: int = 120,
    seed: int,
) -> tuple[list[dict[str, Any]], list[int], int]:
    """Generate one normal -> abnormal -> restore normal continuous episode.

    Returns (readings, labels, recovery_start_index).
    """
    cls = DEVICE_CLASS_MAP[device_type]
    base_time = datetime(2026, 6, 1, 0, 0, 0, tzinfo=timezone.utc)
    dev = cls(
        device_id="REC-001",
        device_name=f"Recovery {device_type}",
        reporting_interval=5,
        seed=seed,
        clock=_StepClock(base_time),
    )
    readings: list[dict[str, Any]] = []
    labels: list[int] = []

    dev.start()
    dev.set_mode("normal")
    for _ in range(n_normal_before):
        readings.append(dev.generate_telemetry()["readings"])
        labels.append(0)

    dev.set_mode("abnormal")
    for _ in range(n_abnormal):
        readings.append(dev.generate_telemetry()["readings"])
        labels.append(1)

    recovery_start = len(readings)
    dev.restore_normal()
    for _ in range(n_normal_after):
        readings.append(dev.generate_telemetry()["readings"])
        labels.append(0)

    return readings, labels, recovery_start


def generate_training_data(
    device_type: str,
    *,
    n_samples: int = TRAIN_SAMPLES_PER_DEVICE,
    seed: int = TRAIN_SEED,
) -> list[dict[str, Any]]:
    """Generate normal-only training readings for one supported device type."""
    if device_type not in SUPPORTED_DEVICE_TYPES:
        raise ValueError(f"Unsupported device_type: {device_type!r}")
    offset = SUPPORTED_DEVICE_TYPES.index(device_type) * 1000
    return _generate_rows(device_type, count=n_samples, mode="normal", seed=seed + offset)


def generate_test_data(
    device_type: str,
    *,
    n_normal: int = TEST_NORMAL_PER_DEVICE,
    n_abnormal: int = TEST_ABNORMAL_PER_DEVICE,
    seed: int = TEST_SEED,
) -> tuple[list[dict[str, Any]], list[int]]:
    """Generate unseen labeled test readings (0 = normal, 1 = abnormal).

    Labels are returned separately strictly for evaluation metrics — never passed
    to the model as input features.
    """
    if device_type not in SUPPORTED_DEVICE_TYPES:
        raise ValueError(f"Unsupported device_type: {device_type!r}")
    offset = SUPPORTED_DEVICE_TYPES.index(device_type) * 1000
    normal_rows = _generate_rows(device_type, count=n_normal, mode="normal", seed=seed + offset)
    abnormal_rows = _generate_rows(device_type, count=n_abnormal, mode="abnormal", seed=seed + offset + 500)
    readings = normal_rows + abnormal_rows
    labels = [0] * len(normal_rows) + [1] * len(abnormal_rows)
    return readings, labels


def extract_feature_vector(device_type: str, readings: dict[str, Any]) -> list[float]:
    """Extract ordered finite float feature vector matching DEVICE_FEATURES."""
    import math

    features = DEVICE_FEATURES.get(device_type)
    if features is None:
        raise ValueError(f"Unsupported device_type: {device_type!r}")
    if not isinstance(readings, dict):
        raise ValueError("readings must be a dictionary.")

    vector: list[float] = []
    for name in features:
        if name not in readings:
            raise ValueError(f"Missing required feature '{name}' for {device_type}.")
        val = readings[name]
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise ValueError(f"Feature '{name}' must be a numeric value.")
        fval = float(val)
        if not math.isfinite(fval):
            raise ValueError(f"Feature '{name}' must be finite (no NaN/Infinity).")
        vector.append(fval)
    return vector
