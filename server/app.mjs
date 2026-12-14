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
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function logAudit(db, adminId, action, targetId = null, details = null) {
  db.prepare(
    "INSERT INTO audit_logs (admin_id, action, target_id, details) VALUES (?, ?, ?, ?)",
  ).run(adminId, action, targetId, details);
}

export function createRequestHandler({ db }) {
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
        const wish = String(body.wish || "").trim();
        const normalizedGuests = normalizeGuestInput(attendance, String(body.guests || "").trim());

        if (!guestName || guestName.length > 120) {
          return sendJson(res, 400, { error: "Nama wajib diisi (maksimal 120 karakter)." });
        }
        if (attendance !== "Hadir" && attendance !== "Tidak Hadir") {
          return sendJson(res, 400, { error: "Konfirmasi kehadiran tidak valid." });
        }
        if (!normalizedGuests) {
          return sendJson(res, 400, { error: "Jumlah tamu wajib dipilih." });
        }
        if (!wish || wish.length > 1000) {
          return sendJson(res, 400, { error: "Ucapan wajib diisi (maksimal 1000 karakter)." });
        }

        const result = db
          .prepare(
            `INSERT INTO rsvps (guest_name, attendance, guests_label, guest_count, wish, ip_hash, user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            guestName,
            attendance,
            normalizedGuests.guestsLabel,
            normalizedGuests.guestCount,
            wish,
            hashIp(ip),
            String(req.headers["user-agent"] || "").slice(0, 200),
          );

        return sendJson(res, 201, {
          ok: true,
          id: Number(result.lastInsertRowid),
          message: "Terima kasih! Konfirmasi RSVP Anda telah tersimpan.",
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
                 COUNT(CASE WHEN status = 'archived' THEN 1 END) AS archivedCount
               FROM rsvps`,
            )
            .get();

          const dailyCounts = db
            .prepare(
              `SELECT
                 substr(created_at, 1, 10) AS day,
                 COUNT(CASE WHEN attendance = 'Hadir' THEN 1 END) AS hadir,
                 COUNT(CASE WHEN attendance = 'Tidak Hadir' THEN 1 END) AS tidakHadir
               FROM rsvps
               WHERE status = 'active'
               GROUP BY substr(created_at, 1, 10)
               ORDER BY day ASC
               LIMIT 14`,
            )
            .all();

          return sendJson(res, 200, { ...summary, dailyCounts });
        }

        if (method === "GET" && pathname === "/api/admin/rsvps/export") {
          const rows = db
            .prepare(
              `SELECT guest_name, attendance, guests_label, guest_count, wish, status, created_at
               FROM rsvps
               ORDER BY created_at DESC`,
            )
            .all();

          const header = "guest_name,attendance,guests_label,guest_count,wish,status,created_at";
          const lines = rows.map((r) =>
            [r.guest_name, r.attendance, r.guests_label, r.guest_count, r.wish, r.status, r.created_at]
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
          if (search) {
            conditions.push("(guest_name LIKE ? OR wish LIKE ?)");
            params.push(`%${search}%`, `%${search}%`);
          }

          const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
          const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM rsvps ${whereSql}`).get(...params);
          const items = db
            .prepare(
              `SELECT id, guest_name, attendance, guests_label, guest_count, wish, status, created_at, updated_at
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

        const rsvpIdMatch = pathname.match(/^\/api\/admin\/rsvps\/(\d+)$/);
        if (rsvpIdMatch) {
          const id = Number.parseInt(rsvpIdMatch[1], 10);
          const existing = db.prepare("SELECT id, status FROM rsvps WHERE id = ?").get(id);
          if (!existing) {
            return sendJson(res, 404, { error: "Data RSVP tidak ditemukan." });
          }

          if (method === "PATCH") {
            const body = await readJsonBody(req);
            const nextStatus = body.status;
            if (nextStatus !== "active" && nextStatus !== "archived") {
              return sendJson(res, 400, { error: "Status tidak valid." });
            }
            const nowIso = new Date().toISOString();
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

      // 6. Static serving: / -> Wedding Invitation
      const staticPath = pathname === "/" ? "index.html" : pathname;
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
