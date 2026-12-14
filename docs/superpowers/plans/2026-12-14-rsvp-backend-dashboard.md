# Wedding RSVP Backend, SQLite Database & ArchitectUI Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Node.js + SQLite (`node:sqlite`) backend API with session authentication, wire the wedding invitation's RSVP form (`app.js`) to `POST /api/rsvp`, and customize `architectui-html-theme-free` with the wedding's visual design system for a private couple dashboard at `/admin`.

**Architecture:** A single Node.js HTTP server (`server/index.mjs`) using Node v26 built-in `node:sqlite` (`DatabaseSync`, `WAL` mode) serves: (1) static invitation files at `/`, (2) the built `architectui-html-theme-free` dashboard at `/admin`, and (3) REST endpoints under `/api/*`. Public `POST /api/rsvp` is rate-limited and validated; all `/api/admin/*` endpoints require an `HttpOnly` session cookie backed by `admin_sessions` and `scrypt` password hashes.

**Tech Stack:** Node.js v26.14 (`node:http`, `node:sqlite`, `node:crypto`), Vite + Bootstrap 5 + Handlebars + Chart.js (`architectui-html-theme-free`), Vanilla HTML/CSS/JS (`index.html`, `styles.css`, `app.js`).

---

## File Structure

- `server/db/schema.sql` — SQLite schema (`rsvps`, `admin_users`, `admin_sessions`, `audit_logs` + indexes & `CHECK` constraints)
- `server/db/database.mjs` — SQLite connection (`WAL`, `foreign_keys`), schema migration runner, initial admin seeder, query helpers
- `server/auth.mjs` — `scrypt` password hashing/verification, session token creation/lookup, `HttpOnly` cookie parsing
- `server/rateLimit.mjs` — In-memory sliding-window rate limiter for `POST /api/rsvp` and `POST /api/admin/login`
- `server/app.mjs` — HTTP router & handlers (`/api/health`, `/api/rsvp`, `/api/admin/*`, static `/` and `/admin`)
- `server/index.mjs` — Server entrypoint reading `PORT`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `DB_PATH`
- `server/tests/api.test.mjs` — Automated integration tests (`node --test`) covering DB constraints, `POST /api/rsvp`, auth gate `401`, login, stats, filtering, archive/delete, CSV export
- `package.json` & `.env.example` — Root scripts (`start`, `test`, `build:admin`) and environment template
- `app.js` — Updated RSVP submit handler calling `fetch("/api/rsvp", { method: "POST", ... })`
- `architectui-html-theme-free/src/assets/themes/_wedding.scss` — Wedding color & typography overrides (`#E5E5E5`, `#F4ECDC`, `#6B3E22`, `#824E2D`, `#4D2B16`, `#CC8E58`, `Rochester`, `Rokkitt`)
- `architectui-html-theme-free/src/DemoPages/dashboards/wedding-rsvp.hbs` & `src/scripts-init/wedding-rsvp.js` — Private couple dashboard UI (login gate, KPIs, Chart.js trend, RSVP & Wishes table, search/filter, archive/delete, CSV export)

---

### Task 1: Database Schema, Connection & Auth Helpers

- [ ] **Step 1:** Create `server/db/schema.sql` with `rsvps`, `admin_users`, `admin_sessions`, `audit_logs`, indexes, and `CHECK` constraints.
- [ ] **Step 2:** Create `server/db/database.mjs` initializing `DatabaseSync`, running `schema.sql`, and seeding the initial admin user from `ADMIN_USERNAME` / `ADMIN_PASSWORD` (default dev `razi_lily` / `wedding2026` with console warning if env unset).
- [ ] **Step 3:** Create `server/auth.mjs` (`hashPassword`, `verifyPassword`, `createSession`, `getSessionUser`, `deleteSession`, `parseCookies`) and `server/rateLimit.mjs`.
- [ ] **Step 4:** Verify `database.mjs` initializes `wedding.db` cleanly via a quick Node smoke command.

### Task 2: REST API Server & Automated Integration Tests (TDD)

- [ ] **Step 1:** Write `server/tests/api.test.mjs` testing:
  - `GET /api/health` returns `200`
  - `POST /api/rsvp` validates invalid input (`400`) and inserts valid `Hadir` / `Tidak Hadir` records (`201`)
  - `GET /api/admin/rsvps` & `/api/admin/stats` reject unauthenticated requests (`401`)
  - `POST /api/admin/login` sets `HttpOnly` cookie and unlocks `stats`, `rsvps` (search/filter), `PATCH` archive/restore, `GET /api/admin/rsvps/export` CSV, and `DELETE`
- [ ] **Step 2:** Run `node --test server/tests/api.test.mjs` and confirm tests fail before `server/app.mjs` exists.
- [ ] **Step 3:** Implement `server/app.mjs` and `server/index.mjs` (plus root `package.json` & `.env.example`).
- [ ] **Step 4:** Run `node --test server/tests/api.test.mjs` and confirm all tests pass.

### Task 3: Wire Wedding Invitation RSVP Form to Backend API

- [ ] **Step 1:** Update `app.js` `rsvpForm` submit handler to `POST /api/rsvp` with `Content-Type: application/json`, disable submit button while sending, and show toast on success or inline `.form-error` on failure.
- [ ] **Step 2:** Run `node --check app.js` to verify syntax.

### Task 4: Customize `architectui-html-theme-free` with Wedding Theme & RSVP Dashboard

- [ ] **Step 1:** Install `architectui-html-theme-free` dependencies (`npm install`) if `node_modules` is missing.
- [ ] **Step 2:** Add `src/assets/themes/_wedding.scss` and import it in `src/assets/base.scss`; update `src/layout/base.hbs` to load `Rochester` & `Rokkitt` Google Fonts and simplify header/sidebar for the couple's dashboard.
- [ ] **Step 3:** Update `src/DemoPages/dashboards/analytics.hbs` (or dedicated `wedding-rsvp.hbs` + `src/pages.js` default `index.html`) with:
  - Wedding-styled Login Card (shown when `GET /api/admin/me` returns `401`)
  - KPI Summary Cards (Total Responden, Hadir, Tidak Hadir, Total Tamu Hadir)
  - Chart.js Attendance Breakdown / Trend
  - Searchable & filterable RSVP + Ucapan Tamu table (`Nama`, `Kehadiran`, `Jumlah Tamu`, `Ucapan`, `Waktu`, `Aksi` Archive/Restore/Hapus) + `Export CSV` & `Logout` buttons.
- [ ] **Step 4:** Build `architectui-html-theme-free` (`npm run pages && npm run build`) and verify `architectui-html-free/index.html` builds cleanly.

### Task 5: End-to-End Verification

- [ ] **Step 1:** Run `node --test server/tests/api.test.mjs` and confirm all tests pass after final edits.
- [ ] **Step 2:** Start the unified Node server (`node server/index.mjs` on port `4173`), verify `GET /`, `GET /admin/`, `POST /api/rsvp`, and `GET /api/admin/rsvps` (authenticated) return expected `200`/`201` responses.
