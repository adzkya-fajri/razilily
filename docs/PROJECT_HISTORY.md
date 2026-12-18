# Kriteria Proyek, Riwayat Chat & Perubahan Kode (`thewedding01`)

Dokumen ini merangkum seluruh kriteria teknis proyek **The Wedding of Razi & Lily (`thewedding01`)**, riwayat permintaan (*chat*) secara kronologis, serta file dan kode yang berubah pada setiap tahap pengembangan (berdasarkan riwayat commit Git `90e98e7` hingga `50117f0`).

---

## 1. Kriteria Utama Proyek

### A. Arsitektur & Dual-Runtime Parity
- **Backend Lokal (`server/`):** Node.js ESM (`node:http`, `node:sqlite`, `node:crypto` `scrypt`) untuk pengembangan dan hosting VPS.
- **Backend Serverless (`worker/` & `functions/`):** Cloudflare Workers (`worker/index.js`, `worker/auth.js`, Web Crypto `PBKDF2-SHA256`) + Cloudflare D1 (`thewedding01-db`) + adaptor Cloudflare Pages Catch-All ([`functions/[[path]].js`](../functions/%5B%5Bpath%5D%5D.js)) untuk deployment di `https://razilily.pages.dev`.
- **Kesetaraan API:** Kedua runtime berbagi kontrak endpoint yang sama (`/api/health`, `/api/rsvp`, `/api/admin/*`) dan modul bersama [`shared/qr-email.js`](../shared/qr-email.js) tanpa ketergantungan modul native Node.js di layer bersama.

### B. Keamanan, Autentikasi & Privasi
- **Autentikasi Admin:** Cookie `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` bernama `wedding_admin_session` (ditambah `; Secure` pada HTTPS).
- **Proteksi XSS:** Seluruh input pengguna (`guest_name`, `email`, `wish`) di dashboard `/admin/` dirender menggunakan `textContent` (bukan `innerHTML`).
- **Perlindungan Rahasia:** `.env`, `.env.cf`, `.dev.vars`, `server/data/*.db*`, `assets-raw/`, `.cloudflare/`, dan `dist-cf/` dikecualikan lewat [`.gitignore`](../.gitignore).

### C. Sistem RSVP, E-Ticket QR & Check-in Panitia
- **Token QR:** Opaque random token ringkas berformat `RL-XXXXXX` (Web Crypto `crypto.getRandomValues`), hanya dibuat untuk tamu berstatus `"Hadir"`.
- **Email Non-Blocking:** Pengiriman E-Ticket QR PNG (`cid:ticket-qr`) dikirim lewat **Sinch Mailjet Send API v3.1** (`fetch()` HTTP, kompatibel dengan Workers/Pages). Jika `EMAIL_API_KEY` kosong di mode dev/test, sistem mencatat simulasi ke console.
- **Check-in Atomik:** `POST /api/admin/checkin` menjalankan query SQL atomik (`WHERE checkin_token = ? AND status = 'active' AND checked_in = 0`) untuk mencegah *double-scan / race condition* (`200` sukses, `409` sudah check-in, `404` token tidak valid).
- **Scanner Kamera Admin:** Menggunakan `jsQR` direct canvas decoder + `BarcodeDetector` native di `/admin/` dengan fallback input kode manual.

### D. Desain Frontend, Responsivitas & Aset
- **Halaman Publik Terpisah:** Halaman utama ([`index.html`](../index.html)), Wedding Gift ([`gift.html`](../gift.html)), dan RSVP ([`rsvp.html`](../rsvp.html)).
- **Responsivitas Fluid:** Skala `clamp()` antara frame Figma iPhone (`393px`) dan Desktop (`1440px`), unit `svh` pada mobile (`<= 768px`) agar tinggi tiap layar stabil di Android tanpa getaran address bar, serta tanpa batas `max-width` kaku pada `.page` / `.subpage-card` agar zoom-out tetap mengisi layar.
- **Optimasi Aset & AI Upscale:** Aset dikonversi ke `.webp` melalui [`scripts/optimize-assets.mjs`](../scripts/optimize-assets.mjs) (`sharp`), foto galeri dipisah menjadi `*-thumb.webp` (lazy) dan `*-hd.webp` (lightbox), serta foto latar hero di-upscale menggunakan AI (backup mentah disimpan di `assets-raw/`).
- **QRIS Wedding Gift:** Gambar QR transaksi di `gift.html` ([`assets/qris-code.webp`](../assets/qris-code.webp)) diarahkan ke `https://github.com/adzkya-fajri`.

