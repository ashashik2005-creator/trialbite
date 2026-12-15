/**
 * TrailBite UI Animations:
 * - Scooter preloader (once per session, respects reduced-motion)
 * - Dish fly-to-cart parabolic arc + cart bounce
 * - Non-blocking Chef Pan Toss + lightweight canvas confetti on order placement
 * - 3D tilt cards, magnetic buttons, animated counters, drag-to-spin dish carousel
 */

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function runScooterPreloader() {
  const loader = document.getElementById("preloader");
  const pctEl = document.getElementById("preloaderPercent");
  if (!loader) return;

  if (prefersReducedMotion() || sessionStorage.getItem("trailbite_loaded") === "1") {
    loader.remove();
    return;
  }

  let pct = 0;
  const timer = setInterval(() => {
    pct = Math.min(100, pct + 20);
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (pct >= 100) {
      clearInterval(timer);
      sessionStorage.setItem("trailbite_loaded", "1");
      loader.classList.add("fade-out");
      setTimeout(() => loader.remove(), 260);
    }
  }, 45);
}

export function flyToCart(sourceEl) {
  const cartBtn = document.getElementById("cartBtn");
  if (!cartBtn) return;

  const triggerBounce = () => {
    cartBtn.classList.remove("bouncing");
    void cartBtn.offsetWidth;
    cartBtn.classList.add("bouncing");
  };

  if (prefersReducedMotion() || !sourceEl) {
    triggerBounce();
    return;
  }

  const srcRect = sourceEl.getBoundingClientRect();
  const dstRect = cartBtn.getBoundingClientRect();

  const clone = document.createElement("div");
  clone.className = "fly-clone";
  clone.style.left = `${srcRect.left}px`;
  clone.style.top = `${srcRect.top}px`;
  clone.style.width = "48px";
  clone.style.height = "48px";
  clone.style.background = "var(--accent-ember-btn)";
  clone.style.borderRadius = "999px";
  clone.style.display = "grid";
  clone.style.placeItems = "center";
  clone.style.color = "#fff";
  clone.textContent = "+1";
  document.body.appendChild(clone);

  const dx = dstRect.left + dstRect.width / 2 - srcRect.left - 24;
  const dy = dstRect.top + dstRect.height / 2 - srcRect.top - 24;

  const anim = clone.animate(
    [
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${Math.min(dy * 0.5, -50)}px) scale(0.85)`, opacity: 0.9 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.35)`, opacity: 0.2 },
    ],
    { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
  );

  anim.onfinish = () => {
    clone.remove();
    triggerBounce();
  };
}

export function celebrateOrderPlaced(orderCode) {
  const overlay = document.getElementById("celebrationOverlay");
  const title = document.getElementById("celebrationTitle");
  const closeBtn = document.getElementById("celebrationCloseBtn");
  const canvas = document.getElementById("confettiCanvas");
  if (!overlay) return;

  if (title) title.textContent = `Order ${orderCode} is in the pan!`;
  overlay.classList.remove("hidden");

  const hide = () => overlay.classList.add("hidden");
  closeBtn?.addEventListener("click", hide, { once: true });
  setTimeout(hide, 5500);

  if (prefersReducedMotion() || !canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ["#60A5FA", "#115FD9", "#4ADE80", "#F8FAFC"];
  const pieces = Array.from({ length: 48 }, () => ({
    x: window.innerWidth * (0.25 + Math.random() * 0.5),
    y: window.innerHeight * 0.65,
    vx: (Math.random() - 0.5) * 9,
    vy: -6 - Math.random() * 7,
    size: 5 + Math.random() * 5,
    color: colors[Math.floor(Math.random() * colors.length)],
    life: 0,
  }));

  let frame = 0;
  function step() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.32;
      p.life += 1;
      if (p.y < canvas.height && p.life < 90) {
        alive = true;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size * 0.65);
      }
    }
    frame += 1;
    if (alive && frame < 95) {
      requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  requestAnimationFrame(step);
}

