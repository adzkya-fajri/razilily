import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "dist-cf");
const adminDist = path.join(rootDir, "architectui-html-theme-free", "architectui-html-free");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const file of ["index.html", "gift.html", "rsvp.html", "styles.css", "app.js"]) {
  fs.copyFileSync(path.join(rootDir, file), path.join(outDir, file));
}

fs.cpSync(path.join(rootDir, "assets"), path.join(outDir, "assets"), { recursive: true });

if (!fs.existsSync(adminDist)) {
  throw new Error("Admin dashboard belum di-build. Jalankan: npm run build:admin");
}
fs.cpSync(adminDist, path.join(outDir, "admin"), { recursive: true });

console.log(`[build-cf-assets] Built static assets to ${outDir}`);
