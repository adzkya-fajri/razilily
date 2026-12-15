import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSessionCookie,
  clearSessionCookie,
  createSession,
  deleteSession,
  getSessionUser,
  verifyPassword,
} from "./auth.mjs";
import { normalizeGuestInput } from "./db/database.mjs";
import { createRateLimiter } from "./rateLimit.mjs";
import {
  generateCheckinToken,
  generateQrPngBytes,
  sendTicketEmail,
} from "../shared/qr-email.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const ADMIN_DIST = path.join(PROJECT_ROOT, "architectui-html-theme-free", "architectui-html-free");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function hashIp(ip) {
  return crypto.createHash("sha256").update(`wedding-ip:${ip}`).digest("hex").slice(0, 16);
}

function csvEscape(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function serveStaticFile(res, rootDir, relPath) {
  const resolved = path.resolve(rootDir, relPath.replace(/^\/+/, ""));
  if (!resolved.startsWith(rootDir + path.sep) && resolved !== rootDir) {
    res.writeHead(403);
    res.end("Forbidden");
    return true;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return false;
  }
  const ext = path.extname(resolved).toLowerCase();
  const headers = { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" };
  if (relPath.replace(/^\/+/, "").startsWith("assets/")) {
    headers["Cache-Control"] = "public, max-age=604800";
  }
  res.writeHead(200, headers);
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function isValidEmail(email) {
  return Boolean(email) && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseOptionalActualGuests(raw) {
  if (raw === undefined || raw === null || raw === "") return { valid: true, value: null };
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 20) {
    return { valid: false, value: null };
  }
  return { valid: true, value: parsed };
}

function logAudit(db, adminId, action, targetId = null, details = null) {
  db.prepare(
    "INSERT INTO audit_logs (admin_id, action, target_id, details) VALUES (?, ?, ?, ?)",
  ).run(adminId, action, targetId, details);
}

export function createRequestHandler({ db, env = process.env }) {
  const rsvpLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 25 });
  const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 20 });

  return async function handleRequest(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;
    const method = (req.method || "GET").toUpperCase();

    try {
      // 1. Health check
      if (method === "GET" && pathname === "/api/health") {
        db.prepare("SELECT 1").get();
        return sendJson(res, 200, { ok: true, db: "connected" });
      }

      // 2. Public RSVP submission
      if (method === "POST" && pathname === "/api/rsvp") {
        const ip = getClientIp(req);
        if (!rsvpLimiter(ip)) {
          return sendJson(res, 429, { error: "Terlalu banyak pengiriman. Coba lagi beberapa menit lagi." });
        }

        const body = await readJsonBody(req);
        const guestName = String(body.name || "").trim();
        const attendance = String(body.attendance || "").trim();
        const rawEmail = String(body.email || "").trim().toLowerCase();
        const wish = String(body.wish || "").trim();
        const normalizedGuests = normalizeGuestInput(attendance, String(body.guests || "").trim());

        if (!guestName || guestName.length > 120) {
          return sendJson(res, 400, { error: "Nama wajib diisi (maksimal 120 karakter)." });
        }
        if (attendance !== "Hadir" && attendance !== "Tidak Hadir") {
          return sendJson(res, 400, { error: "Konfirmasi kehadiran tidak valid." });
        }
        if (attendance === "Hadir" && !isValidEmail(rawEmail)) {
          return sendJson(res, 400, { error: "Email valid wajib diisi untuk menerima tiket QR." });
        }
        if (!normalizedGuests) {
          return sendJson(res, 400, { error: "Jumlah tamu wajib dipilih." });
        }
        if (!wish || wish.length > 1000) {
          return sendJson(res, 400, { error: "Ucapan wajib diisi (maksimal 1000 karakter)." });
        }

        const emailToStore = attendance === "Hadir" ? rawEmail : null;
        const checkinToken = attendance === "Hadir" ? generateCheckinToken() : null;

        const result = db
          .prepare(
            `INSERT INTO rsvps (guest_name, email, attendance, guests_label, guest_count, wish, checkin_token, ip_hash, user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            guestName,
            emailToStore,
            attendance,
            normalizedGuests.guestsLabel,
            normalizedGuests.guestCount,
            wish,
            checkinToken,
            hashIp(ip),
            String(req.headers["user-agent"] || "").slice(0, 200),
          );

        if (attendance === "Hadir" && emailToStore && checkinToken) {
          Promise.resolve()
            .then(() => {
              const qrPngBytes = generateQrPngBytes(checkinToken);
              return sendTicketEmail({
                env,
                to: emailToStore,
                guestName,
                guestsLabel: normalizedGuests.guestsLabel,
                token: checkinToken,
                qrPngBytes,
              });
            })
            .catch((err) => {
              console.error("[wedding-email] Failed to send QR ticket:", err);
            });
        }

        return sendJson(res, 201, {
          ok: true,
          id: Number(result.lastInsertRowid),
          message:
            attendance === "Hadir"
              ? "Terima kasih! Konfirmasi RSVP tersimpan & tiket QR Check-in telah dikirim ke email Anda."
              : "Terima kasih! Konfirmasi RSVP Anda telah tersimpan.",
        });
      }

      // 3. Admin Login / Logout / Me
      if (method === "POST" && pathname === "/api/admin/login") {
        const ip = getClientIp(req);
        if (!loginLimiter(ip)) {
          return sendJson(res, 429, { error: "Terlalu banyak percobaan login. Coba lagi nanti." });
        }

        const body = await readJsonBody(req);
        const username = String(body.username || "").trim();
        const password = String(body.password || "");

        const user = db
          .prepare("SELECT id, username, password_hash, display_name FROM admin_users WHERE username = ?")
          .get(username);

        if (!user || !verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, { error: "Username atau password salah." });
        }

        const { token } = createSession(db, user.id);
        logAudit(db, user.id, "LOGIN");
        return sendJson(
          res,
          200,
          { ok: true, user: { id: user.id, username: user.username, displayName: user.display_name } },
          { "Set-Cookie": buildSessionCookie(token) },
        );
      }

      if (method === "POST" && pathname === "/api/admin/logout") {
        deleteSession(db, req);
        return sendJson(res, 200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
      }

      // 4. Protected /api/admin/* routes
      if (pathname.startsWith("/api/admin/")) {
        const admin = getSessionUser(db, req);
        if (!admin) {
          return sendJson(res, 401, { error: "Unauthorized. Silakan login terlebih dahulu." });
        }

        if (method === "GET" && pathname === "/api/admin/me") {
          return sendJson(res, 200, { authenticated: true, user: admin });
        }

        if (method === "GET" && pathname === "/api/admin/stats") {
          const summary = db
            .prepare(
              `SELECT
                 COUNT(CASE WHEN status = 'active' THEN 1 END) AS totalResponses,
                 COUNT(CASE WHEN status = 'active' AND attendance = 'Hadir' THEN 1 END) AS attendingResponses,
                 COUNT(CASE WHEN status = 'active' AND attendance = 'Tidak Hadir' THEN 1 END) AS notAttendingResponses,
                 COALESCE(SUM(CASE WHEN status = 'active' AND attendance = 'Hadir' THEN guest_count ELSE 0 END), 0) AS totalGuestsCount,
                 COUNT(CASE WHEN status = 'active' AND checked_in = 1 THEN 1 END) AS totalCheckedIn,
                 COALESCE(SUM(CASE WHEN status = 'active' AND checked_in = 1 THEN actual_guests ELSE 0 END), 0) AS totalCheckedInGuests,
                 COUNT(CASE WHEN status = 'archived' THEN 1 END) AS archivedCount
               FROM rsvps`,
            )
            .get();

          const dailyCounts = db
            .prepare(
              `SELECT
                 substr(created_at, 1, 10) AS day,
                 COUNT(CASE WHEN attendance = 'Hadir' THEN 1 END) AS hadir,
                 COUNT(CASE WHEN attendance = 'Tidak Hadir' THEN 1 END) AS tidakHadir,
                 COUNT(CASE WHEN attendance = 'Hadir' AND checked_in = 0 THEN 1 END) AS belumHadir
               FROM rsvps
               WHERE status = 'active'
               GROUP BY substr(created_at, 1, 10)
               ORDER BY day ASC
               LIMIT 14`,
            )
            .all();

          return sendJson(res, 200, { ...summary, dailyCounts });
        }

        if (method === "POST" && pathname === "/api/admin/checkin") {
          const body = await readJsonBody(req);
          const token = String(body.token || "").trim();
          const parsedActual = parseOptionalActualGuests(body.actual_guests);

          if (!token) {
            return sendJson(res, 400, { error: "Kode tiket QR wajib diisi." });
          }
          if (!parsedActual.valid) {
            return sendJson(res, 400, { error: "Jumlah tamu aktual tidak valid (0-20)." });
          }

          const nowIso = new Date().toISOString();
          const result = db
            .prepare(
              `UPDATE rsvps
               SET checked_in = 1, checked_in_at = ?, actual_guests = COALESCE(?, guest_count), updated_at = ?
               WHERE checkin_token = ? AND status = 'active' AND checked_in = 0`,
            )
            .run(nowIso, parsedActual.value, nowIso, token);

          if (result.changes === 1) {
            const guest = db
              .prepare(
                `SELECT id, guest_name, guests_label, guest_count, actual_guests, checked_in_at
                 FROM rsvps
                 WHERE checkin_token = ?`,
              )
              .get(token);
            logAudit(db, admin.id, "CHECKIN_RSVP", guest.id, `actual_guests=${guest.actual_guests}`);
            return sendJson(res, 200, { ok: true, status: "checked_in", guest });
          }

          const existing = db
            .prepare(
              `SELECT id, guest_name, status, checked_in, checked_in_at
               FROM rsvps
               WHERE checkin_token = ?`,
            )
            .get(token);

          if (!existing || existing.status !== "active") {
            return sendJson(res, 404, { error: "QR Code tidak valid atau tamu tidak terdaftar." });
          }
          if (existing.checked_in === 1) {
            return sendJson(res, 409, {
              error: "QR Code sudah pernah digunakan untuk check-in.",
              guest_name: existing.guest_name,
              checked_in_at: existing.checked_in_at,
            });
          }
          return sendJson(res, 404, { error: "QR Code tidak valid." });
        }

        if (method === "GET" && pathname === "/api/admin/rsvps/export") {
          const rows = db
            .prepare(
              `SELECT guest_name, email, attendance, guests_label, guest_count, wish, status, checked_in, checked_in_at, created_at
               FROM rsvps
               ORDER BY created_at DESC`,
            )
            .all();

          const header = "guest_name,email,attendance,guests_label,guest_count,wish,status,checked_in,checked_in_at,created_at";
          const lines = rows.map((r) =>
            [
              r.guest_name,
              r.email || "",
              r.attendance,
              r.guests_label,
              r.guest_count,
              r.wish,
              r.status,
              r.checked_in,
              r.checked_in_at || "",
              r.created_at,
            ]
              .map(csvEscape)
              .join(","),
          );
          logAudit(db, admin.id, "EXPORT_CSV", null, `rows=${rows.length}`);

          res.writeHead(200, {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="rsvp-razi-lily.csv"',
          });
          res.end([header, ...lines].join("\n"));
          return;
        }

        if (method === "GET" && pathname === "/api/admin/rsvps") {
          const search = (url.searchParams.get("search") || "").trim();
          const attendance = (url.searchParams.get("attendance") || "").trim();
          const status = (url.searchParams.get("status") || "active").trim();
          const checkedInParam = (url.searchParams.get("checked_in") || "").trim();
          const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
          const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "20", 10) || 20));
          const offset = (page - 1) * limit;

          const conditions = [];
          const params = [];

          if (status === "active" || status === "archived") {
            conditions.push("status = ?");
            params.push(status);
          }
          if (attendance === "Hadir" || attendance === "Tidak Hadir") {
            conditions.push("attendance = ?");
            params.push(attendance);
          }
          if (checkedInParam === "1" || checkedInParam === "0") {
            conditions.push("checked_in = ?");
            params.push(Number.parseInt(checkedInParam, 10));
          }
          if (search) {
            conditions.push("(guest_name LIKE ? OR wish LIKE ? OR email LIKE ?)");
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
          }

          const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
          const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM rsvps ${whereSql}`).get(...params);
          const items = db
            .prepare(
              `SELECT id, guest_name, email, attendance, guests_label, guest_count, wish, status, checked_in, checked_in_at, actual_guests, created_at, updated_at
               FROM rsvps
               ${whereSql}
               ORDER BY created_at DESC, id DESC
               LIMIT ? OFFSET ?`,
            )
            .all(...params, limit, offset);

          return sendJson(res, 200, {
            items,
            total: totalRow.total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
          });
        }

        const resendMatch = pathname.match(/^\/api\/admin\/rsvps\/(\d+)\/resend-qr$/);
        if (method === "POST" && resendMatch) {
          const id = Number.parseInt(resendMatch[1], 10);
          const existing = db
            .prepare("SELECT id, guest_name, email, attendance, guests_label, checkin_token, status FROM rsvps WHERE id = ?")
            .get(id);
          if (!existing) {
            return sendJson(res, 404, { error: "Data RSVP tidak ditemukan." });
          }
          if (existing.attendance !== "Hadir") {
            return sendJson(res, 400, { error: "Tiket QR hanya tersedia untuk tamu yang mengonfirmasi Hadir." });
          }

          const body = await readJsonBody(req);
          const requestedEmail = String(body.email || "").trim().toLowerCase();
          let targetEmail = existing.email || "";
          if (requestedEmail) {
            if (!isValidEmail(requestedEmail)) {
              return sendJson(res, 400, { error: "Format alamat email tidak valid." });
            }
            targetEmail = requestedEmail;
            db.prepare("UPDATE rsvps SET email = ?, updated_at = ? WHERE id = ?").run(
              targetEmail,
              new Date().toISOString(),
              id,
            );
          }

          if (!targetEmail) {
            return sendJson(res, 400, { error: "Alamat email tamu belum tersedia." });
          }

          let token = existing.checkin_token;
          if (!token) {
            token = generateCheckinToken();
            db.prepare("UPDATE rsvps SET checkin_token = ?, updated_at = ? WHERE id = ?").run(
              token,
              new Date().toISOString(),
              id,
            );
          }

          const qrPngBytes = generateQrPngBytes(token);
          const emailRes = await sendTicketEmail({
            env,
            to: targetEmail,
            guestName: existing.guest_name,
            guestsLabel: existing.guests_label,
            token,
            qrPngBytes,
          });
          logAudit(db, admin.id, "RESEND_QR", id, targetEmail);
          return sendJson(res, 200, {
            ok: true,
            email: targetEmail,
            simulated: Boolean(emailRes?.simulated),
            message: `Tiket QR berhasil dikirim ulang ke ${targetEmail}.`,
          });
        }

        const rsvpIdMatch = pathname.match(/^\/api\/admin\/rsvps\/(\d+)$/);
        if (rsvpIdMatch) {
          const id = Number.parseInt(rsvpIdMatch[1], 10);
          const existing = db
            .prepare("SELECT id, status, guest_count, checked_in FROM rsvps WHERE id = ?")
            .get(id);
          if (!existing) {
            return sendJson(res, 404, { error: "Data RSVP tidak ditemukan." });
          }

          if (method === "PATCH") {
            const body = await readJsonBody(req);
            const nowIso = new Date().toISOString();

            if (body.status !== undefined) {
              const nextStatus = body.status;
              if (nextStatus !== "active" && nextStatus !== "archived") {
                return sendJson(res, 400, { error: "Status tidak valid." });
              }
              db.prepare("UPDATE rsvps SET status = ?, updated_at = ? WHERE id = ?").run(
                nextStatus,
                nowIso,
                id,
              );
              logAudit(
                db,
                admin.id,
                nextStatus === "archived" ? "ARCHIVE_RSVP" : "RESTORE_RSVP",
                id,
              );
              return sendJson(res, 200, { ok: true, id, status: nextStatus });
            }

            if (body.checked_in !== undefined) {
              const nextCheckedIn = Number(body.checked_in);
              if (nextCheckedIn !== 0 && nextCheckedIn !== 1) {
                return sendJson(res, 400, { error: "Nilai checked_in tidak valid." });
              }
              const parsedActual = parseOptionalActualGuests(body.actual_guests);
              if (!parsedActual.valid) {
                return sendJson(res, 400, { error: "Jumlah tamu aktual tidak valid (0-20)." });
              }

              if (nextCheckedIn === 1) {
                const actualGuests = parsedActual.value ?? existing.guest_count;
                db.prepare(
                  "UPDATE rsvps SET checked_in = 1, checked_in_at = ?, actual_guests = ?, updated_at = ? WHERE id = ?",
                ).run(nowIso, actualGuests, nowIso, id);
                logAudit(db, admin.id, "MANUAL_CHECKIN", id, `actual_guests=${actualGuests}`);
                return sendJson(res, 200, {
                  ok: true,
                  id,
                  checked_in: 1,
                  checked_in_at: nowIso,
                  actual_guests: actualGuests,
                });
              }

              db.prepare(
                "UPDATE rsvps SET checked_in = 0, checked_in_at = NULL, actual_guests = 0, updated_at = ? WHERE id = ?",
              ).run(nowIso, id);
              logAudit(db, admin.id, "MANUAL_CHECKIN", id, "undo");
              return sendJson(res, 200, {
                ok: true,
                id,
                checked_in: 0,
                checked_in_at: null,
                actual_guests: 0,
              });
            }

            return sendJson(res, 400, { error: "Field pembaruan tidak valid." });
          }

          if (method === "DELETE") {
            db.prepare("DELETE FROM rsvps WHERE id = ?").run(id);
            logAudit(db, admin.id, "DELETE_RSVP", id);
            return sendJson(res, 200, { ok: true, id });
          }
        }

        return sendJson(res, 404, { error: "Endpoint admin tidak ditemukan." });
      }

      // 5. Static serving: /admin -> built ArchitectUI dashboard
      if (pathname === "/admin" || pathname.startsWith("/admin/")) {
        const subPath = pathname === "/admin" || pathname === "/admin/" ? "index.html" : pathname.slice("/admin/".length);
        if (serveStaticFile(res, ADMIN_DIST, subPath)) return;
        if (serveStaticFile(res, ADMIN_DIST, "index.html")) return;
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Dashboard belum di-build. Jalankan: npm run build:admin");
        return;
      }

      // 6. Static serving: / -> Wedding Invitation & dedicated pages
      const cleanRouteMap = { "/": "index.html", "/gift": "gift.html", "/rsvp": "rsvp.html" };
      const staticPath = cleanRouteMap[pathname] || pathname;
      if (serveStaticFile(res, PROJECT_ROOT, staticPath)) return;

      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
    } catch (err) {
      if (err?.message === "INVALID_JSON") {
        return sendJson(res, 400, { error: "Format JSON tidak valid." });
      }
      if (err?.message === "PAYLOAD_TOO_LARGE") {
        return sendJson(res, 413, { error: "Ukuran payload terlalu besar." });
      }
      console.error("[wedding-server]", err);
      return sendJson(res, 500, { error: "Terjadi kesalahan pada server." });
    }
  };
}
