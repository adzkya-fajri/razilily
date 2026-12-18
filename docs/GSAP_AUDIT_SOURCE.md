# Audit Source Implementasi Animasi GSAP + ScrollTrigger

Dokumen ini berisi cuplikan kode asli (*verbatim*) beserta nomor baris untuk seluruh implementasi animasi **GSAP 3.12.7 + ScrollTrigger** pada proyek `thewedding01`, tanpa mengubah kode sumber apa pun.

---

## 1. Kode GSAP & ScrollTrigger di `app.js`

### 1.1 Guard `prefersReducedMotion` & `canAnimate` (`app.js:7-9`)
```javascript
7:   const prefersReducedMotion =
8:     window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
9:   const canAnimate = () => Boolean(!prefersReducedMotion && window.gsap);
```

### 1.2 Animasi Lightbox Modal (`app.js:21-53`)
```javascript
21:   function openModal(modal) {
22:     if (!modal) return;
23:     modal.hidden = false;
24:     document.body.style.overflow = "hidden";
25:     if (canAnimate()) {
26:       window.gsap.killTweensOf(modal);
27:       window.gsap.fromTo(
28:         modal,
29:         { opacity: 0 },
30:         { opacity: 1, duration: 0.25, ease: "power2.out", clearProps: "opacity" },
31:       );
32:       const img = modal.querySelector(".lightbox-img");
33:       if (img) {
34:         window.gsap.killTweensOf(img);
35:         window.gsap.fromTo(
36:           img,
37:           { opacity: 0, scale: 0.95 },
38:           { opacity: 1, scale: 1, duration: 0.35, ease: "power2.out", clearProps: "transform,opacity" },
39:         );
40:       }
41:     }
42:   }
43: 
44:   function closeModal(modal) {
45:     if (!modal) return;
46:     if (window.gsap) {
47:       window.gsap.killTweensOf(modal);
48:       const img = modal.querySelector(".lightbox-img");
49:       if (img) window.gsap.killTweensOf(img);
50:     }
51:     modal.hidden = true;
52:     document.body.style.overflow = "";
53:   }
```

### 1.3 Animasi Interaksi Tab Wedding Gift (`app.js:63-108`)
```javascript
63:   if (giftTabs.length && introPanel && bankPanel && qrisPanel) {
64:     function setGiftView(mode, animate = true) {
65:       giftTabs.forEach((t) => {
66:         const active = t.dataset.giftTab === mode;
67:         t.classList.toggle("is-active", active);
68:         t.setAttribute("aria-selected", String(active));
69:       });
70:       introPanel.hidden = mode !== "intro";
71:       bankPanel.hidden = mode !== "bank";
72:       qrisPanel.hidden = mode !== "qris";
73: 
74:       if (animate && canAnimate()) {
75:         const activePanel = mode === "intro" ? introPanel : mode === "bank" ? bankPanel : qrisPanel;
76:         window.gsap.killTweensOf(activePanel);
77:         window.gsap.fromTo(
78:           activePanel,
79:           { opacity: 0, y: 10, scale: 0.96 },
80:           { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "power2.out", clearProps: "transform,opacity" },
81:         );
82:       }
83:     }
84: 
85:     setGiftView("intro", false);
86: 
87:     giftTabs.forEach((tab) => {
88:       tab.addEventListener("click", () => {
89:         if (canAnimate()) {
90:           window.gsap.killTweensOf(tab);
91:           window.gsap.fromTo(
92:             tab,
93:             { scale: 0.96 },
94:             {
95:               scale: 1,
96:               duration: 0.28,
97:               ease: "power2.out",
98:               onStart: () => tab.classList.add("gsap-animating"),
99:               onComplete: () => {
100:                 tab.classList.remove("gsap-animating");
101:                 window.gsap.set(tab, { clearProps: "transform" });
102:               },
103:             },
104:           );
105:         }
106:         setGiftView(tab.dataset.giftTab, true);
107:       });
108:     });
```

### 1.4 Animasi Kartu Sukses RSVP (`app.js:203-215`)
```javascript
203:         if (rsvpSuccessCard && rsvpSuccessMessage) {
204:           rsvpSuccessMessage.textContent = successMsg;
205:           rsvpForm.hidden = true;
206:           rsvpSuccessCard.hidden = false;
207:           if (canAnimate()) {
208:             window.gsap.killTweensOf(rsvpSuccessCard);
209:             window.gsap.fromTo(
210:               rsvpSuccessCard,
211:               { opacity: 0, y: 12 },
212:               { opacity: 1, y: 0, duration: 0.4, ease: "power2.out", clearProps: "transform,opacity" },
213:             );
214:           }
215:         }
```

