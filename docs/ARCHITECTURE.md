# Analisis Arsitektur & Kode Mendalam

Dokumen ini membedah cara kerja setiap modul pada proyek **thewedding01** dari sisi frontend undangan, dashboard admin, backend Node.js lokal, hingga adapter Cloudflare Workers + D1.

---

## 1. Alur Data Keseluruhan

```text
[Tamu Undangan] --(POST /api/rsvp)--> [Backend API] --> [SQLite / D1: tabel rsvps]
                                                            |
[Mempelai /admin/] --(POST /api/admin/login)----------------+
        |                                                   |
        +-- Cookie HttpOnly (wedding_admin_session) --------+
        +-- GET /api/admin/stats  (KPI + data Chart.js)
        +-- GET /api/admin/rsvps  (search, filter, pagination)
        +-- PATCH/DELETE /api/admin/rsvps/:id (arsip/pulihkan/hapus + audit_logs)
        +-- GET /api/admin/rsvps/export (unduh CSV)
```

---

## 2. Frontend Undangan (`index.html`, `gift.html`, `rsvp.html`, `styles.css`, `app.js`)

### `app.js`
Seluruh logika interaktif undangan dibungkus dalam IIFE (`(() => { ... })()`) dengan guard per elemen agar aman berjalan di `index.html`, `gift.html`, dan `rsvp.html`:
1. **Modal Lightbox & Toast**:
   - `openModal(modal)` dan `closeModal(modal)` mengontrol `#lightboxModal` pada galeri foto di `index.html`.
   - `showToast(message)` menampilkan notifikasi singkat selama `3200 ms`.
2. **Wedding Gift Page (`gift.html` — `setGiftView`)**:
   - Mengatur perpindahan tab antara panel `intro` (`#giftPanelIntro`), `bank` (`#giftPanelBank`), dan `qris` (`#giftPanelQris`) melalui atribut `data-gift-tab`.
   - `#copyAccountBtn` menyalin nomor rekening `#accountNumber` ke clipboard dengan `navigator.clipboard.writeText` dan memberi umpan balik `"Tersalin ✓"`.
3. **RSVP Page (`rsvp.html` — `#rsvpForm` & `#rsvpSuccessCard`)**:
   - Saat `#rsvpAttendance` bernilai `"Tidak Hadir"`, input `#rsvpEmail` dan `#rsvpGuests` otomatis di-disable (`disabled = true`, `required = false`, `value = ""`).
   - Saat submit, mengirim `POST /api/rsvp` dengan body JSON `{ name, email, attendance, guests, wish }`.
   - Jika server membalas sukses (`res.ok`), form disembunyikan dan `#rsvpSuccessCard` ditampilkan beserta pesan konfirmasi pengiriman tiket QR ke email (QR tidak dirender di halaman web).
4. **Gallery Lightbox**:
   - Tombol dengan `[data-lightbox]` membuka `#lightboxModal` dengan gambar yang diklik.
5. **Animasi Scroll & Transisi (`initAnimations` via GSAP 3.12.7 + ScrollTrigger CDN)**:
   - `index.html` memuat `gsap.min.js` dan `ScrollTrigger.min.js` (`defer`) sebelum `app.js`, sedangkan `gift.html` dan `rsvp.html` hanya memuat `gsap.min.js` (`defer`) karena tidak memakai `ScrollTrigger`.
   - Menggunakan prinsip *progressive enhancement*: elemen tidak disembunyikan di CSS; `initAnimations()` hanya berjalan bila `window.gsap` tersedia dan `prefers-reduced-motion: reduce` tidak aktif (diperkuat guard CSS `@media (prefers-reduced-motion: reduce)` dan `.gsap-animating { transition: none !important; }` di `styles.css`).
   - Seluruh tween scroll dibuat `paused: true` dan dikontrol dua arah oleh `attachBidirectionalScroll()` melalui `playIfPaused()` (`tween.restart(true)` saat `tween.paused() && tween.progress() === 0`, tanpa `tween.progress(1)` di `onRefresh`), dengan `clearProps: "transform"` di `onComplete` agar efek `:hover`/`:active` CSS tetap aktif, serta listener `load` ter-debounce (150ms) untuk `img[loading="lazy"]` yang memanggil `ScrollTrigger.refresh()`.

