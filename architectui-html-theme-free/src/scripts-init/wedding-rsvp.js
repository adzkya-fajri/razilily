import Chart from "chart.js/auto";
import jsQR from "jsqr";

const loginGate = document.getElementById("loginGate");
const dashboardContent = document.getElementById("dashboardContent");
const dashboardActions = document.getElementById("dashboardActions");
const logoutBtn = document.getElementById("logoutBtn");
const adminDisplayName = document.getElementById("adminDisplayName");
const loginForm = document.getElementById("adminLoginForm");
const loginError = document.getElementById("loginError");

const searchInput = document.getElementById("searchInput");
const attendanceFilter = document.getElementById("attendanceFilter");
const checkedInFilter = document.getElementById("checkedInFilter");
const statusFilter = document.getElementById("statusFilter");
const tableBody = document.getElementById("rsvpTableBody");
const paginationInfo = document.getElementById("paginationInfo");
const prevPageBtn = document.getElementById("prevPageBtn");
const nextPageBtn = document.getElementById("nextPageBtn");

const startScannerBtn = document.getElementById("startScannerBtn");
const stopScannerBtn = document.getElementById("stopScannerBtn");
const cameraSelect = document.getElementById("cameraSelect");
const manualCheckinForm = document.getElementById("manualCheckinForm");
const manualTicketInput = document.getElementById("manualTicketInput");
const scanResultCard = document.getElementById("scanResultCard");
const scanResultTitle = document.getElementById("scanResultTitle");
const scanResultMessage = document.getElementById("scanResultMessage");
const scanResultMeta = document.getElementById("scanResultMeta");
const resumeScannerBtn = document.getElementById("resumeScannerBtn");

let currentPage = 1;
let totalPages = 1;
let trendChart = null;
let ratioChart = null;
let mediaStream = null;
let scanVideoEl = null;
let scanCanvasEl = null;
let scanRafId = null;
let isScannerPaused = false;
let isProcessingScan = false;
let scanSessionId = 0;
let activeRsvpController = null;
let rsvpRequestSeq = 0;