### 1.5 `initAnimations`, `parseStartRatio`, `setAnimatingClass`, `attachBidirectionalScroll`, `revealOnScroll`, & Event Listener `load`/`pageshow`/lazy (`app.js:263-597`)
```javascript
263:   // =========================================================
264:   // CALM SCROLL & ENTRANCE ANIMATIONS (GSAP + ScrollTrigger)
265:   // =========================================================
266:   function initAnimations() {
267:     if (!canAnimate()) return;
268:     const gsap = window.gsap;
269:     if (window.ScrollTrigger) {
270:       gsap.registerPlugin(window.ScrollTrigger);
271:       window.ScrollTrigger.config({ ignoreMobileResize: true });
272:     }
273: 
274:     function parseStartRatio(startStr) {
275:       const m = typeof startStr === "string" ? startStr.match(/(\d+(?:\.\d+)?)%/) : null;
276:       return m ? Number(m[1]) / 100 : 0.86;
277:     }
278: 
279:     function setAnimatingClass(targets, active) {
280:       gsap.utils.toArray(targets).forEach((el) => {
281:         el?.classList?.toggle("gsap-animating", active);
282:       });
283:     }
284: 
285:     function attachBidirectionalScroll(triggerEl, tween, start = "top 86%") {
286:       if (!window.ScrollTrigger || !triggerEl || !tween) return;
287:       const startRatio = parseStartRatio(start);
288:       const playIfPaused = () => {
289:         if (tween.paused() && tween.progress() === 0) {
290:           tween.restart(true);
291:         }
292:       };
293: 
294:       const initialRect = triggerEl.getBoundingClientRect();
295:       const isCurrentlyVisible =
296:         initialRect.top <= window.innerHeight * startRatio && initialRect.bottom > 0;
297:       if (isCurrentlyVisible) {
298:         tween.restart(true);
299:       } else {
300:         tween.pause(0);
301:         setAnimatingClass(tween.targets(), false);
302:       }
303: 
304:       window.ScrollTrigger.create({
305:         trigger: triggerEl,
306:         start,
307:         end: "bottom top",
308:         onEnter: playIfPaused,
309:         onEnterBack: playIfPaused,
310:         onLeave: () => {
311:           tween.pause(0);
312:           setAnimatingClass(tween.targets(), false);
313:         },
314:         onRefresh: (self) => {
315:           if (self.isActive) {
316:             playIfPaused();
317:           }
318:         },
319:       });
320:       window.ScrollTrigger.create({
321:         trigger: triggerEl,
322:         start: "top bottom",
323:         onLeaveBack: () => {
324:           const rect = triggerEl.getBoundingClientRect();
325:           if (rect.top >= window.innerHeight) {
326:             tween.pause(0);
327:             setAnimatingClass(tween.targets(), false);
328:           }
329:         },
330:       });
331:     }
332: 
333:     function revealOnScroll(triggerElOrSelector, targetElOrSelector, vars = {}) {
334:       const triggerEl =
335:         typeof triggerElOrSelector === "string"
336:           ? document.querySelector(triggerElOrSelector)
337:           : triggerElOrSelector;
338:       const targets = gsap.utils.toArray(targetElOrSelector);
339:       if (!triggerEl || !targets.length) return;
340:       const { start = "top 86%", onStart, onComplete, ...tweenVars } = vars;
341:       const tween = gsap.from(targets, {
342:         opacity: 0,
343:         duration: 1.1,
344:         ease: "power2.out",
345:         paused: true,
346:         ...tweenVars,
347:         onStart: () => {
348:           setAnimatingClass(targets, true);
349:           onStart?.();
350:         },
351:         onComplete: () => {
352:           setAnimatingClass(targets, false);
353:           gsap.set(targets, { clearProps: "transform" });
354:           onComplete?.();
355:         },
356:       });
357:       attachBidirectionalScroll(triggerEl, tween, start);
358:     }
359: 
360:     const heroEl = document.querySelector(".hero");
361:     if (heroEl) {
362:       gsap.from([".hero-subtitle", ".hero-title"], {
363:         opacity: 0,
364:         y: 22,
365:         duration: 1.05,
366:         stagger: 0.14,
367:         ease: "power2.out",
368:         clearProps: "transform,opacity",
369:       });
370:       if (document.querySelector(".hero-couple")) {
371:         gsap.from(".hero-couple", {
372:           opacity: 0,
373:           y: 24,
374:           xPercent: -50,
375:           duration: 1.15,
376:           delay: 0.15,
377:           ease: "power2.out",
378:           clearProps: "transform,opacity",
379:         });
380:       }
381:     }
382: 
383:     revealOnScroll(".date-band", ".date-center", { y: 26, start: "top 90%" });
384:     revealOnScroll(".date-band", ".dove--left", { x: -32, y: 10, duration: 1.2, start: "top 90%" });
385:     revealOnScroll(".date-band", ".dove--right", { x: 32, y: 10, duration: 1.2, start: "top 90%" });
386: 
387:     revealOnScroll("#couple", "#couple .section-script-title", { y: 24 });
388:     gsap.utils.toArray("#couple .couple-card").forEach((card, idx) => {
389:       const frame = card.querySelector(".arch-frame");
390:       const photo = card.querySelector(".couple-photo");
391:       const textEls = card.querySelectorAll(".couple-name, .couple-parents");
392:       if (frame) {
393:         const frameTween = gsap.fromTo(
394:           frame,
395:           { clipPath: "inset(16% 0% 0% 0%)" },
396:           {
397:             clipPath: "inset(0% 0% 0% 0%)",
398:             duration: 1.1,
399:             delay: idx * 0.08,
400:             ease: "power2.out",
401:             paused: true,
402:             onComplete: () => gsap.set(frame, { clearProps: "clipPath" }),
403:           },
404:         );
405:         attachBidirectionalScroll(card, frameTween, "top 90%");
406:       }
407:       if (photo) {
408:         revealOnScroll(card, photo, { scale: 1.05, duration: 1.2, delay: idx * 0.08, start: "top 90%" });
409:       }
410:       if (textEls.length) {
411:         revealOnScroll(card, textEls, {
412:           y: 20,
413:           stagger: 0.1,
414:           delay: 0.12 + idx * 0.08,
415:           start: "top 90%",
416:         });
417:       }
418:     });
419: 
420:     const quoteBand = document.querySelector(".quote-band");
421:     const arabicQuote = document.querySelector(".arabic-quote");
422:     if (quoteBand && arabicQuote) {
423:       const quoteTween = gsap.fromTo(
424:         arabicQuote,
425:         { opacity: 0, y: 18, filter: "blur(4px)" },
426:         {
427:           opacity: 1,
428:           y: 0,
429:           filter: "blur(0px)",
430:           duration: 1.1,
431:           ease: "power2.out",
432:           paused: true,
433:           onStart: () => setAnimatingClass(arabicQuote, true),
434:           onComplete: () => {
435:             setAnimatingClass(arabicQuote, false);
436:             gsap.set(arabicQuote, { clearProps: "transform,filter" });
437:           },
438:         },
439:       );
440:       attachBidirectionalScroll(quoteBand, quoteTween, "top 90%");
441:     }
442:     revealOnScroll(".quote-band", ".quote-translation", {
443:       y: 20,
444:       duration: 1.1,
445:       delay: 0.22,
446:       start: "top 90%",
447:     });
448: 
449:     revealOnScroll("#gallery", "#gallery .section-script-title", { y: 24, start: "top 90%" });
450:     gsap.utils.toArray("#gallery .gallery-row").forEach((row) => {
451:       const items = row.querySelectorAll(".gallery-item");
452:       const imgs = row.querySelectorAll(".gallery-item img");
453:       if (items.length) {
454:         const itemsTween = gsap.fromTo(
455:           items,
456:           { opacity: 0, y: 24, clipPath: "inset(12% 0% 0% 0%)" },
457:           {
458:             opacity: 1,
459:             y: 0,
460:             clipPath: "inset(0% 0% 0% 0%)",
461:             stagger: 0.12,
462:             duration: 1.1,
463:             ease: "power2.out",
464:             paused: true,
465:             onStart: () => setAnimatingClass(items, true),
466:             onComplete: () => {
467:               setAnimatingClass(items, false);
468:               gsap.set(items, { clearProps: "transform,clipPath" });
469:             },
470:           },
471:         );
472:         attachBidirectionalScroll(row, itemsTween, "top 90%");
473:       }
474:       if (imgs.length) {
475:         const imgsTween = gsap.from(imgs, {
476:           scale: 1.05,
477:           stagger: 0.12,
478:           duration: 1.15,
479:           ease: "power2.out",
480:           paused: true,
481:           onStart: () => setAnimatingClass(imgs, true),
482:           onComplete: () => {
483:             setAnimatingClass(imgs, false);
484:             gsap.set(imgs, { clearProps: "transform" });
485:           },
486:         });
487:         attachBidirectionalScroll(row, imgsTween, "top 90%");
488:       }
489:     });
490: 
491:     gsap.utils.toArray("#schedule .schedule-card").forEach((card, idx) => {
492:       const illus = card.querySelector(".schedule-illus");
493:       const details = card.querySelectorAll(".schedule-title, .schedule-time, .btn-pill");
494:       if (illus) {
495:         revealOnScroll(card, illus, { y: 18, scale: 0.96, duration: 1.05, delay: idx * 0.08, start: "top 90%" });
496:       }
497:       if (details.length) {
498:         revealOnScroll(card, details, {
499:           y: 20,
500:           stagger: 0.1,
501:           delay: 0.14 + idx * 0.08,
502:           duration: 1.0,
503:           start: "top 90%",
504:         });
505:       }
506:     });
507: 
508:     revealOnScroll("#rsvp", "#rsvp .rsvp-cta-visual", { x: -22, y: 20, duration: 1.1, start: "top 90%" });
509:     revealOnScroll("#rsvp", "#rsvp .rsvp-cta-copy", {
510:       x: 22,
511:       y: 20,
512:       duration: 1.1,
513:       delay: 0.1,
514:       start: "top 90%",
515:     });
516: 
517:     revealOnScroll("#gift", "#gift .gift-title", { y: 20, start: "top 90%" });
518:     revealOnScroll("#gift", "#gift .gift-dove", { y: -16, duration: 1.1, start: "top 90%" });
519:     revealOnScroll("#gift", "#gift .envelope-btn", {
520:       y: 22,
521:       scale: 0.94,
522:       duration: 1.05,
523:       delay: 0.12,
524:       start: "top 90%",
525:     });
526:     revealOnScroll("#gift", "#gift .gift-message", {
527:       y: 18,
528:       duration: 1.05,
529:       delay: 0.2,
530:       start: "top 90%",
531:     });
532: 
533:     revealOnScroll(".closing-section", ".closing-text", { y: 20, start: "top 92%" });
534:     revealOnScroll(".closing-section", ".closing-names", {
535:       y: 20,
536:       scale: 0.96,
537:       delay: 0.12,
538:       start: "top 92%",
539:     });
540:     revealOnScroll(".closing-section", ".closing-dove--left", { x: -24, y: 8, start: "top 92%" });
541:     revealOnScroll(".closing-section", ".closing-dove--right", { x: 24, y: 8, start: "top 92%" });
542: 
543:     gsap.utils.toArray(".floral-corner").forEach((floral) => {
544:       const floralTween = gsap.fromTo(
545:         floral,
546:         { opacity: 0 },
547:         {
548:           opacity: 1,
549:           duration: 1.1,
550:           ease: "power2.out",
551:           paused: true,
552:         },
553:       );
554:       attachBidirectionalScroll(floral.parentElement || floral, floralTween, "top 92%");
555:     });
556: 
557:     if (document.querySelector(".subpage-gift-stage")) {
558:       gsap.from(".subpage-gift-stage", {
559:         opacity: 0,
560:         y: 14,
561:         duration: 0.7,
562:         ease: "power2.out",
563:         clearProps: "transform,opacity",
564:       });
565:     }
566:     if (document.querySelector(".subpage-rsvp-stage")) {
567:       gsap.from(".subpage-rsvp-stage", {
568:         opacity: 0,
569:         y: 14,
570:         duration: 0.7,
571:         ease: "power2.out",
572:         clearProps: "transform,opacity",
573:       });
574:     }
575:   }
576: 
577:   initAnimations();
578: 
579:   if (window.ScrollTrigger) {
580:     let refreshTimer = null;
581:     const scheduleRefresh = () => {
582:       clearTimeout(refreshTimer);
583:       refreshTimer = setTimeout(() => {
584:         window.ScrollTrigger?.refresh();
585:       }, 150);
586:     };
587: 
588:     document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
589:       if (!img.complete) {
590:         img.addEventListener("load", scheduleRefresh, { once: true });
591:       }
592:     });
593: 
594:     window.addEventListener("load", () => window.ScrollTrigger?.refresh());
595:     window.addEventListener("pageshow", () => window.ScrollTrigger?.refresh());
596:   }
597: })();
```
---