### E. Animasi Scroll & Interaksi
- **GSAP 3.12.7 + ScrollTrigger (CDN `defer`):** Diterapkan dengan *progressive enhancement* (elemen tetap tampil jika CDN gagal atau `prefers-reduced-motion: reduce` aktif).
- **Koreografi Dua Arah:** Animasi masuk per elemen (album clip reveal pada `#couple` & `#gallery`, fokus blur pada doa, pengiriman merpati di `#schedule` & `#gift`, *soft fade* pada `.floral-corner` tanpa mengubah `scaleX(-1)`), lengkap dengan `ignoreMobileResize: true`, `onRefresh`, dan reset hanya saat elemen benar-benar keluar dari layar.

### F. Aturan Operasional Agen ([`AGENTS.md`](../AGENTS.md))
- Selalu verifikasi `npm test` setelah perubahan.
- **Auto-commit** hanya dijalankan pada jam kerja (**08:00–17:00 WIB / UTC+7**); di luar jam kerja dibiarkan belum ter-commit kecuali diminta secara eksplisit.
- **Jangan auto-push** ke GitHub kecuali diminta langsung oleh pengguna.
- Semua dokumentasi proyek disimpan di dalam folder `docs/`.

---

## 2. Riwayat Chat & Perubahan Kode Secara Kronologis

### Fase 1 — Desain Undangan Awal, Figma Parity & Database (`90e98e7` – `5742071`)
- **Ringkasan Permintaan User:** Penyelarasan desain undangan dari Figma (penyambung kertas sobek, ukuran frame doa, header pembuka, posisi bunga atas, tata letak Wedding Gift & amplop), pemisahan ucapan tamu ke database RSVP, modifikasi template `architectui-html-theme-free` sesuai tema undangan, setup `.env` & password admin, deployment gratis ke Cloudflare Workers + D1, serta aturan generate dokumentasi otomatis di `docs/`.
- **Kode yang Dibuat/Diubah:**
  - Frontend undangan awal: `index.html`, `styles.css`, `app.js`, `assets/`.
  - Backend Node.js + SQLite: `server/index.mjs`, `server/app.mjs`, `server/auth.mjs`, `server/rateLimit.mjs`, `server/db/database.mjs`, `server/db/schema.sql`, `server/tests/api.test.mjs`.
  - Adapter Cloudflare Workers + D1: `worker/index.js`, `worker/auth.js`, `worker/schema.sql`, `cloudflare.config.ts`, `wrangler.config.ts`, `scripts/build-cf-assets.mjs`.
  - Dashboard Admin: `architectui-html-theme-free/src/` (tema `_wedding.scss`, `wedding-rsvp.js`, template `.hbs`).
  - Dokumentasi: `docs/README.md`, `docs/ARCHITECTURE.md`.

### Fase 2 — Sistem Absensi QR Code, Mailjet & Scanner Admin (`65c6ba1` – `ed826f1`)
- **Ringkasan Permintaan User:**
  - Implementasi sistem absensi berbasis QR Code (token acak dikirim via email saat RSVP `"Hadir"`, tanpa menampilkan QR di website).
  - Penyingkatan kode tiket agar lebih ringkas.
  - Masalah pengiriman email Resend sandbox (403) dan penanggulangan spam -> migrasi default ke **Sinch Mailjet Send API v3.1**.
  - Perbaikan kamera scanner QR di `/admin/` agar akurat mendeteksi QR dari layar HP tamu, serta penyusunan ulang dashboard (QR scanner, histogram, dan pie chart dalam 1 kartu 3 kolom; penambahan kolom *"Belum Hadir"*).
- **Commit & Kode yang Diubah:**
  - `65c6ba1`: Tambah `shared/qr-email.js`, kolom `email`, `checkin_token`, `checked_in`, `checked_in_at`, `actual_guests` di `schema.sql` & `database.mjs`, endpoint `/api/admin/checkin` & `/api/admin/rsvps/:id/resend-qr` di `server/app.mjs` & `worker/index.js`, UI scanner di `wedding-rsvp.js`, serta `AGENTS.md`.
  - `0a75ed6`: Persingkat format token menjadi `RL-XXXXXX` di `shared/qr-email.js` & `server/tests/api.test.mjs`.
  - `5d4ba80`: Jadikan **Mailjet v3.1** provider email default (`Basic btoa(EMAIL_API_KEY)`, `InlinedAttachments` `cid:ticket-qr`).
  - `d4ea9fc`, `3048966`, `3231c61`, `9aa6928`, `ed826f1`: Ganti `html5-qrcode` menjadi **`jsQR` + `BarcodeDetector`**, hapus tombol upload gambar QR yang tidak terpakai, serta bersihkan cabang Resend/Brevo dari `shared/qr-email.js`.
  - `eb21db2`, `26fcc91`, `64df71d`, `05dc85a`: Atur ulang layout scanner, histogram (dengan seri *Belum Hadir*), dan pie chart dalam 1 card 3 kolom di `architectui-html-theme-free/src/`.

