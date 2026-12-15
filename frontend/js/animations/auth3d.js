import { prefersReducedMotion } from "./effects.js";

/**
 * Editorial photography + living motion for the desktop #authVisualPanel:
 * - Smooth desktop mouse parallax + subtle depth zoom on /assets/images/auth-feast.webp
 * - Ambient rising steam / saffron ember particles on <canvas>
 * - Animated scooter gliding along the curved dotted delivery trail SVG
 * - Preserves { flyOut, dispose } contract used by auth.js on sign-in redirect
 */
export function initAuth3DScene(panelEl, stageEl) {
  const noopCtrl = {
    flyOut: () => Promise.resolve(),
    dispose: () => {},
  };

  if (!panelEl || !stageEl) return noopCtrl;
  if (window.innerWidth < 920 || prefersReducedMotion()) return noopCtrl;

  const photoCard = stageEl.querySelector(".auth-photo-card");
  const photoImg = stageEl.querySelector(".auth-photo-img");
  const steamCanvas = stageEl.querySelector(".auth-steam-canvas");
  const scooterNode = stageEl.querySelector(".auth-trail-scooter");
  const routePath = stageEl.querySelector(".auth-trail-curve");

  let disposed = false;
  let rafId = null;
  let flyingOut = false;
  let flyStart = 0;

  let targetNx = 0;
  let targetNy = 0;
  let curNx = 0;
  let curNy = 0;

  let particles = [];
  let ctx = null;

  const resizeCanvas = () => {
    if (!steamCanvas || !ctx) return;
    const w = stageEl.clientWidth || 460;
    const h = stageEl.clientHeight || 420;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    steamCanvas.width = w * dpr;
    steamCanvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!particles.length) {
      particles = Array.from({ length: 22 }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.2 + Math.random() * 2.2,
        vy: 0.24 + Math.random() * 0.4,
        phase: i * 0.72,
        saffron: i % 3 !== 0,
      }));
    }
  };

  if (steamCanvas) {
    ctx = steamCanvas.getContext("2d");
    resizeCanvas();
  }

  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(stageEl);

  const onMouseMove = (e) => {
    const r = panelEl.getBoundingClientRect();
    targetNx = ((e.clientX - r.left) / Math.max(r.width, 1) - 0.5) * 2;
    targetNy = ((e.clientY - r.top) / Math.max(r.height, 1) - 0.5) * 2;
  };
  const onMouseLeave = () => {
    targetNx = 0;
    targetNy = 0;
  };
  panelEl.addEventListener("mousemove", onMouseMove, { passive: true });
  panelEl.addEventListener("mouseleave", onMouseLeave, { passive: true });

  let routeLen = 0;
  if (routePath && typeof routePath.getTotalLength === "function") {
    try {
      routeLen = routePath.getTotalLength();
    } catch {
      routeLen = 0;
    }
  }

  let lastTime = performance.now();
  const startTime = lastTime;

  const onVisibilityChange = () => {
    if (!document.hidden && !disposed && rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange, { passive: true });

  function tick(now) {
    if (disposed || !document.body.contains(stageEl)) {
      rafId = null;
      return;
    }
    if (document.hidden) {
      rafId = null;
      return;
    }

    const dt = Math.min((now - lastTime) / 16.67, 2.5);
    lastTime = now;
    const elapsed = (now - startTime) * 0.001;

    curNx += (targetNx - curNx) * 0.08;
    curNy += (targetNy - curNy) * 0.08;

    if (photoCard) {
      if (!flyingOut) {
        const rx = (-curNy * 3.5).toFixed(2);
        const ry = (curNx * 4.2).toFixed(2);
        const floatY = (Math.sin(elapsed * 1.1) * 4).toFixed(2);
        photoCard.style.transform = `perspective(960px) translate3d(0, ${floatY}px, 0) rotateX(${rx}deg) rotateY(${ry}deg)`;
        if (photoImg) {
          const px = (-curNx * 7).toFixed(2);
          const py = (-curNy * 6).toFixed(2);
          photoImg.style.transform = `translate3d(${px}px, ${py}px, 0) scale(1.06)`;
        }
      } else {
        const p = Math.min((now - flyStart) / 340, 1);
        const lift = (-p * 28).toFixed(1);
        const sc = (1 + p * 0.06).toFixed(3);
        photoCard.style.opacity = String(Math.max(0, 1 - p));
        photoCard.style.transform = `translate3d(0, ${lift}px, 0) scale(${sc})`;
      }
    }

    if (ctx && steamCanvas) {
      const w = stageEl.clientWidth || 460;
      const h = stageEl.clientHeight || 420;
      ctx.clearRect(0, 0, w, h);
      particles.forEach((p) => {
        p.y -= p.vy * dt;
        const x = p.x + Math.sin(elapsed * 1.2 + p.phase) * 9;
        if (p.y < -8) {
          p.y = h + 6;
          p.x = Math.random() * w;
        }
        const a = Math.max(0.08, Math.min(0.45, (p.y / h) * 0.48));
        ctx.beginPath();
        ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.saffron
          ? `rgba(96, 165, 250, ${a.toFixed(2)})`
          : `rgba(248, 250, 252, ${(a * 0.72).toFixed(2)})`;
        ctx.fill();
      });
    }

    if (scooterNode && routePath && routeLen > 0) {
      const speed = flyingOut ? 0.55 : 0.14;
      const t = (elapsed * speed) % 1;
      const pt = routePath.getPointAtLength(t * routeLen);
      const ahead = routePath.getPointAtLength(Math.min(1, t + 0.02) * routeLen);
      const angle = (Math.atan2(ahead.y - pt.y, ahead.x - pt.x) * 180) / Math.PI;
      scooterNode.setAttribute(
        "transform",
        `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${angle.toFixed(1)})`
      );
    }

    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return {
    flyOut: () =>
      new Promise((resolve) => {
        if (disposed || prefersReducedMotion()) {
          resolve();
          return;
        }
        flyingOut = true;
        flyStart = performance.now();
        setTimeout(resolve, 320);
      }),
    dispose: () => {
      disposed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      ro.disconnect();
      panelEl.removeEventListener("mousemove", onMouseMove);
      panelEl.removeEventListener("mouseleave", onMouseLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
}