## 2. Aturan CSS di `styles.css` yang Mengatur Elemen Target Animasi

> Catatan hasil pemindaian: properti `clip-path` dan `will-change` **tidak ada (0 kemunculan)** di `styles.css`. Seluruh aturan terkait `transform`, `scaleX`, `scaleY`, `opacity`, `filter`, `transition`, `svh`, dan `@media (prefers-reduced-motion: reduce)` tercantum utuh di bawah ini.

### 2.0 `.page` & `.gsap-animating` (`styles.css:84-93`)
```css
84: .page {
85:   width: 100%;
86:   margin: 0 auto;
87:   background-color: var(--surface-display);
88:   overflow-x: clip;
89: }
90: 
91: .gsap-animating {
92:   transition: none !important;
93: }
```

### 2.1 Hero, Date Band, & Floral Corner (`styles.css:111-232`)
```css
107: .hero {
108:   position: relative;
109:   height: clamp(480px, calc(367.4px + 28.65vw), 780px);
110:   display: flex;
111:   align-items: flex-start;
112:   justify-content: center;
113:   padding-top: clamp(56px, calc(31.9px + 6.11vw), 120px);
114:   text-align: center;
115:   overflow: hidden;
116:   background-color: var(--surface-display);
117: }
...
140: .hero-couple {
141:   position: absolute;
142:   left: 50%;
143:   bottom: clamp(22px, calc(12px + 2.4vw), 52px);
144:   transform: translateX(-50%);
145:   width: clamp(200px, calc(156.9px + 10.98vw), 320px);
146:   height: auto;
147:   object-fit: contain;
148:   z-index: 2;
149:   pointer-events: none;
150: }
...
196: .date-band {
197:   margin-top: clamp(-96px, calc(-14px - 5.5vw), -36px);
198:   padding-top: clamp(72px, calc(43.4px + 7.26vw), 148px);
199:   padding-bottom: clamp(56px, calc(38px + 4.58vw), 104px);
200: }
201: 
202: .floral-corner {
203:   position: absolute;
204:   width: clamp(110px, calc(68.7px + 10.51vw), 220px);
205:   pointer-events: none;
206:   z-index: 2;
207: }
208: 
209: .floral-corner--bl {
210:   left: -12px;
211:   bottom: clamp(-48px, calc(-15px - 2.29vw), -24px);
212: }
213: 
214: .floral-corner--br {
215:   right: -12px;
216:   bottom: clamp(-48px, calc(-15px - 2.29vw), -24px);
217:   transform: scaleX(-1);
218: }
219: 
220: .floral-corner--tl {
221:   left: -12px;
222:   bottom: clamp(-103px, calc(-63px - 2.8vw), -77px);
223:   z-index: 5;
224: }
225: 
226: .couple-section {
227:   z-index: 4;
228: }
```

