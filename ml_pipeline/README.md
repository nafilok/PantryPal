# Pipeline Retraining AI DapurIbu (Python -> ONNX)

Folder ini digunakan oleh anak/pengelola untuk melatih ulang dua model AI yang berjalan **langsung di browser HP ibu (offline)** menggunakan `onnxruntime-web`:

1. **`depletion_model.onnx`** — memprediksi sisa hari stok habis dan kebutuhan belanja bulanan.
2. **`menu_ranker_model.onnx`** — mengurutkan ide menu masakan harian sesuai stok, bahan hampir kedaluwarsa, kondisi rumah, dan selera ibu.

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

1. Buka aplikasi **DapurIbu** di HP/laptop Anda.
2. Masuk ke menu **Pengaturan (ikon roda gigi di kanan atas)** -> bagian **Ekspor Data untuk Latih Ulang AI**.
3. Klik **Unduh Paket Lengkap (JSON)** (misal tersimpan sebagai `dapuribu-export-2026-12-23.json`).
4. Jalankan perintah berikut di root repo:

```bash
python ml_pipeline/train_depletion_model.py --data ~/Downloads/dapuribu-export-2026-12-23.json
python ml_pipeline/train_menu_ranker.py --data ~/Downloads/dapuribu-export-2026-12-23.json
```

5. Commit & push file `.onnx` serta `*_feature_config.json` terbaru di `public/models/`. Cloudflare Pages / Vercel akan otomatis deploy dan HP ibu akan memperbarui model AI di latar belakang (via Service Worker PWA).
