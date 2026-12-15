# Design Spec: Smooth Scroll & Interaction Animations (`thewedding01`)

**Date:** 2026-12-15
**Direction & Dials:** Vintage Romantic Botanical Watercolor (`Razi & Lily`) | **ENERGY 2 / RHYTHM 2 / MOTION 2** (calm, smooth scroll-triggered reveals and interaction transitions; no endless loops or scroll-jacking).

---

## 1. Intent & Why

Currently, the public wedding invitation (`index.html`, `gift.html`, `rsvp.html`) is completely static except for basic CSS `transform` hover transitions. Adding calm, purposeful animations makes the invitation feel warm and crafted as guests scroll on mobile or desktop, while keeping text readable and preserving the exact mobile `100dvh` section framing.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Smooth, calm scroll-triggered entrance choreography for each section of `index.html`.
- Smooth entrance and state transitions on `gift.html` (panel switching between Intro, Bank, and QRIS) and `rsvp.html` (form entrance and success card reveal).
- Smooth open/close transition on `#lightboxModal` in `index.html`.
- Full progressive enhancement: if the CDN fails to load or `prefers-reduced-motion: reduce` is enabled, all content remains immediately visible with zero layout shift.

### Non-Goals
- Full-screen preloader or curtain splash screen before entering the invitation.
- Scroll-scrubbed pinning or heavy continuous parallax effects.
- Animating the `/admin/` dashboard (`architectui-html-theme-free/`).

### Anti-Goals
- Endless pulsing, bouncing, or floating loops that compete with reading prayers, schedule details, or forms.
- Animating layout properties (`width`, `height`, `top`, `left`, `margin`) that could break mobile `100dvh` screens or hero/gift alignment.
- Hiding elements at `opacity: 0` in CSS before GSAP initializes (which risks blank sections if CDN is slow or blocked).

---

## 3. Architectural Approaches Considered

1. **Approach A: Native CSS Transitions + Vanilla `IntersectionObserver`**
   - Zero external dependencies, smallest network footprint, manual CSS keyframes/delays.
2. **Approach B (Selected): External Library via CDN (GSAP 3 + ScrollTrigger)**
   - **Why selected:** User chose Approach B. GSAP + ScrollTrigger provides unified easing curves (`power2.out`), clean stagger timelines across grouped elements, and simple extensibility while keeping `scripts/build-cf-assets.mjs` untouched (raw static files, no bundler required).
   - **Trade-off & Mitigation:** Adds two CDN `<script defer>` requests (`gsap.min.js` and `ScrollTrigger.min.js`). Mitigated by progressive enhancement: elements render visibly by default, and GSAP only animates via `gsap.from(...)` when `window.gsap && window.ScrollTrigger` are loaded and `prefers-reduced-motion: reduce` is false.

---

## 4. Technical Design & Choreography

### 4.1 Script Loading (`index.html`, `gift.html`, `rsvp.html`)
Load GSAP 3.12.7 and ScrollTrigger 3.12.7 via jsDelivr CDN with `defer` right before `./app.js`:
- `https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js`
- `https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/ScrollTrigger.min.js`

### 4.2 Animation Rules & Defaults (`app.js`)
- **Reduced Motion Guard:** Check `window.matchMedia("(prefers-reduced-motion: reduce)").matches`. If true, or if `!window.gsap`, skip all GSAP animations; modal/tab toggles continue working normally.
- **GPU-Only Properties:** Animate only `opacity`, `y`, `x`, and `scale`. Never overwrite CSS `translateX(-50%)` on centered elements like `.hero-couple` cleanly unless using `y` / `opacity` (or GSAP `y` + `opacity` which preserves CSS `transform` or uses `xPercent: -50` safely; for `.hero-couple` which already uses `transform: translateX(-50%)`, animate only `opacity` and `y` via wrapper or careful `clearProps: "transform"` / `y` offset, or animate `opacity` + `filter` / `y` cleanly without breaking `translateX(-50%)`).
- **One-Shot ScrollTrigger Defaults:**
  - `start: "top 86%"`
  - `once: true` (triggers once per scroll-in, never re-hides content when scrolling back up)
  - `duration: 0.75` to `0.9`, `ease: "power2.out"`
  - `clearProps: "transform,opacity"` after completion so hover transitions (`transform`) in `styles.css` continue to work smoothly.