### Fase 3 — Responsivitas Figma iPhone/Desktop & Pemisahan Halaman Gift/RSVP (`eb3c304` – `b2ab1b4`)
- **Ringkasan Permintaan User:**
  - Menjadikan website responsif mengikuti frame Figma iPhone saat layar menyempit (`<= 768px`), termasuk memperkecil galeri menjadi grid 2 kolom dan memadatkan *The Groom & The Bride*.
  - Menyesuaikan ukuran dan posisi amplop & merpati pada *Wedding Gift*.
  - Memisahkan *Wedding Gift* dan *RSVP* menjadi halaman tersendiri dengan rasio responsif yang rapi.
  - Memastikan setiap bagian di mobile pas tampil dalam 1 layar penuh tanpa memotong objek.
- **Commit & Kode yang Diubah:**
  - `eb3c304`, `5bfb8da`, `1be1fb7`, `46cb3c0`, `993cb99`, `159334d`, `a56ff14`: Aturan breakpoint `@media (max-width: 768px)` dan skala `clamp()` X/Y di `styles.css`.
  - `60598d4`, `81a16c3`, `ca0f04f`, `c9fbe8b`, `8000e7d`: Urutan mobile Wedding Gift dan overlap ekor merpati di belakang amplop (`z-index`).
  - `f572a0b`, `af2bd2f`: Pemisahan [`gift.html`](../gift.html) dan [`rsvp.html`](../rsvp.html), pembaruan router `server/app.mjs`, `scripts/build-cf-assets.mjs`, `app.js`, `styles.css`, dan `docs/`.
  - `e7bbd38`, `178a47b`, `b2ab1b4`: Penataan `100dvh` per section di mobile dan `object-fit: contain` pada hero agar tidak terpotong.

### Fase 4 — Optimasi Gambar WebP, AI Upscale Hero & Penyempurnaan Visual (`83ea351` – `da413f1`, `c8a963f` – `2966336`, `19c1f0d` – `3dfd3a1`)
- **Ringkasan Permintaan User:**
  - Audit dan optimasi seluruh aset gambar ke WebP + upscaling agar tajam di Retina/Desktop maupun HP.
  - Penghilangan kotak tepi di halaman `gift.html` & `rsvp.html`.
  - Perbaikan garis potong di atas foto hero mobile, tinggi foto galeri agar proporsional (`vw`), tombol *View Location*, posisi kaki pengantin di bukit, dan posisi amplop menyentuh kaki merpati.
  - Penurunan bunga pojok di *The Groom & The Bride* (`z-index` di atas parchment).
  - Pengambilan aset bunga kecil tepi acara langsung dari Figma (`channel 0bnc`, node `129:716`) dan pelapisan di belakang kertas parchment.
  - AI Upscale gambar latar Hero karena masih terlihat kotak-kotak.
- **Commit & Kode yang Diubah:**
  - `83ea351`: Tambah `scripts/optimize-assets.mjs`, `sharp` di `package.json`, folder `assets-raw/`, MIME `.webp` + `Cache-Control` di `server/app.mjs`, `<picture>` & `loading="lazy"` di `index.html`, `gift.html`, `rsvp.html`.
  - `c8a963f`, `8b8194d`: Full-viewport `.subpage-shell` & `.subpage-card` di `styles.css`.
  - `ae5a8c3`, `3b3e88c`, `efb8555`, `db26d5f`, `feb550a`, `5b68e62`, `1fdd22c`, `cd86e8d`, `fbd5fd7`, `2966336`: Penyesuaian detail mobile di `styles.css` (`mask-image` hero, tinggi galeri `34vw`, tombol `View Location`, posisi `.hero-couple` & `.gift-dove`).
  - `19c1f0d`, `0222ebe`, `0fdee40`, `cc84d2b`, `0e026ce`, `3dfd3a1`: Ekspor `assets/schedule-floral-edge.webp`, penambahan `<div class="schedule-parchment-layer">` di `index.html`, serta pengaturan `z-index` di `styles.css`.
  - `1db29a7`, `da413f1`: Master AI-upscaled `assets-raw/hero.jpg`, `assets/hero-desktop.webp`, `assets/hero-mobile.webp`, dan cache-buster `?v=2` di `index.html`.

