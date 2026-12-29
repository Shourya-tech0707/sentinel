"""Configuration & feature definitions for SENTINEL Isolation Forest models (B9)."""

from __future__ import annotations

from pathlib import Path

MODEL_VERSION = "iforest-2.0.0"

AI_ENGINE_DIR = Path(__file__).resolve().parent
MODELS_DIR = AI_ENGINE_DIR / "models"
EVALUATION_REPORT_PATH = MODELS_DIR / "evaluation_report.json"

SUPPORTED_DEVICE_TYPES: tuple[str, ...] = (
    "Smart Camera",
    "Smart Lock",
    "Temperature Sensor",
    "Smart Energy Meter",
    "Industrial Sensor",
)

# Exact numerical features fed into each device type's Isolation Forest model.
# Categorical fields (lock_state) and monotonic/depleting counters (energy_kwh,
# battery_percent) are excluded from unsupervised Isolation Forest scoring so
# normal long-running battery drain never triggers false positives. Low battery
# (< 15%) continues to be checked explicitly by ai_engine/rules.py.
DEVICE_FEATURES: dict[str, tuple[str, ...]] = {
    "Smart Camera": ("data_transfer_kb", "cpu_usage_percent", "temperature_c"),
    "Smart Lock": ("successful_access_count", "failed_access_count"),
    "Temperature Sensor": ("temperature_c", "humidity_percent"),
    "Smart Energy Meter": ("voltage_v", "current_a", "power_w"),
    "Industrial Sensor": ("vibration_mm_s", "temperature_c", "operating_load_percent"),
}

# Reproducible dataset defaults:
# - Training: normal-only (TRAIN_SEED), mixing short & long continuous episodes
# - Validation: 5 independent seeds for model checking
# - Final test: separate untouched seed (TEST_SEED)
# - Long-run evaluation: 10 independent unseen seeds x 600 continuous readings
TRAIN_SEED = 100
VALIDATION_SEEDS: tuple[int, ...] = (2001, 3001, 4001, 5001, 6001)
TEST_SEED = 77777
LONG_RUN_EVAL_SEEDS: tuple[int, ...] = (
    9101, 9102, 9103, 9104, 9105,
    9106, 9107, 9108, 9109, 9110,
)
TRAIN_EPISODE_LENGTHS: tuple[int, ...] = (80, 250, 600, 1000)
TRAIN_SAMPLES_PER_DEVICE = 4000
TEST_NORMAL_PER_DEVICE = 200
TEST_ABNORMAL_PER_DEVICE = 100
LONG_RUN_NORMAL_STEPS = 600
LONG_RUN_ABNORMAL_STEPS = 200

# Conservative contamination for normal-only IsolationForest training
IFOREST_CONTAMINATION = 0.005
IFOREST_N_ESTIMATORS = 150
IFOREST_RANDOM_STATE = 42


def model_filename(device_type: str) -> str:
    """Map device type name to a safe joblib artifact filename."""
    slug = device_type.lower().replace(" ", "_")
    return f"{slug}_iforest.joblib"


def model_path(device_type: str, models_dir: Path | None = None) -> Path:
    base = models_dir if models_dir is not None else MODELS_DIR
    return base / model_filename(device_type)
