import qrcode from "qrcode-generator";

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function writeUint32BE(buf, offset, value) {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

function makePngChunk(type, data) {
  const chunk = new Uint8Array(4 + 4 + data.length + 4);
  writeUint32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeUint32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function zlibStore(rawBytes) {
  const MAX_BLOCK = 65535;
  const numBlocks = Math.max(1, Math.ceil(rawBytes.length / MAX_BLOCK));
  const out = new Uint8Array(2 + rawBytes.length + numBlocks * 5 + 4);
  let pos = 0;

  // Zlib header (CMF=0x78, FLG=0x01)
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  for (let i = 0; i < numBlocks; i += 1) {
    const start = i * MAX_BLOCK;
    const end = Math.min(start + MAX_BLOCK, rawBytes.length);
    const len = end - start;
    const isFinal = i === numBlocks - 1 ? 1 : 0;

    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(rawBytes.subarray(start, end), pos);
    pos += len;
  }

  writeUint32BE(out, pos, adler32(rawBytes));
  return out;
}

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseFromAddress(rawFrom, defaultName = "Riza & Lily") {
  const value = String(rawFrom || "").trim();
  const match = value.match(/^(.+?)\s*<([^<>]+)>$/);
  if (match) {
    return {
      Name: match[1].replace(/^["']|["']$/g, "").trim() || defaultName,
      Email: match[2].trim(),
    };
  }
  return {
    Name: defaultName,
    Email: value,
  };
}

const TOKEN_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * Generate a short, cryptographically random opaque check-in token (`RL-XXXXXX`).
 */
export function generateCheckinToken() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < bytes.length; i += 1) {
    code += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return `RL-${code}`;
}

/**
 * Generate a valid PNG (8-bit grayscale) Uint8Array for a check-in token using pure JS.
 */
export function generateQrPngBytes(token, scale = 8, marginModules = 4) {
  const qr = qrcode(0, "M");
  qr.addData(String(token));
  qr.make();

  const moduleCount = qr.getModuleCount();
  const size = (moduleCount + marginModules * 2) * scale;
  const stride = 1 + size; // 1 filter byte per scanline
  const raw = new Uint8Array(stride * size);
  raw.fill(255);

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // PNG filter type 0 (None)
    const modY = Math.floor(y / scale) - marginModules;
    if (modY < 0 || modY >= moduleCount) continue;

    for (let x = 0; x < size; x += 1) {
      const modX = Math.floor(x / scale) - marginModules;
      if (modX >= 0 && modX < moduleCount && qr.isDark(modY, modX)) {
        raw[rowOffset + 1 + x] = 0;
      }
    }
  }

  const ihdr = new Uint8Array(13);
  writeUint32BE(ihdr, 0, size);
  writeUint32BE(ihdr, 4, size);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk("IHDR", ihdr);
  const idatChunk = makePngChunk("IDAT", zlibStore(raw));
  const iendChunk = makePngChunk("IEND", new Uint8Array(0));

  const png = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let offset = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/**
 * Send QR check-in ticket email via HTTP Email API (Mailjet v3.1 default, or Resend/Brevo).
 * Falls back to console simulation when EMAIL_API_KEY is not configured.
 */
export async function sendTicketEmail({ env = {}, to, guestName, guestsLabel, token, qrPngBytes }) {
  const apiKey = String(env.EMAIL_API_KEY || "").trim();
  const provider = String(env.EMAIL_PROVIDER || "mailjet").trim().toLowerCase();
  const fromRaw = String(env.EMAIL_FROM || "Riza & Lily <noreply@razilily.wedding>").trim();

  if (!apiKey) {
    console.info(
      `[email-dev] Simulated QR ticket email (${provider}) to=${to} guest="${guestName}" token=${token} pngBytes=${qrPngBytes.length}`,
    );
    return { ok: true, simulated: true };
  }

  const safeName = escapeHtml(guestName);
  const safeGuests = escapeHtml(guestsLabel);
  const safeToken = escapeHtml(token);
  const subject = "E-Ticket & QR Check-in — The Wedding of Riza & Lily";
  const html = `
    <div style="font-family: Georgia, serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f3f1ed; color: #362214; border: 1px solid #d9d0c3; border-radius: 12px;">
      <h2 style="margin: 0 0 8px; color: #6b3e22;">The Wedding of Riza &amp; Lily</h2>
      <p style="margin: 0 0 16px; font-size: 14px; color: #6c5746;">10 Desember 2026 · Yogyakarta</p>
      <p>Halo <strong>${safeName}</strong>,</p>
      <p>Terima kasih atas konfirmasi kehadiran Anda (<strong>${safeGuests} Orang</strong>). Tunjukkan QR Code di bawah ini kepada panitia saat registrasi di lokasi acara:</p>
      <div style="text-align: center; margin: 24px 0; padding: 16px; background: #ffffff; border-radius: 10px;">
        <img src="cid:ticket-qr" alt="QR Code Check-in" width="220" height="220" style="display: inline-block;" />
        <p style="margin: 12px 0 0; font-family: monospace; font-size: 16px; color: #6b3e22;">Kode Tiket: <strong>${safeToken}</strong></p>
      </div>
      <p style="font-size: 13px; color: #6c5746;">Jika gambar QR tidak tampil, panitia dapat memasukkan kode tiket <strong>${safeToken}</strong> secara manual.</p>
    </div>
  `.trim();
  const text = [
    `E-Ticket & QR Check-in — The Wedding of Riza & Lily (10.12.2026)`,
    `Halo ${guestName},`,
    `Terima kasih atas konfirmasi kehadiran Anda (${guestsLabel} Orang).`,
    `Kode Tiket Check-in Anda: ${token}`,
    `Tunjukkan QR Code terlampir atau kode tiket di atas kepada panitia saat hadir.`,
  ].join("\n\n");

  const base64Png = toBase64(qrPngBytes);
  const parsedFrom = parseFromAddress(fromRaw);

  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromRaw,
        to: [to],
        subject,
        html,
        text,
        attachments: [
          {
            filename: "ticket-qr.png",
            content: base64Png,
            content_id: "ticket-qr",
          },
        ],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Resend API error (${res.status}): ${errBody}`);
    }
    return { ok: true, provider: "resend" };
  }

  if (provider === "brevo") {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { email: parsedFrom.Email, name: parsedFrom.Name },
        to: [{ email: to, name: guestName }],
        subject,
        htmlContent: html,
        textContent: text,
        attachment: [{ name: "ticket-qr.png", content: base64Png }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Brevo API error (${res.status}): ${errBody}`);
    }
    return { ok: true, provider: "brevo" };
  }

  // Default: Sinch Mailjet Send API v3.1
  const res = await fetch("https://api.mailjet.com/v3.1/send", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(apiKey)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      Messages: [
        {
          From: {
            Email: parsedFrom.Email,
            Name: parsedFrom.Name,
          },
          To: [
            {
              Email: to,
              Name: guestName,
            },
          ],
          Subject: subject,
          TextPart: text,
          HTMLPart: html,
          InlinedAttachments: [
            {
              ContentType: "image/png",
              Filename: "ticket-qr.png",
              ContentID: "ticket-qr",
              Base64Content: base64Png,
            },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`Mailjet API error (${res.status}): ${errBody}`);
  }
  return { ok: true, provider: "mailjet" };
}
