# Wedding Animations (GSAP + ScrollTrigger) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add calm, smooth scroll-triggered reveals and interaction transitions across `index.html`, `gift.html`, and `rsvp.html` using GSAP 3 + ScrollTrigger via CDN with full progressive enhancement.

**Architecture:** Load `gsap@3.12.7` and `ScrollTrigger@3.12.7` via jsDelivr CDN (`defer`) on the three public HTML pages before `./app.js`. Keep all elements visible by default in CSS and run one-shot `gsap.from(...)` choreography in `app.js` only when GSAP is available and `prefers-reduced-motion: reduce` is not active, clearing inline transform/opacity props on completion so existing CSS hover states and mobile `100dvh` layouts remain intact.

**Tech Stack:** Vanilla JS (`app.js`), CSS3 (`styles.css`), GSAP 3.12.7 + ScrollTrigger 3.12.7 (CDN), Node.js test runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-12-15-wedding-animations-design.md`

## Global Constraints

- Do not hide elements at `opacity: 0` in CSS before GSAP runs (progressive enhancement if CDN fails).
- Respect `@media (prefers-reduced-motion: reduce)`: disable all GSAP animations when reduced motion is preferred.
- Animate only GPU-composited properties (`opacity`, `x`, `y`, `scale`); never animate layout properties (`width`, `height`, `top`, `left`, `margin`).
- Use `once: true` on all `ScrollTrigger` instances and `clearProps: "transform,opacity"` after tweens finish so CSS `:hover` and responsive transforms work cleanly.
- Preserve `.hero-couple` horizontal centering (`transform: translateX(-50%)`) by passing `xPercent: -50` when tweening `.hero-couple`.
- Keep `scripts/build-cf-assets.mjs` working with zero bundler on public pages; update `docs/ARCHITECTURE.md` per `AGENTS.md`.

## Review Focus

- **CDN script load failure / offline mobile:** All sections, subpages, lightbox, gift tabs, and RSVP success card must remain 100% visible and functional when `window.gsap` is undefined.
- **`.hero-couple` horizontal alignment:** Animating `.hero-couple` must not shift it off-center (`translateX(-50%)` must be preserved during and after the tween).
- **Reduced motion preference:** When `(prefers-reduced-motion: reduce)` matches, `initAnimations()` must exit immediately with zero tweens.
- **Rapid tab switching on `gift.html`:** Repeatedly clicking `Via Bank` / `Via Qris` must kill or overwrite prior panel tweens (`gsap.killTweensOf(panel)`) so panels never get stuck half-transparent.
- **Mobile `100dvh` overflow:** Horizontal dove glides (`x: -20 / +20`) must not trigger horizontal scrollbar on `393px` viewports (`overflow-x: hidden` on `.page` / `.parchment-band` or clean bounds).

---

### Task 1: Load GSAP CDN Scripts on Public Pages & Add Reduced-Motion CSS Guard

**Files:**
- Modify: `index.html:214-219`
- Modify: `gift.html:89-93`
- Modify: `rsvp.html:112-116`
- Modify: `styles.css:1570-1580`
- Test: `server/tests/api.test.mjs`

**Interfaces:**
- Produces: Global `window.gsap` and `window.ScrollTrigger` loaded with `defer` before `./app.js` on `index.html`, `gift.html`, and `rsvp.html`.

- [ ] **Step 1: Add failing assertion in `server/tests/api.test.mjs` verifying GSAP + ScrollTrigger CDN tags on `/`, `/gift.html`, and `/rsvp.html`**

Add a test case verifying that `/`, `/gift.html`, and `/rsvp.html` HTML responses contain `gsap.min.js`, `ScrollTrigger.min.js`, and `./app.js`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/tests/api.test.mjs`
Expected: FAIL because the HTML pages do not include GSAP CDN `<script>` tags yet.

- [ ] **Step 3: Add `defer` GSAP + ScrollTrigger `<script>` tags in `index.html`, `gift.html`, `rsvp.html`, and `@media (prefers-reduced-motion: reduce)` guard in `styles.css`**

