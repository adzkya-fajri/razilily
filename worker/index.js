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
import {
  generateCheckinToken,
  generateQrPngBytes,
  sendTicketEmail,
} from "../shared/qr-email.js";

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

async function logAudit(db, adminId, action, targetId = null, details = null) {
  await db
    .prepare("INSERT INTO audit_logs (admin_id, action, target_id, details) VALUES (?, ?, ?, ?)")
    .bind(adminId, action, targetId, details)
    .run();
}

export default {
  async fetch(request, env, ctx) {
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
        const rawEmail = String(body.email || "").trim().toLowerCase();
        const wish = String(body.wish || "").trim();
        const normalizedGuests = normalizeGuestInput(attendance, String(body.guests || "").trim());

        if (!guestName || guestName.length > 120) {
          return json({ error: "Nama wajib diisi (maksimal 120 karakter)." }, 400);
        }
        if (attendance !== "Hadir" && attendance !== "Tidak Hadir") {
          return json({ error: "Konfirmasi kehadiran tidak valid." }, 400);
        }
        if (attendance === "Hadir" && !isValidEmail(rawEmail)) {
          return json({ error: "Email valid wajib diisi untuk menerima tiket QR." }, 400);
        }
        if (!normalizedGuests) {
          return json({ error: "Jumlah tamu wajib dipilih." }, 400);
        }
        if (!wish || wish.length > 1000) {
          return json({ error: "Ucapan wajib diisi (maksimal 1000 karakter)." }, 400);
        }

        const emailToStore = attendance === "Hadir" ? rawEmail : null;
        const checkinToken = attendance === "Hadir" ? generateCheckinToken() : null;
        const ip = request.headers.get("cf-connecting-ip") || "unknown";
        const ipHash = (await hashText(`wedding-ip:${ip}`)).slice(0, 16);
        const ua = String(request.headers.get("user-agent") || "").slice(0, 200);

        const result = await db
          .prepare(
            `INSERT INTO rsvps (guest_name, email, attendance, guests_label, guest_count, wish, checkin_token, ip_hash, user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            guestName,
            emailToStore,
            attendance,
            normalizedGuests.guestsLabel,
            normalizedGuests.guestCount,
            wish,
            checkinToken,
            ipHash,
            ua,
          )
          .run();

        if (attendance === "Hadir" && emailToStore && checkinToken) {
          const emailTask = (async () => {
            try {
              const qrPngBytes = generateQrPngBytes(checkinToken);
              await sendTicketEmail({
                env,
                to: emailToStore,
                guestName,
                guestsLabel: normalizedGuests.guestsLabel,
                token: checkinToken,
                qrPngBytes,
              });
            } catch (err) {
              console.error("[wedding-email] Failed to send QR ticket:", err);
            }
          })();
          if (ctx?.waitUntil) {
            ctx.waitUntil(emailTask);
          }
        }

        return json(
          {
            ok: true,
            id: result.meta?.last_row_id ?? null,
            message:
              attendance === "Hadir"
                ? "Terima kasih! Konfirmasi RSVP tersimpan & tiket QR Check-in telah dikirim ke email Anda."
                : "Terima kasih! Konfirmasi RSVP Anda telah tersimpan.",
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
                 COUNT(CASE WHEN status = 'active' AND checked_in = 1 THEN 1 END) AS totalCheckedIn,
                 COALESCE(SUM(CASE WHEN status = 'active' AND checked_in = 1 THEN actual_guests ELSE 0 END), 0) AS totalCheckedInGuests,
                 COUNT(CASE WHEN status = 'archived' THEN 1 END) AS archivedCount
               FROM rsvps`,
            )
            .first();

          const dailyResult = await db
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

          return json({ ...summary, dailyCounts: dailyResult.results || [] });
        }

        if (method === "POST" && pathname === "/api/admin/checkin") {
          const body = await readJsonBody(request);
          const token = String(body.token || "").trim();
          const parsedActual = parseOptionalActualGuests(body.actual_guests);

          if (!token) {
            return json({ error: "Kode tiket QR wajib diisi." }, 400);
          }
          if (!parsedActual.valid) {
            return json({ error: "Jumlah tamu aktual tidak valid (0-20)." }, 400);
          }

          const nowIso = new Date().toISOString();
          const result = await db
            .prepare(
              `UPDATE rsvps
               SET checked_in = 1, checked_in_at = ?, actual_guests = COALESCE(?, guest_count), updated_at = ?
               WHERE checkin_token = ? AND status = 'active' AND checked_in = 0`,
            )
            .bind(nowIso, parsedActual.value, nowIso, token)
            .run();

          if ((result.meta?.changes ?? 0) === 1) {
            const guest = await db
              .prepare(
                `SELECT id, guest_name, guests_label, guest_count, actual_guests, checked_in_at
                 FROM rsvps
                 WHERE checkin_token = ?`,
              )
              .bind(token)
              .first();
            await logAudit(db, admin.id, "CHECKIN_RSVP", guest.id, `actual_guests=${guest.actual_guests}`);
            return json({ ok: true, status: "checked_in", guest });
          }

          const existing = await db
            .prepare(
              `SELECT id, guest_name, status, checked_in, checked_in_at
               FROM rsvps
               WHERE checkin_token = ?`,
            )
            .bind(token)
            .first();

          if (!existing || existing.status !== "active") {
            return json({ error: "QR Code tidak valid atau tamu tidak terdaftar." }, 404);
          }
          if (existing.checked_in === 1) {
            return json(
              {
                error: "QR Code sudah pernah digunakan untuk check-in.",
                guest_name: existing.guest_name,
                checked_in_at: existing.checked_in_at,
              },
              409,
            );
          }
          return json({ error: "QR Code tidak valid." }, 404);
        }

        if (method === "GET" && pathname === "/api/admin/rsvps/export") {
          const rowsResult = await db
            .prepare(
              `SELECT guest_name, email, attendance, guests_label, guest_count, wish, status, checked_in, checked_in_at, created_at
               FROM rsvps
               ORDER BY created_at DESC`,
            )
            .all();
          const rows = rowsResult.results || [];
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
          const totalRow = await db
            .prepare(`SELECT COUNT(*) AS total FROM rsvps ${whereSql}`)
            .bind(...params)
            .first();
          const itemsResult = await db
            .prepare(
              `SELECT id, guest_name, email, attendance, guests_label, guest_count, wish, status, checked_in, checked_in_at, actual_guests, created_at, updated_at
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

        const resendMatch = pathname.match(/^\/api\/admin\/rsvps\/(\d+)\/resend-qr$/);
        if (method === "POST" && resendMatch) {
          const id = Number.parseInt(resendMatch[1], 10);
          const existing = await db
            .prepare("SELECT id, guest_name, email, attendance, guests_label, checkin_token, status FROM rsvps WHERE id = ?")
            .bind(id)
            .first();
          if (!existing) {
            return json({ error: "Data RSVP tidak ditemukan." }, 404);
          }
          if (existing.attendance !== "Hadir") {
            return json({ error: "Tiket QR hanya tersedia untuk tamu yang mengonfirmasi Hadir." }, 400);
          }

          const body = await readJsonBody(request);
          const requestedEmail = String(body.email || "").trim().toLowerCase();
          let targetEmail = existing.email || "";
          if (requestedEmail) {
            if (!isValidEmail(requestedEmail)) {
              return json({ error: "Format alamat email tidak valid." }, 400);
            }
            targetEmail = requestedEmail;
            await db
              .prepare("UPDATE rsvps SET email = ?, updated_at = ? WHERE id = ?")
              .bind(targetEmail, new Date().toISOString(), id)
              .run();
          }

          if (!targetEmail) {
            return json({ error: "Alamat email tamu belum tersedia." }, 400);
          }

          let token = existing.checkin_token;
          if (!token) {
            token = generateCheckinToken();
            await db
              .prepare("UPDATE rsvps SET checkin_token = ?, updated_at = ? WHERE id = ?")
              .bind(token, new Date().toISOString(), id)
              .run();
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
          await logAudit(db, admin.id, "RESEND_QR", id, targetEmail);
          return json({
            ok: true,
            email: targetEmail,
            simulated: Boolean(emailRes?.simulated),
            message: `Tiket QR berhasil dikirim ulang ke ${targetEmail}.`,
          });
        }

        const rsvpIdMatch = pathname.match(/^\/api\/admin\/rsvps\/(\d+)$/);
        if (rsvpIdMatch) {
          const id = Number.parseInt(rsvpIdMatch[1], 10);
          const existing = await db
            .prepare("SELECT id, status, guest_count, checked_in FROM rsvps WHERE id = ?")
            .bind(id)
            .first();
          if (!existing) {
            return json({ error: "Data RSVP tidak ditemukan." }, 404);
          }

          if (method === "PATCH") {
            const body = await readJsonBody(request);
            const nowIso = new Date().toISOString();

            if (body.status !== undefined) {
              const nextStatus = body.status;
              if (nextStatus !== "active" && nextStatus !== "archived") {
                return json({ error: "Status tidak valid." }, 400);
              }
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

            if (body.checked_in !== undefined) {
              const nextCheckedIn = Number(body.checked_in);
              if (nextCheckedIn !== 0 && nextCheckedIn !== 1) {
                return json({ error: "Nilai checked_in tidak valid." }, 400);
              }
              const parsedActual = parseOptionalActualGuests(body.actual_guests);
              if (!parsedActual.valid) {
                return json({ error: "Jumlah tamu aktual tidak valid (0-20)." }, 400);
              }

              if (nextCheckedIn === 1) {
                const actualGuests = parsedActual.value ?? existing.guest_count;
                await db
                  .prepare(
                    "UPDATE rsvps SET checked_in = 1, checked_in_at = ?, actual_guests = ?, updated_at = ? WHERE id = ?",
                  )
                  .bind(nowIso, actualGuests, nowIso, id)
                  .run();
                await logAudit(db, admin.id, "MANUAL_CHECKIN", id, `actual_guests=${actualGuests}`);
                return json({
                  ok: true,
                  id,
                  checked_in: 1,
                  checked_in_at: nowIso,
                  actual_guests: actualGuests,
                });
              }

              await db
                .prepare(
                  "UPDATE rsvps SET checked_in = 0, checked_in_at = NULL, actual_guests = 0, updated_at = ? WHERE id = ?",
                )
                .bind(nowIso, id)
                .run();
              await logAudit(db, admin.id, "MANUAL_CHECKIN", id, "undo");
              return json({
                ok: true,
                id,
                checked_in: 0,
                checked_in_at: null,
                actual_guests: 0,
              });
            }

            return json({ error: "Field pembaruan tidak valid." }, 400);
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
