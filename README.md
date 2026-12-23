<div align="center">
  <img src="./public/icons/pantrypal-logo.svg" alt="PantryPal Logo" width="88" height="88" />
  <h1>PantryPal</h1>
  <p><strong>Asisten Stok Dapur, Belanja Keluarga, dan Rekomendasi AI Lokal (Offline-First PWA)</strong></p>

  <p>
    <img src="https://img.shields.io/badge/React-19-16382B?style=flat-square&logo=react&logoColor=F5EFE2" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-16382B?style=flat-square&logo=typescript&logoColor=F5EFE2" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-16382B?style=flat-square&logo=tailwindcss&logoColor=F5EFE2" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/ONNX_Runtime_Web-Client--Side_AI-D9633B?style=flat-square" alt="ONNX Runtime Web" />
    <img src="https://img.shields.io/badge/Firebase_Firestore-Offline_Sync-16382B?style=flat-square&logo=firebase&logoColor=F5EFE2" alt="Firebase Firestore" />
    <img src="https://img.shields.io/badge/Hosting-Zero_Cost_PWA-157F4B?style=flat-square" alt="Zero Hosting Cost" />
  </p>
</div>

---

**PantryPal** adalah Progressive Web App (PWA) yang dirancang khusus agar sangat mudah digunakan oleh **ibu rumah tangga di Indonesia**, sekaligus memungkinkan **anak/anggota keluarga** ikut memantau stok, berbagi daftar belanja secara *real-time*, dan mengekspor data historis untuk melatih ulang (*retraining*) model AI.

Aplikasi ini berjalan **100% offline**, **tanpa biaya hosting**, dan menjalankan **2 model Machine Learning buatan sendiri langsung di browser HP** menggunakan `onnxruntime-web`:

1. **Prediksi Stok Habis & Saran Belanja Bulanan** (`depletion_model.onnx` + fallback EWMA saat data masih baru + optimasi anggaran bulanan).
2. **Rekomendasi Ide Menu Masakan Harian** (`menu_ranker_model.onnx` + TF-IDF cosine + prioritas bahan segar hampir layu + 43 resep masakan rumahan Indonesia).

---

## Fitur Utama

### 1. Beranda (Ringkasan Kondisi Rumah)
- **Hero Card Anggaran Bulan Ini:** Menampilkan total belanja berjalan vs target anggaran bulanan dalam format Rupiah (`Rp`), progress bar otomatis, sisa anggaran, dan tombol aksi cepat (**+ Catat Belanja**, **Belanja AI**, **Update Stok**).
- **Pemilih Kondisi Rumah:** 1 sentuhan untuk memilih mode bulan ini (`Hari Biasa`, `Mode Hemat`, `Ada Tamu`, `Puasa / Lebaran`) yang langsung menyesuaikan prediksi kecepatan stok habis dan saran masakan.
- **4 Kartu Status Cepat:** Jumlah barang *Stok Habis*, *Menipis*, *Hampir Layu*, dan *Stok Aman* yang bisa langsung diketuk untuk memfilter daftar stok.
- **Cuplikan Ide Masakan Hari Ini:** 2 rekomendasi menu teratas berdasarkan bahan segar yang ada di dapur.

### 2. Stok Dapur
- **6 Kategori Lokal:** Beras & Sembako, Bumbu Dapur, Bahan Segar, Minuman & Camilan, Kebersihan & Mandi, serta Gas, Galon & Lainnya.
- **10 Satuan Sehari-hari:** `kg`, `gram`, `liter`, `ml`, `bungkus`, `botol`, `ikat`, `butir`, `renteng`, `dus`.
- **Minim Mengetik:** Tactile pill stepper `− / +` dengan loncatan otomatis sesuai satuan, pilihan cepat 1-sentuh barang dapur Indonesia, serta *seed data* 26 kebutuhan rumah tangga.
- **Indikator Visual Jelas:** Badge otomatis *Aman* (hijau), *Menipis* (kuning), *Habis* (merah), bar level stok, peringatan batas segar, serta pencatatan otomatis setiap perubahan ke `stock_logs`.

### 3. Daftar Belanja & Checklist Keluarga
- **Sinkron Real-Time:** Checklist belanja sinkron otomatis antara HP Ibu dan HP Anak.
- **Bagikan ke WhatsApp:** Format teks daftar belanja rapi per kategori lengkap dengan perkiraan total harga.
- **Catat Belanja Selesai:** Input tanggal, tempat belanja (Pasar Pagi, Warung, Minimarket, Supermarket, dll.), item, jumlah, dan harga — secara atomik menambah stok saat ini, memperbarui harga satuan terakhir, mencatat transaksi, dan menulis log `restock`.