### 2.2 Gallery Item (`styles.css:388-409`)
```css
388: .gallery-item {
389:   min-width: 0;
390:   width: 100%;
391:   padding: 0;
392:   border: 0;
393:   background: none;
394:   border-radius: var(--radius-xs);
395:   overflow: hidden;
396:   height: clamp(148px, calc(8.4px + 35.53vw), 520px);
397:   box-shadow: var(--shadow-card);
398:   transition: transform var(--duration-fast) var(--ease-out);
399: }
400: 
401: .gallery-item:hover {
402:   transform: translateY(-4px);
403: }
404: 
405: .gallery-item img {
406:   width: 100%;
407:   height: 100%;
408:   object-fit: cover;
409: }
```

### 2.3 Pill Button & Wedding Gift (`styles.css:513-536` & `637-674`)
```css
513: .btn-pill {
514:   display: inline-flex;
515:   align-items: center;
516:   justify-content: center;
517:   border: 0;
518:   border-radius: var(--radius-full);
519:   background-color: var(--brand-primary);
520:   color: var(--surface-white);
521:   font-family: var(--font-display-btn);
522:   text-decoration: none;
523:   transition:
524:     background-color var(--duration-fast) var(--ease-out),
525:     transform var(--duration-fast) var(--ease-out);
526: }
527: 
528: .btn-pill:hover {
529:   background-color: var(--brand-hover);
530:   transform: translateY(-2px);
531: }
532: 
533: .btn-pill:active {
534:   background-color: var(--brand-pressed);
535:   transform: translateY(0);
536: }
```
```css
637: .envelope-btn {
638:   position: relative;
639:   border: 0;
640:   background: transparent;
641:   padding: 0;
642:   width: clamp(150px, calc(48.6px + 25.8vw), 420px);
643:   justify-self: center;
644:   transform: rotate(var(--rotate-normal));
645:   transition: transform var(--duration-fast) var(--ease-out);
646: }
647: 
648: .envelope-btn:hover {
649:   transform: rotate(var(--rotate-hover)) scale(1.03);
650: }
651: 
652: .envelope-btn:active {
653:   transform: rotate(var(--rotate-click)) scale(0.98);
654: }
655: 
656: .envelope-img {
657:   width: 100%;
658:   max-width: 420px;
659:   height: auto;
660:   filter: drop-shadow(0 12px 24px rgba(6, 5, 5, 0.16));
661: }
662: 
663: .envelope-label {
664:   position: absolute;
665:   top: 37%;
666:   left: 50%;
667:   transform: translate(-50%, -50%) rotate(-10deg);
668:   font-family: var(--font-serif);
669:   font-size: clamp(14px, calc(10.6px + 0.86vw), 23px);
670:   font-weight: 500;
671:   color: var(--text-primary);
672:   pointer-events: none;
673:   white-space: nowrap;
674: }
```

