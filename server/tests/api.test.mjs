import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { initDatabase } from "../db/database.mjs";
import { createRequestHandler } from "../app.mjs";

describe("Wedding RSVP API & Admin Auth", () => {
  let db;
  let server;
  let baseUrl;
  let adminCookie = "";

  before(async () => {
    process.env.ADMIN_USERNAME = "razi_test";
    process.env.ADMIN_PASSWORD = "secret_password_123";
    db = initDatabase(":memory:");
    const handler = createRequestHandler({ db });
    server = http.createServer(handler);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });

  it("GET /api/health returns ok", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.db, "connected");
  });

  it("POST /api/rsvp validates missing fields with 400", async () => {
    const res = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", attendance: "Hadir", guests: "2", wish: "Selamat" }),
    });
    assert.equal(res.status, 400);
  });

  it("POST /api/rsvp inserts attending and non-attending guests", async () => {
    const res1 = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ami Gustal",
        attendance: "Hadir",
        guests: "3",
        wish: "Selamat menempuh hidup baru!",
      }),
    });
    assert.equal(res1.status, 201);
    const d1 = await res1.json();
    assert.equal(d1.ok, true);
    assert.ok(d1.id > 0);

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
  });

  it("Admin endpoints reject unauthenticated requests with 401", async () => {
    const r1 = await fetch(`${baseUrl}/api/admin/rsvps`);
    assert.equal(r1.status, 401);
    const r2 = await fetch(`${baseUrl}/api/admin/stats`);
    assert.equal(r2.status, 401);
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

  it("Authenticated admin can view stats, filter RSVPs, archive, export CSV, and delete", async () => {
    const statsRes = await fetch(`${baseUrl}/api/admin/stats`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.totalResponses, 2);
    assert.equal(stats.attendingResponses, 1);
    assert.equal(stats.notAttendingResponses, 1);
    assert.equal(stats.totalGuestsCount, 3);

    const listRes = await fetch(`${baseUrl}/api/admin/rsvps?search=Ami&attendance=Hadir`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].guest_name, "Ami Gustal");
    assert.equal(list.items[0].guest_count, 3);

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
    assert.match(csv, /guest_name,attendance,guests_label,guest_count,wish,status,created_at/);
    assert.match(csv, /Budi Santoso/);

    const delRes = await fetch(`${baseUrl}/api/admin/rsvps/${targetId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delRes.status, 200);
  });
});