### 4. Menu & Saran AI (Client-Side ONNX)
- **Ide Masakan Hari Ini:** Meranking 43 resep masakan rumahan Indonesia (*sayur, kuah, tumisan, lauk, sarapan*) berdasarkan ketersediaan bahan utama, prioritas bahan segar hampir layu/kedaluwarsa (anti-mubazir), kondisi rumah, dan preferensi keluarga. Dilengkapi tombol **Tambah Bahan Kurang ke Belanja**, **Sudah Dimasak** (dengan opsi kurangi stok bahan utama), **Suka**, dan **Lewati**.
- **Saran Belanja Bulanan:** Memprediksi sisa hari stok habis dan menyarankan jumlah belanja dalam bahasa yang ramah ibu (*"Diperkirakan habis 4 hari lagi, disarankan beli 5 kg untuk aman 1 bulan"*). Jika total saran melebihi sisa anggaran, sistem memberi peringatan lembut serta opsi **Masukkan Sesuai Anggaran** (memprioritaskan barang *Pokok* dan menunda/mengurangi barang *Tambahan*).

### 5. Analitik Pengeluaran
- Perbandingan pengeluaran **Bulan Ini vs Bulan Lalu** (selisih Rp dan %).
- **Grafik Tren 4–6 Bulan Terakhir** (SVG interaktif dengan garis target anggaran).
- **Proporsi Pengeluaran per Kategori** (Donut chart + bar persentase).
- Daftar **Barang Terbesar Biayanya** & riwayat transaksi belanja terbaru.

### 6. Pengaturan, Sinkronisasi & Ekspor Data (Untuk Anak)
- **Kode Rumah (`RUMAH-XXXXXX`):** Hubungkan HP Ibu dan HP Anak dalam 1 rumah yang sama dengan salin/kirim kode lewat WhatsApp.
- **Ekspor Data Retraining:** Unduh paket lengkap **JSON** (`pantrypal-export-*.json`) maupun **CSV** (*Log Stok*, *Transaksi*, *Feedback Menu*) untuk melatih ulang model Python.

---

## Desain & Prinsip UX Ramah Ibu

- **Tipografi:** Menggunakan font **`Inter`** dengan fitur optik (`cv02`, `cv03`, `cv04`, `cv11`) dan `tabular-nums` pada seluruh nominal Rupiah, jumlah stok, dan persentase. Font otomatis di-cache offline oleh Service Worker.
- **Palet Warna Editorial (dari Logo PantryPal):**
  - Deep Forest Pine `#16382B` (warna utama, kontras tinggi & tenang)
  - Warm Terracotta `#D9633B` (aksen AI & prioritas bahan segar)
  - Warm Oat Linen `#F7F4EE` (latar lembut nyaman di mata)
- **Ergonomi Mobile:** Tap target minimal `44px–54px`, navigasi bawah 5 tab (*Beranda, Stok, Belanja, Menu & AI, Analitik*), modal *bottom sheet*, dan bahasa Indonesia sehari-hari tanpa istilah teknis.

---

## Arsitektur Sistem & Struktur Folder

```text
[HP Ibu] ──(Update Stok / Belanja / Masak)──▶ [IndexedDB / Local Cache]
                                                        │
                                  (Sinkron otomatis saat ada internet)
                                                        ▼
[HP Anak] ◀───────────(Real-time onSnapshot)──── [Firebase Firestore Spark]
    │                                                   │
    │ (Ekspor JSON / CSV)                               ▼
    ▼                                      [Browser PWA + Service Worker]
[Python ml_pipeline/]                        ├─ public/models/*.onnx (precached)
  └─ Retrain & export .onnx                  ├─ public/ort/*.wasm (single-thread lokal)
       └─ Push ke repo ──▶ Auto-deploy ────▶ └─ onnxruntime-web/wasm
           (Cloudflare Pages / Vercel)          ├─ Modul AI 1: Prediksi Stok & Budget
                                                └─ Modul AI 2: Ranking 43 Menu Rumahan
```

