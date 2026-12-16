(() => {
  const lightboxModal = document.getElementById("lightboxModal");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;

  const prefersReducedMotion =
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const canAnimate = () => Boolean(!prefersReducedMotion && window.gsap);

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3200);
  }

  function openModal(modal) {
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    if (canAnimate()) {
      window.gsap.killTweensOf(modal);
      window.gsap.fromTo(
        modal,
        { opacity: 0 },
        { opacity: 1, duration: 0.25, ease: "power2.out", clearProps: "opacity" },
      );
      const img = modal.querySelector(".lightbox-img");
      if (img) {
        window.gsap.killTweensOf(img);
        window.gsap.fromTo(
          img,
          { opacity: 0, scale: 0.95 },
          { opacity: 1, scale: 1, duration: 0.35, ease: "power2.out", clearProps: "transform,opacity" },
        );
      }
    }
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = "";
  }

  // =========================================================
  // WEDDING GIFT PAGE (gift.html)
  // =========================================================
  const giftTabs = document.querySelectorAll("[data-gift-tab]");
  const introPanel = document.getElementById("giftPanelIntro");
  const bankPanel = document.getElementById("giftPanelBank");
  const qrisPanel = document.getElementById("giftPanelQris");

  if (giftTabs.length && introPanel && bankPanel && qrisPanel) {
    function setGiftView(mode, animate = true) {
      giftTabs.forEach((t) => {
        const active = t.dataset.giftTab === mode;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      });
      introPanel.hidden = mode !== "intro";
      bankPanel.hidden = mode !== "bank";
      qrisPanel.hidden = mode !== "qris";

      if (animate && canAnimate()) {
        const activePanel = mode === "intro" ? introPanel : mode === "bank" ? bankPanel : qrisPanel;
        window.gsap.killTweensOf(activePanel);
        window.gsap.fromTo(
          activePanel,
          { opacity: 0, y: 10, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "power2.out", clearProps: "transform,opacity" },
        );
      }
    }

    setGiftView("intro", false);

    giftTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        if (canAnimate()) {
          window.gsap.killTweensOf(tab);
          window.gsap.fromTo(
            tab,
            { scale: 0.96 },
            { scale: 1, duration: 0.28, ease: "power2.out", clearProps: "transform" },
          );
        }
        setGiftView(tab.dataset.giftTab, true);
      });
    });

    const copyAccountBtn = document.getElementById("copyAccountBtn");
    const accountNumberEl = document.getElementById("accountNumber");
    if (copyAccountBtn && accountNumberEl) {
      copyAccountBtn.addEventListener("click", async () => {
        const account = accountNumberEl.textContent.trim();
        const originalText = copyAccountBtn.textContent;
        try {
          await navigator.clipboard.writeText(account.replace(/\s+/g, ""));
          copyAccountBtn.textContent = "Tersalin ✓";
          showToast(`Nomor rekening ${account} berhasil disalin`);
          setTimeout(() => {
            copyAccountBtn.textContent = originalText;
          }, 2000);
        } catch {
          showToast(`Nomor rekening: ${account}`);
        }
      });
    }
  }

  // =========================================================
  // RSVP PAGE (rsvp.html)
  // =========================================================
  const rsvpForm = document.getElementById("rsvpForm");
  if (rsvpForm) {
    const rsvpEmail = document.getElementById("rsvpEmail");
    const rsvpAttendance = document.getElementById("rsvpAttendance");
    const rsvpGuests = document.getElementById("rsvpGuests");
    const rsvpError = document.getElementById("rsvpError");
    const rsvpSubmitBtn = rsvpForm.querySelector('button[type="submit"]');
    const rsvpSuccessCard = document.getElementById("rsvpSuccessCard");
    const rsvpSuccessMessage = document.getElementById("rsvpSuccessMessage");
    const rsvpAnotherBtn = document.getElementById("rsvpAnotherBtn");

    function syncAttendanceFields() {
      const notAttending = rsvpAttendance.value === "Tidak Hadir";
      rsvpGuests.disabled = notAttending;
      rsvpGuests.required = !notAttending;
      rsvpEmail.disabled = notAttending;
      rsvpEmail.required = !notAttending;
      if (notAttending) {
        rsvpGuests.value = "";
        rsvpEmail.value = "";
      }
    }

    rsvpAttendance.addEventListener("change", syncAttendanceFields);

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

        const successMsg =
          data.message ||
          (attendance === "Hadir"
            ? `Terima kasih! Tiket QR Check-in telah dikirim ke ${email}.`
            : "Terima kasih! Konfirmasi RSVP Anda telah tersimpan.");

        rsvpForm.reset();
        syncAttendanceFields();

        if (rsvpSuccessCard && rsvpSuccessMessage) {
          rsvpSuccessMessage.textContent = successMsg;
          rsvpForm.hidden = true;
          rsvpSuccessCard.hidden = false;
          if (canAnimate()) {
            window.gsap.killTweensOf(rsvpSuccessCard);
            window.gsap.fromTo(
              rsvpSuccessCard,
              { opacity: 0, y: 12 },
              { opacity: 1, y: 0, duration: 0.4, ease: "power2.out", clearProps: "transform,opacity" },
            );
          }
        }
        showToast(successMsg);
      } catch (err) {
        rsvpError.textContent = err.message || "Terjadi kesalahan koneksi ke server.";
        rsvpError.hidden = false;
      } finally {
        rsvpSubmitBtn.disabled = false;
        rsvpSubmitBtn.textContent = defaultLabel;
      }
    });

    if (rsvpAnotherBtn && rsvpSuccessCard) {
      rsvpAnotherBtn.addEventListener("click", () => {
        rsvpSuccessCard.hidden = true;
        rsvpForm.hidden = false;
      });
    }
  }

  // =========================================================
  // GALLERY LIGHTBOX (index.html)
  // =========================================================
  const lightboxImg = document.getElementById("lightboxImg");
  const closeLightboxBtn = document.getElementById("closeLightboxBtn");

  if (lightboxModal && lightboxImg) {
    lightboxModal.addEventListener("click", (e) => {
      if (e.target === lightboxModal) closeModal(lightboxModal);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !lightboxModal.hidden) {
        closeModal(lightboxModal);
      }
    });

    document.querySelectorAll("[data-lightbox]").forEach((btn) => {
      btn.addEventListener("click", () => {
        lightboxImg.src = btn.dataset.lightbox;
        openModal(lightboxModal);
      });
    });

    closeLightboxBtn?.addEventListener("click", () => {
      closeModal(lightboxModal);
    });
  }

  // =========================================================
  // CALM SCROLL & ENTRANCE ANIMATIONS (GSAP + ScrollTrigger)
  // =========================================================
  function initAnimations() {
    if (!canAnimate()) return;
    const gsap = window.gsap;
    if (window.ScrollTrigger) {
      gsap.registerPlugin(window.ScrollTrigger);
      window.ScrollTrigger.config({ ignoreMobileResize: true });
    }

    function revealOnScroll(triggerElOrSelector, targetElOrSelector, vars = {}) {
      const triggerEl =
        typeof triggerElOrSelector === "string"
          ? document.querySelector(triggerElOrSelector)
          : triggerElOrSelector;
      const targets = gsap.utils.toArray(targetElOrSelector);
      if (!triggerEl || !targets.length) return;
      const { start = "top 80%", ...tweenVars } = vars;
      gsap.from(targets, {
        opacity: 0,
        duration: 1.05,
        ease: "power3.out",
        clearProps: "transform,opacity",
        ...tweenVars,
        scrollTrigger: window.ScrollTrigger
          ? {
              trigger: triggerEl,
              start,
              once: true,
            }
          : undefined,
      });
    }

    const heroEl = document.querySelector(".hero");
    if (heroEl) {
      gsap.from([".hero-subtitle", ".hero-title"], {
        opacity: 0,
        y: 26,
        duration: 0.95,
        stagger: 0.14,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
      if (document.querySelector(".hero-couple")) {
        gsap.from(".hero-couple", {
          opacity: 0,
          y: 30,
          xPercent: -50,
          duration: 1.05,
          delay: 0.16,
          ease: "power3.out",
          clearProps: "transform,opacity",
        });
      }

      if (window.ScrollTrigger) {
        gsap.to(".hero-bg", {
          yPercent: 10,
          ease: "none",
          immediateRender: false,
          scrollTrigger: {
            trigger: heroEl,
            start: "top top",
            end: "bottom top",
            scrub: 0.7,
          },
        });
        if (document.querySelector(".hero-couple")) {
          gsap.to(".hero-couple", {
            y: -24,
            xPercent: -50,
            ease: "none",
            immediateRender: false,
            scrollTrigger: {
              trigger: heroEl,
              start: "top top",
              end: "bottom top",
              scrub: 0.7,
            },
          });
        }
        gsap.to(".hero-content", {
          y: -36,
          opacity: 0.25,
          ease: "none",
          immediateRender: false,
          scrollTrigger: {
            trigger: heroEl,
            start: "top top",
            end: "bottom top",
            scrub: 0.7,
          },
        });
      }
    }

    revealOnScroll(".date-band", ".date-center", { y: 36, start: "top 86%" });
    revealOnScroll(".date-band", ".dove--left", { x: -44, y: 12, duration: 1.15, start: "top 86%" });
    revealOnScroll(".date-band", ".dove--right", { x: 44, y: 12, duration: 1.15, start: "top 86%" });

    revealOnScroll("#couple", "#couple .section-script-title", { y: 34 });
    gsap.utils.toArray("#couple .couple-card").forEach((card, idx) => {
      const frame = card.querySelector(".arch-frame");
      const photo = card.querySelector(".couple-photo");
      const textEls = card.querySelectorAll(".couple-name, .couple-parents");
      if (frame) {
        gsap.fromTo(
          frame,
          { clipPath: "inset(16% 0% 0% 0%)" },
          {
            clipPath: "inset(0% 0% 0% 0%)",
            duration: 1.05,
            delay: idx * 0.08,
            ease: "power3.out",
            clearProps: "clipPath",
            scrollTrigger: window.ScrollTrigger
              ? { trigger: card, start: "top 82%", once: true }
              : undefined,
          },
        );
      }
      if (photo) {
        revealOnScroll(card, photo, { scale: 1.07, duration: 1.15, delay: idx * 0.08, start: "top 82%" });
      }
      if (textEls.length) {
        revealOnScroll(card, textEls, {
          y: 26,
          stagger: 0.1,
          delay: 0.12 + idx * 0.08,
          start: "top 82%",
        });
      }
    });

    const quoteBand = document.querySelector(".quote-band");
    const arabicQuote = document.querySelector(".arabic-quote");
    if (quoteBand && arabicQuote) {
      gsap.fromTo(
        arabicQuote,
        { opacity: 0, y: 20, filter: "blur(4px)" },
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 1.1,
          ease: "power2.out",
          clearProps: "transform,opacity,filter",
          scrollTrigger: window.ScrollTrigger
            ? { trigger: quoteBand, start: "top 82%", once: true }
            : undefined,
        },
      );
    }
    revealOnScroll(".quote-band", ".quote-translation", {
      y: 24,
      duration: 1.0,
      delay: 0.25,
      start: "top 82%",
    });

    revealOnScroll("#gallery", "#gallery .section-script-title", { y: 34, start: "top 82%" });
    gsap.utils.toArray("#gallery .gallery-row").forEach((row) => {
      const items = row.querySelectorAll(".gallery-item");
      const imgs = row.querySelectorAll(".gallery-item img");
      if (items.length) {
        gsap.fromTo(
          items,
          { opacity: 0, y: 32, clipPath: "inset(14% 0% 0% 0%)" },
          {
            opacity: 1,
            y: 0,
            clipPath: "inset(0% 0% 0% 0%)",
            stagger: 0.12,
            duration: 1.0,
            ease: "power3.out",
            clearProps: "clipPath,transform,opacity",
            scrollTrigger: window.ScrollTrigger
              ? { trigger: row, start: "top 82%", once: true }
              : undefined,
          },
        );
      }
      if (imgs.length) {
        gsap.from(imgs, {
          scale: 1.07,
          stagger: 0.12,
          duration: 1.1,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: window.ScrollTrigger
            ? { trigger: row, start: "top 82%", once: true }
            : undefined,
        });
      }
    });

    gsap.utils.toArray("#schedule .schedule-card").forEach((card, idx) => {
      const illus = card.querySelector(".schedule-illus");
      const details = card.querySelectorAll(".schedule-title, .schedule-time, .btn-pill");
      if (illus) {
        revealOnScroll(card, illus, { y: -22, duration: 1.0, delay: idx * 0.08, start: "top 82%" });
      }
      if (details.length) {
        revealOnScroll(card, details, {
          y: 26,
          stagger: 0.1,
          delay: 0.15 + idx * 0.08,
          duration: 0.9,
          start: "top 82%",
        });
      }
    });

    revealOnScroll("#rsvp", "#rsvp .rsvp-cta-visual", { x: -28, y: 28, duration: 1.05, start: "top 82%" });
    revealOnScroll("#rsvp", "#rsvp .rsvp-cta-copy", {
      x: 28,
      y: 28,
      duration: 1.05,
      delay: 0.1,
      start: "top 82%",
    });

    revealOnScroll("#gift", "#gift .gift-title", { y: 26, start: "top 82%" });
    revealOnScroll("#gift", "#gift .gift-dove", { y: -20, duration: 1.05, start: "top 82%" });
    revealOnScroll("#gift", "#gift .envelope-btn", {
      y: 28,
      scale: 0.9,
      duration: 1.0,
      delay: 0.12,
      start: "top 82%",
    });
    revealOnScroll("#gift", "#gift .gift-message", {
      y: 24,
      duration: 0.95,
      delay: 0.22,
      start: "top 84%",
    });

    revealOnScroll(".closing-section", ".closing-text", { y: 28, start: "top 88%" });
    revealOnScroll(".closing-section", ".closing-names", {
      y: 28,
      scale: 0.95,
      delay: 0.12,
      start: "top 88%",
    });
    revealOnScroll(".closing-section", ".closing-dove--left", { x: -32, y: 10, start: "top 88%" });
    revealOnScroll(".closing-section", ".closing-dove--right", { x: 32, y: 10, start: "top 88%" });

    gsap.utils.toArray(".floral-corner").forEach((floral) => {
      const isMirrored = floral.classList.contains("floral-corner--br");
      gsap.fromTo(
        floral,
        {
          opacity: 0,
          scaleX: isMirrored ? -0.88 : 0.88,
          scaleY: 0.88,
        },
        {
          opacity: 1,
          scaleX: isMirrored ? -1 : 1,
          scaleY: 1,
          transformOrigin: "center bottom",
          duration: 1.1,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: window.ScrollTrigger
            ? {
                trigger: floral.parentElement || floral,
                start: "top 85%",
                once: true,
              }
            : undefined,
        },
      );
    });

    if (document.querySelector(".subpage-gift-stage")) {
      gsap.from(".subpage-gift-stage", {
        opacity: 0,
        y: 14,
        duration: 0.7,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }
    if (document.querySelector(".subpage-rsvp-stage")) {
      gsap.from(".subpage-rsvp-stage", {
        opacity: 0,
        y: 14,
        duration: 0.7,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }
  }

  initAnimations();
})();
