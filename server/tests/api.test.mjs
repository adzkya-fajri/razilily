import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { initDatabase } from "../db/database.mjs";
import { createRequestHandler } from "../app.mjs";

describe("Wedding RSVP API, QR Check-in & Admin Auth", () => {
  let db;
  let server;
  let baseUrl;
  let adminCookie = "";
  let attendingId = 0;

  before(async () => {
    process.env.ADMIN_USERNAME = "razi_test";
    process.env.ADMIN_PASSWORD = "secret_password_123";
    db = initDatabase(":memory:");
    const handler = createRequestHandler({
      db,
      env: { ...process.env, EMAIL_API_KEY: "" },
    });
    server = http.createServer(handler);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });

  it("GET /api/health returns ok and dedicated Gift/RSVP pages return 200", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.db, "connected");

    for (const p of ["/", "/gift", "/gift.html", "/rsvp", "/rsvp.html"]) {
      const pageRes = await fetch(`${baseUrl}${p}`);
      assert.equal(pageRes.status, 200, `Expected 200 for ${p}`);
    }
  });

  it("POST /api/rsvp validates missing fields and email for Hadir with 400", async () => {
    const missingName = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "",
        email: "ami@example.com",
        attendance: "Hadir",
        guests: "2",
        wish: "Selamat",
      }),
    });
    assert.equal(missingName.status, 400);

    const missingEmail = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ami",
        email: "",
        attendance: "Hadir",
        guests: "2",
        wish: "Selamat",
      }),
    });
    assert.equal(missingEmail.status, 400);
  });

  it("POST /api/rsvp generates checkin_token for Hadir and null for Tidak Hadir", async () => {
    const res1 = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ami Gustal",
        email: "Ami.Gustal@Example.com",
        attendance: "Hadir",
        guests: "3",
        wish: "Selamat menempuh hidup baru!",
      }),
    });
    assert.equal(res1.status, 201);
    const d1 = await res1.json();
    assert.equal(d1.ok, true);
    assert.ok(d1.id > 0);
    attendingId = d1.id;

    const row1 = db.prepare("SELECT email, checkin_token FROM rsvps WHERE id = ?").get(d1.id);
    assert.equal(row1.email, "ami.gustal@example.com");
    assert.match(row1.checkin_token, /^RL-[2-9A-HJ-NP-Z]{6}$/);

    const res2 = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Budi Santoso",
        attendance: "Tidak Hadir",
        guests: "4+",
        wish: "Doa terbaik dari jauh",
      }),
    });
    assert.equal(res2.status, 201);
    const d2 = await res2.json();
    const row2 = db.prepare("SELECT email, checkin_token FROM rsvps WHERE id = ?").get(d2.id);
    assert.equal(row2.email, null);
    assert.equal(row2.checkin_token, null);
  });

  it("Admin endpoints including POST /api/admin/checkin reject unauthenticated requests with 401", async () => {
    const r1 = await fetch(`${baseUrl}/api/admin/rsvps`);
    assert.equal(r1.status, 401);
    const r2 = await fetch(`${baseUrl}/api/admin/stats`);
    assert.equal(r2.status, 401);
    const r3 = await fetch(`${baseUrl}/api/admin/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "rsvp_00000000000000000000" }),
    });
    assert.equal(r3.status, 401);
  });

  it("POST /api/admin/login rejects wrong password and accepts valid credentials", async () => {
    const bad = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "razi_test", password: "wrong" }),
    });
    assert.equal(bad.status, 401);

    const ok = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "razi_test", password: "secret_password_123" }),
    });
    assert.equal(ok.status, 200);
    const setCookie = ok.headers.get("set-cookie");
    assert.ok(setCookie && setCookie.includes("wedding_admin_session="));
    adminCookie = setCookie.split(";")[0];
  });

  it("QR check-in supports 200 success, 409 duplicate scan, 404 invalid token, and manual check-in", async () => {
    const { checkin_token: token } = db
      .prepare("SELECT checkin_token FROM rsvps WHERE id = ?")
      .get(attendingId);

    const invalidRes = await fetch(`${baseUrl}/api/admin/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ token: "rsvp_invalid000000000000" }),
    });
    assert.equal(invalidRes.status, 404);

    const okRes = await fetch(`${baseUrl}/api/admin/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ token }),
    });
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.status, "checked_in");
    assert.equal(okData.guest.guest_name, "Ami Gustal");
    assert.equal(okData.guest.actual_guests, 3);

    const dupRes = await fetch(`${baseUrl}/api/admin/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ token }),
    });
    assert.equal(dupRes.status, 409);
    const dupData = await dupRes.json();
    assert.equal(dupData.guest_name, "Ami Gustal");

    const statsRes = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.totalCheckedIn, 1);
    assert.equal(stats.totalCheckedInGuests, 3);

    // Undo and re-apply manual check-in via PATCH
    const undoRes = await fetch(`${baseUrl}/api/admin/rsvps/${attendingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ checked_in: 0 }),
    });
    assert.equal(undoRes.status, 200);
    const undoData = await undoRes.json();
    assert.equal(undoData.checked_in, 0);

    const manualRes = await fetch(`${baseUrl}/api/admin/rsvps/${attendingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ checked_in: 1, actual_guests: 2 }),
    });
    assert.equal(manualRes.status, 200);
    const manualData = await manualRes.json();
    assert.equal(manualData.checked_in, 1);
    assert.equal(manualData.actual_guests, 2);

    const resendRes = await fetch(`${baseUrl}/api/admin/rsvps/${attendingId}/resend-qr`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ email: "fixed.ami@example.com" }),
    });
    assert.equal(resendRes.status, 200);
    const resendData = await resendRes.json();
    assert.equal(resendData.email, "fixed.ami@example.com");
  });

  it("Authenticated admin can filter RSVPs, archive, export CSV with QR columns, and delete", async () => {
    const listRes = await fetch(`${baseUrl}/api/admin/rsvps?search=Ami&attendance=Hadir&checked_in=1`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].guest_name, "Ami Gustal");
    assert.equal(list.items[0].email, "fixed.ami@example.com");
    assert.equal(list.items[0].checked_in, 1);

    const targetId = list.items[0].id;
    const patchRes = await fetch(`${baseUrl}/api/admin/rsvps/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ status: "archived" }),
    });
    assert.equal(patchRes.status, 200);

    const csvRes = await fetch(`${baseUrl}/api/admin/rsvps/export`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(csvRes.status, 200);
    const csv = await csvRes.text();
    assert.match(
      csv,
      /guest_name,email,attendance,guests_label,guest_count,wish,status,checked_in,checked_in_at,created_at/,
    );
    assert.match(csv, /fixed\.ami@example\.com/);
    assert.match(csv, /Budi Santoso/);

    const delRes = await fetch(`${baseUrl}/api/admin/rsvps/${targetId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delRes.status, 200);
  });

  it("Public wedding pages include GSAP CDN scripts before app.js (ScrollTrigger on index only)", async () => {
    const indexRes = await fetch(`${baseUrl}/`);
    assert.equal(indexRes.status, 200);
    const indexHtml = await indexRes.text();
    assert.match(indexHtml, /gsap@3\.12\.7\/dist\/gsap\.min\.js/);
    assert.match(indexHtml, /gsap@3\.12\.7\/dist\/ScrollTrigger\.min\.js/);
    assert.match(indexHtml, /\.\/app\.js/);

    for (const p of ["/gift.html", "/rsvp.html"]) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /gsap@3\.12\.7\/dist\/gsap\.min\.js/);
      assert.doesNotMatch(html, /ScrollTrigger\.min\.js/);
      assert.match(html, /\.\/app\.js/);
    }
  });

  it("Critical frontend integrity checks pass for gift.html, rsvp.html, styles.css, and app.js", async () => {
    const giftHtml = await (await fetch(`${baseUrl}/gift.html`)).text();
    assert.ok(giftHtml.startsWith("<!DOCTYPE html>"), "gift.html must start with <!DOCTYPE html>");

    const rsvpHtml = await (await fetch(`${baseUrl}/rsvp.html`)).text();
    const toastMatches = rsvpHtml.match(/id="toast"/g) || [];
    assert.equal(toastMatches.length, 1, "rsvp.html must contain only one id=toast element");

    const css = await (await fetch(`${baseUrl}/styles.css`)).text();
    const baseIdx = css.indexOf(".form-control {");
    const figmaIdx = css.indexOf(".form-control--figma {");
    assert.ok(baseIdx !== -1 && figmaIdx > baseIdx, ".form-control--figma must come after .form-control");

    const js = await (await fetch(`${baseUrl}/app.js`)).text();
    const guardIdx = js.indexOf("if (!window.ScrollTrigger) return;");
    const firstRevealIdx = js.indexOf('revealOnScroll(".date-band"');
    const giftStageIdx = js.indexOf('".subpage-gift-stage"');
    assert.ok(guardIdx !== -1 && guardIdx < firstRevealIdx, "ScrollTrigger guard must run before scroll reveals");
    assert.ok(giftStageIdx !== -1 && giftStageIdx < guardIdx, "Subpage entrance animations must run without ScrollTrigger");
    assert.doesNotMatch(
      css,
      /html\s*\{[^}]*scroll-behavior\s*:\s*smooth/s,
      "html must not set scroll-behavior: smooth (corrupts GSAP ScrollTrigger.refresh coordinates)",
    );
  });

  it("Cloudflare Pages adapter functions/[[path]].js delegates /api/health and assets", async () => {
    const { onRequest } = await import("../../functions/[[path]].js");
    const apiRes = await onRequest({
      request: new Request("https://razilily.pages.dev/api/health"),
      env: {
        DB: {
          prepare() {
            return { async first() { return { ok: 1 }; } };
          },
        },
        ASSETS: {
          async fetch() { return new Response("asset-ok"); },
        },
      },
      waitUntil() {},
    });
    assert.equal(apiRes.status, 200);
    const body = await apiRes.json();
    assert.equal(body.ok, true);

    const staticRes = await onRequest({
      request: new Request("https://razilily.pages.dev/"),
      env: {
        DB: {},
        ASSETS: {
          async fetch(req) { return new Response(`asset:${new URL(req.url).pathname}`); },
        },
      },
      waitUntil() {},
    });
    assert.equal(staticRes.status, 200);
    assert.equal(await staticRes.text(), "asset:/");
  });
});
