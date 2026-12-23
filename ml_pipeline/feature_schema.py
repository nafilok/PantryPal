"""
Single source of truth untuk skema fitur ML DapurIbu (PantryPal).
Urutan fitur, kategori, mode rumah, dan batas clipping di file ini
diekspor ke public/models/*_feature_config.json agar preprocessing di
TypeScript (browser) 100% identik dengan pipeline training Python.
"""

from __future__ import annotations

CATEGORIES = [
    "beras_sembako",
    "bumbu_dapur",
    "bahan_segar",
    "minuman_camilan",
    "kebersihan_toiletries",
    "gas_galon_lainnya",
]

HOUSEHOLD_MODES = [
    "normal",
    "hemat",
    "ada_tamu",
    "puasa_lebaran",
]

MODE_MULTIPLIERS = {
    "normal": 1.0,
    "hemat": 0.84,
    "ada_tamu": 1.40,
    "puasa_lebaran": 1.25,
}

# Urutan exact 22 fitur float32 untuk depletion_model.onnx
DEPLETION_FEATURE_NAMES = [
    "current_stock_log1p",
    "avg_daily_usage_7d_log1p",
    "avg_daily_usage_30d_log1p",
    "days_since_last_restock",
    "member_count",
    "stock_to_min_ratio",
    "naive_days_left_7d",
    "naive_days_left_30d",
    "usage_acceleration",
    "is_perishable",
    "is_staple",
    "days_to_expiry",
    "cat_beras_sembako",
    "cat_bumbu_dapur",
    "cat_bahan_segar",
    "cat_minuman_camilan",
    "cat_kebersihan_toiletries",
    "cat_gas_galon_lainnya",
    "mode_normal",
    "mode_hemat",
    "mode_ada_tamu",
    "mode_puasa_lebaran",
]

DEPLETION_BOUNDS = {
    "days_since_last_restock": [0.0, 180.0],
    "member_count": [1.0, 15.0],
    "stock_to_min_ratio": [0.0, 20.0],
    "naive_days_left_7d": [0.0, 120.0],
    "naive_days_left_30d": [0.0, 120.0],
    "usage_acceleration": [0.1, 5.0],
    "days_to_expiry": [0.0, 180.0],
}

# Urutan exact 16 fitur float32 untuk menu_ranker_model.onnx
MENU_FEATURE_NAMES = [
    "main_ingredient_coverage",
    "optional_ingredient_coverage",
    "missing_main_count",
    "expiring_ingredient_ratio",
    "surplus_ingredient_ratio",
    "cook_time_norm",
    "estimated_cost_norm",
    "mode_tag_match",
    "is_hemat_tag",
    "is_cepat_tag",
    "is_tamu_tag",
    "past_like_rate",
    "past_skip_rate",
    "days_since_last_cooked_norm",
    "category_affinity",
    "tfidf_stock_similarity",
]

MENU_BOUNDS = {
    "missing_main_count": [0.0, 10.0],
    "cook_time_norm": [0.0, 1.5],
    "estimated_cost_norm": [0.0, 2.0],
}
