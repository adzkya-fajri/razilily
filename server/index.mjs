import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initDatabase } from "./db/database.mjs";
import { createRequestHandler } from "./app.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  process.loadEnvFile?.(envPath);
}

const port = Number.parseInt(process.env.PORT || "4173", 10);
const host = process.env.HOST || "0.0.0.0";
const dbPath = process.env.DB_PATH || path.join(__dirname, "data", "wedding.db");

const db = initDatabase(dbPath);
const server = http.createServer(createRequestHandler({ db }));

server.listen(port, host, () => {
  console.log(`[wedding-server] Running at http://127.0.0.1:${port}/`);
  console.log(`[wedding-server] Admin dashboard at http://127.0.0.1:${port}/admin/`);
  console.log(`[wedding-server] SQLite DB: ${dbPath}`);
});
