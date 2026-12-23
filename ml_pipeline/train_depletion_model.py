"""
Training Pipeline Model AI #1: Prediksi Sisa Hari Stok Habis (Depletion Regressor)
================================================================================
Menghasilkan:
  - public/models/depletion_model.onnx
  - public/models/depletion_feature_config.json

Cara pakai:
  1. Training awal dengan data sintetis realistis rumah tangga Indonesia:
       python ml_pipeline/train_depletion_model.py
  2. Retraining menggunakan file JSON hasil ekspor dari menu Pengaturan di PWA:
       python ml_pipeline/train_depletion_model.py --data path/to/dapuribu-export.json
  3. Retraining menggunakan CSV stock_logs:
       python ml_pipeline/train_depletion_model.py --data path/to/stock_logs.csv
"""

from __future__ import annotations

import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
import pandas as pd
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from feature_schema import (
    CATEGORIES,
    DEPLETION_BOUNDS,
    DEPLETION_FEATURE_NAMES,
    HOUSEHOLD_MODES,
    MODE_MULTIPLIERS,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = ROOT_DIR / "public" / "models"


def clip(val: float, low: float, high: float) -> float:
    return float(max(low, min(high, val)))


def build_depletion_feature_vector(sample: dict[str, Any]) -> list[float]:
    """Konversi 1 observasi stok menjadi vektor 22 fitur float32 (identik dengan TypeScript)."""
    current_stock = max(0.0, float(sample["current_stock"]))
    min_stock = max(0.05, float(sample.get("min_stock", 1.0)))
    avg_7d = max(0.0, float(sample["avg_daily_usage_7d"]))
    avg_30d = max(0.0, float(sample["avg_daily_usage_30d"]))
    days_since_restock = clip(
        float(sample.get("days_since_last_restock", 7.0)),
        *DEPLETION_BOUNDS["days_since_last_restock"],
    )
    member_count = clip(
        float(sample.get("member_count", 4.0)),
        *DEPLETION_BOUNDS["member_count"],
    )

    stock_to_min_ratio = clip(
        current_stock / max(min_stock, 0.1),
        *DEPLETION_BOUNDS["stock_to_min_ratio"],
    )
    naive_days_7d = clip(
        current_stock / max(avg_7d, 0.01),
        *DEPLETION_BOUNDS["naive_days_left_7d"],
    )
    naive_days_30d = clip(
        current_stock / max(avg_30d, 0.01),
        *DEPLETION_BOUNDS["naive_days_left_30d"],
    )
    usage_accel = clip(
        avg_7d / max(avg_30d, 0.01),
        *DEPLETION_BOUNDS["usage_acceleration"],
    )

    is_perishable = 1.0 if bool(sample.get("is_perishable", False)) else 0.0
    is_staple = 1.0 if bool(sample.get("is_staple", True)) else 0.0
    days_to_expiry = clip(
        float(sample.get("days_to_expiry", 180.0)),
        *DEPLETION_BOUNDS["days_to_expiry"],
    )

    category = str(sample.get("category", "beras_sembako"))
    cat_ohe = [1.0 if category == c else 0.0 for c in CATEGORIES]

    mode = str(sample.get("household_mode", "normal"))
    mode_ohe = [1.0 if mode == m else 0.0 for m in HOUSEHOLD_MODES]

    return [
        math.log1p(current_stock),
        math.log1p(avg_7d),
        math.log1p(avg_30d),
        days_since_restock,
        member_count,
        stock_to_min_ratio,
        naive_days_7d,
        naive_days_30d,
        usage_accel,
        is_perishable,
        is_staple,
        days_to_expiry,
        *cat_ohe,
        *mode_ohe,
    ]


def generate_synthetic_depletion_dataset(
    n_samples: int = 3600, seed: int = 42
) -> tuple[np.ndarray, np.ndarray]:
    """
    Generate data sintetis realistis kebiasaan belanja & pemakaian stok
    rumah tangga di Indonesia (skala unit beragam: kg, gram, liter, butir, ikat, tabung).
    """
    rng = np.random.default_rng(seed)

    # Profil barang representatif per kategori: (base_daily_per_person, min_stock, perishable, staple, typical_expiry)
    category_profiles = {
        "beras_sembako": [
            (0.16, 2.0, False, True, 180.0),   # Beras (kg)
            (0.04, 1.0, False, True, 180.0),   # Minyak goreng (liter)
            (0.03, 0.5, False, True, 180.0),   # Gula pasir (kg)
            (0.55, 6.0, True, True, 16.0),     # Telur ayam (butir)
            (0.25, 4.0, False, False, 150.0),  # Mi instan (bungkus)
        ],
        "bumbu_dapur": [
            (18.0, 100.0, True, True, 21.0),   # Bawang merah (gram)
            (12.0, 100.0, True, True, 25.0),   # Bawang putih (gram)
            (15.0, 100.0, True, True, 10.0),   # Cabai (gram)
            (0.02, 1.0, False, True, 180.0),   # Kecap / saus (botol)
            (0.015, 1.0, False, True, 180.0),  # Garam / kaldu (bungkus)
        ],
        "bahan_segar": [
            (0.22, 1.0, True, True, 4.0),      # Sayur hijau (ikat)
            (0.18, 1.0, True, True, 5.0),      # Tempe / tahu (bungkus)
            (0.12, 0.5, True, True, 5.0),      # Ayam / ikan (kg)
            (0.10, 0.5, True, False, 8.0),     # Buah / tomat / wortel (kg)
        ],
        "minuman_camilan": [
            (0.18, 2.0, False, False, 150.0),  # Kopi / teh sachet (renteng/bungkus)
            (0.08, 1.0, True, False, 20.0),    # Susu UHT (liter/kotak)
            (0.15, 2.0, False, False, 120.0),  # Biskuit / camilan (bungkus)
        ],
        "kebersihan_toiletries": [
            (0.012, 1.0, False, True, 180.0),  # Sabun cuci piring / deterjen (botol/bungkus)
            (0.018, 1.0, False, True, 180.0),  # Sabun mandi / sampo / pasta gigi
            (0.025, 1.0, False, False, 180.0), # Tisu / pembersih lantai
        ],
        "gas_galon_lainnya": [
            (0.025, 1.0, False, True, 180.0),  # Gas LPG 3 kg (tabung)
            (0.085, 1.0, False, True, 90.0),   # Air galon (galon/botol)
        ],
    }

    # Efek khusus kategori saat mode rumah tangga tertentu aktif
    mode_category_boost = {
        ("ada_tamu", "minuman_camilan"): 1.30,
        ("ada_tamu", "bahan_segar"): 1.20,
        ("ada_tamu", "gas_galon_lainnya"): 1.15,
        ("puasa_lebaran", "beras_sembako"): 1.18,
        ("puasa_lebaran", "minuman_camilan"): 1.35,
        ("puasa_lebaran", "bumbu_dapur"): 1.22,
        ("hemat", "minuman_camilan"): 0.72,
        ("hemat", "bahan_segar"): 0.88,
    }

    X_rows: list[list[float]] = []
    y_rows: list[float] = []

    for _ in range(n_samples):
        category = str(rng.choice(CATEGORIES, p=[0.24, 0.18, 0.22, 0.14, 0.12, 0.10]))
        profile = category_profiles[category][rng.integers(0, len(category_profiles[category]))]
        base_per_person, min_stock, is_perishable, is_staple, max_exp = profile

        member_count = int(rng.integers(2, 8))
        mode = str(rng.choice(HOUSEHOLD_MODES, p=[0.52, 0.20, 0.15, 0.13]))

        # Variasi kebiasaan keluarga
        household_factor = float(rng.uniform(0.75, 1.35))
        base_daily_30d = base_per_person * member_count * household_factor

        # Trend jangka pendek (7 hari vs 30 hari)
        short_term_shift = float(rng.lognormal(mean=0.0, sigma=0.22))
        avg_daily_7d = max(0.005, base_daily_30d * short_term_shift)
        avg_daily_30d = max(0.005, base_daily_30d)

        # Stok saat ini dalam rentang 0 sampai ~45 hari pemakaian (atau 1-10 hari untuk bahan segar)
        horizon_cover = float(rng.uniform(0.0, 12.0 if is_perishable else 48.0))
        current_stock = max(0.0, avg_daily_30d * horizon_cover)
        if rng.random() < 0.05:
            current_stock = 0.0

        days_since_restock = float(rng.uniform(0.0, 10.0 if is_perishable else 40.0))
        days_to_expiry = (
            float(rng.uniform(1.0, max_exp))
            if is_perishable
            else float(rng.uniform(30.0, 180.0))
        )

        # Hitung ground truth sisa hari stok habis (true_days_left)
        mode_mult = MODE_MULTIPLIERS[mode] * mode_category_boost.get((mode, category), 1.0)
        # Kombinasi EWMA: 62% tren 7 hari + 38% rata-rata 30 hari
        blended_rate = (0.62 * avg_daily_7d + 0.38 * avg_daily_30d) * mode_mult

        # Efek kelelahan/percepatan pemakaian di akhir siklus atau saat stok melimpah
        abundance_effect = 1.06 if (current_stock / max(min_stock, 0.1)) > 5.0 else 0.96
        effective_rate = max(0.004, blended_rate * abundance_effect)

        if current_stock <= 1e-6:
            true_days_left = 0.0
        else:
            raw_days = current_stock / effective_rate
            # Bahan segar yang hampir kedaluwarsa efektif tidak bisa dipakai melewati expiry + toleransi tipis
            if is_perishable and days_to_expiry < raw_days:
                raw_days = 0.75 * days_to_expiry + 0.25 * raw_days
            # Tambahkan noise alami kehidupan sehari-hari (~8%)
            noise = float(rng.normal(1.0, 0.08))
            true_days_left = clip(raw_days * noise, 0.0, 120.0)

        sample = {
            "current_stock": current_stock,
            "min_stock": min_stock,
            "avg_daily_usage_7d": avg_daily_7d,
            "avg_daily_usage_30d": avg_daily_30d,
            "days_since_last_restock": days_since_restock,
            "member_count": member_count,
            "is_perishable": is_perishable,
            "is_staple": is_staple,
            "days_to_expiry": days_to_expiry,
            "category": category,
            "household_mode": mode,
        }
        X_rows.append(build_depletion_feature_vector(sample))
        y_rows.append(true_days_left)

    return np.asarray(X_rows, dtype=np.float32), np.asarray(y_rows, dtype=np.float32)


def extract_real_samples_from_export(data_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """
    Membaca data ekspor asli dari aplikasi PWA (JSON bundle atau CSV stock_logs)
    untuk menghasilkan pasangan fitur -> target true_days_left dari histori nyata.
    """
    if data_path.suffix.lower() == ".csv":
        df = pd.read_csv(data_path)
        if not {"itemId", "timestamp", "delta", "newStock"}.issubset(df.columns):
            raise ValueError(
                "CSV harus memiliki kolom: itemId, timestamp, delta, newStock"
            )
        logs = df.to_dict(orient="records")
        items_map: dict[str, dict[str, Any]] = {}
        default_members = 4
    else:
        payload = json.loads(data_path.read_text(encoding="utf-8"))
        logs = payload.get("stock_logs", [])
        items_map = {it["id"]: it for it in payload.get("items", []) if "id" in it}
        default_members = int(payload.get("settings", {}).get("memberCount", 4))

    if not logs:
        return np.empty((0, len(DEPLETION_FEATURE_NAMES)), dtype=np.float32), np.empty(
            (0,), dtype=np.float32
        )

    df_logs = pd.DataFrame(logs)
    df_logs["ts"] = pd.to_datetime(df_logs["timestamp"], utc=True, errors="coerce")
    df_logs = df_logs.dropna(subset=["ts"]).sort_values(["itemId", "ts"])

    X_real: list[list[float]] = []
    y_real: list[float] = []

    for item_id, grp in df_logs.groupby("itemId"):
        grp = grp.reset_index(drop=True)
        if len(grp) < 4:
            continue
        item_meta = items_map.get(str(item_id), {})
        category = str(item_meta.get("category", "beras_sembako"))
        min_stock = float(item_meta.get("minStock", 1.0))
        is_perishable = item_meta.get("perishability") == "cepat_busuk"
        is_staple = item_meta.get("priority", "pokok") == "pokok"

        for idx in range(2, len(grp) - 1):
            row = grp.iloc[idx]
            curr_ts = row["ts"]
            curr_stock = max(0.0, float(row.get("newStock", 0.0)))

            # Cari titik habis / menipis di masa depan (sebelum restock berikutnya)
            future = grp.iloc[idx + 1 :]
            depletion_hits = future[future["newStock"].astype(float) <= max(0.05, min_stock * 0.25)]
            if depletion_hits.empty:
                continue
            hit_ts = depletion_hits.iloc[0]["ts"]
            true_days_left = max(0.0, (hit_ts - curr_ts).total_seconds() / 86400.0)
            if true_days_left > 120.0:
                continue

            past = grp.iloc[: idx + 1]
            past_7d = past[(past["ts"] >= curr_ts - pd.Timedelta(days=7)) & (past["delta"].astype(float) < 0)]
            past_30d = past[(past["ts"] >= curr_ts - pd.Timedelta(days=30)) & (past["delta"].astype(float) < 0)]

            avg_7d = float(-past_7d["delta"].astype(float).sum()) / 7.0
            avg_30d = float(-past_30d["delta"].astype(float).sum()) / 30.0
            if avg_7d <= 0 and avg_30d <= 0:
                continue
            avg_7d = avg_7d if avg_7d > 0 else avg_30d
            avg_30d = avg_30d if avg_30d > 0 else avg_7d

            restocks = past[past["type"] == "restock"]
            days_since_restock = (
                (curr_ts - restocks.iloc[-1]["ts"]).total_seconds() / 86400.0
                if not restocks.empty
                else 7.0
            )

            sample = {
                "current_stock": curr_stock,
                "min_stock": min_stock,
                "avg_daily_usage_7d": avg_7d,
                "avg_daily_usage_30d": avg_30d,
                "days_since_last_restock": max(0.0, days_since_restock),
                "member_count": int(row.get("memberCount", default_members) or default_members),
                "is_perishable": is_perishable,
                "is_staple": is_staple,
                "days_to_expiry": 180.0,
                "category": category,
                "household_mode": str(row.get("householdMode", "normal") or "normal"),
            }
            X_real.append(build_depletion_feature_vector(sample))
            y_real.append(clip(true_days_left, 0.0, 120.0))

    if not X_real:
        return np.empty((0, len(DEPLETION_FEATURE_NAMES)), dtype=np.float32), np.empty(
            (0,), dtype=np.float32
        )
    return np.asarray(X_real, dtype=np.float32), np.asarray(y_real, dtype=np.float32)


def train_and_export(data_path: Path | None, out_dir: Path, n_synthetic: int) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)

    X_syn, y_syn = generate_synthetic_depletion_dataset(n_samples=n_synthetic, seed=42)
    real_count = 0

    if data_path is not None and data_path.exists():
        X_real, y_real = extract_real_samples_from_export(data_path)
        real_count = len(X_real)
        print(f"[Depletion] Ditemukan {real_count} sampel historis asli dari {data_path}")
        if real_count >= 150:
            X, y = X_real, y_real
            sample_weight = np.ones(len(y), dtype=np.float32)
        elif real_count > 0:
            # Fine-tuning hybrid: gabungkan data nyata (bobot 5x lebih besar) dengan sintetis
            X = np.vstack([X_syn, X_real])
            y = np.concatenate([y_syn, y_real])
            sample_weight = np.concatenate(
                [np.ones(len(y_syn), dtype=np.float32), np.full(real_count, 5.0, dtype=np.float32)]
            )
        else:
            print("[Depletion] Data asli belum cukup siklus habis; menggunakan data sintetis awal.")
            X, y = X_syn, y_syn
            sample_weight = np.ones(len(y), dtype=np.float32)
    else:
        X, y = X_syn, y_syn
        sample_weight = np.ones(len(y), dtype=np.float32)

    X_train, X_val, y_train, y_val, w_train, _ = train_test_split(
        X, y, sample_weight, test_size=0.2, random_state=42
    )

    candidates = {
        "Ridge": Pipeline([("scaler", StandardScaler()), ("reg", Ridge(alpha=1.0))]),
        "RandomForestRegressor": RandomForestRegressor(
            n_estimators=50, max_depth=8, min_samples_leaf=8, random_state=42, n_jobs=-1
        ),
        "GradientBoostingRegressor": GradientBoostingRegressor(
            n_estimators=160,
            learning_rate=0.055,
            max_depth=4,
            subsample=0.85,
            min_samples_leaf=8,
            random_state=42,
        ),
    }

    best_name = ""
    best_model = None
    best_mae = float("inf")
    metrics_summary: dict[str, dict[str, float]] = {}

    for name, model in candidates.items():
        if isinstance(model, Pipeline):
            model.fit(X_train, y_train, reg__sample_weight=w_train)
        else:
            model.fit(X_train, y_train, sample_weight=w_train)

        preds = np.clip(model.predict(X_val), 0.0, 120.0)
        mae = float(mean_absolute_error(y_val, preds))
        rmse = float(math.sqrt(mean_squared_error(y_val, preds)))
        r2 = float(r2_score(y_val, preds))
        metrics_summary[name] = {
            "mae_days": round(mae, 3),
            "rmse_days": round(rmse, 3),
            "r2": round(r2, 4),
        }
        print(f"[Depletion] {name:26s} | MAE: {mae:.2f} hari | RMSE: {rmse:.2f} hari | R2: {r2:.4f}")
        if mae < best_mae:
            best_mae = mae
            best_name = name
            best_model = model

    assert best_model is not None
    print(f"[Depletion] Model terbaik dipilih: {best_name} (MAE={best_mae:.2f} hari)")

    # Ekspor ke ONNX dengan opset yang 100% kompatibel dengan onnxruntime-web
    initial_type = [("float_input", FloatTensorType([None, len(DEPLETION_FEATURE_NAMES)]))]
    onnx_model = convert_sklearn(
        best_model,
        initial_types=initial_type,
        target_opset={"": 15, "ai.onnx.ml": 3},
    )

    onnx_path = out_dir / "depletion_model.onnx"
    onnx_path.write_bytes(onnx_model.SerializeToString())

    # Verifikasi paritas numerik scikit-learn vs ONNX Runtime
    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    output_name = session.get_outputs()[0].name

    sk_preds = best_model.predict(X_val[:64]).astype(np.float32).reshape(-1)
    ort_preds = session.run([output_name], {input_name: X_val[:64]})[0].astype(np.float32).reshape(-1)
    max_diff = float(np.max(np.abs(sk_preds - ort_preds)))
    print(f"[Depletion] Verifikasi ONNX berhasil! Max diff vs sklearn: {max_diff:.6f}")
    assert max_diff < 1e-3, f"Selisih ONNX terlalu besar: {max_diff}"

    config = {
        "model_name": "depletion_model",
        "version": "1.0.0",
        "algorithm": best_name,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_samples": {
            "total": int(len(X)),
            "real_household_samples": int(real_count),
            "synthetic_samples": int(len(X) - real_count),
        },
        "input_name": input_name,
        "output_name": output_name,
        "feature_names": DEPLETION_FEATURE_NAMES,
        "feature_count": len(DEPLETION_FEATURE_NAMES),
        "categories": CATEGORIES,
        "household_modes": HOUSEHOLD_MODES,
        "mode_multipliers": MODE_MULTIPLIERS,
        "bounds": DEPLETION_BOUNDS,
        "cold_start_min_cycles": 3,
        "metrics": metrics_summary[best_name],
        "all_candidates": metrics_summary,
    }
    config_path = out_dir / "depletion_feature_config.json"
    config_path.write_text(json.dumps(config, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"[Depletion] Tersimpan: {onnx_path} ({onnx_path.stat().st_size / 1024:.1f} KB)")
    print(f"[Depletion] Tersimpan: {config_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Latih dan ekspor model ONNX prediksi stok habis DapurIbu."
    )
    parser.add_argument(
        "--data",
        type=Path,
        default=None,
        help="Path opsional ke file JSON ekspor PWA atau stock_logs.csv untuk retraining.",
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
        default=3600,
        help="Jumlah sampel sintetis awal (default: 3600).",
    )
    args = parser.parse_args()
    train_and_export(args.data, args.out_dir, args.synthetic_samples)


if __name__ == "__main__":
    main()
