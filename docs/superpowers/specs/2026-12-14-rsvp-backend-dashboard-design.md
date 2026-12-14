# Design Spec: Wedding RSVP & Wishes Backend, SQLite Database, and Private Dashboard

**Date:** 2026-12-14  
**Project:** The Wedding of Razi & Lily (`thewedding01`)  
**Selected Approach:** Approach 1 — Node.js REST API + SQLite (`server/data/wedding.db`) + Wedding-Themed ArchitectUI Dashboard

---

## 1. Intent & Why

The static wedding invitation (`index.html`, `styles.css`, `app.js`) currently saves RSVP submissions (`Nama`, `Konfirmasi kehadiran`, `Tamu Yang Hadir`, `Ucapan`) only to the visitor's browser `localStorage`. As a result, submissions never reach the couple, and guest wishes were temporarily rendered inside the RSVP modal.

We will remove any public guestbook dependency from the invitation UI and build a centralized **Node.js + SQLite** backend with a **private ArchitectUI dashboard** styled to match the wedding invitation's visual identity, so every RSVP and guest wish is persisted reliably and accessible only to the couple.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Persist every RSVP submission (`name`, `attendance`, `guest_count`, `guests_label`, `wish`) in a relational SQLite database (`WAL` mode, foreign keys enabled, strict `CHECK` constraints, and indexes).
- Expose a clean REST API separating public submission (`POST /api/rsvp`) from authenticated couple-only endpoints (`/api/admin/*`).
- Protect all RSVP & guest wishes reads/edits behind session authentication (`HttpOnly` cookie, `scrypt` password hashing, rate limiting).
- Adapt `architectui-html-theme-free` to the wedding design system (`#E5E5E5`, `#F4ECDC`, `#6B3E22`, `#824E2D`, `#4D2B16`, `#CC8E58`, `Rochester`, `Rokkitt`) with a focused **RSVP & Ucapan Tamu** dashboard (KPI summary, attendance chart, searchable/filterable table, archive/delete, CSV export).
- Connect `app.js` on the invitation page to `POST /api/rsvp` with clear loading, validation, and error feedback.

### Non-Goals
- Public guest wishes wall on the wedding invitation page.
- Multi-wedding / multi-tenant SaaS management.
- Online payment gateway integration for wedding gifts.

### Anti-Goals
- Storing RSVPs only in `localStorage`.
- Exposing `GET /api/admin/rsvps` without authentication.
- Hardcoding admin credentials in frontend JavaScript.

---

## 3. System Architecture

```mermaid
flowchart LR
  Guest["Guest Browser (index.html)"] -->|"POST /api/rsvp"| API["Node.js API Server (server/)"]
  Couple["Couple Browser (/admin)"] -->|"POST /api/admin/login\nGET/PATCH/DELETE /api/admin/rsvps"| API
  API -->|"Parameterized SQL (WAL)"| DB[("SQLite: server/data/wedding.db")]
  API -->|"Static Assets"| Inv["Invitation (/)"]
  API -->|"Built ArchitectUI"| Dash["Dashboard (/admin)"]
```

### Runtime & Stack Choices (Backend & Tooling)
- **HTTP Server:** Node.js (`v26.14.0` installed) with Express (or minimal dependency HTTP router) serving:
  - `/` → Wedding invitation (`index.html`, `styles.css`, `app.js`, `assets/`)
  - `/admin` → Built `architectui-html-theme-free` dashboard
  - `/api/*` → JSON REST API
- **SQLite Driver:** Node.js built-in `node:sqlite` (`DatabaseSync`) — zero native C++ build issues, synchronous/fast for SQLite, backed by `PRAGMA journal_mode = WAL` and `PRAGMA foreign_keys = ON`.
- **Auth:** `crypto.scryptSync` + `crypto.timingSafeEqual` for password verification; random 32-byte session token stored hashed (SHA-256) in `admin_sessions` and sent via `HttpOnly; SameSite=Lax; Path=/` cookie.

---