### Fase 5 — Animasi GSAP + ScrollTrigger, Pembersihan Admin & Stabilitas Mobile (`bc399d9` – `b3dc161`, `f3abad8` – `621e7d5`, `f16189b` – `b5da05f`)
- **Ringkasan Permintaan User:**
  - Perencanaan dan implementasi animasi halus saat scroll menggunakan library eksternal (**GSAP 3 + ScrollTrigger**).
  - Penyelarasan ulang halaman `rsvp.html` dan `gift.html` dengan frame Figma agar muat 1 layar penuh.
  - Perbaikan logo *"Razi & Lily"* yang tumpang tindih di header/sidebar `/admin/` dan penghapusan tombol gir kuning pengubah warna (`ThemeOptions`).
  - Perbaikan layar Android bergetar saat scroll di antara bagian Tanggal dan *The Groom & The Bride*.
  - Penyempurnaan animasi agar lebih terasa, berjalan dua arah saat scroll naik/turun, tidak hilang lebih awal, tidak membalik bunga sudut, tetap terlihat saat resize / refresh di tengah halaman, dan mengisi layar penuh saat zoom-out.
- **Commit & Kode yang Diubah:**
  - `bc399d9`, `587ddac`, `b3dc161`: Script CDN GSAP 3.12.7 + ScrollTrigger di `index.html`, `gift.html`, `rsvp.html`; guard `prefers-reduced-motion` di `styles.css`; koreografi awal di `app.js`; dokumen spec & plan di `docs/superpowers/`.
  - `f3abad8`, `e52e21a`: Ornamen 4 sudut & merpati samping di `rsvp.html` dan aturan `100dvh` di `styles.css`.
  - `23f528b`, `3aa6e74`: Hide `.app-sidebar .app-header__logo .wedding-brand-script` di `_wedding.scss`, hapus `{{> ThemeOptions/theme-options }}` di `base.hbs`, dan rebuild `/admin/`.
  - `621e7d5`: Ganti 73 kemunculan `dvh` menjadi `svh` di `styles.css` + `ScrollTrigger.config({ ignoreMobileResize: true })` di `app.js`.
  - `f16189b`, `1846fa1`, `f5d97f1`, `a63dd36`, `860c16c`, `4e81fa2`, `258b41b`, `f04b3a6`, `b56dca7`, `e58e1cf`, `1b2d006`, `cbf8b8d`, `b5da05f`: `attachBidirectionalScroll()` dengan `onRefresh` & pemeriksaan `getBoundingClientRect()`, animasi *album clip reveal* (`#couple`, `#gallery`), *blur-to-clear* pada doa, animasi `opacity` murni pada `.floral-corner`, `min-width: 0` pada `.container`/`.gallery-item`, penghapusan `max-width: 1440px` pada `.page`/`.subpage-card`, dan penataan ulang `bottom` `.hero-couple` + `parchment-band` `100% 100%`.

### Fase 6 — QRIS GitHub, Cloudflare Pages (`*.pages.dev`) & Aturan Jam Kerja (`c92b6c0`, `01fb70d`, `50117f0`)
- **Ringkasan Permintaan User:**
  - Mengarahkan QR Code transaksi (QRIS di halaman Wedding Gift) ke `https://github.com/adzkya-fajri`.
  - Investigasi error *"Koneksi Anda tidak pribadi"* di Chrome Android (terbukti domain `*.workers.dev` dialihkan oleh ISP seluler Indonesia ke `blockpage.xlaxiata.id`) serta evaluasi domain `razilily.duckdns.org` -> solusi deploy ke **Cloudflare Pages (`https://razilily.pages.dev`)**.
  - Pembatasan aturan **auto-commit hanya pada jam kerja (08:00–17:00 WIB)** dan tanpa auto-push.
- **Commit & Kode yang Diubah:**
  - `c92b6c0`: Generate ulang `assets/qris-code.webp` (`https://github.com/adzkya-fajri`) dan update `gift.html` (`?v=2`).
  - `01fb70d`: Tambah [`functions/[[path]].js`](../functions/%5B%5Bpath%5D%5D.js), unit test di `server/tests/api.test.mjs`, dan pembaruan `docs/README.md` + `docs/ARCHITECTURE.md`; deploy live ke `https://razilily.pages.dev`.
  - `50117f0`: Perbarui [`AGENTS.md`](../AGENTS.md) untuk aturan auto-commit jam kerja `08:00–17:00 WIB` tanpa auto-push.