### 2.4 Modal Backdrop & Wood Method Button (`styles.css:713-727` & `804-820`)
```css
713: .modal-backdrop {
714:   position: fixed;
715:   inset: 0;
716:   z-index: 100;
717:   display: flex;
718:   align-items: center;
719:   justify-content: center;
720:   padding: var(--space-6);
721:   background: rgba(6, 5, 5, 0.62);
722:   backdrop-filter: blur(4px);
723: }
724: 
725: .modal-backdrop[hidden] {
726:   display: none;
727: }
```
```css
804: .wood-method-btn {
805:   display: flex;
806:   flex-direction: column;
807:   align-items: center;
808:   border: 0;
809:   background: transparent;
810:   padding: 0;
811:   transition: transform var(--duration-fast) var(--ease-out);
812: }
813: 
814: .wood-method-btn:hover {
815:   transform: translateY(-4px);
816: }
817: 
818: .wood-method-btn.is-active .wood-sign {
819:   filter: drop-shadow(0 0 12px rgba(107, 62, 34, 0.55));
820: }
```

### 2.5 Subpages (`gift.html` & `rsvp.html`, `styles.css:1218-1382`)
```css
1218: .subpage-body {
1219:   min-height: 100svh;
1220:   background-color: var(--surface-display);
1221: }
1222: 
1223: .subpage-shell {
1224:   min-height: 100svh;
1225:   display: flex;
1226:   align-items: stretch;
1227:   justify-content: center;
1228:   padding: 0;
1229: }
1230: 
1231: .subpage-card {
1232:   position: relative;
1233:   width: 100%;
1234:   min-height: 100svh;
1235:   padding: clamp(64px, calc(48px + 4.44vw), 112px) clamp(16px, calc(0px + 4.44vw), 64px) clamp(24px, calc(16px + 2.22vw), 48px);
1236:   background-color: var(--surface-display);
1237:   border-radius: 0;
1238:   display: flex;
1239:   flex-direction: column;
1240: }
...
1329: .subpage-gift-stage {
1330:   grid-template-columns: clamp(112px, calc(82.7px + 8.15vw), 200px) minmax(0, 1fr) clamp(112px, calc(82.7px + 8.15vw), 200px);
1331:   gap: clamp(12px, calc(4px + 2.22vw), 36px);
1332: }
1333: 
1334: .subpage-rsvp-wrap {
1335:   justify-content: center;
1336: }
1337: 
1338: .subpage-rsvp-stage {
1339:   width: min(100%, clamp(235px, calc(155px + 20.5vw), 460px));
1340: }
1341: 
1342: .subpage-card--rsvp {
1343:   padding: clamp(28px, 4.5svh, 72px) clamp(16px, 4vw, 64px) clamp(16px, 2.5svh, 32px);
1344: }
1345: 
1346: .subpage-card--rsvp .rsvp-figma-title {
1347:   margin-bottom: clamp(8px, 1.5svh, 18px);
1348: }
1349: 
1350: .subpage-card--rsvp .rsvp-form {
1351:   gap: clamp(6px, 1.1svh, 12px);
1352: }
1353: 
1354: .subpage-card--rsvp .form-group {
1355:   gap: clamp(2px, 0.4svh, 5px);
1356: }
1357: 
1358: .subpage-card--rsvp .form-label {
1359:   font-size: clamp(14px, 1.9svh, 18px);
1360: }
1361: 
1362: .subpage-card--rsvp .form-control--figma {
1363:   height: clamp(34px, 4.4svh, 42px);
1364:   font-size: clamp(14px, 1.8svh, 17px);
1365:   padding: 4px 12px;
1366: }
1367: 
1368: .subpage-card--rsvp .form-control--textarea {
1369:   height: auto;
1370:   min-height: clamp(50px, 6.8svh, 72px);
1371:   padding-block: 6px;
1372: }
1373: 
1374: .subpage-card--rsvp .btn-pill--md {
1375:   min-width: clamp(160px, 28vw, 220px);
1376:   height: clamp(38px, 4.8svh, 48px);
1377:   font-size: clamp(16px, 2svh, 19px);
1378: }
1379: 
1380: .subpage-card--rsvp .subpage-footer-action {
1381:   margin-top: clamp(8px, 1.4svh, 18px);
1382: }
```

