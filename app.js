(() => {
  const lightboxModal = document.getElementById("lightboxModal");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;

  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const prefersReducedMotion = () => reducedMotionQuery?.matches ?? false;
  const canAnimate = () => Boolean(!prefersReducedMotion() && window.gsap);
  let lastFocusedEl = null;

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
    lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    modal.querySelector("#closeLightboxBtn")?.focus({ preventScroll: true });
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
    const img = modal.querySelector(".lightbox-img");
    if (window.gsap) {
      window.gsap.killTweensOf(modal);
      if (img) window.gsap.killTweensOf(img);
    }
    modal.hidden = true;
    if (img) img.removeAttribute("src");
    document.body.style.overflow = "";
    document.body.style.paddingRight = "";
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
      lastFocusedEl.focus({ preventScroll: true });
    }
    lastFocusedEl = null;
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
            {
              scale: 1,
              duration: 0.28,
              ease: "power2.out",
              onStart: () => tab.classList.add("gsap-animating"),
              onComplete: () => {
                tab.classList.remove("gsap-animating");
                window.gsap.set(tab, { clearProps: "transform" });
              },
            },
          );
        }
        setGiftView(tab.dataset.giftTab, true);
      });
    });

    const copyAccountBtn = document.getElementById("copyAccountBtn");
    const accountNumberEl = document.getElementById("accountNumber");
    if (copyAccountBtn && accountNumberEl) {
      const originalText = copyAccountBtn.textContent;
      let copyResetTimer = null;
      copyAccountBtn.addEventListener("click", async () => {
        const account = accountNumberEl.textContent.trim();
        try {
          await navigator.clipboard.writeText(account.replace(/\s+/g, ""));
          copyAccountBtn.textContent = "Tersalin ✓";
          showToast(`Nomor rekening ${account} berhasil disalin`);
          clearTimeout(copyResetTimer);
          copyResetTimer = setTimeout(() => {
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
    syncAttendanceFields();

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
        if (window.gsap) {
          window.gsap.killTweensOf(rsvpSuccessCard);
        }
        rsvpError.hidden = true;
        rsvpError.textContent = "";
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
      if (lightboxModal.hidden) return;
      if (e.key === "Escape") {
        closeModal(lightboxModal);
        return;
      }
      if (e.key === "Tab") {
        const focusables = lightboxModal.querySelectorAll(
          'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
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

    function parseStartRatio(startStr) {
      const m = typeof startStr === "string" ? startStr.match(/(\d+(?:\.\d+)?)%/) : null;
      return m ? Number(m[1]) / 100 : 0.86;
    }

    function setAnimatingClass(targets, active) {
      gsap.utils.toArray(targets).forEach((el) => {
        el?.classList?.toggle("gsap-animating", active);
      });
    }

    function attachBidirectionalScroll(triggerEl, tween, start = "top 86%") {
      if (!window.ScrollTrigger || !triggerEl || !tween) return;
      const startRatio = parseStartRatio(start);
      const playIfPaused = () => {
        if (tween.paused() && tween.progress() === 0) {
          tween.restart(false);
        }
      };

      const initialRect = triggerEl.getBoundingClientRect();
      const isCurrentlyVisible =
        initialRect.top <= window.innerHeight * startRatio && initialRect.bottom > 0;
      if (isCurrentlyVisible) {
        tween.restart(true);
      } else {
        tween.pause(0);
        setAnimatingClass(tween.targets(), false);
      }

      window.ScrollTrigger.create({
        trigger: triggerEl,
        start,
        end: "bottom top",
        onEnter: playIfPaused,
        onEnterBack: playIfPaused,
        onLeave: () => {
          tween.pause(0);
          setAnimatingClass(tween.targets(), false);
        },
        onRefresh: (self) => {
          const rect = triggerEl.getBoundingClientRect();
          const inViewport = rect.top <= window.innerHeight * startRatio && rect.bottom > 0;
          if (self.isActive || inViewport) {
            playIfPaused();
          }
        },
      });
      window.ScrollTrigger.create({
        trigger: triggerEl,
        start: "top bottom",
        onLeaveBack: () => {
          const rect = triggerEl.getBoundingClientRect();
          if (rect.top >= window.innerHeight) {
            tween.pause(0);
            setAnimatingClass(tween.targets(), false);
          }
        },
      });
    }

    function revealOnScroll(triggerElOrSelector, targetElOrSelector, vars = {}) {
      const triggerEl =
        typeof triggerElOrSelector === "string"
          ? document.querySelector(triggerElOrSelector)
          : triggerElOrSelector;
      const targets = gsap.utils.toArray(targetElOrSelector);
      if (!triggerEl || !targets.length) return;
      const { start = "top 86%", onStart, onComplete, ...tweenVars } = vars;
      const tween = gsap.from(targets, {
        opacity: 0,
        duration: 1.1,
        ease: "power2.out",
        paused: true,
        ...tweenVars,
        onStart: () => {
          setAnimatingClass(targets, true);
          onStart?.();
        },
        onComplete: () => {
          setAnimatingClass(targets, false);
          gsap.set(targets, { clearProps: "transform" });
          onComplete?.();
        },
      });
      attachBidirectionalScroll(triggerEl, tween, start);
    }

    const heroEl = document.querySelector(".hero");
    if (heroEl) {
      gsap.from([".hero-subtitle", ".hero-title"], {
        opacity: 0,
        y: 22,
        duration: 1.05,
        stagger: 0.14,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
      if (document.querySelector(".hero-couple")) {
        gsap.from(".hero-couple", {
          opacity: 0,
          y: 24,
          xPercent: -50,
          duration: 1.15,
          delay: 0.15,
          ease: "power2.out",
          clearProps: "transform,opacity",
        });
      }
    }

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

    if (!window.ScrollTrigger) return;

    revealOnScroll(".date-band", ".date-center", { y: 26, start: "top 90%" });
    revealOnScroll(".date-band", ".dove--left", { x: -32, y: 10, duration: 1.2, start: "top 90%" });
    revealOnScroll(".date-band", ".dove--right", { x: 32, y: 10, duration: 1.2, start: "top 90%" });

    revealOnScroll("#couple", "#couple .section-script-title", { y: 24 });
    gsap.utils.toArray("#couple .couple-card").forEach((card, idx) => {
      const frame = card.querySelector(".arch-frame");
      const photo = card.querySelector(".couple-photo");
      const textEls = card.querySelectorAll(".couple-name, .couple-parents");
      if (frame) {
        const frameTween = gsap.fromTo(
          frame,
          { clipPath: "inset(16% 0% 0% 0%)" },
          {
            clipPath: "inset(0% 0% 0% 0%)",
            duration: 1.1,
            delay: idx * 0.08,
            ease: "power2.out",
            paused: true,
            onStart: () => setAnimatingClass(frame, true),
            onComplete: () => {
              setAnimatingClass(frame, false);
              gsap.set(frame, { clearProps: "clipPath" });
            },
          },
        );
        attachBidirectionalScroll(card, frameTween, "top 90%");
      }
      if (photo) {
        revealOnScroll(card, photo, { scale: 1.05, duration: 1.2, delay: idx * 0.08, start: "top 90%" });
      }
      if (textEls.length) {
        revealOnScroll(card, textEls, {
          y: 20,
          stagger: 0.1,
          delay: 0.12 + idx * 0.08,
          start: "top 90%",
        });
      }
    });

    const quoteBand = document.querySelector(".quote-band");
    const arabicQuote = document.querySelector(".arabic-quote");
    if (quoteBand && arabicQuote) {
      const quoteTween = gsap.fromTo(
        arabicQuote,
        { opacity: 0, y: 18, filter: "blur(4px)" },
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 1.1,
          ease: "power2.out",
          paused: true,
          onStart: () => setAnimatingClass(arabicQuote, true),
          onComplete: () => {
            setAnimatingClass(arabicQuote, false);
            gsap.set(arabicQuote, { clearProps: "transform,filter" });
          },
        },
      );
      attachBidirectionalScroll(quoteBand, quoteTween, "top 90%");
    }
    revealOnScroll(".quote-band", ".quote-translation", {
      y: 20,
      duration: 1.1,
      delay: 0.22,
      start: "top 90%",
    });

    revealOnScroll("#gallery", "#gallery .section-script-title", { y: 24, start: "top 90%" });
    gsap.utils.toArray("#gallery .gallery-row").forEach((row) => {
      const items = row.querySelectorAll(".gallery-item");
      const imgs = row.querySelectorAll(".gallery-item img");
      if (items.length) {
        const itemsTween = gsap.fromTo(
          items,
          { opacity: 0, y: 24, clipPath: "inset(12% 0% 0% 0%)" },
          {
            opacity: 1,
            y: 0,
            clipPath: "inset(0% 0% 0% 0%)",
            stagger: 0.12,
            duration: 1.1,
            ease: "power2.out",
            paused: true,
            onStart: () => setAnimatingClass(items, true),
            onComplete: () => {
              setAnimatingClass(items, false);
              gsap.set(items, { clearProps: "transform,clipPath" });
            },
          },
        );
        attachBidirectionalScroll(row, itemsTween, "top 90%");
      }
      if (imgs.length) {
        const imgsTween = gsap.from(imgs, {
          scale: 1.05,
          stagger: 0.12,
          duration: 1.15,
          ease: "power2.out",
          paused: true,
          onStart: () => setAnimatingClass(imgs, true),
          onComplete: () => {
            setAnimatingClass(imgs, false);
            gsap.set(imgs, { clearProps: "transform" });
          },
        });
        attachBidirectionalScroll(row, imgsTween, "top 90%");
      }
    });

    gsap.utils.toArray("#schedule .schedule-card").forEach((card, idx) => {
      const illus = card.querySelector(".schedule-illus");
      const details = card.querySelectorAll(".schedule-title, .schedule-time, .btn-pill");
      if (illus) {
        revealOnScroll(card, illus, { y: 18, scale: 0.96, duration: 1.05, delay: idx * 0.08, start: "top 90%" });
      }
      if (details.length) {
        revealOnScroll(card, details, {
          y: 20,
          stagger: 0.1,
          delay: 0.14 + idx * 0.08,
          duration: 1.0,
          start: "top 90%",
        });
      }
    });

    revealOnScroll("#rsvp", "#rsvp .rsvp-cta-visual", { x: -22, y: 20, duration: 1.1, start: "top 90%" });
    revealOnScroll("#rsvp", "#rsvp .rsvp-cta-copy", {
      x: 22,
      y: 20,
      duration: 1.1,
      delay: 0.1,
      start: "top 90%",
    });

    revealOnScroll("#gift", "#gift .gift-title", { y: 20, start: "top 90%" });
    revealOnScroll("#gift", "#gift .gift-dove", { y: -16, duration: 1.1, start: "top 90%" });
    revealOnScroll("#gift", "#gift .envelope-btn", {
      y: 22,
      scale: 0.94,
      duration: 1.05,
      delay: 0.12,
      start: "top 90%",
    });
    revealOnScroll("#gift", "#gift .gift-message", {
      y: 18,
      duration: 1.05,
      delay: 0.2,
      start: "top 90%",
    });

    revealOnScroll(".closing-section", ".closing-text", { y: 20, start: "top 92%" });
    revealOnScroll(".closing-section", ".closing-names", {
      y: 20,
      scale: 0.96,
      delay: 0.12,
      start: "top 92%",
    });
    revealOnScroll(".closing-section", ".closing-dove--left", { x: -24, y: 8, start: "top 92%" });
    revealOnScroll(".closing-section", ".closing-dove--right", { x: 24, y: 8, start: "top 92%" });

    gsap.utils.toArray(".floral-corner").forEach((floral) => {
      const floralTween = gsap.fromTo(
        floral,
        { opacity: 0 },
        {
          opacity: 1,
          duration: 1.1,
          ease: "power2.out",
          paused: true,
        },
      );
      attachBidirectionalScroll(floral, floralTween, "top 92%");
    });
  }

  initAnimations();

  if (window.ScrollTrigger) {
    let refreshTimer = null;
    const scheduleRefresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        window.ScrollTrigger?.refresh();
      }, 150);
    };

    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      if (!img.complete) {
        img.addEventListener("load", scheduleRefresh, { once: true });
        img.addEventListener("error", scheduleRefresh, { once: true });
      }
    });

    window.addEventListener("load", () => window.ScrollTrigger?.refresh());
    window.addEventListener("pageshow", () => window.ScrollTrigger?.refresh());
  }
})();