```text
PantryPal/
├── firestore.rules                         # Aturan keamanan Firestore per Kode Rumah
├── vite.config.ts                          # Konfigurasi React + Tailwind v4 + VitePWA Workbox
├── index.html                              # Metadata PWA, favicon & Google Fonts Inter
├── .env.example                            # Template variabel lingkungan Firebase Spark
├── scripts/
│   ├── copy-ort-assets.mjs                 # Salin aset WASM CPU minimal (<15 MB) ke public/ort/
│   └── verify-onnx-web.mjs                 # Uji inferensi kedua model .onnx di onnxruntime-web
├── public/
│   ├── icons/                              # Logo PantryPal (SVG & JPG) + ikon PWA PNG
│   └── models/                             # Model ONNX terlatih & kontrak fitur JSON
│       ├── depletion_model.onnx            # 150,7 KB — GradientBoostingRegressor
│       ├── depletion_feature_config.json
│       ├── menu_ranker_model.onnx          # 0,8 KB — LogisticRegression
│       └── menu_feature_config.json
├── ml_pipeline/
│   ├── requirements.txt
│   ├── feature_schema.py                   # Single source of truth fitur Python ↔ TypeScript
│   ├── train_depletion_model.py            # Training sintetis & retraining JSON/CSV → ONNX
│   ├── train_menu_ranker.py                # Training sintetis & retraining feedback → ONNX
│   └── README.md
└── src/
    ├── types/models.ts                     # Tipe TypeScript skema Firestore & hasil AI
    ├── utils/format.ts                     # Rupiah, satuan lokal, sinonim bahan, format WA
    ├── data/
    │   ├── seedData.ts                     # 26 barang dapur Indonesia + log & 4 bln transaksi
    │   └── recipes.ts                      # 43 resep masakan rumahan Indonesia
    ├── services/
    │   ├── firebase.ts                     # Firestore persistentLocalCache (IndexedDB) + Auth
    │   ├── householdStore.tsx              # Store real-time (Firestore / Mode Lokal offline)
    │   └── exportData.ts                   # Ekspor JSON lengkap & CSV untuk retraining
    ├── ai/
    │   ├── onnxRuntime.ts                  # Loader sesi onnxruntime-web/wasm offline
    │   ├── depletionEngine.ts              # Modul AI 1: Hybrid EWMA + ONNX + optimasi budget
    │   └── menuEngine.ts                   # Modul AI 2: TF-IDF + anti-mubazir + ONNX ranker
    └── components/
        ├── Layout.tsx                      # Header PantryPal + logo + Bottom Nav 5 tab
        ├── BerandaTab.tsx                  # Hero anggaran, kondisi rumah, status & 2 ide menu
        ├── StokTab.tsx                     # Pencarian, filter dot, mini bar & pill stepper −/+
        ├── BelanjaTab.tsx                  # Checklist, Bagikan WA & modal Catat Belanja Selesai
        ├── MenuAiTab.tsx                   # Panel Ide Masakan & Saran Belanja Bulanan
        ├── AnalitikTab.tsx                 # Tren 4–6 bln, donut kategori, MoM & top biaya
        └── PengaturanModal.tsx             # Profil rumah, Kode Rumah, status AI & ekspor data
```

---

## Skema Database Firestore & Kontrak Model AI

### Koleksi Firestore (`households/{householdId}/...`)

| Koleksi / Dokumen | Isi Utama | Fungsi |
| :--- | :--- | :--- |
| `households/{hid}` | `householdId`, `memberUids[]`, `openJoin` | Akses bersama perangkat Ibu & Anak |
| `.../settings/main` | `householdName`, `monthlyBudget`, `memberCount`, `householdMode`, `restockHorizonDays` | Profil, anggaran & mode rumah aktif |
| `.../items/{id}` | `name`, `category`, `currentStock`, `minStock`, `unit`, `lastUnitPrice`, `priority`, `perishability`, `expiryDate` | Master stok harian |
| `.../stock_logs/{id}` | `itemId`, `delta`, `previousStock`, `newStock`, `type`, `timestamp`, `householdMode`, `memberCount` | Histori pemakaian/restock untuk retraining AI #1 |
| `.../shopping_lists/{id}` | `itemId`, `name`, `category`, `quantity`, `unit`, `estimatedUnitPrice`, `checked`, `source` | Daftar belanja sinkron real-time |
| `.../transactions/{id}` | `date`, `storeName`, `totalAmount`, `items[]` | Sumber grafik pengeluaran & analitik |
| `.../menu_feedback/{id}` | `recipeId`, `recipeCategory`, `action` (`cooked`/`liked`/`skipped`), `timestamp`, `featureSnapshot[16]` | Dataset berlabel untuk retraining AI #2 |

### Ringkasan 2 Model ONNX Client-Side

