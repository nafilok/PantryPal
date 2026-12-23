# DapurIbu (PantryPal) — PWA Asisten Stok, Belanja & Menu AI Lokal

Aplikasi Progressive Web App (PWA) ramah ibu rumah tangga di Indonesia untuk mencatat kebutuhan rumah tangga harian, menyinkronkan daftar belanja keluarga secara real-time, memantau pengeluaran bulanan, serta menjalankan **2 model AI buatan sendiri secara lokal & offline di browser HP** (`onnxruntime-web`):

1. **Prediksi Stok Habis & Saran Belanja Bulanan** (`depletion_model.onnx` + fallback EWMA saat data masih baru + optimasi anggaran bulanan).
2. **Rekomendasi Ide Menu Masakan Harian** (`menu_ranker_model.onnx` + TF-IDF cosine + prioritas bahan segar hampir layu + 43 resep masakan rumahan Indonesia).

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Secara bawaan (tanpa mengisi `.env.local`), aplikasi langsung berjalan penuh dalam **Mode Lokal (offline)** lengkap dengan contoh data dapur Indonesia.

## Sinkronisasi Multi-Perangkat Gratis (Firebase Spark Plan)

1. Buat proyek gratis di [Firebase Console](https://console.firebase.google.com/).
2. Aktifkan **Firestore Database** (Production mode) dan salin isi `firestore.rules` ke tab *Rules*.
3. Aktifkan **Authentication** -> Sign-in method: **Anonymous** (wajib agar HP ibu langsung masuk lewat Kode Rumah tanpa login rumit) dan opsional **Google**.
4. Salin `.env.example` menjadi `.env.local`, lalu isi variabel `VITE_FIREBASE_*` dari *Project Settings -> Web App*.
5. Di HP ibu & HP anak, buka menu **Atur (ikon roda gigi)** lalu gunakan **Kode Rumah** yang sama (misal `RUMAH-K7P4M2`).

## Melatih Ulang (Retraining) Model AI dari Data Rumah

```bash
pip install -r ml_pipeline/requirements.txt

# Latih ulang dari file JSON hasil ekspor di menu Pengaturan PWA:
python ml_pipeline/train_depletion_model.py --data path/to/dapuribu-export.json
python ml_pipeline/train_menu_ranker.py --data path/to/dapuribu-export.json
```

File `.onnx` dan `*_feature_config.json` di `public/models/` otomatis terbarui. Commit & push agar Cloudflare Pages / Vercel memperbarui PWA di HP ibu secara otomatis.

## Build Produksi & Deploy Gratis (Zero Hosting Cost)

```bash
npm run build
```

Deploy folder `dist/` secara gratis ke **Cloudflare Pages**, **Vercel**, atau **GitHub Pages**.
