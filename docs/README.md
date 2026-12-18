# Razi & Lily — Wedding Invitation, RSVP API & Admin Dashboard

Undangan pernikahan digital interaktif (**Razi & Lily — 10.12.2026**) lengkap dengan modal RSVP, penyimpanan database SQLite/D1, dan **Dashboard Mempelai** di `/admin/` untuk memantau kehadiran, ucapan tamu, statistik grafik, serta export CSV.

Proyek ini mendukung dua mode runtime:
1. **Lokal / VPS**: Node.js (`node:http` + `node:sqlite`)
2. **Cloudflare Serverless (Gratis)**: Cloudflare Workers + Workers Static Assets + Cloudflare D1

---

## Tech Stack

- **Frontend Undangan**: HTML5, CSS3, Vanilla JavaScript (`index.html`, `styles.css`, `app.js`)
- **Dashboard Admin (`/admin/`)**: ArchitectUI HTML Free (Handlebars, Bootstrap 5, SCSS, Vite, Chart.js, `html5-qrcode`)
- **QR & Email Service (`shared/qr-email.js`)**: Pure-JS PNG QR generator (`qrcode-generator` + zlib store) & HTTP Email API (`Mailjet v3.1` default, `Resend`, atau `Brevo` via `fetch()`)
- **Backend Lokal**: Node.js ESM (`node:http`, `node:sqlite`, `node:crypto` `scrypt`)
- **Backend Cloudflare**: Cloudflare Workers (`fetch` handler, Web Crypto `PBKDF2-SHA256`), Cloudflare D1, Workers Static Assets
- **Testing**: `node --test` (`server/tests/api.test.mjs`)

---

## Struktur Proyek

```text
thewedding01/
├── index.html                  # Halaman utama undangan pernikahan
├── gift.html                   # Halaman khusus Wedding Gift (Intro, Bank BRI, QRIS)
├── rsvp.html                   # Halaman khusus konfirmasi RSVP & E-Ticket QR
├── styles.css                  # Styling undangan & halaman Gift/RSVP (fluid clamp scaling)
├── app.js                      # Logika Wedding Gift, form RSVP, & gallery lightbox
├── assets/                     # Gambar ilustrasi, foto galeri, QRIS
├── architectui-html-theme-free/# Source & build hasil dashboard admin (/admin/)
│   ├── src/scripts-init/wedding-rsvp.js  # Logika dashboard (login, KPI, Chart.js, tabel, CSV)
│   └── architectui-html-free/  # Output build Vite yang disajikan di /admin/
├── shared/
│   └── qr-email.js             # Generator token QR, PNG pure-JS, & pengirim email HTTP API
├── server/                     # Server Node.js + SQLite lokal
│   ├── index.mjs               # Entrypoint server & auto-loader .env
│   ├── app.mjs                 # Router API & static file server
│   ├── auth.mjs                # Hashing scrypt & manajemen session cookie
│   ├── rateLimit.mjs           # Sliding-window rate limiter in-memory
│   ├── db/
│   │   ├── database.mjs        # Inisialisasi SQLite, sinkronisasi admin .env, normalisasi tamu
│   │   └── schema.sql          # Skema tabel (rsvps, admin_users, admin_sessions, audit_logs)
│   └── tests/api.test.mjs      # Integration test API & auth
├── worker/                     # Adapter Cloudflare Workers + D1
│   ├── index.js                # Entrypoint Worker (API + env.ASSETS)
│   ├── auth.js                 # Auth Web Crypto (PBKDF2-SHA256) & session D1
│   └── schema.sql              # Skema tabel untuk Cloudflare D1
├── functions/                  # Adapter Cloudflare Pages Functions (`*.pages.dev`)
│   └── [[path]].js             # Catch-all handler yang meneruskan ke worker/index.js
├── scripts/
│   └── build-cf-assets.mjs     # Menyalin aset publik + /admin/ ke dist-cf/
├── docs/
│   ├── ARCHITECTURE.md         # Analisis mendalam setiap file & modul kode
│   └── superpowers/            # Catatan desain & rencana implementasi
├── cloudflare.config.ts        # Konfigurasi utama Cloudflare CLI (`cf`)
├── wrangler.config.ts          # Konfigurasi direktori static assets (`./dist-cf`)
├── .env.example                # Template environment variables
└── package.json                # Script npm (start, test, build:admin, build:cf, dev:cf, deploy:cf)
```

---

## Environment Setup

Salin `.env.example` menjadi `.env`:

```env
PORT=4173
HOST=0.0.0.0
DB_PATH=./server/data/wedding.db
ADMIN_USERNAME=razi_lily
ADMIN_PASSWORD=change-this-password

EMAIL_PROVIDER=mailjet
EMAIL_API_KEY=
EMAIL_FROM="Riza & Lily <email@gmail.com>"
```

- Jangan pernah meng-commit `.env` atau `.env.cf` (keduanya sudah ada di `.gitignore`).
- Pada server lokal (`server/index.mjs`), `.env` otomatis dimuat saat startup menggunakan `process.loadEnvFile?.(envPath)`.
- Pada Cloudflare Workers, `ADMIN_USERNAME` dan `ADMIN_PASSWORD` disimpan sebagai **Worker Secrets**.

---

## Local Development & Testing

### 1. Jalankan Server Node.js + SQLite Lokal
```bash
npm start
```
- Undangan: `http://127.0.0.1:4173/`
- Dashboard Mempelai: `http://127.0.0.1:4173/admin/`
- Health check: `http://127.0.0.1:4173/api/health`

### 2. Jalankan Unit & API Tests
```bash
npm test
```

### 3. Build Ulang Dashboard Admin (jika mengubah file di `architectui-html-theme-free/src/`)
```bash
npm run build:admin
```

### 4. Simulasi Lokal Cloudflare Workers + D1
```bash
npm run build:cf
npx wrangler d1 execute DB --local --file=worker/schema.sql
npm run dev:cf
```

---

## Deployment ke Cloudflare (Workers + Static Assets + D1)

1. **Buat & terapkan skema D1 (sekali saat setup awal)**:
   ```bash
   cf d1 create --name thewedding01-db --primary-location-hint apac
   cf d1 query <DATABASE_ID> --sql "$(cat worker/schema.sql)"
   ```
   Pastikan `id` di `cloudflare.config.ts` sesuai dengan UUID database D1 Anda.

2. **Build aset publik & deploy**:
   ```bash
   npm run build:cf
   cf deploy --secrets-file .env.cf
   ```
   Atau jika terhubung ke **Cloudflare Git Builds**:
   - **Build command**: `npm run build:cf && npx cf build`
   - **Deploy command**: `npx cf deploy --prebuilt`
   - Tambahkan secret `ADMIN_USERNAME` dan `ADMIN_PASSWORD` di **Settings → Variables and secrets**.

3. **Alternatif Cloudflare Pages (`*.pages.dev` untuk menghindari blokir ISP `*.workers.dev`)**:
   - Adapter [`functions/[[path]].js`](../functions/%5B%5Bpath%5D%5D.js) meneruskan seluruh request Pages ke `worker/index.js`.
   - **Build command**: `npm run build:cf`
   - **Build output directory**: `dist-cf`
   - Hubungkan D1 binding `DB` ke `thewedding01-db` dan set secret `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`.

---

## Dokumentasi Lanjutan

- Lihat [`ARCHITECTURE.md`](ARCHITECTURE.md) untuk penjelasan mendalam alur data, skema database, keamanan, dan analisis kode per modul.
- Lihat [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md) untuk daftar lengkap kriteria proyek, riwayat chat kronologis, dan daftar kode yang berubah per fase.
