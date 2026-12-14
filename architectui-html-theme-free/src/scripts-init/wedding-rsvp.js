import Chart from "chart.js/auto";

const loginGate = document.getElementById("loginGate");
const dashboardContent = document.getElementById("dashboardContent");
const dashboardActions = document.getElementById("dashboardActions");
const logoutBtn = document.getElementById("logoutBtn");
const adminDisplayName = document.getElementById("adminDisplayName");
const loginForm = document.getElementById("adminLoginForm");
const loginError = document.getElementById("loginError");

const searchInput = document.getElementById("searchInput");
const attendanceFilter = document.getElementById("attendanceFilter");
const statusFilter = document.getElementById("statusFilter");
const tableBody = document.getElementById("rsvpTableBody");
const paginationInfo = document.getElementById("paginationInfo");
const prevPageBtn = document.getElementById("prevPageBtn");
const nextPageBtn = document.getElementById("nextPageBtn");

let currentPage = 1;
let totalPages = 1;
let trendChart = null;
let ratioChart = null;

function setAuthenticatedUI(isAuth, user = null) {
  loginGate.classList.toggle("d-none", isAuth);
  dashboardContent.classList.toggle("d-none", !isAuth);
  dashboardActions.classList.toggle("d-none", !isAuth);
  logoutBtn.classList.toggle("d-none", !isAuth);
  if (user?.displayName) {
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

  if (ratioChart) ratioChart.destroy();
  ratioChart = new Chart(ratioCanvas, {
    type: "doughnut",
    data: {
      labels: ["Hadir", "Tidak Hadir"],
      datasets: [
        {
          data: [stats.attendingResponses || 0, stats.notAttendingResponses || 0],
          backgroundColor: ["#6b3e22", "#d9d9d9"],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { position: "bottom" } },
    },
  });
}

async function loadStats() {
  const stats = await fetchJson("/api/admin/stats");
  document.getElementById("kpiTotalResponses").textContent = stats.totalResponses;
  document.getElementById("kpiAttending").textContent = stats.attendingResponses;
  document.getElementById("kpiTotalGuests").textContent = stats.totalGuestsCount;
  document.getElementById("kpiNotAttending").textContent = stats.notAttendingResponses;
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
  btn.addEventListener("click", onClick);
  return btn;
}

async function loadRsvps() {
  const params = new URLSearchParams({
    page: String(currentPage),
    limit: "15",
    status: statusFilter.value,
  });
  if (searchInput.value.trim()) params.set("search", searchInput.value.trim());
  if (attendanceFilter.value) params.set("attendance", attendanceFilter.value);

  const data = await fetchJson(`/api/admin/rsvps?${params.toString()}`);
  totalPages = data.totalPages;
  paginationInfo.textContent = `Halaman ${data.page} dari ${data.totalPages} (${data.total} data)`;
  prevPageBtn.disabled = data.page <= 1;
  nextPageBtn.disabled = data.page >= data.totalPages;

  tableBody.innerHTML = "";
  if (!data.items.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.className = "text-center text-muted py-4";
    td.textContent = "Belum ada data RSVP sesuai filter.";
    tr.appendChild(td);
    tableBody.appendChild(tr);
    return;
  }

  for (const row of data.items) {
    const tr = document.createElement("tr");

    const nameTd = document.createElement("td");
    nameTd.className = "fw-bold";
    nameTd.textContent = row.guest_name;

    const attTd = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge ${row.attendance === "Hadir" ? "badge-hadir" : "badge-tidak"}`;
    badge.textContent = row.attendance;
    attTd.appendChild(badge);

    const countTd = document.createElement("td");
    countTd.className = "text-center";
    countTd.textContent = row.attendance === "Hadir" ? `${row.guests_label} Orang` : "-";

    const wishTd = document.createElement("td");
    wishTd.style.maxWidth = "340px";
    wishTd.textContent = row.wish;

    const dateTd = document.createElement("td");
    dateTd.className = "small text-muted text-nowrap";
    dateTd.textContent = formatDate(row.created_at);

    const actionTd = document.createElement("td");
    actionTd.className = "text-center text-nowrap";
    const group = document.createElement("div");
    group.className = "btn-group btn-group-sm";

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
        await fetchJson(`/api/admin/rsvps/${row.id}`, { method: "DELETE" });
        await refreshAll();
      }),
    );

    actionTd.appendChild(group);
    tr.append(nameTd, attTd, countTd, wishTd, dateTd, actionTd);
    tableBody.appendChild(tr);
  }
}

async function refreshAll() {
  try {
    await Promise.all([loadStats(), loadRsvps()]);
  } catch (err) {
    if (err.status === 401) {
      setAuthenticatedUI(false);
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
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;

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
  }
});

logoutBtn?.addEventListener("click", async () => {
  await fetchJson("/api/admin/logout", { method: "POST" });
  setAuthenticatedUI(false);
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

statusFilter?.addEventListener("change", () => {
  currentPage = 1;
  loadRsvps();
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