export function attachInteractiveMotion(root = document) {
  if (!root || root.dataset.delegatedMotion === "1") return;
  root.dataset.delegatedMotion = "1";
  const reduced = prefersReducedMotion();
  if (reduced) return;

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (!finePointer) return;

  // Lightweight single delegated tilt handler (zero DOM mutation thrashing, zero button fighting)
  let activeCard = null;
  let tiltRaf = 0;

  root.addEventListener(
    "pointermove",
    (e) => {
      if (e.target && ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(e.target.tagName)) {
        if (activeCard) {
          activeCard.style.transform = "";
          activeCard = null;
        }
        return;
      }
      const card = e.target?.closest?.(".rest-card, .collection-card, .tilt-card");
      if (!card) {
        if (activeCard) {
          activeCard.style.transform = "";
          activeCard = null;
        }
        return;
      }
      if (activeCard && activeCard !== card) {
        activeCard.style.transform = "";
      }
      activeCard = card;
      if (tiltRaf) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      tiltRaf = requestAnimationFrame(() => {
        tiltRaf = 0;
        if (!activeCard || !document.body.contains(activeCard)) return;
        const rect = activeCard.getBoundingClientRect();
        const x = (clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
        const y = (clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
        activeCard.style.transform = `perspective(900px) rotateX(${(-y * 2.4).toFixed(2)}deg) rotateY(${(x * 2.4).toFixed(2)}deg) translateY(-2px)`;
      });
    },
    { passive: true }
  );

  root.addEventListener(
    "pointerleave",
    () => {
      if (activeCard) {
        activeCard.style.transform = "";
        activeCard = null;
      }
    },
    { passive: true }
  );
}

/**
 * SVGator-inspired Self-Drawing SVG Paths (`[data-draw-path]` & scroll-scrubbed `[data-scroll-draw-path]`).
 */
export function initScrollDrawPaths(root = document) {
  const reduced = prefersReducedMotion();
  const staticPaths = Array.from(root.querySelectorAll("[data-draw-path]"));
  const scrollPaths = Array.from(root.querySelectorAll("[data-scroll-draw-path]"));

  const prepPath = (p) => {
    if (typeof p.getTotalLength !== "function") return 0;
    try {
      const len = Math.ceil(p.getTotalLength());
      p.style.strokeDasharray = String(len);
      return len;
    } catch {
      return 0;
    }
  };

  staticPaths.forEach((p) => {
    if (p.dataset.drawBound === "1") return;
    p.dataset.drawBound = "1";
    const len = prepPath(p);
    if (!len) return;
    if (reduced || !("IntersectionObserver" in window)) {
      p.style.strokeDashoffset = "0";
      return;
    }
    p.style.strokeDashoffset = String(len);
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          p.style.transition = "stroke-dashoffset 1.15s cubic-bezier(0.22, 1, 0.36, 1)";
          requestAnimationFrame(() => {
            p.style.strokeDashoffset = "0";
          });
          io.unobserve(p);
        });
      },
      { threshold: 0.15 }
    );
    io.observe(p);
  });

  if (!scrollPaths.length) return () => {};
  const records = scrollPaths
    .map((p) => ({ el: p, len: prepPath(p) }))
    .filter((r) => r.len > 0);

  if (!records.length || reduced) {
    records.forEach((r) => {
      r.el.style.strokeDashoffset = "0";
    });
    return () => {};
  }

  const update = () => {
    const vh = window.innerHeight || 800;
    records.forEach(({ el, len }) => {
      const host = el.closest("section, svg") || el;
      const rect = host.getBoundingClientRect();
      const prog = Math.min(1, Math.max(0, (vh * 0.85 - rect.top) / (vh * 0.55 + rect.height * 0.35)));
      el.style.strokeDashoffset = String((len * (1 - prog)).toFixed(1));
    });
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  return () => window.removeEventListener("scroll", update);
}

/**
 * Kinetic entrance animation for editorial titles & display headers across pages.
 */
export function initKineticHeadlines(root = document) {
  root.querySelectorAll(".tb-mixed-headline, .section-title, .auth-card-title").forEach((h) => {
    h.classList.add("is-kinetic-in");
  });
}

/**
 * Sticky Navbar Frost & Shadow Elevation on Scroll.
 */
