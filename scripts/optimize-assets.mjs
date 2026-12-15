import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const rawDir = path.join(rootDir, "assets-raw");
const outDir = path.join(rootDir, "assets");

function detectAiUpscaler() {
  for (const bin of ["realesrgan-ncnn-vulkan", "upscayl-bin"]) {
    try {
      execFileSync("which", [bin], { stdio: "ignore" });
      return bin;
    } catch {
      // Not installed
    }
  }
  return null;
}

const aiUpscaler = detectAiUpscaler();

async function toWebp(srcPath, destPath, { width, quality = 82, alphaQuality = 95, sharpen = true, nearest = false }) {
  let pipeline = sharp(srcPath);
  const meta = await pipeline.metadata();

  if (aiUpscaler && (meta.width || 0) < width) {
    const tmpUpscaled = `${destPath}.tmp.png`;
    try {
      execFileSync(aiUpscaler, ["-i", srcPath, "-o", tmpUpscaled, "-s", "2"], { stdio: "ignore" });
      pipeline = sharp(tmpUpscaled);
    } catch {
      pipeline = sharp(srcPath);
    }
    if (fs.existsSync(tmpUpscaled)) {
      fs.unlinkSync(tmpUpscaled);
    }
  }

  pipeline = pipeline.resize({
    width,
    withoutEnlargement: false,
    kernel: nearest ? sharp.kernel.nearest : sharp.kernel.lanczos3,
  });

  if (sharpen && !nearest) {
    pipeline = pipeline.sharpen({ sigma: 0.8, m1: 0.5, m2: 1.5 });
  }

  await pipeline
    .webp({
      quality,
      alphaQuality,
      effort: 6,
    })
    .toFile(destPath);
}

async function run() {
  if (!fs.existsSync(rawDir)) {
    throw new Error(`Folder ${rawDir} tidak ditemukan.`);
  }

  fs.mkdirSync(outDir, { recursive: true });

  // Clean old non-SVG/non-WebP files in assets/ so only optimized files remain
  for (const existing of fs.readdirSync(outDir)) {
    const ext = path.extname(existing).toLowerCase();
    if (ext !== ".svg") {
      fs.unlinkSync(path.join(outDir, existing));
    }
  }

  const rawFiles = fs.readdirSync(rawDir).sort();
  console.log(`[optimize-assets] Source: ${rawDir} (${rawFiles.length} files), AI upscaler: ${aiUpscaler || "none (sharp lanczos3 + sharpen)"}`);

  for (const file of rawFiles) {
    const srcPath = path.join(rawDir, file);
    if (!fs.statSync(srcPath).isFile()) continue;

    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file, ext);

    if (ext === ".svg") {
      fs.copyFileSync(srcPath, path.join(outDir, file));
      continue;
    }

    if (base === "hero") {
      await toWebp(srcPath, path.join(outDir, "hero-desktop.webp"), { width: 1600, quality: 82 });
      await toWebp(srcPath, path.join(outDir, "hero-mobile.webp"), { width: 900, quality: 80 });
      continue;
    }

    if (/^gallery-\d+$/.test(base)) {
      await toWebp(srcPath, path.join(outDir, `${base}-thumb.webp`), { width: 640, quality: 78 });
      await toWebp(srcPath, path.join(outDir, `${base}-hd.webp`), { width: 1600, quality: 82 });
      continue;
    }

    if (base === "parchment-band" || base === "parchment" || base === "lace-divider") {
      await toWebp(srcPath, path.join(outDir, `${base}.webp`), {
        width: 800,
        quality: 78,
        alphaQuality: 90,
        sharpen: false,
      });
      continue;
    }

    if (base === "qris-code") {
      await toWebp(srcPath, path.join(outDir, `${base}.webp`), {
        width: 600,
        quality: 90,
        alphaQuality: 95,
        nearest: true,
      });
      continue;
    }

    const isSmallUi = /^(bank-icon|bri-|qris-logo|wood-)/.test(base);
    await toWebp(srcPath, path.join(outDir, `${base}.webp`), {
      width: isSmallUi ? 600 : 800,
      quality: 85,
      alphaQuality: 95,
    });
  }

  let totalBytes = 0;
  for (const f of fs.readdirSync(outDir)) {
    const full = path.join(outDir, f);
    if (fs.statSync(full).isFile()) totalBytes += fs.statSync(full).size;
  }
  console.log(`[optimize-assets] Done! Total optimized assets/ size: ${(totalBytes / 1024).toFixed(1)} KB`);
}

run().catch((err) => {
  console.error("[optimize-assets] Error:", err);
  process.exit(1);
});
