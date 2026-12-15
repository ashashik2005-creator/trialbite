import { prefersReducedMotion } from "./effects.js";

/**
 * Interactive photorealistic hero burger showcase:
 * - Warm rising steam / ember particles on canvas (behind photo glow)
 * - Smooth desktop mouse 3D perspective tilt + multi-layer Z parallax across frame, rim sheen & badges
 * - Scroll-triggered parallax elevation synced with GSAP ScrollTrigger or native scroll
 * Respects reduced motion and pauses automatically when hidden or off-screen.
 */
export function initHero3DBurger(stageEl) {
  if (!stageEl) return;

  const frame = stageEl.querySelector(".hero-photo-frame");
  const photo = stageEl.querySelector(".hero-burger-photo");
  const isoBackdrop = stageEl.querySelector(".hero-iso-backdrop");
  const rimSheen = stageEl.querySelector(".hero-rim-sheen");
  const caption = stageEl.querySelector(".hero-stage-caption");
  const pill = stageEl.querySelector(".hero-stage-pill");
  const ratingBadge = stageEl.querySelector(".hero-stage-rating-badge");
  const steamCanvas = stageEl.querySelector(".hero-steam-canvas");

  if (!frame || prefersReducedMotion()) return;

  let targetRx = 0;
  let targetRy = 0;
  let curRx = 0;
  let curRy = 0;
  let scrollShift = 0;
  let rafId = null;
  let isVisible = true;

  // Ambient rising steam / spice ember particles
  let particles = [];
  let ctx = null;
  if (steamCanvas) {
    ctx = steamCanvas.getContext("2d");
    const initParticles = () => {
      const w = stageEl.clientWidth || 420;
      const h = stageEl.clientHeight || 340;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      steamCanvas.width = w * dpr;
      steamCanvas.height = h * dpr;
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = Array.from({ length: 28 }, (_, idx) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.2 + Math.random() * 2.4,
        vy: 0.28 + Math.random() * 0.48,
        phase: idx * 0.65,
        warm: idx % 3 !== 0,
      }));
    };
    initParticles();
    const ro = new ResizeObserver(initParticles);
    ro.observe(stageEl);
  }

  const canTilt =
    window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.innerWidth >= 768;

  if (canTilt) {
    stageEl.addEventListener(
      "mousemove",
      (e) => {
        const r = stageEl.getBoundingClientRect();
        const relX = e.clientX - r.left;
        const relY = e.clientY - r.top;
        if (rimSheen) {
          rimSheen.style.setProperty("--mx", `${relX.toFixed(0)}px`);
          rimSheen.style.setProperty("--my", `${relY.toFixed(0)}px`);
          rimSheen.style.opacity = "1";
        }
        const nx = relX / Math.max(r.width, 1) - 0.5;
        const ny = relY / Math.max(r.height, 1) - 0.5;
        targetRy = nx * 9.0; // deg
        targetRx = -ny * 7.5;
      },
      { passive: true }
    );
    stageEl.addEventListener(
      "mouseleave",
      () => {
        targetRx = 0;
        targetRy = 0;
        if (rimSheen) rimSheen.style.opacity = "0";
      },
      { passive: true }
    );
  }

  // Scroll depth scrub
  if (window.gsap && window.ScrollTrigger) {
    window.gsap.registerPlugin(window.ScrollTrigger);
    window.ScrollTrigger.create({
      trigger: stageEl,
      start: "top 65%",
      end: "bottom top",
      scrub: true,
      onUpdate: (self) => {
        scrollShift = self.progress;
      },
    });
  } else {
    const onScroll = () => {
      if (!document.body.contains(stageEl)) {
        window.removeEventListener("scroll", onScroll);
        return;
      }
      const rect = stageEl.getBoundingClientRect();
      scrollShift = Math.max(0, Math.min(1, (window.innerHeight * 0.6 - rect.top) / 480));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  const observer = new IntersectionObserver(
    (entries) => {
      isVisible = Boolean(entries[0]?.isIntersecting);
      if (isVisible && rafId === null && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    },
    { threshold: 0.05 }
  );
  observer.observe(stageEl);

  let lastTime = performance.now();
  function tick(now) {
    if (!document.body.contains(stageEl)) {
      observer.disconnect();
      rafId = null;
      return;
    }
    if (!isVisible || document.hidden) {
      rafId = null;
      return;
    }

    const dt = Math.min((now - lastTime) / 16.67, 2.5);
    lastTime = now;
    const t = now * 0.001;

    curRx += (targetRx - curRx) * 0.1;
    curRy += (targetRy - curRy) * 0.1;

    const floatY = Math.sin(t * 1.45) * 4.5 - scrollShift * 10;
    frame.style.transform =
      `perspective(1050px) translate3d(0, ${floatY.toFixed(2)}px, 0) ` +
      `rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;

    if (photo) {
      const px = (-curRy * 1.05).toFixed(2);
      const py = (curRx * 1.05 - scrollShift * 6).toFixed(2);
      const scale = (1.03 + scrollShift * 0.04).toFixed(3);
      photo.style.transform = `translate3d(${px}px, ${py}px, 0) scale(${scale})`;
    }
    if (isoBackdrop) {
      isoBackdrop.style.transform = `translate3d(${(curRy * 1.4).toFixed(1)}px, ${(-curRx * 1.2).toFixed(1)}px, -24px) scale(1.06)`;
    }
    if (caption) {
      caption.style.transform = `perspective(1050px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) translate3d(${(curRy * 0.85).toFixed(1)}px, ${(scrollShift * -5).toFixed(1)}px, 38px)`;
    }
    if (pill) {
      pill.style.transform = `perspective(1050px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) translate3d(${(-curRy * 0.75).toFixed(1)}px, ${(Math.cos(t * 1.3) * 3 - scrollShift * 7).toFixed(1)}px, 52px)`;
    }
    if (ratingBadge) {
      ratingBadge.style.transform = `perspective(1050px) rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg) translate3d(${(curRy * 1.0).toFixed(1)}px, ${(Math.sin(t * 1.15) * 3.5 - scrollShift * 9).toFixed(1)}px, 56px)`;
    }

    if (ctx && steamCanvas) {
      const w = stageEl.clientWidth || 420;
      const h = stageEl.clientHeight || 340;
      ctx.clearRect(0, 0, w, h);
      particles.forEach((p) => {
        p.y -= p.vy * dt;
        const driftX = p.x + Math.sin(t * 1.1 + p.phase) * 10;
        if (p.y < -8) {
          p.y = h + 6;
          p.x = Math.random() * w;
        }
        const alpha = Math.max(0.06, Math.min(0.48, (p.y / h) * 0.52));
        ctx.beginPath();
        ctx.arc(driftX, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.warm
          ? `rgba(96, 165, 250, ${alpha.toFixed(2)})`
          : `rgba(248, 250, 252, ${(alpha * 0.72).toFixed(2)})`;
        ctx.fill();
      });
    }

    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden && isVisible && rafId === null && document.body.contains(stageEl)) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    },
    { passive: true }
  );

  rafId = requestAnimationFrame(tick);
}
