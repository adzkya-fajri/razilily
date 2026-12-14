import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { hashPassword, verifyPassword } from "../auth.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, "schema.sql");

const RSVP_MIGRATION_COLUMNS = [
  { name: "email", ddl: "TEXT" },
  { name: "checkin_token", ddl: "TEXT" },
  { name: "checked_in", ddl: "INTEGER NOT NULL DEFAULT 0 CHECK (checked_in IN (0, 1))" },
  { name: "checked_in_at", ddl: "TEXT" },
  { name: "actual_guests", ddl: "INTEGER NOT NULL DEFAULT 0" },
];

function migrateExistingRsvpsTable(db) {
  const table = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rsvps'")
    .get();
  if (!table) return;

  const existingCols = new Set(
    db.prepare("PRAGMA table_info(rsvps)").all().map((col) => col.name),
  );
  for (const col of RSVP_MIGRATION_COLUMNS) {
    if (!existingCols.has(col.name)) {
      db.exec(`ALTER TABLE rsvps ADD COLUMN ${col.name} ${col.ddl}`);
    }
  }
}

/**
 * Initialize SQLite database, apply schema, and seed initial admin user if empty.
 */
export function initDatabase(dbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  migrateExistingRsvpsTable(db);
  const schema = fs.readFileSync(SCHEMA_PATH, "utf8");
  db.exec(schema);

  const countRow = db.prepare("SELECT COUNT(*) AS count FROM admin_users").get();
  if (countRow.count === 0) {
    const username = (process.env.ADMIN_USERNAME || "razi_lily").trim();
    const password = process.env.ADMIN_PASSWORD || "wedding2026";
    if (!process.env.ADMIN_PASSWORD) {
      console.warn(
        "[wedding-db] Using default dev admin credentials (razi_lily / wedding2026). Set ADMIN_USERNAME and ADMIN_PASSWORD in production.",
      );
    }
    db.prepare(
      "INSERT INTO admin_users (username, password_hash, display_name) VALUES (?, ?, ?)",
    ).run(username, hashPassword(password), "Razi & Lily");
  } else if (process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD) {
    const existing = db
      .prepare("SELECT id, username, password_hash FROM admin_users ORDER BY id ASC LIMIT 1")
      .get();
    if (existing) {
      const nextUsername = (process.env.ADMIN_USERNAME || existing.username).trim();
      const nextPassword = process.env.ADMIN_PASSWORD;
      const usernameChanged = nextUsername !== existing.username;
      const passwordChanged = Boolean(nextPassword) && !verifyPassword(nextPassword, existing.password_hash);

      if (usernameChanged || passwordChanged) {
        db.prepare("UPDATE admin_users SET username = ?, password_hash = ? WHERE id = ?").run(
          nextUsername,
          passwordChanged ? hashPassword(nextPassword) : existing.password_hash,
          existing.id,
        );
      }
    }
  }

  return db;
}

export function normalizeGuestInput(attendance, guests) {
  if (attendance === "Tidak Hadir") {
    return { guestsLabel: "0", guestCount: 0 };
  }
  const map = { "1": 1, "2": 2, "3": 3, "4+": 4 };
  if (!(guests in map)) {
    return null;
  }
  return { guestsLabel: guests, guestCount: map[guests] };
}