### 2.6 Mobile `svh` Layout & `@media (prefers-reduced-motion: reduce)` (`styles.css:1453-1730`)
```css
1453: @media (max-width: 768px) {
1454:   body {
1455:     overflow-x: hidden;
1456:   }
1457: 
1458:   /* Screen 1: Hero + Date Band = 100svh (no peeking of next section) */
1459:   .hero {
1460:     height: 76svh;
1461:     padding-top: 11svh;
1462:     background: linear-gradient(90deg, #d7cec9 0%, #c8c7c2 50%, #d7cec9 100%);
1463:   }
1464:   .hero-bg {
1465:     top: auto;
1466:     bottom: 0;
1467:     height: auto;
1468:     object-fit: contain;
1469:     object-position: center bottom;
1470:     -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 24%);
1471:     mask-image: linear-gradient(to bottom, transparent 0%, black 24%);
1472:   }
1473:   .hero-couple {
1474:     width: clamp(140px, 38vw, 200px);
1475:     bottom: 7.5svh;
1476:   }
1477:   .date-band {
1478:     min-height: 33svh;
1479:     margin-top: -9svh;
1480:     padding-top: 7svh;
1481:     padding-bottom: 4svh;
1482:     display: flex;
1483:     align-items: center;
1484:   }
1485: 
1486:   /* Screen 2: The Groom & The Bride = 100svh */
1487:   .couple-section {
1488:     min-height: 100svh;
1489:     display: flex;
1490:     align-items: center;
1491:     padding-block: 10px;
1492:   }
1493:   .couple-section .section-script-title {
1494:     font-size: clamp(30px, 4.5svh, 42px);
1495:     margin-bottom: clamp(6px, 1.2svh, 12px);
1496:   }
1497:   .couple-grid {
1498:     grid-template-columns: 1fr;
1499:     gap: clamp(10px, 1.6svh, 16px);
1500:   }
1501:   .couple-photo {
1502:     width: clamp(118px, 17svh, 165px);
1503:   }
1504:   .couple-name {
1505:     margin: 4px 0 2px;
1506:     font-size: clamp(26px, 3.6svh, 34px);
1507:   }
1508:   .couple-parents {
1509:     font-size: clamp(14px, 1.9svh, 18px);
1510:     line-height: 1.25;
1511:   }
1512: 
1513:   /* Screen 3: Doa / Quote Band = 100svh */
1514:   .quote-band {
1515:     min-height: 100svh;
1516:     padding-block: clamp(48px, 8svh, 80px);
1517:     display: flex;
1518:     align-items: center;
1519:   }
1520:   .arabic-quote {
1521:     font-size: clamp(22px, 3.2svh, 30px);
1522:   }
1523:   .quote-translation {
1524:     font-size: clamp(16px, 2.3svh, 22px);
1525:   }
1526: 
1527:   /* Screen 4: Our Gallery = 100svh (all 6 photos fit inside 1 viewport) */
1528:   .gallery-section {
1529:     min-height: 100svh;
1530:     display: flex;
1531:     align-items: center;
1532:     padding-block: clamp(16px, 3svh, 32px);
1533:   }
1534:   .gallery-section .section-script-title {
1535:     margin-bottom: clamp(12px, 2svh, 20px);
1536:   }
1537:   .gallery-stack {
1538:     gap: clamp(8px, 1.4svh, 14px);
1539:   }
1540:   .gallery-row {
1541:     gap: clamp(8px, 1.4svh, 14px);
1542:   }
1543:   .gallery-row--1-2 {
1544:     grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
1545:   }
1546:   .gallery-row--2-1 {
1547:     grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
1548:   }
1549:   .gallery-item {
1550:     height: clamp(120px, 34vw, 260px);
1551:     box-shadow: var(--shadow-card);
1552:   }
1553:   .gallery-item img {
1554:     object-fit: cover;
1555:   }
1556: 
1557:   /* Screen 5: Schedule (Ceremony & Reception) = 100svh */
1558:   .schedule-band {
1559:     min-height: 100svh;
1560:     padding-block: clamp(24px, 4svh, 48px);
1561:     display: flex;
1562:     align-items: center;
1563:   }
1564:   .schedule-grid {
1565:     grid-template-columns: 1fr;
1566:     gap: clamp(24px, 4svh, 36px);
1567:   }
1568:   .schedule-illus {
1569:     height: clamp(100px, 16.5svh, 155px);
1570:     margin-bottom: clamp(6px, 1svh, 12px);
1571:   }
1572:   .schedule-title {
1573:     font-size: clamp(20px, 2.8svh, 26px);
1574:     margin-bottom: 2px;
1575:   }
1576:   .schedule-time {
1577:     font-size: clamp(24px, 3.3svh, 30px);
1578:     margin-bottom: clamp(8px, 1.4svh, 16px);
1579:   }
1580:   .schedule-card .btn-pill--sm {
1581:     min-width: 150px;
1582:     height: clamp(38px, 5svh, 46px);
1583:     padding-inline: 22px;
1584:     font-size: clamp(15px, 2svh, 18px);
1585:   }
1586: 
1587:   /* Screen 6: RSVP CTA + Wedding Gift = 100svh combined (Footer sits below) */
1588:   .rsvp-cta-section {
1589:     min-height: 36svh;
1590:     display: flex;
1591:     align-items: center;
1592:     padding-block: clamp(12px, 2svh, 22px);
1593:   }
1594:   .rsvp-cta-grid,
1595:   .gift-body,
1596:   .form-row {
1597:     grid-template-columns: 1fr;
1598:     gap: 8px;
1599:   }
1600:   .rsvp-dove-img {
1601:     width: clamp(105px, 14.5svh, 145px);
1602:   }
1603:   .rsvp-cta-copy {
1604:     align-items: center;
1605:     text-align: center;
1606:     gap: 8px;
1607:   }
1608:   .rsvp-cta-text {
1609:     font-size: clamp(16px, 2.2svh, 20px);
1610:   }
1611:   .btn-pill--lg {
1612:     min-width: 158px;
1613:     height: clamp(40px, 5.2svh, 50px);
1614:     font-size: clamp(16px, 2.1svh, 19px);
1615:   }
1616:   .gift-band {
1617:     min-height: 64svh;
1618:     display: flex;
1619:     align-items: center;
1620:     padding-top: clamp(14px, 2.2svh, 24px);
1621:     padding-bottom: clamp(28px, 4.5svh, 48px);
1622:   }
1623:   .gift-header {
1624:     flex-direction: column-reverse;
1625:     margin-bottom: 0;
1626:     position: relative;
1627:     z-index: 2;
1628:   }
1629:   .gift-title {
1630:     position: relative;
1631:     z-index: 3;
1632:     margin-bottom: -16px;
1633:     font-size: clamp(30px, 4.2svh, 40px);
1634:   }
1635:   .gift-dove {
1636:     width: clamp(105px, 15svh, 145px);
1637:     margin-top: 0;
1638:     margin-bottom: clamp(-74px, -9.2svh, -56px);
1639:     position: relative;
1640:     z-index: 2;
1641:     pointer-events: none;
1642:   }
1643:   .gift-body {
1644:     gap: 6px;
1645:     position: relative;
1646:     z-index: 3;
1647:   }
1648:   .gift-message {
1649:     font-size: clamp(14px, 2svh, 18px);
1650:     line-height: 1.35;
1651:     text-align: center;
1652:   }
1653:   .envelope-btn {
1654:     order: -1;
1655:     margin-inline: auto;
1656:     width: clamp(125px, 17svh, 160px);
1657:     position: relative;
1658:     z-index: 3;
1659:   }
1660:   .closing-section {
1661:     margin-top: 0;
1662:     padding-block: clamp(20px, 4svh, 36px);
1663:   }
1664:   .closing-text {
1665:     font-size: clamp(16px, 2.2svh, 20px);
1666:   }
1667:   .closing-names {
1668:     font-size: clamp(28px, 4svh, 38px);
1669:   }
1670:   .closing-dove {
1671:     width: clamp(52px, 7.5svh, 76px);
1672:   }
...
1721: @media (prefers-reduced-motion: reduce) {
1722:   *,
1723:   *::before,
1724:   *::after {
1725:     animation-duration: 0.01ms !important;
1726:     animation-iteration-count: 1 !important;
1727:     transition-duration: 0.01ms !important;
1728:     scroll-behavior: auto !important;
1729:   }
1730: }
```