### Fase 7 — Audit GSAP & Perbaikan Stabilitas Animasi (`95c23f2` – `e9e88f0`)
- **Ringkasan Permintaan User:**
  - Penulisan dokumentasi kriteria, riwayat chat, perubahan kode, dan audit source verbatim GSAP + ScrollTrigger di `docs/`.
  - Perbaikan konflik CSS `transition: transform` vs inline `transform` GSAP (`.gsap-animating` + `clearProps: "transform"` di `onComplete`), pembersihan `filter` pada `.arabic-quote`, `killTweensOf` di `closeModal`, debounce `ScrollTrigger.refresh()` untuk `img[loading="lazy"]`, penghapusan `ScrollTrigger.min.js` di `gift.html` & `rsvp.html`, serta `overflow-x: clip` pada `.page`.
  - Menghilangkan efek muncul mendadak dengan mengganti easing ke `power2.out`, menginisialisasi seluruh tween scroll dengan `paused: true`, dan mengubah `attachBidirectionalScroll` menjadi berbasis `playIfPaused()` tanpa `tween.progress(1)`.
- **Commit & Kode yang Diubah:**
  - `95c23f2`, `f54ad3c`: Tambah `docs/PROJECT_HISTORY.md` dan `docs/GSAP_AUDIT_SOURCE.md`.
  - `05b06a3`: Perbaikan konflik `.gsap-animating` (`styles.css`), `closeModal`, `clearProps` `filter`/`transform`, lazy-image `ScrollTrigger.refresh()` (`app.js`), penghapusan `ScrollTrigger.min.js` di `gift.html` & `rsvp.html`, dan pembaruan `server/tests/api.test.mjs`.
  - `295f6b6`, `e9e88f0`: `paused: true` pada seluruh tween scroll, `playIfPaused()` di `attachBidirectionalScroll`, `power2.out`, serta pembaruan `docs/ARCHITECTURE.md`.

---

## 3. Peta Ringkas File yang Berubah di Proyek

| File / Folder | Peran Utama & Ringkasan Perubahan |
|---|---|
| [`index.html`](../index.html) | Halaman utama undangan (Hero `<picture>` cache-busted, `.schedule-parchment-layer`, galeri lazy thumb/HD, CDN GSAP + ScrollTrigger). |
| [`gift.html`](../gift.html) | Halaman khusus Wedding Gift (panel Intro, Bank BRI, QRIS `https://github.com/adzkya-fajri`, CDN GSAP). |
| [`rsvp.html`](../rsvp.html) | Halaman khusus RSVP + E-Ticket QR (4 ornamen sudut + merpati samping, input email wajib saat `"Hadir"`, CDN GSAP). |
| [`styles.css`](../styles.css) | Desain responsif fluid `clamp()`, unit `svh` stabil mobile, full-width zoom-out, `.schedule-band` floral edges, dan guard `prefers-reduced-motion`. |
| [`app.js`](../app.js) | Logika tab Gift, form RSVP, lightbox galeri, serta koreografi animasi dua arah GSAP + ScrollTrigger (`attachBidirectionalScroll`). |
| [`shared/qr-email.js`](../shared/qr-email.js) | Token `RL-XXXXXX`, generator PNG QR pure-JS, dan pengirim email Mailjet Send API v3.1 (`cid:ticket-qr`). |
| [`server/`](../server) | API Node.js + SQLite (`app.mjs`, `auth.mjs`, `rateLimit.mjs`, `db/`, `tests/api.test.mjs` — 9 integration tests). |
| [`worker/`](../worker) & [`functions/[[path]].js`](../functions/%5B%5Bpath%5D%5D.js) | Adapter Cloudflare Workers + D1 (`PBKDF2-SHA256`) dan catch-all Pages Functions untuk `https://razilily.pages.dev`. |
| [`architectui-html-theme-free/`](../architectui-html-theme-free) | Dashboard `/admin/` (login, KPI, Chart.js 3 kolom, scanner QR `jsQR` + `BarcodeDetector`, CRUD & CSV export). |
| [`scripts/`](../scripts) | `optimize-assets.mjs` (optimasi WebP `sharp`) dan `build-cf-assets.mjs` (packaging `dist-cf/`). |
| [`AGENTS.md`](../AGENTS.md) | Aturan agen: test wajib, auto-commit jam kerja `08:00–17:00 WIB`, tanpa auto-push, dokumentasi di `docs/`. |
