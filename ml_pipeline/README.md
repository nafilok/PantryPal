# Pipeline Retraining AI PantryPal (Python -> ONNX)

Folder ini digunakan oleh anak/pengelola untuk melatih ulang dua model AI yang berjalan **langsung di browser HP ibu (offline)** menggunakan `onnxruntime-web/wasm`:

1. **`depletion_model.onnx`** (`GradientBoostingRegressor`, 22 fitur float32) — memprediksi sisa hari stok habis dan kebutuhan belanja bulanan.
2. **`menu_ranker_model.onnx`** (`LogisticRegression`, 16 fitur float32) — mengurutkan 43 ide menu masakan rumahan Indonesia sesuai stok, bahan hampir layu, kondisi rumah, dan selera ibu.

## Instalasi Dependensi

```bash
pip install -r ml_pipeline/requirements.txt
```

## Training Awal (Data Sintetis Rumah Tangga Indonesia)

```bash
python ml_pipeline/train_depletion_model.py
python ml_pipeline/train_menu_ranker.py
```

## Retraining dari Data Asli Aplikasi

1. Buka aplikasi **PantryPal** di HP/laptop Anda.
2. Masuk ke menu **Atur (ikon roda gigi di kanan atas)** -> bagian **Ekspor data & model AI lokal**.
3. Klik **Ekspor Data Lengkap (JSON)** (tersimpan sebagai `pantrypal-export-<kode-rumah>-YYYY-MM-DD.json`).
4. Jalankan perintah berikut di root repo:

```bash
python ml_pipeline/train_depletion_model.py --data ~/Downloads/pantrypal-export-rumah-xxxx-2026-12-24.json
python ml_pipeline/train_menu_ranker.py --data ~/Downloads/pantrypal-export-rumah-xxxx-2026-12-24.json
```

*(Anda juga bisa memasukkan file CSV individual `pantrypal-stock-logs-*.csv` atau `pantrypal-menu-feedback-*.csv` pada argumen `--data`.)*

5. Verifikasi model di runtime WASM (opsional):

```bash
node scripts/verify-onnx-web.mjs
```

6. Commit & push file `.onnx` serta `*_feature_config.json` terbaru di `public/models/`. Cloudflare Pages / Vercel akan otomatis deploy ulang dan HP ibu akan memperbarui model AI di latar belakang melalui Service Worker PWA.
