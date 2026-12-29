"""Automated unit tests for SENTINEL AI Anomaly Detection Engine (B9)."""

from __future__ import annotations

import math
from pathlib import Path

import pytest

from ai_engine.config import DEVICE_FEATURES, MODEL_VERSION, SUPPORTED_DEVICE_TYPES
from ai_engine.dataset import extract_feature_vector, generate_test_data, generate_training_data
from ai_engine.detector import AnomalyDetector
from ai_engine.evaluate import evaluate_all_models
from ai_engine.rules import evaluate_rules
from ai_engine.train import train_all_models


def test_dataset_generation_reproducible_and_separated() -> None:
    for dtype in SUPPORTED_DEVICE_TYPES:
        a = generate_training_data(dtype, n_samples=40, seed=100)
        b = generate_training_data(dtype, n_samples=40, seed=100)
        assert a == b
        assert len(a) == 40
        for row in a:
            vec = extract_feature_vector(dtype, row)
            assert len(vec) == len(DEVICE_FEATURES[dtype])
            assert all(math.isfinite(v) for v in vec)

        test_rows, labels = generate_test_data(dtype, n_normal=20, n_abnormal=10, seed=9001)
        assert len(test_rows) == 30
        assert labels.count(0) == 20
        assert labels.count(1) == 10


def test_rules_distinguish_normal_and_abnormal() -> None:
    normal = evaluate_rules(
        "Temperature Sensor",
        {"temperature_c": 24.5, "humidity_percent": 55.0, "battery_percent": 95.0},
    )
    assert normal.anomaly_detected is False
    assert normal.triggered_rules == ()

    abnormal = evaluate_rules(
        "Temperature Sensor",
        {"temperature_c": 46.0, "humidity_percent": 20.0, "battery_percent": 90.0},
    )
    assert abnormal.anomaly_detected is True
    assert "temperature_out_of_band" in abnormal.triggered_rules
    assert "humidity_out_of_band" in abnormal.triggered_rules


def test_unavailable_model_never_classified_as_normal(tmp_path: Path) -> None:
    detector = AnomalyDetector(models_dir=tmp_path)  # empty dir -> no models!

    # Normal reading with NO model -> MUST be None / 'unavailable', NEVER False!
    res_normal = detector.predict(
        "Temperature Sensor",
        {"temperature_c": 24.0, "humidity_percent": 54.0, "battery_percent": 95.0},
    )
    assert res_normal.anomaly_detected is None
    assert res_normal.ml_anomaly is None
    assert res_normal.detection_method == "unavailable"
    assert res_normal.model_version is None

    # Abnormal reading with NO model -> rule catches it transparently!
    res_rule = detector.predict(
        "Temperature Sensor",
        {"temperature_c": 52.0, "humidity_percent": 90.0, "battery_percent": 90.0},
    )
    assert res_rule.anomaly_detected is True
    assert res_rule.ml_anomaly is None
    assert res_rule.rule_anomaly is True
    assert res_rule.detection_method == "rule"


def test_missing_readings_and_invalid_inputs_handled_gracefully(tmp_path: Path) -> None:
    detector = AnomalyDetector(models_dir=tmp_path)

    missing = detector.predict("Temperature Sensor", {"temperature_c": 25.0})
    assert missing.anomaly_detected is None
    assert missing.detection_method == "unavailable"

    nan_val = detector.predict(
        "Temperature Sensor",
        {"temperature_c": float("nan"), "humidity_percent": 55.0, "battery_percent": 90.0},
    )
    assert nan_val.anomaly_detected is None
    assert nan_val.detection_method == "unavailable"

    bad_type = detector.predict("Coffee Maker", {"temp": 90.0})
    assert bad_type.anomaly_detected is None
    assert bad_type.detection_method == "unavailable"