---

## 3. Tag `<script>` GSAP & `app.js` serta Daftar Elemen Target

### 3.1 Tag `<script>` Verbatim

**`index.html:218-220`**
```html
218:   <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js" defer></script>
219:   <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/ScrollTrigger.min.js" defer></script>
220:   <script src="./app.js" defer></script>
```

**`gift.html:91-92`**
```html
91:   <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js" defer></script>
92:   <script src="./app.js" defer></script>
```

**`rsvp.html:116-117`**
```html
116:   <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js" defer></script>
117:   <script src="./app.js" defer></script>
```

### 3.2 Daftar Semua Class/ID Elemen Target GSAP & Keberadaannya

| Selector / Elemen Target | `index.html` | `gift.html` | `rsvp.html` | Baris di `app.js` |
|---|:---:|:---:|:---:|---|
| `#lightboxModal` / `.lightbox-img` | Ada | — | — | `2, 26-40` |
| `[data-gift-tab]`, `#giftPanelIntro`, `#giftPanelBank`, `#giftPanelQris` | — | Ada | — | `53-93` |
| `#rsvpSuccessCard` | — | — | Ada | `126, 194-200` |
| `.hero`, `.hero-subtitle`, `.hero-title`, `.hero-couple` | Ada | — | — | `314-335` |
| `.date-band`, `.date-center`, `.dove--left`, `.dove--right` | Ada | — | — | `337-339` |
| `#couple`, `#couple .section-script-title`, `#couple .couple-card`, `.arch-frame`, `.couple-photo`, `.couple-name`, `.couple-parents` | Ada | — | — | `341-370` |
| `.quote-band`, `.arabic-quote`, `.quote-translation` | Ada | — | — | `372-393` |
| `#gallery`, `#gallery .section-script-title`, `#gallery .gallery-row`, `.gallery-item`, `.gallery-item img` | Ada | — | — | `395-423` |
| `#schedule .schedule-card`, `.schedule-illus`, `.schedule-title`, `.schedule-time`, `.btn-pill` | Ada | — | — | `425-440` |
| `#rsvp`, `#rsvp .rsvp-cta-visual`, `#rsvp .rsvp-cta-copy` | Ada | — | — | `442-449` |
| `#gift`, `#gift .gift-title`, `#gift .gift-dove`, `#gift .envelope-btn`, `#gift .gift-message` | Ada | — | — | `451-465` |
| `.closing-section`, `.closing-text`, `.closing-names`, `.closing-dove--left`, `.closing-dove--right` | Ada | — | — | `467-475` |
| `.floral-corner` | Ada | — | — | `477-488` |
| `.subpage-gift-stage` | — | Ada | — | `490-498` |
| `.subpage-rsvp-stage` | — | — | Ada | `499-507` |