| Model | Algoritma | Input Tensor (`float32`) | Ukuran | Metrik Evaluasi | Strategi Hybrid / Fallback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `depletion_model.onnx` | `GradientBoostingRegressor` | `[N, 22]` (stok log1p, pemakaian 7h/30h, rasio, kedaluwarsa, one-hot 6 kategori & 4 mode) | `150,7 KB` | **MAE 1,19 hari**, RMSE 1,91 hari, **$R^2$ 0,9823** | `< 3` siklus pemakaian/restock memakai **EWMA + batas minimum** |
| `menu_ranker_model.onnx` | `LogisticRegression` (`zipmap=False`) | `[N, 16]` (cakupan bahan, rasio hampir layu, surplus, waktu, biaya, cocok mode, histori, TF-IDF cosine) | `0,8 KB` | **ROC-AUC 0,9338**, LogLoss 0,3292 | Fallback formula skor lokal jika WASM belum siap |

> **Optimasi PWA & Hosting Gratis:** PantryPal menggunakan entry `onnxruntime-web/wasm` (`numThreads = 1`) dengan hanya menyertakan aset CPU WASM minimal (`~14,2 MB`, total precache Service Worker `~15,7 MB`) — lolos batas per-file `25 MiB` Cloudflare Pages serta berjalan mulus di GitHub Pages/Vercel tanpa membutuhkan header `COOP/COEP`.

---

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Secara bawaan (tanpa mengisi `.env.local`), aplikasi langsung berjalan penuh dalam **Mode Lokal (offline di browser)** lengkap dengan contoh data dapur Indonesia, 4 bulan riwayat transaksi, dan kedua model ONNX aktif.

Untuk menguji inferensi kedua model `.onnx` langsung pada runtime `onnxruntime-web/wasm`:

```bash
node scripts/verify-onnx-web.mjs
```

---

## Setup Sinkronisasi Multi-Perangkat Gratis (Firebase Spark Plan)

1. Buat proyek gratis di [Firebase Console](https://console.firebase.google.com/) (Spark Plan tanpa kartu kredit).
2. Buka **Build → Firestore Database → Create database**, pilih region terdekat (misal `asia-southeast2` Jakarta), pilih **Start in production mode**, lalu klik **Create**.
3. Setelah database terbentuk, buka tab **Rules**, tempel seluruh isi [firestore.rules](./firestore.rules), lalu klik **Publish**.
4. Buka **Build → Authentication → Sign-in method**, lalu aktifkan:
   - **Anonymous** *(wajib, agar HP Ibu bisa langsung sinkron lewat Kode Rumah tanpa login rumit)*
   - **Google** *(opsional)*
5. Buka **Project Settings → General → Your apps → Web App (`</>`)**, lalu salin `.env.example` menjadi `.env.local` dan isi ke-6 variabel `VITE_FIREBASE_*`.
6. Restart dev server (`npm run dev`). Di HP Ibu & HP Anak, ketuk tombol **Atur** (kanan atas) dan gunakan **Kode Rumah** yang sama (misal `RUMAH-K7P4M2`).

---

## Melatih Ulang (Retraining) Model AI dari Data Rumah

Lihat panduan lengkap di [ml_pipeline/README.md](./ml_pipeline/README.md). Ringkasnya:

```bash
pip install -r ml_pipeline/requirements.txt

# 1. Training awal dengan data sintetis rumah tangga Indonesia:
python ml_pipeline/train_depletion_model.py
python ml_pipeline/train_menu_ranker.py

# 2. Retraining menggunakan file JSON hasil ekspor dari menu Pengaturan PantryPal:
python ml_pipeline/train_depletion_model.py --data path/to/pantrypal-export-rumah-xxxx-YYYY-MM-DD.json
python ml_pipeline/train_menu_ranker.py --data path/to/pantrypal-export-rumah-xxxx-YYYY-MM-DD.json
```

File `.onnx` dan `*_feature_config.json` di `public/models/` otomatis diperbarui dan diverifikasi kesesuaian numeriknya terhadap `onnxruntime`. Commit & push ke GitHub agar PWA di HP ibu otomatis memuat model terbaru.

---

## Build Produksi & Deploy Gratis (Zero Hosting Cost)

```bash
npm run build
```

Output siap deploy berada di folder `dist/` (termasuk Service Worker `dist/sw.js` dan `dist/manifest.webmanifest`):

- **Cloudflare Pages / Vercel:** Hubungkan repo GitHub → Build command: `npm run build` → Output directory: `dist` → tambahkan 6 variabel `VITE_FIREBASE_*` pada menu **Environment Variables** → **Deploy**.
- **Install PWA di HP Ibu:**
  - **Android (Chrome):** Buka URL aplikasi → menu `⋮` → **Install aplikasi / Tambahkan ke layar utama**.
  - **iPhone (Safari):** Buka URL aplikasi → tombol **Bagikan** → **Tambah ke Layar Utama**.