---

## 3. Dashboard Admin (`architectui-html-theme-free/`)

Template ArchitectUI HTML Free dimodifikasi agar memakai palet warna undangan (`#f3f1ed`, `#6b3e22`, `#cc8e58`) dan tipografi *Rokkitt* + *Alex Brush*, lalu di-build dengan Vite ke `architectui-html-theme-free/architectui-html-free/`.

### `architectui-html-theme-free/src/scripts-init/wedding-rsvp.js`
- **State Autentikasi (`setAuthenticatedUI`)**: Mengatur visibilitas `#loginGate` vs `#dashboardContent`, `#dashboardActions`, dan `#logoutBtn`.
- **`fetchJson(url, options)`**: Wrapper `fetch` dengan `credentials: "same-origin"` agar cookie `HttpOnly` selalu dikirim. Jika `!res.ok`, melempar `Error` beserta `err.status` (status `401` otomatis mengembalikan UI ke form login).
- **Statistik & Grafik (`loadStats`, `renderCharts`)**:
  - Memanggil `GET /api/admin/stats` untuk mengisi 4 kartu KPI (`kpiTotalResponses`, `kpiAttending`, `kpiTotalGuests`, `kpiNotAttending`).
  - Merender dua grafik **Chart.js**: `rsvpTrendChart` (bar chart harian Hadir vs Tidak Hadir) dan `rsvpRatioChart` (doughnut chart rasio kehadiran).
- **Tabel RSVP, Check-in & Moderasi (`loadRsvps`, `submitCheckinToken`)**:
  - Pemindai kamera **QR Check-in** (`Html5Qrcode`) mem-pause kamera saat QR terbaca, memanggil `POST /api/admin/checkin`, menampilkan hasil berwarna hijau (`200`), kuning (`409` duplikat), atau merah (`404` tidak valid), serta menyediakan input kode tiket manual (`#manualCheckinForm`).
  - Mendukung pencarian debounce (`250 ms`), filter kehadiran (`Hadir` / `Tidak Hadir`), filter check-in (`?checked_in=1|0`), filter status (`active` / `archived`), dan pagination (`limit = 15`).
  - Setiap baris menyediakan tombol **Check-in / Batal Hadir** (`PATCH /api/admin/rsvps/:id`), **Resend QR** (`POST /api/admin/rsvps/:id/resend-qr`), **Arsip / Pulihkan**, dan **Hapus** (`DELETE /api/admin/rsvps/:id`).
  - Seluruh teks pengguna (`guest_name`, `email`, `wish`) dirender via `textContent` (bukan `innerHTML`) untuk mencegah XSS.

---

## 4. Skema Database (`server/db/schema.sql` & `worker/schema.sql`)

Kedua runtime memakai 4 tabel SQLite yang sama:
1. **`rsvps`**:
   - `guest_name` (1–120 karakter), `attendance` (`'Hadir'` | `'Tidak Hadir'`), `guests_label` (`'0' | '1' | '2' | '3' | '4+'`), `guest_count` (`0–20`), `wish` (1–1000 karakter).
   - `status` (`'active'` | `'archived'`), `ip_hash` (SHA-256 terpotong 16 hex), `user_agent`, `created_at`, `updated_at`.
   - Index: `idx_rsvps_status_created` dan `idx_rsvps_attendance`.
2. **`admin_users`**:
   - `username` (unik, 3–64 karakter), `password_hash`, `display_name`.
3. **`admin_sessions`**:
   - `token_hash` (SHA-256 dari token cookie mentah), `admin_id` (`ON DELETE CASCADE`), `expires_at` (ISO timestamp, masa berlaku 7 hari).
4. **`audit_logs`**:
   - Mencatat aksi admin (`LOGIN`, `EXPORT_CSV`, `ARCHIVE_RSVP`, `RESTORE_RSVP`, `DELETE_RSVP`) beserta `target_id` dan timestamp.

---

## 5. Backend Node.js Lokal (`server/`)

