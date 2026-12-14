const SESSION_COOKIE_NAME = "wedding_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const PBKDF2_ITERATIONS = 100_000;

const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2(password, saltBytes) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePbkdf2(password, salt);
  return `pbkdf2:${toHex(salt)}:${toHex(derived)}`;
}

export async function verifyPassword(password, storedHash) {
  const parts = String(storedHash).split(":");
  if (parts.length !== 3 || parts[0] !== "pbkdf2") return false;
  const salt = fromHex(parts[1]);
  const expected = fromHex(parts[2]);
  const derived = await derivePbkdf2(password, salt);
  return timingSafeEqual(derived, expected);
}

export async function hashText(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return toHex(new Uint8Array(digest));
}

export async function ensureAdminUser(db, env) {
  const username = String(env.ADMIN_USERNAME || "razi_lily").trim();
  const password = String(env.ADMIN_PASSWORD || "wedding2026");

  const existing = await db
    .prepare("SELECT id, username, password_hash FROM admin_users ORDER BY id ASC LIMIT 1")
    .first();

  if (!existing) {
    const hash = await hashPassword(password);
    await db
      .prepare("INSERT INTO admin_users (username, password_hash, display_name) VALUES (?, ?, ?)")
      .bind(username, hash, "Razi & Lily")
      .run();
    return;
  }

  const usernameChanged = username !== existing.username;
  const passwordChanged = !(await verifyPassword(password, existing.password_hash));

  if (usernameChanged || passwordChanged) {
    const nextHash = passwordChanged ? await hashPassword(password) : existing.password_hash;
    await db
      .prepare("UPDATE admin_users SET username = ?, password_hash = ? WHERE id = ?")
      .bind(username, nextHash, existing.id)
      .run();
  }
}

export async function createSession(db, adminId) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await hashText(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  await db
    .prepare("INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)")
    .bind(tokenHash, adminId, expiresAt)
    .run();

  return { token, expiresAt };
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export async function getSessionUser(db, request) {
  const cookies = parseCookies(request.headers.get("cookie"));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = await hashText(rawToken);
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.display_name, s.expires_at
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .bind(tokenHash, nowIso)
    .first();

  if (!row) return null;
  return { id: row.id, username: row.username, displayName: row.display_name };
}

export async function deleteSession(db, request) {
  const cookies = parseCookies(request.headers.get("cookie"));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return;
  const tokenHash = await hashText(rawToken);
  await db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(tokenHash).run();
}

export function buildSessionCookie(token, isHttps = true) {
  const secure = isHttps ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 7}${secure}`;
}

export function clearSessionCookie(isHttps = true) {
  const secure = isHttps ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}