### 4.3 Section-by-Section Choreography & UX Purpose

1. **Hero (`#home`) — On Load:**
   - *UX Purpose:* Establish immediate warm welcome above the fold without delaying first paint.
   - `.hero-subtitle`, `.hero-title`, and `.hero-couple` fade in softly (`opacity: 0 -> 1`, `y: 16 -> 0`, `0.85s`, staggered `0.12s`). Note: `.hero-couple` keeps its horizontal centering (`xPercent: -50` or animating `y` without resetting `translateX(-50%)`).
2. **Date & Location Band (`.date-band`) — Scroll Reveal:**
   - *UX Purpose:* Draw the eye to the wedding date framed symmetrically by the two doves.
   - `.date-center` fades up (`y: 18 -> 0`, `opacity: 0 -> 1`); `.dove--left` (`x: -20 -> 0`) and `.dove--right` (`x: 20 -> 0`) glide inward softly.
3. **The Groom & The Bride (`#couple`) — Scroll Reveal:**
   - *UX Purpose:* Introduce Razi and Lily sequentially so each portrait card gets brief focus.
   - Section title fades up, followed by `.couple-card` items staggered by `0.16s` (`y: 22 -> 0`, `opacity: 0 -> 1`).
4. **Quote / Doa Band (`.quote-band`) — Scroll Reveal:**
   - *UX Purpose:* Preserve calm readability for the Arabic prayer and translation.
   - `.arabic-quote` then `.quote-translation` fade up gently (`y: 16 -> 0`, `opacity: 0 -> 1`, `0.14s` stagger), zero horizontal motion.
5. **Our Gallery (`#gallery`) — Scroll Reveal:**
   - *UX Purpose:* Guide visual scanning across the alternating 1-2 / 2-1 photo grid.
   - Section title fades up, followed by `.gallery-item` cards staggered `0.08s` (`y: 20 -> 0`, `scale: 0.97 -> 1`, `opacity: 0 -> 1`).
6. **Schedule & Location (`#schedule`) — Scroll Reveal:**
   - *UX Purpose:* Separate Wedding Ceremony and Wedding Reception clearly.
   - `.schedule-card` elements reveal with `0.16s` stagger (`y: 22 -> 0`, `opacity: 0 -> 1`).
7. **RSVP CTA (`#rsvp`) & Wedding Gift (`#gift`) — Scroll Reveal:**
   - *UX Purpose:* Highlight the two primary guest actions at the end of the scroll journey.
   - `#rsvp`: `.rsvp-cta-visual` and `.rsvp-cta-copy` stagger (`0.14s`).
   - `#gift`: `.gift-title`, `.gift-dove`, `.envelope-btn`, and `.gift-message` reveal in reading order (`opacity: 0 -> 1`, subtle `y` on text/button without disturbing `.gift-dove` negative margin overlap).
8. **Closing Footer (`.closing-section`) — Scroll Reveal:**
   - *UX Purpose:* Provide a gentle closing cadence.
   - `.closing-text` and `.closing-names` fade up while `.closing-dove--left` and `.closing-dove--right` glide softly inward.
9. **Interactive & Subpage Transitions (`styles.css` + `app.js`):**
   - **Gallery Lightbox (`#lightboxModal`):** Gentle fade-in of backdrop + `scale: 0.95 -> 1` on `#lightboxImg` when opened.
   - **Wedding Gift (`gift.html`):** Calm entrance on `.subpage-gift-stage` + smooth `opacity` & `y: 10 -> 0` reveal whenever `setGiftView(mode)` switches between Intro, Bank, and QRIS panels.
   - **RSVP (`rsvp.html`):** Calm entrance on `.subpage-rsvp-stage` + smooth reveal of `#rsvpSuccessCard` upon submission.

---

## 5. Verification Plan

- Automated tests: `npm test` (`7/7` API & route checks pass).
- Build check: `npm run build:cf` succeeds and copies updated `index.html`, `gift.html`, `rsvp.html`, `styles.css`, `app.js` into `dist-cf/`.
- Manual / visual check: Verify in browser at desktop (`1280px`) and mobile (`393x852`), confirm no element stays hidden, no horizontal overflow occurs, hover states remain intact after GSAP `clearProps`, and `prefers-reduced-motion: reduce` disables motion cleanly.