*(Tidak ada selector target GSAP yang muncul di ketiga halaman sekaligus; seluruh selector di atas spesifik untuk `index.html`, atau `gift.html`, atau `rsvp.html`.)*

---

## 4. Catatan `ScrollTrigger.refresh()` & Status Perbaikan Terbaru

1. **Event `load` dan `pageshow` (`app.js:594-595`):**
   - `window.ScrollTrigger?.refresh()` dipanggil pada `window` event `"load"` dan `"pageshow"`.
2. **Gambar `loading="lazy"` (`app.js:579-592` — Diperbarui pada `05b06a3`):**
   - Sudah ditambahkan listener `"load"` ter-debounce (`150ms`) pada setiap `img[loading="lazy"]` yang belum `!img.complete` untuk memanggil `window.ScrollTrigger?.refresh()`.
3. **Perubahan tinggi layout (Tab Gift & Submit RSVP):**
   - Pada `gift.html` (`setGiftView`) maupun `rsvp.html` (`#rsvpForm` / `#rsvpAnotherBtn`), `ScrollTrigger.min.js` sudah dihapus karena kedua sub-halaman tidak memakai `ScrollTrigger` (hanya `gsap.from` / `gsap.fromTo`).
4. **Ringkasan Perbaikan Pasca-Audit (`05b06a3`, `295f6b6`, `e9e88f0`):**
   - Utility `.gsap-animating { transition: none !important; }` dan `.page { overflow-x: clip; }` ditambahkan di `styles.css`.
   - `closeModal()` kini memanggil `gsap.killTweensOf()` pada modal dan `.lightbox-img`.
   - Seluruh tween scroll dibuat dengan `paused: true`, memakai `ease: "power2.out"`, dikontrol `playIfPaused()` (`tween.restart(true)` tanpa `tween.progress(1)` di `onRefresh`), dan membersihkan `transform`/`filter`/`clipPath` di `onComplete`.