| File | Tanggung Jawab | Detail Penting |
| :--- | :--- | :--- |
| `server/index.mjs` | Bootstrap server | Memuat `.env` via `process.loadEnvFile?.(envPath)` jika ada, memanggil `initDatabase(dbPath)`, dan menjalankan `http.createServer` di `HOST:PORT`. |
| `server/db/database.mjs` | Inisialisasi SQLite & validasi tamu | Menjalankan `schema.sql` (`WAL` + `foreign_keys`). Jika `admin_users` kosong, membuat admin dari `ADMIN_USERNAME`/`ADMIN_PASSWORD` (default dev: `razi_lily` / `wedding2026`). Jika sudah ada, otomatis menyinkronkan perubahan `.env` ke akun admin utama. Menyediakan `normalizeGuestInput(attendance, guests)`. |
| `server/auth.mjs` | Kriptografi & sesi | Hashing password memakai `crypto.scryptSync` (`salt:derived`, 16-byte salt) dan verifikasi `crypto.timingSafeEqual`. Cookie `wedding_admin_session` diset `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`. |
| `server/rateLimit.mjs` | Proteksi brute-force / spam | Sliding-window in-memory `Map` per IP: `25 req / 15 menit` untuk `/api/rsvp` dan `20 req / 15 menit` untuk `/api/admin/login`. |
| `server/app.mjs` | Router API & Static Server | Menangani endpoint `/api/*`, validasi payload JSON (batas `64 KB`), export CSV dengan `csvEscape`, dan menyajikan `/admin/` dari `architectui-html-theme-free/architectui-html-free` serta `/` dari root proyek dengan path-traversal guard. |
| `server/tests/api.test.mjs` | Pengujian otomatis | 6 skenario test end-to-end menggunakan SQLite `:memory:` (`health`, validasi `400`, insert RSVP, proteksi `401`, login, stats/filter/archive/export CSV/delete). |

---

## 6. Adapter Cloudflare Workers + D1 (`worker/` & `scripts/`)

Karena runtime Cloudflare Workers tidak memiliki `node:http`, `node:fs`, maupun `node:sqlite`, layer adapter terpisah disediakan di `worker/` dengan kontrak API yang identik:

| File | Tanggung Jawab | Perbedaan dari Server Node.js |
| :--- | :--- | :--- |
| `worker/index.js` | Entrypoint `fetch(request, env)` | Memakai `await env.DB.prepare(...).bind(...).first/all/run()` (async D1) sebagai pengganti `node:sqlite` sinkron. IP tamu dibaca dari header `cf-connecting-ip`. Request non-API diteruskan ke `env.ASSETS.fetch(request)`. |
| `functions/[[path]].js` | Adapter Cloudflare Pages | Catch-all Pages Function (`onRequest`) yang meneruskan seluruh request (API & static assets `dist-cf/`) ke `worker/index.js` sehingga dapat di-host di `*.pages.dev`. |
| `worker/auth.js` | Auth Web Crypto | Menggunakan `crypto.subtle` **PBKDF2-SHA256** (`100.000` iterasi, format `pbkdf2:<salt>:<hash>`) yang didukung native oleh Workers tanpa flag `nodejs_compat`. Sinkronisasi `ADMIN_USERNAME`/`ADMIN_PASSWORD` dijalankan pada saat `POST /api/admin/login` lewat `ensureAdminUser(db, env)`. Cookie menambahkan flag `; Secure` saat `https:`. |
| `worker/schema.sql` | Skema D1 | Identik dengan `server/db/schema.sql`, tanpa `PRAGMA journal_mode = WAL;` karena D1 mengelola journaling secara otomatis. |
| `scripts/build-cf-assets.mjs` | Builder aset publik | Menyalin hanya file publik (`index.html`, `styles.css`, `app.js`, `assets/`, dan hasil build `/admin/`) ke `dist-cf/` agar file sensitif (`server/`, `.env`, `wedding.db`) tidak pernah ikut terunggah sebagai aset statis. |
| `cloudflare.config.ts` & `wrangler.config.ts` | Konfigurasi deploy `cf` | Mendefinisikan nama Worker (`thewedding01`), compatibility date `2026-04-01`, binding D1 (`DB` -> `thewedding01-db`), binding `ASSETS`, dan direktori `./dist-cf`. |