Insert right before `<script src="./app.js"></script>` in all three HTML files:
```html
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js" defer></script>
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/ScrollTrigger.min.js" defer></script>
  <script src="./app.js" defer></script>
```
And append `@media (prefers-reduced-motion: reduce)` rule in `styles.css` disabling CSS transitions/animations cleanly.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test server/tests/api.test.mjs`
Expected: PASS (`8/8` tests pass).

- [ ] **Step 5: Commit**

```bash
git add index.html gift.html rsvp.html styles.css server/tests/api.test.mjs
git commit -m "feat: load GSAP 3 and ScrollTrigger CDN on public wedding pages"
```

---

### Task 2: Implement Calm Scroll Choreography & Interaction Transitions in `app.js`

**Files:**
- Modify: `app.js:1-201`
- Test: `server/tests/api.test.mjs` (syntax + static verification)

**Interfaces:**
- Consumes: `window.gsap`, `window.ScrollTrigger` from Task 1.
- Produces: `initAnimations()` (scroll + hero + subpage reveals), `animateReveal(el, vars)` helper, and GSAP transitions inside `openModal(modal)`, `setGiftView(mode)`, and RSVP success reveal.

- [ ] **Step 1: Inspect `app.js` lines around `openModal`, `setGiftView`, and `rsvpSuccessCard` and check syntax**

Run: `node --check app.js`
Expected: Exit code 0.

- [ ] **Step 2: Implement `prefersReducedMotion()` guard, `animateSection()` one-shot ScrollTrigger helper, and hero/section/subpage choreography in `app.js`**

Implement in `app.js`:
- `const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;`
- `const canAnimate = () => Boolean(!prefersReducedMotion && window.gsap);`
- Wrap `initAnimations()` inside `DOMContentLoaded` (or run directly since `app.js` is `defer`):
  - Register `ScrollTrigger` if `window.ScrollTrigger` is present.
  - Hero on-load timeline: `.hero-subtitle`, `.hero-title` (`y: 16`, `opacity: 0`, `duration: 0.8`, `stagger: 0.12`), and `.hero-couple` (`y: 18`, `opacity: 0`, `xPercent: -50`, `duration: 0.9`, `clearProps: "transform,opacity"`).
  - One-shot ScrollTrigger sections (`start: "top 86%"`, `once: true`, `ease: "power2.out"`, `clearProps: "transform,opacity"`):
    - `.date-band`: `.date-center` (`y: 18`), `.dove--left` (`x: -20`), `.dove--right` (`x: 20`).
    - `#couple`: `.section-script-title` (`y: 16`), `.couple-card` (`y: 22`, `stagger: 0.16`).
    - `.quote-band`: `.arabic-quote`, `.quote-translation` (`y: 16`, `stagger: 0.14`).
    - `#gallery`: `.section-script-title` (`y: 16`), `.gallery-item` (`y: 20`, `scale: 0.97`, `stagger: 0.08`).
    - `#schedule`: `.schedule-card` (`y: 22`, `stagger: 0.16`).
    - `#rsvp`: `.rsvp-cta-visual`, `.rsvp-cta-copy` (`y: 18`, `stagger: 0.14`).
    - `#gift`: `.gift-title`, `.envelope-btn`, `.gift-message` (`y: 14`, `stagger: 0.12`) and `.gift-dove` (`opacity: 0`, `duration: 0.8` without altering negative `margin-bottom`).
    - `.closing-section`: `.closing-text`, `.closing-names` (`y: 14`), `.closing-dove--left` (`x: -16`), `.closing-dove--right` (`x: 16`).
  - Subpages: `.subpage-gift-stage` and `.subpage-rsvp-stage` calm entrance (`y: 14`, `opacity: 0`, `duration: 0.7`).
  - Interaction transitions (guarded by `canAnimate()`, calling `gsap.killTweensOf(el)` first):
    - `openModal(lightboxModal)`: fade backdrop `opacity: 0 -> 1` (`0.25s`) and `#lightboxImg` `scale: 0.95 -> 1, opacity: 0 -> 1` (`0.35s`).
    - `setGiftView(mode)`: animate visible panel `opacity: 0 -> 1, y: 10 -> 0` (`0.35s`, `clearProps: "transform,opacity"`).
    - `rsvpSuccessCard`: animate `opacity: 0 -> 1, y: 12 -> 0` (`0.4s`, `clearProps: "transform,opacity"`) when shown.

- [ ] **Step 3: Verify JS syntax, tests, and Cloudflare asset build**

Run: `node --check app.js && npm test && npm run build:cf`
Expected: `node --check` exits 0, `npm test` passes (`8/8`), `npm run build:cf` outputs `[build-cf-assets] Built static assets to .../dist-cf`.

- [ ] **Step 4: Commit**

```bash
git add app.js
git commit -m "feat: add calm GSAP ScrollTrigger choreography and UI transitions"
```

---

### Task 3: Update Architecture Documentation & Final Verification

**Files:**
- Modify: `docs/ARCHITECTURE.md`

- [ ] **Step 1: Update `docs/ARCHITECTURE.md` to document the GSAP 3 + ScrollTrigger CDN animation layer, progressive enhancement fallback, and `prefers-reduced-motion` support**

- [ ] **Step 2: Run full verification suite and verify `dist-cf/` contents**

Run: `npm test && npm run build:cf && ls -la dist-cf`
Expected: `8/8` tests pass and `dist-cf/` contains updated `index.html`, `gift.html`, `rsvp.html`, `styles.css`, `app.js`.

- [ ] **Step 3: Commit and push to `origin main` (per `AGENTS.md`)**

```bash
git add docs/ARCHITECTURE.md docs/superpowers/
git commit -m "docs: document GSAP ScrollTrigger animation architecture"
git push origin main
```