## 4. Database Schema (`server/db/schema.sql`)

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS rsvps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guest_name TEXT NOT NULL CHECK (length(trim(guest_name)) BETWEEN 1 AND 120),
  attendance TEXT NOT NULL CHECK (attendance IN ('Hadir', 'Tidak Hadir')),
  guests_label TEXT NOT NULL CHECK (guests_label IN ('0', '1', '2', '3', '4+')),
  guest_count INTEGER NOT NULL CHECK (guest_count >= 0 AND guest_count <= 20),
  wish TEXT NOT NULL CHECK (length(trim(wish)) BETWEEN 1 AND 1000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  ip_hash TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_rsvps_status_created
  ON rsvps (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rsvps_attendance
  ON rsvps (attendance, status);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE CHECK (length(trim(username)) BETWEEN 3 AND 64),
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT 'Razi & Lily',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires
  ON admin_sessions (expires_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_id INTEGER,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
```

### Key Schema Decisions
- **`guests_label` + `guest_count`:** Preserves the exact dropdown choice from the invitation (`1`, `2`, `3`, `4+`, or `0` when `Tidak Hadir`) while also providing a numeric `guest_count` (`1`, `2`, `3`, `4`, `0`) for accurate headcount sums on the dashboard.
- **`status` (`active` | `archived`):** Supports soft-archiving spam/duplicate entries without losing audit history, while still allowing permanent deletion if requested.
- **`ip_hash`:** Stores a salted SHA-256 hash (not raw IP) for basic spam/rate-limit diagnostics.

---

## 5. Backend API Contract

### Public Endpoints
- `GET /api/health` → `{ ok: true, db: "connected" }`
- `POST /api/rsvp`
  - **Rate limit:** e.g. max 10 requests / 15 min per IP.
  - **Body:** `{ name: string, attendance: "Hadir" | "Tidak Hadir", guests: "1" | "2" | "3" | "4+" | "", wish: string }`
  - **Server rules:** Trim strings, enforce `guests = "0"` and `guest_count = 0` when `attendance === "Tidak Hadir"`, reject empty fields with `400`.
  - **Response (`201`):** `{ ok: true, id, message: "RSVP berhasil disimpan" }`

### Protected Admin Endpoints (Require Valid `HttpOnly` Session Cookie)
- `POST /api/admin/login` → `{ username, password }` → sets session cookie, logs `LOGIN`.
- `POST /api/admin/logout` → deletes session row, clears cookie.
- `GET /api/admin/me` → returns `{ authenticated: true, user: { id, username, displayName } }` or `401`.
- `GET /api/admin/stats` → returns:
  - `totalResponses`, `attendingResponses`, `notAttendingResponses`, `totalGuestsCount`, `archivedCount`
  - `dailyCounts` (last 14 days for Chart.js attendance trend)
- `GET /api/admin/rsvps?search=&attendance=&status=active&page=1&limit=20` → paginated RSVP & wishes list + total count.
- `PATCH /api/admin/rsvps/:id` → update `status` (`active` | `archived`) or `guest_count`.
- `DELETE /api/admin/rsvps/:id` → hard-delete entry + write `audit_logs`.
- `GET /api/admin/rsvps/export` → returns `text/csv` download (`rsvp-razi-lily.csv`).

---

## 6. ArchitectUI Dashboard Customization (`architectui-html-theme-free`)

- **Visual Theme (`src/assets/themes/_wedding.scss`):**
  - Replace default ArchitectUI blue/indigo accent with the wedding palette:
    - Page canvas `#E5E5E5`, card surface `#FFFFFF` & soft parchment `#F4ECDC`, primary `#6B3E22`, hover `#824E2D`, pressed `#4D2B16`, accent `#CC8E58`, text `#060505` / `#333333`.
    - Load `Rochester` (brand/header titles) and `Rokkitt` (body, KPIs, table text).
- **Focused Navigation & Views:**
  - Simplify the cluttered demo sidebar down to **RSVP & Ucapan Dashboard** (Overview + Table + Export) and **Link ke Undangan** (`/`).
  - Add a clean **Login Overlay/View** inside the dashboard app so unauthenticated visitors cannot see any guest data.
  - Render all guest `guest_name` and `wish` values safely with DOM `textContent` (preventing XSS).

---

## 7. Security & Configuration

- Initial admin account seeded on startup from `ADMIN_USERNAME` / `ADMIN_PASSWORD` environment variables (with documented local dev defaults in `.env.example` and a startup warning if defaults are used).
- `SESSION_SECRET` read from environment (auto-generated fallback persisted in local memory for dev, configurable for production).
- Strict CORS / same-origin serving when served from the Node.js server.
