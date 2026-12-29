"""Honest multi-seed validation & untouched final test evaluation (B9.1).

Reports precision, recall, F1 score, false positive rate (FPR), and confusion
matrix for ML-only, Rule-only, and Combined (ML + Rules) across:
  1. Five independent validation seeds (2001, 3001, 4001, 5001, 6001)
  2. One separate untouched final test seed (77777)

Usage (from SENTINEL root):
  .\\backend\\.venv\\Scripts\\python.exe -m ai_engine.evaluate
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
    EVALUATION_REPORT_PATH,
    LONG_RUN_ABNORMAL_STEPS,
    LONG_RUN_EVAL_SEEDS,
    LONG_RUN_NORMAL_STEPS,
    MODEL_VERSION,
    MODELS_DIR,
    SUPPORTED_DEVICE_TYPES,
    TEST_ABNORMAL_PER_DEVICE,
    TEST_NORMAL_PER_DEVICE,
    TEST_SEED,
    VALIDATION_SEEDS,
)
from ai_engine.dataset import (  # noqa: E402
    extract_feature_vector,
    generate_continuous_episode,
    generate_recovery_episode,
    generate_test_data,
)
from ai_engine.detector import AnomalyDetector  # noqa: E402
from ai_engine.rules import evaluate_rules  # noqa: E402


def _compute_metrics(y_true: list[int], y_pred: list[int]) -> dict:
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0

    return {
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "false_positive_rate": round(fpr, 4),
        "false_positives": fp,
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
    }


def _eval_one_seed(
    detector: AnomalyDetector,
    device_type: str,
    *,
    seed: int,
    n_normal: int,
    n_abnormal: int,
) -> dict:
    import numpy as np

    readings, labels = generate_test_data(
        device_type,
        n_normal=n_normal,
        n_abnormal=n_abnormal,
        seed=seed,
    )
    artifact = detector._load_artifact(device_type)
    if artifact is None:
        raise RuntimeError(
            f"Model unavailable for '{device_type}'. Run `python -m ai_engine.train` first."
        )

    # Batch-score using the exact saved pipeline (identical predictions, ~100x faster)
    X = np.array([extract_feature_vector(device_type, r) for r in readings], dtype=float)
    raw_preds = artifact["pipeline"].predict(X)
    ml_preds = [1 if int(p) == -1 else 0 for p in raw_preds]
    rule_preds = [1 if evaluate_rules(device_type, r).anomaly_detected else 0 for r in readings]
    combined_preds = [1 if (m == 1 or r == 1) else 0 for m, r in zip(ml_preds, rule_preds)]

    return {
        "seed": seed,
        "test_samples": len(labels),
        "normal_samples": n_normal,
        "abnormal_samples": n_abnormal,
        "ml_only": _compute_metrics(labels, ml_preds),
        "rule_only": _compute_metrics(labels, rule_preds),
        "combined": _compute_metrics(labels, combined_preds),
    }


def _aggregate_seeds(seed_reports: list[dict]) -> dict:
    out: dict[str, dict] = {}
    for mode in ("ml_only", "rule_only", "combined"):
        n = len(seed_reports)
        tn = sum(r[mode]["confusion_matrix"]["tn"] for r in seed_reports)
        fp = sum(r[mode]["confusion_matrix"]["fp"] for r in seed_reports)
        fn = sum(r[mode]["confusion_matrix"]["fn"] for r in seed_reports)
        tp = sum(r[mode]["confusion_matrix"]["tp"] for r in seed_reports)
        out[mode] = {
            "avg_precision": round(sum(r[mode]["precision"] for r in seed_reports) / n, 4),
            "avg_recall": round(sum(r[mode]["recall"] for r in seed_reports) / n, 4),
            "avg_f1_score": round(sum(r[mode]["f1_score"] for r in seed_reports) / n, 4),
            "avg_false_positive_rate": round(sum(r[mode]["false_positive_rate"] for r in seed_reports) / n, 4),
            "total_false_positives": fp,
            "total_confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        }
    return out


def _evaluate_long_running(
    detector: AnomalyDetector,
    device_type: str,
    *,
    seeds: tuple[int, ...] = LONG_RUN_EVAL_SEEDS,
    n_normal: int = LONG_RUN_NORMAL_STEPS,
    n_abnormal: int = LONG_RUN_ABNORMAL_STEPS,
) -> dict:
    """Evaluate uninterrupted continuous episodes across 10 independent unseen seeds."""
    import numpy as np

    artifact = detector._load_artifact(device_type)
    if artifact is None:
        raise RuntimeError(
            f"Model unavailable for '{device_type}'. Run `python -m ai_engine.train` first."
        )
    pipeline = artifact["pipeline"]

    all_y_true: list[int] = []
    all_ml: list[int] = []
    all_rule: list[int] = []
    all_comb: list[int] = []

    post50_ml_fp = 0
    post50_total = 0

    rec_post_ml_fp = 0
    rec_post_total = 0
    rec_abn_ml_tp = 0
    rec_abn_total = 0

    for s in seeds:
        norm_rows = generate_continuous_episode(device_type, n_steps=n_normal, mode="normal", seed=s)
        abn_rows = generate_continuous_episode(
            device_type, n_steps=n_abnormal, mode="abnormal", seed=s + 50000
        )
        rows = norm_rows + abn_rows
        labels = [0] * len(norm_rows) + [1] * len(abn_rows)

        X = np.array([extract_feature_vector(device_type, r) for r in rows], dtype=float)
        ml_preds = [1 if int(p) == -1 else 0 for p in pipeline.predict(X)]
        rule_preds = [1 if evaluate_rules(device_type, r).anomaly_detected else 0 for r in rows]
        comb_preds = [1 if (m == 1 or r == 1) else 0 for m, r in zip(ml_preds, rule_preds)]

        all_y_true.extend(labels)
        all_ml.extend(ml_preds)
        all_rule.extend(rule_preds)
        all_comb.extend(comb_preds)

        post50_slice = ml_preds[50:n_normal]
        post50_ml_fp += sum(post50_slice)
        post50_total += len(post50_slice)

        # Recovery scenario: normal -> abnormal -> restore normal
        rec_rows, rec_labels, rec_start = generate_recovery_episode(
            device_type, seed=s + 80000
        )
        X_rec = np.array([extract_feature_vector(device_type, r) for r in rec_rows], dtype=float)
        rec_ml = [1 if int(p) == -1 else 0 for p in pipeline.predict(X_rec)]
        for lbl, pred in zip(rec_labels[:rec_start], rec_ml[:rec_start]):
            if lbl == 1:
                rec_abn_total += 1
                rec_abn_ml_tp += pred
        after_preds = rec_ml[rec_start:]
        rec_post_ml_fp += sum(after_preds)
        rec_post_total += len(after_preds)

    return {
        "seeds": list(seeds),
        "normal_steps_per_seed": n_normal,
        "abnormal_steps_per_seed": n_abnormal,
        "post50_ml_fpr": round(post50_ml_fp / max(1, post50_total), 4),
        "post50_ml_false_positives": post50_ml_fp,
        "post50_normal_samples": post50_total,
        "recovery_abnormal_ml_recall": round(rec_abn_ml_tp / max(1, rec_abn_total), 4),
        "recovery_post_restore_ml_fpr": round(rec_post_ml_fp / max(1, rec_post_total), 4),
        "ml_only": _compute_metrics(all_y_true, all_ml),
        "rule_only": _compute_metrics(all_y_true, all_rule),
        "combined": _compute_metrics(all_y_true, all_comb),
    }


def evaluate_all_models(
    *,
    models_dir: Optional[Path] = None,
    n_normal: int = TEST_NORMAL_PER_DEVICE,
    n_abnormal: int = TEST_ABNORMAL_PER_DEVICE,
    seed: int = TEST_SEED,
    validation_seeds: tuple[int, ...] = VALIDATION_SEEDS,
    long_run_seeds: tuple[int, ...] = LONG_RUN_EVAL_SEEDS,
    include_long_run: bool = True,
    save_report: bool = True,
) -> dict:
    """Evaluate all 5 trained models across validation, final test, and long-run continuous seeds."""
    detector = AnomalyDetector(models_dir=models_dir)
    final_devices: dict[str, dict] = {}
    validation_summary: dict[str, dict] = {}
    long_running: dict[str, dict] = {}

    for device_type in SUPPORTED_DEVICE_TYPES:
        val_runs = [
            _eval_one_seed(detector, device_type, seed=s, n_normal=n_normal, n_abnormal=n_abnormal)
            for s in validation_seeds
        ]
        validation_summary[device_type] = {
            "seeds": list(validation_seeds),
            "aggregate": _aggregate_seeds(val_runs),
            "per_seed": val_runs,
        }
        final_devices[device_type] = _eval_one_seed(
            detector,
            device_type,
            seed=seed,
            n_normal=n_normal,
            n_abnormal=n_abnormal,
        )
        if include_long_run:
            long_running[device_type] = _evaluate_long_running(
                detector,
                device_type,
                seeds=long_run_seeds,
            )

    report = {
        "model_version": MODEL_VERSION,
        "evaluated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "dataset_note": (
            "Synthetic simulator data ONLY — validation seeds, long-run seeds, and final "
            "untouched test seed are completely separate from training. Does NOT represent real-world accuracy."
        ),
        "validation_seeds": list(validation_seeds),
        "long_run_seeds": list(long_run_seeds),
        "test_seed": seed,
        "validation": validation_summary,
        "long_running": long_running,
        "devices": final_devices,
    }

    if save_report:
        out_path = (models_dir or MODELS_DIR) / EVALUATION_REPORT_PATH.name
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    return report


def main() -> int:
    report = evaluate_all_models(save_report=True, include_long_run=True)
    compact = {
        "model_version": report["model_version"],
        "long_running_summary": report["long_running"],
        "final_untouched_test": report["devices"],
    }
    print(json.dumps(compact, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
