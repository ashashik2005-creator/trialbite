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
  const colors = ["#F4A236", "#B83D10", "#6EBE82", "#F5EFE6"];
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
  if (prefersReducedMotion()) return;

  // Subtle 3D Tilt Cards (desktop fine pointer only)
  if (window.matchMedia("(pointer: fine)").matches) {
    root.querySelectorAll(".tilt-card").forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = `perspective(800px) rotateX(${(-y * 3).toFixed(2)}deg) rotateY(${(x * 3).toFixed(2)}deg)`;
      });
      card.addEventListener("mouseleave", () => {
        card.style.transform = "";
      });
    });
  }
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
          el.textContent = String(Math.round(target * p));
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