export function initNavbarScrollFX() {
  const nav = document.querySelector(".navbar");
  if (!nav) return () => {};
  const onScroll = () => {
    nav.classList.toggle("is-scrolled", window.scrollY > 20);
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => window.removeEventListener("scroll", onScroll);
}

/**
 * Multi-layer scroll parallax (`[data-parallax-speed]`) creating spatial 3D depth on scroll.
 */
export function initParallaxLayers(root = document) {
  const els = Array.from(root.querySelectorAll("[data-parallax-speed]"));
  if (!els.length || prefersReducedMotion()) return () => {};

  const update = () => {
    const vh = window.innerHeight || 800;
    els.forEach((el) => {
      const speed = Number(el.getAttribute("data-parallax-speed") || 0.08);
      const rect = el.getBoundingClientRect();
      const centerDelta = rect.top + rect.height / 2 - vh / 2;
      const shiftY = Math.max(-28, Math.min(28, centerDelta * speed));
      el.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0)`;
    });
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  return () => window.removeEventListener("scroll", update);
}

/**
 * Enable smooth arrow controls + desktop pointer drag panning on any horizontal rail.
 */
export function enableRailScroll(railEl, prevBtn, nextBtn, stepPx = 300) {
  if (!railEl) return () => {};
  const smoothScroll = (delta) => {
    railEl.scrollBy({ left: delta, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  const onPrev = () => smoothScroll(-stepPx);
  const onNext = () => smoothScroll(stepPx);
  prevBtn?.addEventListener("click", onPrev);
  nextBtn?.addEventListener("click", onNext);

  let isDown = false;
  let dragged = false;
  let startX = 0;
  let startScroll = 0;

  const onDown = (e) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    isDown = true;
    dragged = false;
    startX = e.clientX;
    startScroll = railEl.scrollLeft;
    railEl.classList.add("is-grabbing");
  };
  const onMove = (e) => {
    if (!isDown) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 5) dragged = true;
    if (dragged) railEl.scrollLeft = startScroll - dx;
  };
  const onUp = () => {
    if (!isDown) return;
    isDown = false;
    railEl.classList.remove("is-grabbing");
  };
  const onClickCapture = (e) => {
    if (dragged) {
      e.preventDefault();
      e.stopPropagation();
      dragged = false;
    }
  };

  railEl.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  railEl.addEventListener("click", onClickCapture, true);

  return () => {
    prevBtn?.removeEventListener("click", onPrev);
    nextBtn?.removeEventListener("click", onNext);
    railEl.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    railEl.removeEventListener("click", onClickCapture, true);
  };
}

/**
 * Lightweight top viewport reading/scroll progress bar.
 */
export function initScrollProgressBar() {
  let bar = document.getElementById("tbScrollProgress");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "tbScrollProgress";
    bar.className = "tb-scroll-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
  }
  const update = () => {
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    const pct = Math.min(1, Math.max(0, window.scrollY / max));
    bar.style.transform = `scaleX(${pct.toFixed(4)})`;
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  return () => {
    window.removeEventListener("scroll", update);
    bar.remove();
  };
}

export function animateCounters(container) {
  if (!container) return;
  const targets = container.querySelectorAll("[data-count-target]");
  if (prefersReducedMotion()) {
    targets.forEach((el) => {
      el.textContent = el.getAttribute("data-count-target") || "0";
    });
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        const target = Number(el.getAttribute("data-count-target") || 0);
        const start = performance.now();
        const duration = 700;
        const tick = (now) => {
          const p = Math.min(1, (now - start) / duration);
          const eased = p >= 1 ? 1 : 1 - Math.pow(2, -10 * p);
          el.textContent = String(Math.round(target * eased));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.unobserve(el);
      });
    },
    { threshold: 0.35 }
  );
  targets.forEach((el) => io.observe(el));
}

export function initDragCarousel(shellEl, trackEl, prevBtn, nextBtn) {
  if (!shellEl || !trackEl) return;
  let index = 0;
  let isDragging = false;
  let startX = 0;
  let dragDelta = 0;

  const getStep = () => {
    const first = trackEl.querySelector(".carousel-card");
    return first ? first.getBoundingClientRect().width + 18 : 300;
  };

  const maxIndex = () => Math.max(0, trackEl.children.length - 1);

  const update = (extraPx = 0) => {
    const offset = -index * getStep() + extraPx;
    trackEl.style.transform = `translateX(${offset}px)`;
  };

  prevBtn?.addEventListener("click", () => {
    index = Math.max(0, index - 1);
    update();
  });
  nextBtn?.addEventListener("click", () => {
    index = Math.min(maxIndex(), index + 1);
    update();
  });

  shellEl.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, a")) return;
    isDragging = true;
    startX = e.clientX;
    dragDelta = 0;
    trackEl.style.transition = "none";
  });

  window.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    dragDelta = e.clientX - startX;
    update(dragDelta);
  });

  window.addEventListener("pointerup", () => {
    if (!isDragging) return;
    isDragging = false;
    trackEl.style.transition = "";
    if (dragDelta < -50) index = Math.min(maxIndex(), index + 1);
    else if (dragDelta > 50) index = Math.max(0, index - 1);
    update();
  });
}

let curtainTimer = null;
export function triggerRouteCurtain() {
  // No-op: instant route switching avoids black-screen flash/blink on click
}

/**
 * Floating spice & jaggery stream canvas in the Hero section (60fps capped, pauses when hidden).
 */
export function initHeroSpiceParticles(canvas) {
  if (!canvas || prefersReducedMotion()) return () => {};
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const css = getComputedStyle(document.documentElement);
  const colors = [
    css.getPropertyValue("--color-accent").trim() || "#60A5FA",
    css.getPropertyValue("--link-text").trim() || "#60A5FA",
    css.getPropertyValue("--text-main").trim() || "#F8FAFC",
  ];

  let width = 0;
  let height = 0;
  let rafId = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(300, Math.floor(rect.width));
    height = Math.max(240, Math.floor(rect.height));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const count = width < 640 ? 10 : 16;
  const particles = Array.from({ length: count }, (_, idx) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.22,
    vy: 0.34 + Math.random() * 0.45,
    size: 2 + Math.random() * 2,
    alpha: 0.14 + Math.random() * 0.28,
    color: colors[idx % colors.length],
  }));

  const step = () => {
    if (!document.hidden) {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx + Math.sin(p.y * 0.015) * 0.12;
        p.y += p.vy;
        if (p.y > height + 10) {
          p.y = -8;
          p.x = width * (0.12 + Math.random() * 0.76);
        }
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }
    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);

  window.addEventListener("resize", resize);
  return () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
  };
}

/**
 * Scroll-scrubbed word-by-word opacity reveal for the editorial story block.
 */
export function initWordReveal(quoteEl, markerDotEl = null) {
  if (!quoteEl) return () => {};
  const walkAndWrap = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || "";
      if (!text.trim()) return;
      const frag = document.createDocumentFragment();
      const parts = text.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          frag.appendChild(document.createTextNode(part));
        } else {
          const span = document.createElement("span");
          span.className = "tb-story-word";
          span.textContent = part;
          frag.appendChild(span);
        }
      }
      node.replaceWith(frag);
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName !== "SUP") {
      Array.from(node.childNodes).forEach(walkAndWrap);
    }
  };
  walkAndWrap(quoteEl);

  const words = Array.from(quoteEl.querySelectorAll(".tb-story-word"));
  if (!words.length || prefersReducedMotion()) {
    words.forEach((w) => (w.style.opacity = "1"));
    return () => {};
  }

  const update = () => {
    const rect = quoteEl.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const progress = Math.min(1, Math.max(0, (vh * 0.88 - rect.top) / (vh * 0.55 + rect.height * 0.4)));
    const activeCount = Math.floor(progress * words.length);
    words.forEach((w, i) => {
      w.style.opacity = i <= activeCount ? "1" : "0.26";
    });
    if (markerDotEl) {
      markerDotEl.style.transform = `rotate(${Math.round(progress * 180)}deg)`;
    }
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  return () => window.removeEventListener("scroll", update);
}

/**
 * Dot-matrix particle icon canvas that morphs between steps (0: Bowl, 1: Pan, 2: Scooter).
 */
export function initDotMatrixShowcase(canvas) {
  if (!canvas) return { setStep: () => {}, destroy: () => {} };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setStep: () => {}, destroy: () => {} };

  const SHAPES = [
    // Step 0: Warm Bowl & Steam
    [
      "..1..1..1",
      "...1..1..",
      ".........",
      "111111111",
      "111111111",
      ".1111111.",
      "..11111..",
      "...111...",
      ".1111111.",
    ],
    // Step 1: Hot Chef Skillet + Flame
    [
      "....1....",
      "..1...1..",
      "....1....",
      ".111111..",
      "111111111",
      ".111111..",
      ".........",
      "..1.1.1..",
      "...1.1...",
    ],
    // Step 2: Delivery Scooter
    [
      "....111..",
      "...1..1..",
      "..11111..",
      "11111111.",
      "111111111",
      ".11...11.",
      "1111.1111",
      ".11...11.",
      ".........",
    ],
  ];

  const css = getComputedStyle(document.documentElement);
  const accentColor = css.getPropertyValue("--color-accent").trim() || "#60A5FA";
  const primaryColor = css.getPropertyValue("--link-text").trim() || "#60A5FA";
  const mutedColor = css.getPropertyValue("--border-strong").trim() || "rgba(248,250,252,0.22)";

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 184;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const grid = 9;
  const gap = 18;
  const offset = (size - (grid - 1) * gap) / 2;
  const dots = [];
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const tx = offset + c * gap;
      const ty = offset + r * gap;
      dots.push({ r, c, x: tx, y: ty, tx, ty, vx: 0, vy: 0, on: false });
    }
  }

  let activeStep = 0;
  let rafId = 0;
  let burstTick = 0;

  const setStep = (idx) => {
    activeStep = Math.max(0, Math.min(SHAPES.length - 1, Number(idx) || 0));
    const mask = SHAPES[activeStep];
    dots.forEach((d) => {
      d.on = mask[d.r][d.c] === "1";
      if (!prefersReducedMotion()) {
        d.vx = (Math.random() - 0.5) * 9;
        d.vy = (Math.random() - 0.5) * 9;
      }
    });
    burstTick = 18;
  };
  setStep(0);

  const render = () => {
    if (!document.hidden) {
      ctx.clearRect(0, 0, size, size);
      for (const d of dots) {
        if (!prefersReducedMotion()) {
          d.vx = (d.vx + (d.tx - d.x) * 0.16) * 0.72;
          d.vy = (d.vy + (d.ty - d.y) * 0.16) * 0.72;
          d.x += d.vx;
          d.y += d.vy;
        } else {
          d.x = d.tx;
          d.y = d.ty;
        }
        ctx.beginPath();
        const rad = d.on ? (burstTick > 0 ? 5.6 : 4.8) : 2.1;
        ctx.arc(d.x, d.y, rad, 0, Math.PI * 2);
        ctx.fillStyle = d.on ? ((d.r + d.c) % 3 === 0 ? primaryColor : accentColor) : mutedColor;
        ctx.fill();
      }
      if (burstTick > 0) burstTick -= 1;
    }
    if (!prefersReducedMotion()) {
      rafId = requestAnimationFrame(render);
    }
  };
  render();

  return {
    setStep,
    destroy: () => cancelAnimationFrame(rafId),
  };
}

/**
 * Curved 3D Arc Card Wheel ("Now Serving") for trending/mood dishes.
 */
export function initCurvedDishWheel({
  stageEl,
  cards,
  prevBtn,
  nextBtn,
  onFocusChange,
}) {
  if (!stageEl || !cards?.length) return () => {};
  let activeIdx = 0;
  let startX = 0;
  let dragDelta = 0;
  let dragging = false;

  const total = cards.length;
  const wrapIdx = (i) => ((i % total) + total) % total;

  const layout = (extraDragPx = 0) => {
    const dragOffsetCards = extraDragPx / 170;
    const isNarrow = window.innerWidth < 520;
    const xStep = isNarrow ? 195 : 245;

    cards.forEach((card, i) => {
      let rel = i - activeIdx + dragOffsetCards;
      if (rel > total / 2) rel -= total;
      if (rel < -total / 2) rel += total;

      const abs = Math.abs(rel);
      const visible = abs <= 2.6;
      const tx = rel * xStep;
      const ty = abs * abs * (isNarrow ? 9 : 13);
      const rotZ = rel * (isNarrow ? 3.0 : 4.2);
      const rotY = Math.max(-28, Math.min(28, -rel * 13));
      const tz = Math.max(-110, -abs * 42);
      const scale = Math.max(0.76, 1 - abs * 0.11);

      card.style.opacity = visible ? String(Math.max(0.28, 1 - abs * 0.28)) : "0";
      card.style.pointerEvents = visible ? "auto" : "none";
      card.style.zIndex = String(Math.round(20 - abs * 4));
      card.style.transform = `perspective(1200px) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${rotY.toFixed(1)}deg) rotateZ(${rotZ.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      card.classList.toggle("is-center", abs < 0.35);
    });
  };

  const focusIndex = (nextIdx) => {
    activeIdx = wrapIdx(nextIdx);
    layout(0);
    onFocusChange?.(activeIdx);
  };

  const onPrev = () => focusIndex(activeIdx - 1);
  const onNext = () => focusIndex(activeIdx + 1);
  prevBtn?.addEventListener("click", onPrev);
  nextBtn?.addEventListener("click", onNext);

  cards.forEach((card, i) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("button, a")) return;
      if (i !== activeIdx) focusIndex(i);
    });
  });

  const onDown = (e) => {
    if (e.target.closest("button, a")) return;
    dragging = true;
    startX = e.clientX;
    dragDelta = 0;
  };
  const onMove = (e) => {
    if (!dragging) return;
    dragDelta = e.clientX - startX;
    layout(dragDelta);
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    if (dragDelta < -48) focusIndex(activeIdx + 1);
    else if (dragDelta > 48) focusIndex(activeIdx - 1);
    else layout(0);
  };
  const onResize = () => layout(0);

  stageEl.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("resize", onResize);

  focusIndex(0);

  return () => {
    prevBtn?.removeEventListener("click", onPrev);
    nextBtn?.removeEventListener("click", onNext);
    stageEl.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("resize", onResize);
  };
}

/**
 * Quiet optional two-note chime for explicit user-enabled status alerts (never autoplays).
 */
export function playSoftStatusChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.06, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.26);
    });
  } catch {}
}
