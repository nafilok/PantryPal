"""
Training Pipeline Model AI #2: Ranking & Preferensi Ide Menu Harian (Menu Ranker)
=================================================================================
Menghasilkan:
  - public/models/menu_ranker_model.onnx
  - public/models/menu_feature_config.json

Cara pakai:
  1. Training awal dengan data sintetis preferensi masakan rumahan Indonesia:
       python ml_pipeline/train_menu_ranker.py
  2. Retraining dari file JSON ekspor aplikasi (memakai tabel menu_feedback):
       python ml_pipeline/train_menu_ranker.py --data path/to/dapuribu-export.json
  3. Retraining dari CSV menu_feedback:
       python ml_pipeline/train_menu_ranker.py --data path/to/menu_feedback.csv
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
import pandas as pd
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from feature_schema import HOUSEHOLD_MODES, MENU_BOUNDS, MENU_FEATURE_NAMES

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = ROOT_DIR / "public" / "models"


def clip(val: float, low: float, high: float) -> float:
    return float(max(low, min(high, val)))


def build_menu_feature_vector(sample: dict[str, Any]) -> list[float]:
    """Konversi 1 kandidat resep + konteks stok rumah menjadi vektor 16 fitur float32."""
    return [
        clip(float(sample.get("main_ingredient_coverage", 0.0)), 0.0, 1.0),
        clip(float(sample.get("optional_ingredient_coverage", 0.0)), 0.0, 1.0),
        clip(float(sample.get("missing_main_count", 0.0)), *MENU_BOUNDS["missing_main_count"]),
        clip(float(sample.get("expiring_ingredient_ratio", 0.0)), 0.0, 1.0),
        clip(float(sample.get("surplus_ingredient_ratio", 0.0)), 0.0, 1.0),
        clip(float(sample.get("cook_time_norm", 0.33)), *MENU_BOUNDS["cook_time_norm"]),
        clip(float(sample.get("estimated_cost_norm", 0.30)), *MENU_BOUNDS["estimated_cost_norm"]),
        clip(float(sample.get("mode_tag_match", 0.5)), 0.0, 1.0),
        1.0 if bool(sample.get("is_hemat_tag", False)) else 0.0,
        1.0 if bool(sample.get("is_cepat_tag", False)) else 0.0,
        1.0 if bool(sample.get("is_tamu_tag", False)) else 0.0,
        clip(float(sample.get("past_like_rate", 0.5)), 0.0, 1.0),
        clip(float(sample.get("past_skip_rate", 0.2)), 0.0, 1.0),
        clip(float(sample.get("days_since_last_cooked_norm", 1.0)), 0.0, 1.0),
        clip(float(sample.get("category_affinity", 0.5)), 0.0, 1.0),
        clip(float(sample.get("tfidf_stock_similarity", 0.4)), 0.0, 1.0),
    ]


def generate_synthetic_menu_dataset(
    n_samples: int = 4000, seed: int = 123
) -> tuple[np.ndarray, np.ndarray]:
    """
    Simulasi keputusan harian ibu rumah tangga Indonesia saat memilih menu:
    - Sangat mengutamakan bahan utama yang sudah tersedia di kulkas/dapur.
    - Memberi prioritas tinggi untuk bahan segar yang hampir kedaluwarsa (anti-mubazir).
    - Menyesuaikan dengan kondisi rumah (mode Hemat, Ada Tamu, Puasa/Lebaran, Normal).
    - Menghindari menu yang baru saja dimasak kemarin, dan mengingat selera keluarga.
    """
    rng = np.random.default_rng(seed)
    X_rows: list[list[float]] = []
    y_rows: list[int] = []

    for _ in range(n_samples):
        n_main = int(rng.integers(2, 6))
        available_main = int(rng.integers(0, n_main + 1))
        main_cov = available_main / n_main
        missing_main = float(n_main - available_main)

        opt_cov = float(rng.uniform(0.2, 1.0))
        expiring_ratio = (
            float(rng.choice([0.0, 0.25, 0.5, 0.75, 1.0], p=[0.55, 0.16, 0.15, 0.08, 0.06]))
            if available_main > 0
            else 0.0
        )
        surplus_ratio = float(rng.uniform(0.0, 0.8)) if available_main > 0 else 0.0

        cook_time_min = float(rng.choice([10, 15, 20, 25, 30, 40, 50, 65, 80]))
        cook_time_norm = cook_time_min / 90.0

        est_cost = float(rng.uniform(12000, 95000))
        est_cost_norm = est_cost / 100000.0

        mode = str(rng.choice(HOUSEHOLD_MODES, p=[0.50, 0.22, 0.14, 0.14]))
        is_hemat = est_cost <= 30000 and rng.random() < 0.8
        is_cepat = cook_time_min <= 25 and rng.random() < 0.85
        is_tamu = est_cost >= 45000 and rng.random() < 0.7

        if mode == "hemat":
            mode_tag_match = 1.0 if is_hemat else (0.35 if est_cost <= 42000 else 0.0)
        elif mode == "ada_tamu":
            mode_tag_match = 1.0 if is_tamu else 0.25
        elif mode == "puasa_lebaran":
            mode_tag_match = 0.9 if (is_cepat or is_tamu) else 0.45
        else:
            mode_tag_match = 0.85 if (is_cepat or is_hemat) else 0.6

        past_like = float(rng.beta(2.2, 2.0))
        past_skip = float(rng.beta(1.5, 3.2))
        days_since_cooked_norm = float(rng.choice([0.07, 0.14, 0.3, 0.6, 1.0], p=[0.08, 0.10, 0.16, 0.24, 0.42]))
        category_affinity = float(rng.beta(2.5, 2.0))

        # TF-IDF similarity berkorelasi erat dengan coverage bahan + bahan segar
        tfidf_sim = clip(
            0.65 * main_cov + 0.20 * opt_cov + 0.15 * expiring_ratio + float(rng.normal(0.0, 0.08)),
            0.0,
            1.0,
        )

        # Logit utilitas pilihan ibu (ground-truth latent preference)
        logit = (
            -3.15
            + 3.30 * main_cov
            + 0.45 * opt_cov
            - 0.55 * missing_main
            + 1.95 * expiring_ratio
            + 0.55 * surplus_ratio
            - 0.65 * cook_time_norm
            - (0.95 * est_cost_norm if mode == "hemat" else 0.20 * est_cost_norm)
            + 1.25 * mode_tag_match
            + 0.25 * float(is_cepat)
            + 1.45 * (past_like - 0.5)
            - 1.35 * past_skip
            + 1.05 * days_since_cooked_norm
            + 0.75 * (category_affinity - 0.5)
            + 1.15 * tfidf_sim
            + float(rng.normal(0.0, 0.35))
        )
        prob = 1.0 / (1.0 + np.exp(-logit))
        label = int(rng.random() < prob)

        sample = {
            "main_ingredient_coverage": main_cov,
            "optional_ingredient_coverage": opt_cov,
            "missing_main_count": missing_main,
            "expiring_ingredient_ratio": expiring_ratio,
            "surplus_ingredient_ratio": surplus_ratio,
            "cook_time_norm": cook_time_norm,
            "estimated_cost_norm": est_cost_norm,
            "mode_tag_match": mode_tag_match,
            "is_hemat_tag": is_hemat,
            "is_cepat_tag": is_cepat,
            "is_tamu_tag": is_tamu,
            "past_like_rate": past_like,
            "past_skip_rate": past_skip,
            "days_since_last_cooked_norm": days_since_cooked_norm,
            "category_affinity": category_affinity,
            "tfidf_stock_similarity": tfidf_sim,
        }
        X_rows.append(build_menu_feature_vector(sample))
        y_rows.append(label)

    return np.asarray(X_rows, dtype=np.float32), np.asarray(y_rows, dtype=np.int64)


def extract_real_feedback_from_export(data_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """
    Membaca menu_feedback asli (yang sudah merekam featureSnapshot saat tombol
    'Masak Ini', 'Suka', atau 'Lewati' ditekan di PWA).
    """
    if data_path.suffix.lower() == ".csv":
        df = pd.read_csv(data_path)
        records = df.to_dict(orient="records")
    else:
        payload = json.loads(data_path.read_text(encoding="utf-8"))
        records = payload.get("menu_feedback", [])

    X_real: list[list[float]] = []
    y_real: list[int] = []

    for rec in records:
        action = str(rec.get("action", ""))
        if action not in {"cooked", "liked", "skipped"}:
            continue
        label = 1 if action in {"cooked", "liked"} else 0

        snapshot = rec.get("featureSnapshot")
        if isinstance(snapshot, str):
            try:
                snapshot = json.loads(snapshot)
            except json.JSONDecodeError:
                snapshot = None

        if isinstance(snapshot, list) and len(snapshot) == len(MENU_FEATURE_NAMES):
            X_real.append([float(v) for v in snapshot])
            y_real.append(label)
        elif isinstance(snapshot, dict):
            X_real.append(build_menu_feature_vector(snapshot))
            y_real.append(label)

    if not X_real:
        return np.empty((0, len(MENU_FEATURE_NAMES)), dtype=np.float32), np.empty((0,), dtype=np.int64)
    return np.asarray(X_real, dtype=np.float32), np.asarray(y_real, dtype=np.int64)


def train_and_export(data_path: Path | None, out_dir: Path, n_synthetic: int) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)

    X_syn, y_syn = generate_synthetic_menu_dataset(n_samples=n_synthetic, seed=123)
    real_count = 0

    if data_path is not None and data_path.exists():
        X_real, y_real = extract_real_feedback_from_export(data_path)
        real_count = len(X_real)
        print(f"[MenuRanker] Ditemukan {real_count} catatan feedback asli dari {data_path}")
        if real_count >= 120 and len(np.unique(y_real)) == 2:
            X, y = X_real, y_real
            sample_weight = np.ones(len(y), dtype=np.float32)
        elif real_count > 0:
            X = np.vstack([X_syn, X_real])
            y = np.concatenate([y_syn, y_real])
            sample_weight = np.concatenate(
                [np.ones(len(y_syn), dtype=np.float32), np.full(real_count, 6.0, dtype=np.float32)]
            )
        else:
            X, y = X_syn, y_syn
            sample_weight = np.ones(len(y), dtype=np.float32)
    else:
        X, y = X_syn, y_syn
        sample_weight = np.ones(len(y), dtype=np.float32)

    X_train, X_val, y_train, y_val, w_train, _ = train_test_split(
        X, y, sample_weight, test_size=0.2, random_state=42, stratify=y
    )

    candidates = {
        "LogisticRegression": Pipeline(
            [("scaler", StandardScaler()), ("clf", LogisticRegression(C=1.5, max_iter=500))]
        ),
        "MLPClassifier": Pipeline(
            [
                ("scaler", StandardScaler()),
                (
                    "clf",
                    MLPClassifier(
                        hidden_layer_sizes=(24, 12),
                        activation="relu",
                        alpha=0.02,
                        max_iter=600,
                        early_stopping=True,
                        random_state=42,
                    ),
                ),
            ]
        ),
        "GradientBoostingClassifier": GradientBoostingClassifier(
            n_estimators=110,
            learning_rate=0.06,
            max_depth=3,
            subsample=0.85,
            random_state=42,
        ),
    }

    best_name = ""
    best_model = None
    best_auc = -1.0
    metrics_summary: dict[str, dict[str, float]] = {}

    for name, model in candidates.items():
        if isinstance(model, Pipeline):
            if name == "MLPClassifier":
                model.fit(X_train, y_train)
            else:
                model.fit(X_train, y_train, clf__sample_weight=w_train)
        else:
            model.fit(X_train, y_train, sample_weight=w_train)

        probs = model.predict_proba(X_val)[:, 1]
        auc = float(roc_auc_score(y_val, probs))
        loss = float(log_loss(y_val, probs))
        metrics_summary[name] = {
            "roc_auc": round(auc, 4),
            "log_loss": round(loss, 4),
        }
        print(f"[MenuRanker] {name:28s} | ROC-AUC: {auc:.4f} | LogLoss: {loss:.4f}")
        if auc > best_auc:
            best_auc = auc
            best_name = name
            best_model = model

    assert best_model is not None
    print(f"[MenuRanker] Model terbaik dipilih: {best_name} (ROC-AUC={best_auc:.4f})")

    # zipmap=False memastikan output probabilitas berupa tensor float32[N, 2] bersih untuk onnxruntime-web
    initial_type = [("float_input", FloatTensorType([None, len(MENU_FEATURE_NAMES)]))]
    onnx_model = convert_sklearn(
        best_model,
        initial_types=initial_type,
        options={id(best_model): {"zipmap": False}},
        target_opset={"": 15, "ai.onnx.ml": 3},
    )

    onnx_path = out_dir / "menu_ranker_model.onnx"
    onnx_path.write_bytes(onnx_model.SerializeToString())

    # Verifikasi paritas numerik scikit-learn vs ONNX Runtime
    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    output_names = [o.name for o in session.get_outputs()]
    prob_output_name = output_names[1] if len(output_names) > 1 else output_names[0]

    sk_probs = best_model.predict_proba(X_val[:64])[:, 1].astype(np.float32)
    ort_raw = session.run([prob_output_name], {input_name: X_val[:64]})[0]
    ort_probs = np.asarray(ort_raw, dtype=np.float32)[:, 1]
    max_diff = float(np.max(np.abs(sk_probs - ort_probs)))
    print(f"[MenuRanker] Verifikasi ONNX berhasil! Max diff vs sklearn: {max_diff:.6f}")
    assert max_diff < 1e-3, f"Selisih ONNX terlalu besar: {max_diff}"

    config = {
        "model_name": "menu_ranker_model",
        "version": "1.0.0",
        "algorithm": best_name,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_samples": {
            "total": int(len(X)),
            "real_feedback_samples": int(real_count),
            "synthetic_samples": int(len(X) - real_count),
        },
        "input_name": input_name,
        "output_name": prob_output_name,
        "output_names": output_names,
        "positive_class_index": 1,
        "feature_names": MENU_FEATURE_NAMES,
        "feature_count": len(MENU_FEATURE_NAMES),
        "bounds": MENU_BOUNDS,
        "metrics": metrics_summary[best_name],
        "all_candidates": metrics_summary,
    }
    config_path = out_dir / "menu_feature_config.json"
    config_path.write_text(json.dumps(config, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"[MenuRanker] Tersimpan: {onnx_path} ({onnx_path.stat().st_size / 1024:.1f} KB)")
    print(f"[MenuRanker] Tersimpan: {config_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Latih dan ekspor model ONNX perankingan ide menu harian DapurIbu."
    )
    parser.add_argument(
        "--data",
        type=Path,
        default=None,
        help="Path opsional ke file JSON ekspor PWA atau menu_feedback.csv untuk retraining.",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DEFAULT_OUT_DIR,
        help="Folder tujuan file .onnx dan feature_config.json (default: public/models).",
    )
    parser.add_argument(
        "--synthetic-samples",
        type=int,
        default=4000,
        help="Jumlah sampel sintetis awal (default: 4000).",
    )
    args = parser.parse_args()
    train_and_export(args.data, args.out_dir, args.synthetic_samples)


if __name__ == "__main__":
    main()
