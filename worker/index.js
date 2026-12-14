import {
  buildSessionCookie,
  clearSessionCookie,
  createSession,
  deleteSession,
  ensureAdminUser,
  getSessionUser,
  hashText,
  verifyPassword,
} from "./auth.js";

function json(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function normalizeGuestInput(attendance, guests) {
  if (attendance === "Tidak Hadir") {
    return { guestsLabel: "0", guestCount: 0 };
  }
  const map = { "1": 1, "2": 2, "3": 3, "4+": 4 };
  if (!(guests in map)) {
    return null;
  }
  return { guestsLabel: guests, guestCount: map[guests] };
}

function csvEscape(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function readJsonBody(request, maxBytes = 64 * 1024) {
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new Error("PAYLOAD_TOO_LARGE");
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("INVALID_JSON");
  }
}

async function logAudit(db, adminId, action, targetId = null, details = null) {
  await db
    .prepare("INSERT INTO audit_logs (admin_id, action, target_id, details) VALUES (?, ?, ?, ?)")
    .bind(adminId, action, targetId, details)
    .run();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();
    const isHttps = url.protocol === "https:";
    const db = env.DB;

    try {
      if (method === "GET" && pathname === "/api/health") {
        await db.prepare("SELECT 1").first();
        return json({ ok: true, db: "connected" });
      }

      if (method === "POST" && pathname === "/api/rsvp") {
        const body = await readJsonBody(request);
        const guestName = String(body.name || "").trim();
        const attendance = String(body.attendance || "").trim();
        const wish = String(body.wish || "").trim();
        const normalizedGuests = normalizeGuestInput(attendance, String(body.guests || "").trim());

        if (!guestName || guestName.length > 120) {
          return json({ error: "Nama wajib diisi (maksimal 120 karakter)." }, 400);
        }
        if (attendance !== "Hadir" && attendance !== "Tidak Hadir") {
          return json({ error: "Konfirmasi kehadiran tidak valid." }, 400);
        }
        if (!normalizedGuests) {
          return json({ error: "Jumlah tamu wajib dipilih." }, 400);
        }
        if (!wish || wish.length > 1000) {
          return json({ error: "Ucapan wajib diisi (maksimal 1000 karakter)." }, 400);
        }

        const ip = request.headers.get("cf-connecting-ip") || "unknown";
        const ipHash = (await hashText(`wedding-ip:${ip}`)).slice(0, 16);
        const ua = String(request.headers.get("user-agent") || "").slice(0, 200);

        const result = await db
          .prepare(
            `INSERT INTO rsvps (guest_name, attendance, guests_label, guest_count, wish, ip_hash, user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            guestName,
            attendance,
            normalizedGuests.guestsLabel,
            normalizedGuests.guestCount,
            wish,
            ipHash,
            ua,
          )
          .run();

        return json(
          {
            ok: true,
            id: result.meta?.last_row_id ?? null,
            message: "Terima kasih! Konfirmasi RSVP Anda telah tersimpan.",
          },
          201,
        );
      }

      if (method === "POST" && pathname === "/api/admin/login") {
        await ensureAdminUser(db, env);
        const body = await readJsonBody(request);
        const username = String(body.username || "").trim();
        const password = String(body.password || "");

        const user = await db
          .prepare("SELECT id, username, password_hash, display_name FROM admin_users WHERE username = ?")
          .bind(username)
          .first();

        if (!user || !(await verifyPassword(password, user.password_hash))) {
          return json({ error: "Username atau password salah." }, 401);
        }

        const { token } = await createSession(db, user.id);
        await logAudit(db, user.id, "LOGIN");
        return json(
          { ok: true, user: { id: user.id, username: user.username, displayName: user.display_name } },
          200,
          { "Set-Cookie": buildSessionCookie(token, isHttps) },
        );
      }

      if (method === "POST" && pathname === "/api/admin/logout") {
        await deleteSession(db, request);
        return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(isHttps) });
      }

      if (pathname.startsWith("/api/admin/")) {
        const admin = await getSessionUser(db, request);
        if (!admin) {
          return json({ error: "Unauthorized. Silakan login terlebih dahulu." }, 401);
        }

        if (method === "GET" && pathname === "/api/admin/me") {
          return json({ authenticated: true, user: admin });
        }

        if (method === "GET" && pathname === "/api/admin/stats") {
          const summary = await db
            .prepare(
              `SELECT
                 COUNT(CASE WHEN status = 'active' THEN 1 END) AS totalResponses,
                 COUNT(CASE WHEN status = 'active' AND attendance = 'Hadir' THEN 1 END) AS attendingResponses,
                 COUNT(CASE WHEN status = 'active' AND attendance = 'Tidak Hadir' THEN 1 END) AS notAttendingResponses,
                 COALESCE(SUM(CASE WHEN status = 'active' AND attendance = 'Hadir' THEN guest_count ELSE 0 END), 0) AS totalGuestsCount,
                 COUNT(CASE WHEN status = 'archived' THEN 1 END) AS archivedCount
               FROM rsvps`,
            )
            .first();

          const dailyResult = await db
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

          return json({ ...summary, dailyCounts: dailyResult.results || [] });
        }

        if (method === "GET" && pathname === "/api/admin/rsvps/export") {
          const rowsResult = await db
            .prepare(
              `SELECT guest_name, attendance, guests_label, guest_count, wish, status, created_at
               FROM rsvps
               ORDER BY created_at DESC`,
            )
            .all();
          const rows = rowsResult.results || [];
          const header = "guest_name,attendance,guests_label,guest_count,wish,status,created_at";
          const lines = rows.map((r) =>
            [r.guest_name, r.attendance, r.guests_label, r.guest_count, r.wish, r.status, r.created_at]
              .map(csvEscape)
              .join(","),
          );
          await logAudit(db, admin.id, "EXPORT_CSV", null, `rows=${rows.length}`);

          return new Response([header, ...lines].join("\n"), {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="rsvp-razi-lily.csv"',
            },
          });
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
          const totalRow = await db
            .prepare(`SELECT COUNT(*) AS total FROM rsvps ${whereSql}`)
            .bind(...params)
            .first();
          const itemsResult = await db
            .prepare(
              `SELECT id, guest_name, attendance, guests_label, guest_count, wish, status, created_at, updated_at
               FROM rsvps
               ${whereSql}
               ORDER BY created_at DESC, id DESC
               LIMIT ? OFFSET ?`,
            )
            .bind(...params, limit, offset)
            .all();

          return json({
            items: itemsResult.results || [],
            total: totalRow.total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
          });
        }

        const rsvpIdMatch = pathname.match(/^\/api\/admin\/rsvps\/(\d+)$/);
        if (rsvpIdMatch) {
          const id = Number.parseInt(rsvpIdMatch[1], 10);
          const existing = await db.prepare("SELECT id, status FROM rsvps WHERE id = ?").bind(id).first();
          if (!existing) {
            return json({ error: "Data RSVP tidak ditemukan." }, 404);
          }

          if (method === "PATCH") {
            const body = await readJsonBody(request);
            const nextStatus = body.status;
            if (nextStatus !== "active" && nextStatus !== "archived") {
              return json({ error: "Status tidak valid." }, 400);
            }
            const nowIso = new Date().toISOString();
            await db
              .prepare("UPDATE rsvps SET status = ?, updated_at = ? WHERE id = ?")
              .bind(nextStatus, nowIso, id)
              .run();
            await logAudit(
              db,
              admin.id,
              nextStatus === "archived" ? "ARCHIVE_RSVP" : "RESTORE_RSVP",
              id,
            );
            return json({ ok: true, id, status: nextStatus });
          }

          if (method === "DELETE") {
            await db.prepare("DELETE FROM rsvps WHERE id = ?").bind(id).run();
            await logAudit(db, admin.id, "DELETE_RSVP", id);
            return json({ ok: true, id });
          }
        }

        return json({ error: "Endpoint admin tidak ditemukan." }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      if (err?.message === "INVALID_JSON") {
        return json({ error: "Format JSON tidak valid." }, 400);
      }
      if (err?.message === "PAYLOAD_TOO_LARGE") {
        return json({ error: "Ukuran payload terlalu besar." }, 413);
      }
      console.error("[wedding-worker]", err);
      return json({ error: "Terjadi kesalahan pada server." }, 500);
    }
  },
};