function setAuthenticatedUI(isAuth, user = null) {
  if (!isAuth && mediaStream) {
    stopQrScanner();
  }
  loginGate?.classList.toggle("d-none", isAuth);
  dashboardContent?.classList.toggle("d-none", !isAuth);
  dashboardActions?.classList.toggle("d-none", !isAuth);
  logoutBtn?.classList.toggle("d-none", !isAuth);
  if (user?.displayName && adminDisplayName) {
    adminDisplayName.textContent = user.displayName;
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function renderCharts(stats) {
  const trendCanvas = document.getElementById("rsvpTrendChart");
  const ratioCanvas = document.getElementById("rsvpRatioChart");
  if (!trendCanvas || !ratioCanvas) return;

  const labels = (stats.dailyCounts || []).map((d) => d.day);
  const hadirData = (stats.dailyCounts || []).map((d) => d.hadir);
  const tidakData = (stats.dailyCounts || []).map((d) => d.tidakHadir);
  const belumHadirData = (stats.dailyCounts || []).map((d) => d.belumHadir ?? 0);

  if (trendChart) trendChart.destroy();
  trendChart = new Chart(trendCanvas, {
    type: "bar",
    data: {
      labels: labels.length ? labels : ["Belum ada data"],
      datasets: [
        {
          label: "Hadir",
          data: labels.length ? hadirData : [0],
          backgroundColor: "#6b3e22",
          borderRadius: 6,
        },
        {
          label: "Belum Hadir",
          data: labels.length ? belumHadirData : [0],
          backgroundColor: "#6c757d",
          borderRadius: 6,
        },
        {
          label: "Tidak Hadir",
          data: labels.length ? tidakData : [0],
          backgroundColor: "#cc8e58",
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { position: "bottom" } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
    },
  });

  const attending = stats.attendingResponses || 0;
  const notAttending = stats.notAttendingResponses || 0;
  const hasRatioData = attending + notAttending > 0;

  if (ratioChart) ratioChart.destroy();
  ratioChart = new Chart(ratioCanvas, {
    type: "doughnut",
    data: {
      labels: hasRatioData ? ["Hadir", "Tidak Hadir"] : ["Belum ada data"],
      datasets: [
        {
          data: hasRatioData ? [attending, notAttending] : [1],
          backgroundColor: hasRatioData ? ["#6b3e22", "#d9d9d9"] : ["#ececec"],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: "bottom" },
        tooltip: { enabled: hasRatioData },
      },
    },
  });
}

async function loadStats() {
  const stats = await fetchJson("/api/admin/stats");
  const totalEl = document.getElementById("kpiTotalResponses");
  const attendingEl = document.getElementById("kpiAttending");
  const totalGuestsEl = document.getElementById("kpiTotalGuests");
  const notAttendingEl = document.getElementById("kpiNotAttending");
  const checkedInEl = document.getElementById("kpiCheckedIn");
  const checkedInGuestsEl = document.getElementById("kpiCheckedInGuests");
  if (totalEl) totalEl.textContent = stats.totalResponses;
  if (attendingEl) attendingEl.textContent = stats.attendingResponses;
  if (totalGuestsEl) totalGuestsEl.textContent = stats.totalGuestsCount;
  if (notAttendingEl) notAttendingEl.textContent = stats.notAttendingResponses;
  if (checkedInEl) checkedInEl.textContent = stats.totalCheckedIn ?? 0;
  if (checkedInGuestsEl) {
    checkedInGuestsEl.textContent = `${stats.totalCheckedInGuests ?? 0} tamu hadir`;
  }
  renderCharts(stats);
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function createActionButton(label, cls, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `btn btn-sm ${cls}`;
  btn.textContent = label;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      await onClick(btn);
    } catch (err) {
      if (err?.status === 401) {
        setAuthenticatedUI(false);
      } else {
        showScanResult("danger", "Aksi Gagal", err?.message || "Terjadi kesalahan saat memproses permintaan.", "");
      }
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}

function renderTableNotice(message, className = "text-center text-muted py-4") {
  if (!tableBody) return;
  tableBody.innerHTML = "";
  const tr = document.createElement("tr");
  const td = document.createElement("td");
  td.colSpan = 7;
  td.className = className;
  td.textContent = message;
  tr.appendChild(td);
  tableBody.appendChild(tr);
}

async function loadRsvps() {
  if (activeRsvpController) {
    activeRsvpController.abort();
  }
  const controller = new AbortController();
  activeRsvpController = controller;
  const reqId = ++rsvpRequestSeq;

  const params = new URLSearchParams({
    page: String(currentPage),
    limit: "15",
    status: statusFilter?.value || "active",
  });
  if (searchInput?.value.trim()) params.set("search", searchInput.value.trim());
  if (attendanceFilter?.value) params.set("attendance", attendanceFilter.value);
  if (checkedInFilter && checkedInFilter.value !== "") {
    params.set("checked_in", checkedInFilter.value);
  }

  let data;
  try {
    data = await fetchJson(`/api/admin/rsvps?${params.toString()}`, {
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError" || reqId !== rsvpRequestSeq) return;
    if (err?.status === 401) {
      setAuthenticatedUI(false);
      return;
    }
    renderTableNotice(err?.message || "Gagal memuat data RSVP.", "text-center text-danger py-4");
    return;
  }

  if (reqId !== rsvpRequestSeq) return;
  totalPages = data.totalPages;
  if (paginationInfo) {
    paginationInfo.textContent = `Halaman ${data.page} dari ${data.totalPages} (${data.total} data)`;
  }
  if (prevPageBtn) prevPageBtn.disabled = data.page <= 1;
  if (nextPageBtn) nextPageBtn.disabled = data.page >= data.totalPages;

  if (!tableBody) return;
  tableBody.innerHTML = "";
  if (!data.items.length) {
    renderTableNotice("Belum ada data RSVP sesuai filter.");
    return;
  }

  for (const row of data.items) {
    const tr = document.createElement("tr");

    const nameTd = document.createElement("td");
    const nameDiv = document.createElement("div");
    nameDiv.className = "fw-bold";
    nameDiv.textContent = row.guest_name;
    nameTd.appendChild(nameDiv);
    if (row.email) {
      const emailDiv = document.createElement("div");
      emailDiv.className = "small text-muted";
      emailDiv.textContent = row.email;
      nameTd.appendChild(emailDiv);
    }

    const attTd = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge ${row.attendance === "Hadir" ? "badge-hadir" : "badge-tidak"}`;
    badge.textContent = row.attendance;
    attTd.appendChild(badge);

    const countTd = document.createElement("td");
    countTd.className = "text-center";
    countTd.textContent = row.attendance === "Hadir" ? `${row.guests_label} Orang` : "-";

    const checkinTd = document.createElement("td");
    checkinTd.className = "small text-nowrap";
    if (row.attendance !== "Hadir") {
      checkinTd.textContent = "-";
    } else if (row.checked_in === 1) {
      const ciBadge = document.createElement("span");
      ciBadge.className = "badge bg-success";
      ciBadge.textContent = "Sudah Hadir";
      const ciTime = document.createElement("div");
      ciTime.className = "text-muted mt-1";
      ciTime.textContent = row.checked_in_at ? formatDate(row.checked_in_at) : "";
      checkinTd.append(ciBadge, ciTime);
    } else {
      const ciBadge = document.createElement("span");
      ciBadge.className = "badge bg-secondary";
      ciBadge.textContent = "Belum Hadir";
      checkinTd.appendChild(ciBadge);
    }

    const wishTd = document.createElement("td");
    wishTd.style.maxWidth = "280px";
    wishTd.textContent = row.wish;

    const dateTd = document.createElement("td");
    dateTd.className = "small text-muted text-nowrap";
    dateTd.textContent = formatDate(row.created_at);

    const actionTd = document.createElement("td");
    actionTd.className = "text-center text-nowrap";
    const group = document.createElement("div");
    group.className = "btn-group btn-group-sm";

    if (row.attendance === "Hadir" && row.status === "active") {
      const nextCheckin = row.checked_in === 1 ? 0 : 1;
      group.appendChild(
        createActionButton(
          row.checked_in === 1 ? "Batal Hadir" : "Check-in",
          row.checked_in === 1 ? "btn-outline-warning" : "btn-outline-success",
          async () => {
            await fetchJson(`/api/admin/rsvps/${row.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ checked_in: nextCheckin }),
            });
            await refreshAll();
          },
        ),
      );

      group.appendChild(
        createActionButton("Resend QR", "btn-outline-primary", async () => {
          const editedEmail = window.prompt(
            "Kirim ulang tiket QR ke email berikut (ubah jika ada typo):",
            row.email || "",
          );
          if (editedEmail === null) return;
          const res = await fetchJson(`/api/admin/rsvps/${row.id}/resend-qr`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: editedEmail.trim() }),
          });
          showScanResult("success", "Tiket QR Dikirim Ulang", res.message || "Email terkirim.", row.guest_name);
          await refreshAll();
        }),
      );
    }

    const nextStatus = row.status === "active" ? "archived" : "active";
    const toggleLabel = row.status === "active" ? "Arsip" : "Pulihkan";
    group.appendChild(
      createActionButton(toggleLabel, "btn-outline-secondary", async () => {
        await fetchJson(`/api/admin/rsvps/${row.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        await refreshAll();
      }),
    );

    group.appendChild(
      createActionButton("Hapus", "btn-outline-danger", async () => {
        const confirmed = window.confirm(
          `Hapus permanen data RSVP dari "${row.guest_name}"? Tindakan ini tidak bisa dibatalkan.`,
        );
        if (!confirmed) return;
        await fetchJson(`/api/admin/rsvps/${row.id}`, { method: "DELETE" });
        await refreshAll();
      }),
    );

    actionTd.appendChild(group);
    tr.append(nameTd, attTd, countTd, checkinTd, wishTd, dateTd, actionTd);
    tableBody.appendChild(tr);
  }
}

function showScanResult(variant, title, message, meta = "") {
  if (!scanResultCard) return;
  scanResultCard.className = `alert alert-${variant} mt-3 mb-0`;
  scanResultTitle.textContent = title;
  scanResultMessage.textContent = message;
  scanResultMeta.textContent = meta;
  resumeScannerBtn?.classList.toggle("d-none", !isScannerPaused);
}

async function submitCheckinToken(token) {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) return;

  try {
    const res = await fetchJson("/api/admin/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: cleanToken }),
    });
    const guest = res.guest || {};
    showScanResult(
      "success",
      "Check-in Berhasil",
      `${guest.guest_name || "Tamu"} (${guest.actual_guests ?? guest.guest_count ?? 1} Orang)`,
      `Waktu check-in: ${formatDate(guest.checked_in_at)}`,
    );
    await refreshAll();
  } catch (err) {
    if (err.status === 409) {
      const data = err.data || {};
      showScanResult(
        "warning",
        "QR Sudah Pernah Dipakai",
        `${data.guest_name || "Tamu"} sudah check-in sebelumnya.`,
        data.checked_in_at ? `Tercatat pada: ${formatDate(data.checked_in_at)}` : "",
      );
    } else if (err.status === 401) {
      setAuthenticatedUI(false);
    } else {
      showScanResult(
        "danger",
        "QR Tidak Valid",
        err.message || "Tiket QR tidak terdaftar.",
        `Kode: ${cleanToken}`,
      );
    }
  }
}

async function stopQrScanner() {
  scanSessionId += 1;
  if (scanRafId) {
    cancelAnimationFrame(scanRafId);
    scanRafId = null;
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  scanVideoEl = null;
  scanCanvasEl = null;
  isScannerPaused = false;
  isProcessingScan = false;

  const qrReader = document.getElementById("qrReader");
  if (qrReader) {
    qrReader.innerHTML =
      'Klik <strong>Start Kamera</strong> untuk memindai tiket QR tamu, atau masukkan kode tiket di bawah.';
  }
  startScannerBtn?.classList.remove("d-none");
  stopScannerBtn?.classList.add("d-none");
  resumeScannerBtn?.classList.add("d-none");
}

function scheduleScanTick(sessionId) {
  if (sessionId !== scanSessionId || !mediaStream || !scanVideoEl || !scanCanvasEl) return;
  scanRafId = requestAnimationFrame(async () => {
    if (sessionId !== scanSessionId || !mediaStream || !scanVideoEl || !scanCanvasEl) return;
    if (!isScannerPaused && !isProcessingScan && scanVideoEl.readyState >= 2) {
      const w = scanVideoEl.videoWidth;
      const h = scanVideoEl.videoHeight;
      if (w > 0 && h > 0) {
        try {
          if (scanCanvasEl.width !== w) scanCanvasEl.width = w;
          if (scanCanvasEl.height !== h) scanCanvasEl.height = h;
          const ctx = scanCanvasEl.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(scanVideoEl, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            const decoded = jsQR(imageData.data, w, h, { inversionAttempts: "attemptBoth" });
            if (decoded?.data) {
              isProcessingScan = true;
              isScannerPaused = true;
              try {
                scanVideoEl.pause();
              } catch {
                // Ignore pause error
              }
              await submitCheckinToken(decoded.data);
              isProcessingScan = false;
            }
          }
        } catch {
          isProcessingScan = false;
        }
      }
    }
    scheduleScanTick(sessionId);
  });
}

async function startQrScanner(explicitDeviceId = null) {
  if (mediaStream) return;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showScanResult(
      "danger",
      "Kamera Tidak Tersedia",
      "Akses kamera membutuhkan HTTPS (buka lewat domain .pages.dev atau localhost), atau gunakan input kode manual.",
      "",
    );
    return;
  }

  const constraints = explicitDeviceId
    ? { video: { deviceId: { exact: explicitDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } }
    : { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } };

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    const msg =
      err?.name === "NotAllowedError"
        ? "Izin kamera ditolak oleh browser. Aktifkan izin kamera di pengaturan browser lalu coba lagi."
        : err?.message || "Gagal membuka kamera. Gunakan input kode manual.";
    showScanResult("danger", "Kamera Gagal Dibuka", msg, "");
    return;
  }

  const qrReader = document.getElementById("qrReader");
  if (!qrReader) return;
  qrReader.innerHTML = "";
  scanVideoEl = document.createElement("video");
  scanVideoEl.setAttribute("playsinline", "true");
  scanVideoEl.muted = true;
  scanVideoEl.autoplay = true;
  scanVideoEl.style.width = "100%";
  scanVideoEl.style.borderRadius = "6px";
  scanVideoEl.style.display = "block";
  scanVideoEl.srcObject = mediaStream;
  qrReader.appendChild(scanVideoEl);

  await scanVideoEl.play().catch(() => {});
  scanCanvasEl = document.createElement("canvas");
  isScannerPaused = false;

  startScannerBtn?.classList.add("d-none");
  stopScannerBtn?.classList.remove("d-none");
  scanSessionId += 1;
  scheduleScanTick(scanSessionId);

  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  const cameras = devices.filter((d) => d.kind === "videoinput");
  if (cameraSelect && cameras.length) {
    cameraSelect.innerHTML = "";
    for (const cam of cameras) {
      const opt = document.createElement("option");
      opt.value = cam.deviceId;
      opt.textContent = cam.label || `Kamera ${cameraSelect.length + 1}`;
      cameraSelect.appendChild(opt);
    }
    const activeTrack = mediaStream.getVideoTracks()[0];
    const activeId = activeTrack?.getSettings?.().deviceId;
    if (explicitDeviceId) {
      cameraSelect.value = explicitDeviceId;
    } else if (activeId) {
      cameraSelect.value = activeId;
    }
    cameraSelect.classList.remove("d-none");
  }
}

async function refreshAll() {
  try {
    await Promise.all([loadStats(), loadRsvps()]);
  } catch (err) {
    if (err.status === 401) {
      setAuthenticatedUI(false);
    } else {
      showScanResult("danger", "Gagal Memuat Data", err.message || "Terjadi kesalahan koneksi ke server.", "");
    }
  }
}

async function initDashboard() {
  try {
    const me = await fetchJson("/api/admin/me");
    setAuthenticatedUI(true, me.user);
    await refreshAll();
  } catch {
    setAuthenticatedUI(false);
  }
}

loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.classList.add("d-none");
  const submitBtn = loginForm.querySelector('button[type="submit"]');
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;

  if (submitBtn) submitBtn.disabled = true;
  try {
    const res = await fetchJson("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    setAuthenticatedUI(true, res.user);
    await refreshAll();
  } catch (err) {
    loginError.textContent = err.message || "Login gagal.";
    loginError.classList.remove("d-none");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

logoutBtn?.addEventListener("click", async () => {
  logoutBtn.disabled = true;
  try {
    await fetchJson("/api/admin/logout", { method: "POST" });
  } catch {
    // Tetap bersihkan sesi UI lokal jika request logout gagal
  } finally {
    logoutBtn.disabled = false;
    setAuthenticatedUI(false);
  }
});

document.getElementById("refreshDashboardBtn")?.addEventListener("click", () => {
  refreshAll();
});

let searchTimer = null;
searchInput?.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentPage = 1;
    loadRsvps();
  }, 250);
});

attendanceFilter?.addEventListener("change", () => {
  currentPage = 1;
  loadRsvps();
});

checkedInFilter?.addEventListener("change", () => {
  currentPage = 1;
  loadRsvps();
});

statusFilter?.addEventListener("change", () => {
  currentPage = 1;
  loadRsvps();
});

startScannerBtn?.addEventListener("click", () => {
  startQrScanner();
});

cameraSelect?.addEventListener("change", async () => {
  if (!mediaStream) return;
  const nextId = cameraSelect.value;
  await stopQrScanner();
  await startQrScanner(nextId);
});

stopScannerBtn?.addEventListener("click", () => {
  stopQrScanner();
});

resumeScannerBtn?.addEventListener("click", () => {
  if (mediaStream && isScannerPaused) {
    isScannerPaused = false;
    scanVideoEl?.play().catch(() => {});
    resumeScannerBtn.classList.add("d-none");
  }
});

manualCheckinForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = manualTicketInput?.value.trim();
  if (!code) return;
  await submitCheckinToken(code);
  manualTicketInput.value = "";
  manualTicketInput.focus();
});

prevPageBtn?.addEventListener("click", () => {
  if (currentPage > 1) {
    currentPage -= 1;
    loadRsvps();
  }
});

nextPageBtn?.addEventListener("click", () => {
  if (currentPage < totalPages) {
    currentPage += 1;
    loadRsvps();
  }
});

initDashboard();
