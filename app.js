(() => {
  const giftModal = document.getElementById("giftModal");
  const rsvpModal = document.getElementById("rsvpModal");
  const lightboxModal = document.getElementById("lightboxModal");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2800);
  }

  function openModal(modal) {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeModal(modal) {
    modal.hidden = true;
    if (giftModal.hidden && rsvpModal.hidden && lightboxModal.hidden) {
      document.body.style.overflow = "";
    }
  }

  // Close on backdrop click or Escape key
  [giftModal, rsvpModal, lightboxModal].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      [giftModal, rsvpModal, lightboxModal].forEach((m) => {
        if (!m.hidden) closeModal(m);
      });
    }
  });

  // =========================================================
  // WEDDING GIFT MODAL (desktop gift1 / gift2 / gift3)
  // =========================================================
  const giftTabs = document.querySelectorAll("[data-gift-tab]");
  const introPanel = document.getElementById("giftPanelIntro");
  const bankPanel = document.getElementById("giftPanelBank");
  const qrisPanel = document.getElementById("giftPanelQris");

  function setGiftView(mode) {
    giftTabs.forEach((t) => {
      const active = t.dataset.giftTab === mode;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-selected", String(active));
    });
    introPanel.hidden = mode !== "intro";
    bankPanel.hidden = mode !== "bank";
    qrisPanel.hidden = mode !== "qris";
  }

  document.getElementById("openGiftBtn").addEventListener("click", () => {
    setGiftView("intro");
    openModal(giftModal);
  });

  document.getElementById("closeGiftBtn").addEventListener("click", () => {
    closeModal(giftModal);
  });

  giftTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      setGiftView(tab.dataset.giftTab);
    });
  });

  document.getElementById("copyAccountBtn").addEventListener("click", async () => {
    const account = document.getElementById("accountNumber").textContent.trim();
    try {
      await navigator.clipboard.writeText(account.replace(/\s+/g, ""));
      showToast(`Nomor rekening ${account} berhasil disalin`);
    } catch {
      showToast(`Nomor rekening: ${account}`);
    }
  });

  // =========================================================
  // RSVP MODAL
  // =========================================================
  const rsvpForm = document.getElementById("rsvpForm");
  const rsvpEmail = document.getElementById("rsvpEmail");
  const rsvpAttendance = document.getElementById("rsvpAttendance");
  const rsvpGuests = document.getElementById("rsvpGuests");
  const rsvpError = document.getElementById("rsvpError");
  const rsvpSubmitBtn = rsvpForm.querySelector('button[type="submit"]');

  document.getElementById("openRsvpBtn").addEventListener("click", () => {
    openModal(rsvpModal);
  });

  document.getElementById("closeRsvpBtn").addEventListener("click", () => {
    closeModal(rsvpModal);
  });

  rsvpAttendance.addEventListener("change", () => {
    const notAttending = rsvpAttendance.value === "Tidak Hadir";
    rsvpGuests.disabled = notAttending;
    rsvpGuests.required = !notAttending;
    rsvpEmail.disabled = notAttending;
    rsvpEmail.required = !notAttending;
    if (notAttending) {
      rsvpGuests.value = "";
      rsvpEmail.value = "";
    }
  });

  rsvpForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("rsvpName").value.trim();
    const email = rsvpEmail.value.trim();
    const attendance = rsvpAttendance.value;
    const guests = rsvpGuests.value;
    const wish = document.getElementById("rsvpWish").value.trim();

    if (!name || !attendance || (attendance === "Hadir" && (!email || !guests)) || !wish) {
      rsvpError.textContent = "Mohon lengkapi nama, email, konfirmasi kehadiran, jumlah tamu, dan ucapan.";
      rsvpError.hidden = false;
      return;
    }

    if (attendance === "Hadir" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      rsvpError.textContent = "Format alamat email tidak valid.";
      rsvpError.hidden = false;
      return;
    }

    rsvpError.hidden = true;
    const defaultLabel = rsvpSubmitBtn.textContent;
    rsvpSubmitBtn.disabled = true;
    rsvpSubmitBtn.textContent = "Mengirim...";

    try {
      const res = await fetch("/api/rsvp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, attendance, guests, wish }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan RSVP. Silakan coba lagi.");
      }

      rsvpForm.reset();
      rsvpGuests.disabled = false;
      rsvpGuests.required = true;
      rsvpEmail.disabled = false;
      rsvpEmail.required = true;
      closeModal(rsvpModal);
      showToast(
        data.message ||
          (attendance === "Hadir"
            ? "Terima kasih! Tiket QR Check-in telah dikirim ke email Anda."
            : "Terima kasih! Konfirmasi RSVP Anda telah tersimpan."),
      );
    } catch (err) {
      rsvpError.textContent = err.message || "Terjadi kesalahan koneksi ke server.";
      rsvpError.hidden = false;
    } finally {
      rsvpSubmitBtn.disabled = false;
      rsvpSubmitBtn.textContent = defaultLabel;
    }
  });

  // =========================================================
  // GALLERY LIGHTBOX
  // =========================================================
  const lightboxImg = document.getElementById("lightboxImg");

  document.querySelectorAll("[data-lightbox]").forEach((btn) => {
    btn.addEventListener("click", () => {
      lightboxImg.src = btn.dataset.lightbox;
      openModal(lightboxModal);
    });
  });

  document.getElementById("closeLightboxBtn").addEventListener("click", () => {
    closeModal(lightboxModal);
  });
})();