def test_train_predict_and_evaluate_all_devices(tmp_path: Path) -> None:
    trained = train_all_models(models_dir=tmp_path, n_samples=150, seed=100)
    assert len(trained) == 5

    detector = AnomalyDetector(models_dir=tmp_path)
    # Typical normal reading
    norm_res = detector.predict(
        "Smart Energy Meter",
        {"voltage_v": 230.0, "current_a": 4.5, "power_w": 983.25},
    )
    assert norm_res.model_version == MODEL_VERSION
    assert norm_res.ml_anomaly is False
    assert norm_res.anomaly_detected is False
    assert norm_res.anomaly_score is not None

    # Clear abnormal spike
    abn_res = detector.predict(
        "Smart Energy Meter",
        {"voltage_v": 240.0, "current_a": 30.0, "power_w": 6840.0},
    )
    assert abn_res.anomaly_detected is True
    assert abn_res.ml_anomaly is True
    assert abn_res.rule_anomaly is True
    assert abn_res.detection_method == "ml+rule"
    assert abn_res.anomaly_score > norm_res.anomaly_score

    # Evaluate on unseen seed
    report = evaluate_all_models(
        models_dir=tmp_path,
        n_normal=40,
        n_abnormal=20,
        seed=9001,
        include_long_run=False,
        save_report=True,
    )
    assert (tmp_path / "evaluation_report.json").is_file()
    for dtype in SUPPORTED_DEVICE_TYPES:
        entry = report["devices"][dtype]
        # Regression guard: NO supported device type may suffer complete ML detection failure
        assert entry["ml_only"]["recall"] >= 0.80, (
            f"ML-only recall collapsed for {dtype}: {entry['ml_only']}"
        )
        assert entry["combined"]["recall"] >= 0.90, (
            f"Combined recall too low for {dtype}: {entry['combined']}"
        )
        for key in ("ml_only", "rule_only", "combined"):
            m = entry[key]
            assert 0.0 <= m["precision"] <= 1.0
            assert 0.0 <= m["recall"] <= 1.0
            assert 0.0 <= m["f1_score"] <= 1.0
            assert 0.0 <= m["false_positive_rate"] <= 1.0
            cm = m["confusion_matrix"]
            assert cm["tn"] + cm["fp"] + cm["fn"] + cm["tp"] == 60


def test_production_models_long_running_false_positive_rate() -> None:
    """B12.1 regression guard: trained artifacts stay < 5% post-50 FPR on long runs."""
    report = evaluate_all_models(
        long_run_seeds=(9501, 9502, 9503),
        include_long_run=True,
        save_report=False,
    )
    for dtype in SUPPORTED_DEVICE_TYPES:
        lr = report["long_running"][dtype]
        assert lr["post50_ml_fpr"] < 0.05, (
            f"{dtype} long-running post-50 ML FPR too high: {lr['post50_ml_fpr']}"
        )
        assert lr["ml_only"]["recall"] >= 0.90, (
            f"{dtype} long-running ML recall too low: {lr['ml_only']['recall']}"
        )


def test_deviation_transformer_fit_transform_and_camera_ml_detection(tmp_path: Path) -> None:
    import numpy as np
    from ai_engine.features import DeviationFeatureTransformer
    from ai_engine.train import train_device_model

    # Transformer computes exact abs z-score + L2 + max using training stats only
    X_train = np.array([[10.0, 20.0], [12.0, 24.0]])
    tf = DeviationFeatureTransformer().fit(X_train)
    assert tf.n_features_in_ == 2
    out = tf.transform(np.array([[15.0, 22.0]]))
    assert out.shape == (1, 4)
    assert np.all(out >= 0.0)
    with pytest.raises(ValueError):
        tf.transform(np.array([[1.0, 2.0, 3.0]]))

    # Smart Camera ML-only must catch extreme clipped-boundary spike!
    train_device_model("Smart Camera", models_dir=tmp_path, n_samples=250, seed=100)
    det = AnomalyDetector(models_dir=tmp_path)
    cam_spike = det.predict(
        "Smart Camera",
        {"data_transfer_kb": 1600.0, "cpu_usage_percent": 92.0, "temperature_c": 61.0},
    )
    assert cam_spike.ml_anomaly is True
    assert cam_spike.rule_anomaly is True
    assert cam_spike.detection_method == "ml+rule"
    assert cam_spike.anomaly_detected is True
