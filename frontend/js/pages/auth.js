/**
 * Rebuilt TrailBite Authentication Pages:
 * - /login           ("Welcome back")
 * - /signup          ("Create your account")
 * - /verify-email    ("Verify your email")
 * - /forgot-password ("Forgot your password?")
 * - /reset-password  ("Set a new password")
 */

import { apiFetch, escapeHtml, setAuth } from "/js/api.js";
import { showToast } from "/js/components/ui.js";
import { initAuth3DScene } from "/js/animations/auth3d.js";
import { prefersReducedMotion } from "/js/animations/effects.js";

const PENDING_EMAIL_KEY = "trailbite_pending_email";
const RESET_EMAIL_KEY = "trailbite_reset_email";
const RESET_CODE_KEY = "trailbite_reset_code";
const AUTH_ROUTE_ORDER = ["/login", "/signup", "/verify-email", "/forgot-password", "/reset-password"];
let previousAuthRoute = "";

function roleHomePath(role) {
  if (role === "restaurant") return "/dashboard/restaurant";
  if (role === "delivery") return "/dashboard/delivery";
  if (role === "admin") return "/dashboard/admin";
  return "/";
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

export function maskEmail(email) {
  const clean = String(email || "").trim();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean;
  const first = local[0];
  return `${first}***@${domain}`;
}

function formatEditorialTitle(text) {
  const clean = String(text || "").trim();
  const lastSpace = clean.lastIndexOf(" ");
  if (lastSpace === -1) return `<span class="italic-accent">${escapeHtml(clean)}</span>`;
  return `${escapeHtml(clean.slice(0, lastSpace))} <span class="italic-accent">${escapeHtml(clean.slice(lastSpace + 1))}</span>`;
}

function getThemeColor(varName, fallback) {
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val || fallback;
}

function evaluatePassword(pw) {
  const hasLen = pw.length >= 8;
  const hasCases = /[a-z]/.test(pw) && /[A-Z]/.test(pw);
  const hasNumOrSym = /[\d\W_]/.test(pw);
  const score = [hasLen, hasCases, hasNumOrSym, pw.length >= 12].filter(Boolean).length;
  const levels = [
    { width: "0%", color: "transparent", label: "" },
    { width: "28%", color: "var(--color-error)", label: "Weak" },
    { width: "55%", color: "var(--color-warning)", label: "Fair" },
    { width: "80%", color: "var(--color-saffron)", label: "Good" },
    { width: "100%", color: "var(--color-success)", label: "Strong" },
  ];
  return { hasLen, hasCases, hasNumOrSym, ...levels[score] };
}

function eyeIconSVG(visible) {
  return visible
    ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C7 20 2.73 16.11 1 12a21.8 21.8 0 0 1 5.06-6.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c5 0 9.27 3.89 11 8a21.8 21.8 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
    : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
}

function bindPasswordToggle(inputId, toggleBtnId) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(toggleBtnId);
  if (!input || !btn) return;
  btn.innerHTML = eyeIconSVG(false);
  btn.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    btn.innerHTML = eyeIconSVG(show);
  });
}

function renderAuthShell({ title, subtitle, cardBodyHtml }) {
  return `
    <div class="auth-shell">
      <div class="auth-bg-layer" aria-hidden="true">
        <div class="auth-bg-route"></div>
        <div class="auth-bg-blob auth-bg-blob-1"></div>
        <div class="auth-bg-blob auth-bg-blob-2"></div>
      </div>

      <aside id="authVisualPanel" class="auth-visual-panel" aria-hidden="true">
        <div class="auth-visual-brand">Trail<span>Bite</span></div>
        <div id="authVisualStage" class="auth-visual-stage">
          <canvas class="auth-steam-canvas" aria-hidden="true"></canvas>
          <div class="auth-photo-card">
            <img
              src="/assets/images/auth-feast.webp"
              alt="Bengaluru copper handi dum biryani, butter garlic naan and rich curries"
              class="auth-photo-img tb-food-photo"
              loading="eager"
              decoding="async"
            />
            <div class="auth-photo-vignette" aria-hidden="true"></div>
            <div class="auth-photo-badge">
              <span class="auth-photo-dot" aria-hidden="true"></span>
              <span>30 Bengaluru Kitchens · Live Map</span>
            </div>
          </div>
          <svg class="auth-trail-svg" viewBox="0 0 360 54" fill="none" aria-hidden="true">
            <path class="auth-trail-curve" d="M 10 38 Q 95 8, 180 30 T 350 22" />
            <path class="auth-trail-draw" data-draw-path d="M 10 38 Q 95 8, 180 30 T 350 22" />
            <circle cx="10" cy="38" r="4" fill="var(--color-saffron)" opacity="0.85" />
            <circle cx="350" cy="22" r="4.5" fill="var(--color-primary)" stroke="var(--color-cream)" stroke-width="1.5" />
            <g class="auth-trail-scooter" transform="translate(10,38)">
              <polygon points="10,-2 25,-7 25,3" fill="var(--color-saffron)" opacity="0.22" />
              <rect x="-12" y="-11" width="10" height="8" rx="2" fill="currentColor" opacity="0.92" />
              <path d="M-2 -7 L6 -7 L10 -1" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              <circle cx="-7" cy="2" r="4" stroke="var(--color-saffron)" stroke-width="2" fill="var(--bg-deep)" />
              <circle cx="8" cy="2" r="4" stroke="var(--color-saffron)" stroke-width="2" fill="var(--bg-deep)" />
            </g>
          </svg>
        </div>
        <p class="auth-visual-headline">
          Hungry? We'll track it <span>to your door.</span>
        </p>
      </aside>

      <section class="auth-form-panel">
        <div class="auth-mobile-backdrop" aria-hidden="true">
          <svg class="auth-mob-float auth-mob-float-1" width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 28 C12 15, 52 15, 52 28 Z" />
            <path d="M10 35 H54 M12 42 H52" />
            <path d="M14 48 H50 C50 53 45 55 40 55 H24 C19 55 14 53 14 48 Z" />
          </svg>
          <svg class="auth-mob-float auth-mob-float-2" width="56" height="56" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 22 H46 L42 52 H22 Z" />
            <path d="M15 22 H49 M24 14 H40" />
          </svg>
          <svg class="auth-mob-float auth-mob-float-3" width="52" height="52" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 48 C16 26, 34 14, 50 14 C50 32, 38 48, 16 48 Z" />
            <path d="M16 48 L38 26" />
          </svg>
        </div>

        <div class="auth-mobile-hero" aria-hidden="true">
          <img
            src="/assets/images/auth-feast.webp"
            alt="Bengaluru handi biryani and warm naan"
            class="auth-mobile-hero-img tb-food-photo"
            loading="eager"
            decoding="async"
          />
          <div class="auth-mobile-hero-scrim"></div>
          <div class="auth-mobile-hero-copy">
            <span>Fresh from local kitchens</span>
            <span class="auth-mobile-hero-pill">Live Tracking</span>
          </div>
        </div>

        <div class="auth-card" id="authCard">
          <a href="/login" data-link class="auth-card-logo">Trail<span class="italic-accent">Bite</span></a>
          <h1 class="auth-card-title">${formatEditorialTitle(title)}</h1>
          <p class="auth-card-sub">${escapeHtml(subtitle)}</p>
          ${cardBodyHtml}
        </div>

        <footer class="auth-footer">
          <a href="/terms" data-link>Terms</a>
          <a href="/privacy" data-link>Privacy</a>
          <a href="/contact" data-link>Contact</a>
        </footer>
      </section>
    </div>
  `;
}

function setupMobileKeyboardScroll(cardEl) {
  if (!cardEl) return () => {};
  const scrollFocused = (target) => {
    if (!target || !cardEl.contains(target)) return;
    if (!["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
    setTimeout(() => {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 180);
  };

  const onFocusIn = (e) => scrollFocused(e.target);
  const onViewportResize = () => {
    if (document.activeElement && cardEl.contains(document.activeElement)) {
      scrollFocused(document.activeElement);
    }
  };

  cardEl.addEventListener("focusin", onFocusIn);
  window.visualViewport?.addEventListener("resize", onViewportResize);

  return () => {
    cardEl.removeEventListener("focusin", onFocusIn);
    window.visualViewport?.removeEventListener("resize", onViewportResize);
  };
}

function shakeAuthCard(cardEl) {
  if (!cardEl || prefersReducedMotion()) return;
  cardEl.classList.remove("is-shaking");
  void cardEl.offsetWidth;
  cardEl.classList.add("is-shaking");
  setTimeout(() => cardEl.classList.remove("is-shaking"), 380);
}

function showAnimatedSuccess(bannerEl, message) {
  if (!bannerEl) return;
  bannerEl.innerHTML = `
    <svg class="auth-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" opacity="0.28"></circle>
      <path class="auth-check-path" d="M7.5 12.5 L10.6 15.6 L16.8 9.2"></path>
    </svg>
    <span>${escapeHtml(message)}</span>
  `;
  bannerEl.classList.remove("hidden");
}

function animateOtpPopIn(gridEl) {
  if (!gridEl || prefersReducedMotion() || !window.gsap) return;
  const boxes = gridEl.querySelectorAll(".otp-box");
  if (!boxes.length) return;
  window.gsap.fromTo(
    boxes,
    { opacity: 0, scale: 0.84, y: 8 },
    {
      opacity: 1,
      scale: 1,
      y: 0,
      duration: 0.24,
      stagger: 0.045,
      ease: "back.out(1.6)",
      clearProps: "transform,opacity",
    }
  );
}

function spawnOtpConfetti(anchorEl) {
  if (!anchorEl || prefersReducedMotion()) return;
  const rect = anchorEl.getBoundingClientRect();
  const canvas = document.createElement("canvas");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9998;";
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;
  const colors = [
    getThemeColor("--color-saffron", "#F5A524"),
    getThemeColor("--color-success", "#4CAF7A"),
    getThemeColor("--color-ember", "#C2410C"),
    getThemeColor("--color-hero-cream", "#F6EBD9"),
  ];
  const pieces = Array.from({ length: 26 }, () => ({
    x: originX + (Math.random() - 0.5) * rect.width * 0.6,
    y: originY,
    vx: (Math.random() - 0.5) * 7,
    vy: -3.5 - Math.random() * 4.5,
    size: 4 + Math.random() * 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    life: 0,
  }));

  const step = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.life += 1;
      if (p.life < 48 && p.y < canvas.height) {
        alive = true;
        ctx.globalAlpha = Math.max(0, 1 - p.life / 48);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size * 0.65);
      }
    }
    if (alive) {
      requestAnimationFrame(step);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(step);
}

function setupFloatingLabels(cardEl) {
  if (!cardEl) return () => {};
  const fields = Array.from(cardEl.querySelectorAll(".auth-float-field"));
  const syncField = (wrap) => {
    const input = wrap.querySelector("input");
    if (!input) return;
    wrap.classList.toggle("is-filled", input.value.length > 0);
  };
  const handlers = [];
  fields.forEach((wrap) => {
    const input = wrap.querySelector("input");
    if (!input) return;
    const onChange = () => syncField(wrap);
    input.addEventListener("input", onChange);
    input.addEventListener("change", onChange);
    syncField(wrap);
    handlers.push(() => {
      input.removeEventListener("input", onChange);
      input.removeEventListener("change", onChange);
    });
  });
  const autofillCheck = setTimeout(() => fields.forEach(syncField), 250);
  return () => {
    clearTimeout(autofillCheck);
    handlers.forEach((fn) => fn());
  };
}

function attachAuthEnhancements(root, routePath) {
  const cardEl = document.getElementById("authCard");
  const panelEl = document.getElementById("authVisualPanel");
  const stageEl = document.getElementById("authVisualStage");

  const cleanupKeyboard = setupMobileKeyboardScroll(cardEl);
  const cleanupLabels = setupFloatingLabels(cardEl);
  const auth3d = initAuth3DScene(panelEl, stageEl);
  const extraCleanups = [];

  const reduced = prefersReducedMotion();
  const prevIdx = AUTH_ROUTE_ORDER.indexOf(previousAuthRoute);
  const nextIdx = AUTH_ROUTE_ORDER.indexOf(routePath);
  const slideDir = prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? -1 : 1;
  previousAuthRoute = routePath;

  // Card transition + staggered fields (~60ms apart) — never blocks input/focus
  if (!reduced && cardEl && window.gsap) {
    window.gsap.fromTo(
      cardEl,
      { opacity: 0, x: 20 * slideDir, y: 10 },
      { opacity: 1, x: 0, y: 0, duration: 0.34, ease: "power2.out", clearProps: "transform,opacity" }
    );
    const items = cardEl.querySelectorAll(".auth-field, .auth-checkbox-row, .otp-grid, .auth-submit-btn");
    if (items.length) {
      window.gsap.fromTo(
        items,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.28,
          stagger: 0.06,
          delay: 0.04,
          ease: "power2.out",
          clearProps: "transform,opacity",
        }
      );
    }
  }

  // Desktop-only <= 4deg 3D tilt on card (paused whenever any field has focus)
  const canHoverFine =
    window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.innerWidth >= 920;
  if (!reduced && cardEl && canHoverFine) {
    let focusedInside = false;
    const resetTilt = () => {
      cardEl.style.transform = "";
    };
    const onFocusIn = (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName)) {
        focusedInside = true;
        resetTilt();
      }
    };
    const onFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement;
        focusedInside = Boolean(
          active && cardEl.contains(active) && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)
        );
      }, 0);
    };
    const onMouseMove = (e) => {
      if (focusedInside) return;
      const r = cardEl.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(r.width, 1) - 0.5;
      const ny = (e.clientY - r.top) / Math.max(r.height, 1) - 0.5;
      const rx = (-ny * 7.5).toFixed(2); // max ~3.75 deg <= 4 deg
      const ry = (nx * 7.5).toFixed(2);
      cardEl.style.transform = `perspective(950px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    };
    cardEl.addEventListener("focusin", onFocusIn);
    cardEl.addEventListener("focusout", onFocusOut);
    cardEl.addEventListener("mousemove", onMouseMove, { passive: true });
    cardEl.addEventListener("mouseleave", resetTilt, { passive: true });
    extraCleanups.push(() => {
      cardEl.removeEventListener("focusin", onFocusIn);
      cardEl.removeEventListener("focusout", onFocusOut);
      cardEl.removeEventListener("mousemove", onMouseMove);
      cardEl.removeEventListener("mouseleave", resetTilt);
    });
  }

  // Magnetic hover (desktop fine pointer) + click ripple on submit buttons
  if (!reduced && cardEl) {
    cardEl.querySelectorAll(".auth-submit-btn").forEach((btn) => {
      if (canHoverFine) {
        const onBtnMove = (e) => {
          if (btn.disabled) return;
          const r = btn.getBoundingClientRect();
          const dx = Math.max(-6, Math.min(6, (e.clientX - (r.left + r.width / 2)) * 0.08));
          const dy = Math.max(-4, Math.min(4, (e.clientY - (r.top + r.height / 2)) * 0.14));
          btn.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        };
        const onBtnLeave = () => {
          btn.style.transform = "";
        };
        btn.addEventListener("mousemove", onBtnMove, { passive: true });
        btn.addEventListener("mouseleave", onBtnLeave, { passive: true });
        extraCleanups.push(() => {
          btn.removeEventListener("mousemove", onBtnMove);
          btn.removeEventListener("mouseleave", onBtnLeave);
        });
      }

      const onPointerDown = (e) => {
        if (btn.disabled) return;
        const r = btn.getBoundingClientRect();
        const size = Math.max(r.width, r.height);
        const ripple = document.createElement("span");
        ripple.className = "btn-ripple";
        ripple.style.width = `${size}px`;
        ripple.style.height = `${size}px`;
        ripple.style.left = `${(e.clientX ? e.clientX - r.left : r.width / 2) - size / 2}px`;
        ripple.style.top = `${(e.clientY ? e.clientY - r.top : r.height / 2) - size / 2}px`;
        btn.appendChild(ripple);
        setTimeout(() => ripple.remove(), 550);
      };
      btn.addEventListener("pointerdown", onPointerDown, { passive: true });
      extraCleanups.push(() => btn.removeEventListener("pointerdown", onPointerDown));
    });
  }

  return {
    cardEl,
    auth3d,
    cleanup: () => {
      cleanupKeyboard();
      cleanupLabels();
      extraCleanups.forEach((fn) => fn());
      auth3d.dispose();
    },
  };
}

async function fadeAndRedirect(auth3dCtrl, root, targetPath, navigate) {
  const shell = root.querySelector(".auth-shell");
  if (!prefersReducedMotion() && shell) {
    shell.style.transition = "opacity 0.28s ease";
    const flyPromise = auth3dCtrl?.flyOut ? auth3dCtrl.flyOut() : Promise.resolve();
    shell.style.opacity = "0";
    await Promise.race([flyPromise, new Promise((r) => setTimeout(r, 380))]);
  }
  navigate(targetPath);
}

function setBtnLoading(btn, loading, idleText, loadingText) {
  if (!btn) return;
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<span class="btn-spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`
    : escapeHtml(idleText);
}

function formatMMSS(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function startResendTimer(btn, initialSeconds = 60) {
  let left = initialSeconds;
  let timerId = null;

  const renderTick = () => {
    if (!document.body.contains(btn)) {
      if (timerId) clearInterval(timerId);
      return;
    }
    if (left <= 0) {
      if (timerId) clearInterval(timerId);
      timerId = null;
      btn.disabled = false;
      btn.textContent = "Resend code";
    } else {
      btn.disabled = true;
      btn.textContent = `Resend code in ${formatMMSS(left)}`;
    }
  };

  renderTick();
  timerId = setInterval(() => {
    left -= 1;
    renderTick();
  }, 1000);

  return () => {
    if (timerId) clearInterval(timerId);
  };
}

function mountOtpBoxes(container, onComplete) {
  const inputs = Array.from(container.querySelectorAll(".otp-box"));
  if (inputs.length !== 6) return { getValue: () => "", clear: () => {}, markVerified: () => {} };

  const getValue = () => inputs.map((i) => i.value.trim()).join("");
  const triggerIfComplete = () => {
    const code = getValue();
    if (/^\d{6}$/.test(code)) {
      onComplete(code);
    }
  };

  inputs.forEach((box, idx) => {
    box.addEventListener("input", () => {
      const digits = box.value.replace(/\D/g, "");
      if (digits.length > 1) {
        // Handle autofill or paste directly into first box
        digits.slice(0, 6).split("").forEach((ch, offset) => {
          if (inputs[offset]) inputs[offset].value = ch;
        });
        const nextIdx = Math.min(5, digits.length);
        inputs[nextIdx].focus();
        triggerIfComplete();
        return;
      }
      box.value = digits;
      if (digits && idx < 5) {
        inputs[idx + 1].focus();
      }
      triggerIfComplete();
    });

    box.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !box.value && idx > 0) {
        inputs[idx - 1].value = "";
        inputs[idx - 1].focus();
      } else if (e.key === "ArrowLeft" && idx > 0) {
        inputs[idx - 1].focus();
      } else if (e.key === "ArrowRight" && idx < 5) {
        inputs[idx + 1].focus();
      }
    });

    box.addEventListener("paste", (e) => {
      e.preventDefault();
      const pasted = (e.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, 6);
      if (!pasted) return;
      pasted.split("").forEach((ch, i) => {
        if (inputs[i]) inputs[i].value = ch;
      });
      inputs[Math.min(5, pasted.length - 1)].focus();
      triggerIfComplete();
    });
  });

  setTimeout(() => inputs[0].focus(), 40);

  return {
    getValue,
    clear: () => {
      inputs.forEach((i) => {
        i.value = "";
        i.classList.remove("verified");
      });
      inputs[0].focus();
    },
    markVerified: () => inputs.forEach((i) => i.classList.add("verified")),
  };
}

/* ==========================================================================
   1. LOGIN PAGE (/login) — "Welcome back"
   ========================================================================== */
export function renderLoginPage(root, navigate) {
  document.title = "Welcome back · TrailBite";

  root.innerHTML = renderAuthShell({
    title: "Welcome back",
    subtitle: "Sign in to browse Bengaluru kitchens and track your orders.",
    cardBodyHtml: `
      <form id="loginForm" novalidate>
        <div class="auth-field auth-float-field">
          <input id="loginEmail" class="input" type="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="email" enterkeyhint="next" required placeholder=" " />
          <label class="auth-float-label" for="loginEmail">Email</label>
          <p id="loginEmailErr" class="field-error hidden"></p>
        </div>

        <div class="auth-field">
          <div class="auth-password-wrap auth-float-field">
            <input id="loginPassword" class="input" type="password" autocomplete="current-password" enterkeyhint="go" required placeholder=" " />
            <label class="auth-float-label" for="loginPassword">Password</label>
            <button id="loginEyeBtn" class="auth-eye-btn" type="button" aria-label="Show password"></button>
          </div>
          <p id="loginPwErr" class="field-error hidden"></p>
          <div class="auth-field-meta">
            <a href="/forgot-password" data-link class="auth-link" style="font-size:0.86rem;">Forgot password?</a>
          </div>
        </div>

        <div id="loginBannerErr" class="auth-error-banner hidden" role="alert">
          <span id="loginBannerText"></span>
          <div id="loginVerifyWrap" class="hidden" style="margin-top:0.6rem;">
            <button id="loginResendBtn" class="btn btn-outline btn-sm" type="button">Resend code</button>
          </div>
        </div>
        <div id="loginBannerOk" class="auth-success-banner hidden" role="status"></div>

        <button id="loginSubmitBtn" class="btn btn-primary auth-submit-btn" style="width:100%;" type="submit">Sign in</button>
      </form>

      <p class="auth-card-switch">
        New here? <a href="/signup" data-link class="auth-link">Create an account</a>
      </p>
    `,
  });

  const motion = attachAuthEnhancements(root, "/login");
  bindPasswordToggle("loginPassword", "loginEyeBtn");

  const emailEl = document.getElementById("loginEmail");
  const pwEl = document.getElementById("loginPassword");
  const emailErr = document.getElementById("loginEmailErr");
  const pwErr = document.getElementById("loginPwErr");
  const banner = document.getElementById("loginBannerErr");
  const okBanner = document.getElementById("loginBannerOk");
  const bannerText = document.getElementById("loginBannerText");
  const verifyWrap = document.getElementById("loginVerifyWrap");
  const submitBtn = document.getElementById("loginSubmitBtn");

  const validateEmailField = () => {
    const ok = isValidEmail(emailEl.value);
    emailEl.classList.toggle("invalid", !ok);
    emailErr.textContent = ok ? "" : "Enter a valid email";
    emailErr.classList.toggle("hidden", ok);
    return ok;
  };

  emailEl.addEventListener("blur", validateEmailField);
  pwEl.addEventListener("blur", () => {
    const ok = pwEl.value.length > 0;
    pwEl.classList.toggle("invalid", !ok);
    pwErr.textContent = ok ? "" : "Enter your password";
    pwErr.classList.toggle("hidden", ok);
  });

  let unverifiedEmail = "";
  let isSubmitting = false;

  document.getElementById("loginResendBtn")?.addEventListener("click", async () => {
    if (!unverifiedEmail || isSubmitting) return;
    isSubmitting = true;
    sessionStorage.setItem(PENDING_EMAIL_KEY, unverifiedEmail);
    try {
      await apiFetch("/api/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email: unverifiedEmail }),
      });
    } catch {
      // Navigate to verify page even if cooldown is active so user can enter existing code
    } finally {
      isSubmitting = false;
    }
    navigate("/verify-email");
  });

  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    banner.classList.add("hidden");
    okBanner.classList.add("hidden");
    verifyWrap.classList.add("hidden");

    const emailOk = validateEmailField();
    const pwOk = pwEl.value.length > 0;
    if (!pwOk) {
      pwEl.classList.add("invalid");
      pwErr.textContent = "Enter your password";
      pwErr.classList.remove("hidden");
    }
    if (!emailOk || !pwOk) {
      shakeAuthCard(motion.cardEl);
      return;
    }

    isSubmitting = true;
    setBtnLoading(submitBtn, true, "Sign in", "Signing in…");
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: emailEl.value.trim(),
          password: pwEl.value,
        }),
      });
      setAuth(data.access_token, data.user);
      showAnimatedSuccess(okBanner, `Welcome back, ${data.user.name}!`);
      showToast(`Welcome back, ${data.user.name}!`, "success");
      await fadeAndRedirect(motion.auth3d, root, roleHomePath(data.user.role), navigate);
    } catch (err) {
      if (err.status === 403 && err.message.toLowerCase().includes("verify")) {
        unverifiedEmail = emailEl.value.trim().toLowerCase();
        bannerText.textContent = "Please verify your email first";
        verifyWrap.classList.remove("hidden");
      } else if (err.status === 429) {
        bannerText.textContent = "Too many attempts, try again in 5 minutes";
      } else if (err.status === 401) {
        bannerText.textContent = "Incorrect email or password";
      } else {
        bannerText.textContent = err.message;
      }
      banner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
    } finally {
      isSubmitting = false;
      setBtnLoading(submitBtn, false, "Sign in", "Signing in…");
    }
  });

  return motion.cleanup;
}

/* ==========================================================================
   2. SIGNUP PAGE (/signup) — "Create your account"
   ========================================================================== */
export function renderSignupPage(root, navigate) {
  document.title = "Create your account · TrailBite";

  root.innerHTML = renderAuthShell({
    title: "Create your account",
    subtitle: "Order fresh meals across Bengaluru and follow every delivery live.",
    cardBodyHtml: `
      <form id="signupForm" novalidate>
        <div class="auth-field auth-float-field">
          <input id="signupName" class="input" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="next" required minlength="2" placeholder=" " />
          <label class="auth-float-label" for="signupName">Full name</label>
          <p id="signupNameErr" class="field-error hidden"></p>
        </div>

        <div class="auth-field auth-float-field">
          <input id="signupEmail" class="input" type="email" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" required placeholder=" " />
          <label class="auth-float-label" for="signupEmail">Email</label>
          <p id="signupEmailErr" class="field-error hidden"></p>
        </div>

        <div class="auth-field auth-float-field">
          <input id="signupPhone" class="input" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="next" placeholder=" " />
          <label class="auth-float-label" for="signupPhone">Phone (optional)</label>
        </div>

        <div class="auth-field">
          <div class="auth-password-wrap auth-float-field">
            <input id="signupPassword" class="input" type="password" autocomplete="new-password" enterkeyhint="next" required minlength="8" placeholder=" " />
            <label class="auth-float-label" for="signupPassword">Password</label>
            <button id="signupEye1" class="auth-eye-btn" type="button" aria-label="Show password"></button>
          </div>
          <div class="pw-meter-track" aria-hidden="true">
            <div id="signupMeterFill" class="pw-meter-fill"></div>
          </div>
          <div class="auth-row-between">
            <span id="signupMeterLabel" class="text-muted" style="font-size:0.78rem;"></span>
          </div>
          <ul class="pw-rules" id="signupPwRules">
            <li data-rule="len">• At least 8 characters</li>
            <li data-rule="case">• Uppercase and lowercase letters</li>
            <li data-rule="num">• At least one number or symbol</li>
          </ul>
          <p id="signupPwErr" class="field-error hidden"></p>
        </div>

        <div class="auth-field">
          <div class="auth-password-wrap auth-float-field">
            <input id="signupConfirm" class="input" type="password" autocomplete="new-password" enterkeyhint="done" required placeholder=" " />
            <label class="auth-float-label" for="signupConfirm">Confirm password</label>
            <button id="signupEye2" class="auth-eye-btn" type="button" aria-label="Show password"></button>
          </div>
          <p id="signupConfirmErr" class="field-error hidden"></p>
        </div>

        <label class="auth-checkbox-row" for="signupTerms">
          <input id="signupTerms" type="checkbox" required />
          <span>
            I agree to the <a href="/terms" data-link class="auth-link">Terms</a> and
            <a href="/privacy" data-link class="auth-link">Privacy Policy</a>
          </span>
        </label>
        <p id="signupTermsErr" class="field-error hidden" style="margin:-0.6rem 0 0.85rem;"></p>

        <div id="signupBannerErr" class="auth-error-banner hidden" role="alert">
          <span id="signupBannerText"></span>
          <div id="signupRetryWrap" class="hidden" style="margin-top:0.6rem;">
            <button id="signupRetryBtn" class="btn btn-outline btn-sm" type="button">Retry</button>
          </div>
        </div>

        <button id="signupSubmitBtn" class="btn btn-primary auth-submit-btn" style="width:100%;" type="submit">Create account</button>
      </form>

      <p class="auth-card-switch">
        Already have an account? <a href="/login" data-link class="auth-link">Sign in</a>
      </p>
    `,
  });

  const motion = attachAuthEnhancements(root, "/signup");
  bindPasswordToggle("signupPassword", "signupEye1");
  bindPasswordToggle("signupConfirm", "signupEye2");

  const nameEl = document.getElementById("signupName");
  const emailEl = document.getElementById("signupEmail");
  const phoneEl = document.getElementById("signupPhone");
  const pwEl = document.getElementById("signupPassword");
  const confirmEl = document.getElementById("signupConfirm");
  const termsEl = document.getElementById("signupTerms");
  const submitBtn = document.getElementById("signupSubmitBtn");
  let isSubmitting = false;

  const updateStrength = () => {
    const res = evaluatePassword(pwEl.value);
    const fill = document.getElementById("signupMeterFill");
    const label = document.getElementById("signupMeterLabel");
    if (fill) {
      fill.style.width = res.width;
      fill.style.backgroundColor = res.color;
    }
    if (label) label.textContent = res.label ? `Strength: ${res.label}` : "";
    const rules = document.getElementById("signupPwRules");
    rules?.querySelector('[data-rule="len"]')?.classList.toggle("met", res.hasLen);
    rules?.querySelector('[data-rule="case"]')?.classList.toggle("met", res.hasCases);
    rules?.querySelector('[data-rule="num"]')?.classList.toggle("met", res.hasNumOrSym);
    return res;
  };

  pwEl.addEventListener("input", updateStrength);

  const checkName = () => {
    const ok = nameEl.value.trim().length >= 2;
    nameEl.classList.toggle("invalid", !ok);
    const err = document.getElementById("signupNameErr");
    err.textContent = ok ? "" : "Enter your full name";
    err.classList.toggle("hidden", ok);
    return ok;
  };
  const checkEmail = () => {
    const ok = isValidEmail(emailEl.value);
    emailEl.classList.toggle("invalid", !ok);
    const err = document.getElementById("signupEmailErr");
    err.textContent = ok ? "" : "Enter a valid email";
    err.classList.toggle("hidden", ok);
    return ok;
  };
  const checkPw = () => {
    const { hasLen, hasCases, hasNumOrSym } = updateStrength();
    const ok = hasLen && hasCases && hasNumOrSym;
    pwEl.classList.toggle("invalid", !ok);
    const err = document.getElementById("signupPwErr");
    err.textContent = ok ? "" : "Use 8+ characters with upper, lower, and a number or symbol";
    err.classList.toggle("hidden", ok);
    return ok;
  };
  const checkConfirm = () => {
    const ok = confirmEl.value.length > 0 && confirmEl.value === pwEl.value;
    confirmEl.classList.toggle("invalid", !ok);
    const err = document.getElementById("signupConfirmErr");
    err.textContent = ok ? "" : "Passwords do not match";
    err.classList.toggle("hidden", ok);
    return ok;
  };
  const checkTerms = () => {
    const ok = termsEl.checked;
    const err = document.getElementById("signupTermsErr");
    err.textContent = ok ? "" : "Please agree to the Terms and Privacy Policy";
    err.classList.toggle("hidden", ok);
    return ok;
  };

  nameEl.addEventListener("blur", checkName);
  emailEl.addEventListener("blur", checkEmail);
  pwEl.addEventListener("blur", checkPw);
  confirmEl.addEventListener("blur", checkConfirm);

  const performSignup = async () => {
    if (isSubmitting) return;
    const banner = document.getElementById("signupBannerErr");
    const bannerText = document.getElementById("signupBannerText");
    const retryWrap = document.getElementById("signupRetryWrap");
    banner.classList.add("hidden");
    retryWrap.classList.add("hidden");

    const ok = [checkName(), checkEmail(), checkPw(), checkConfirm(), checkTerms()].every(Boolean);
    if (!ok) {
      shakeAuthCard(motion.cardEl);
      return;
    }

    isSubmitting = true;
    setBtnLoading(submitBtn, true, "Create account", "Creating account…");
    try {
      const email = emailEl.value.trim().toLowerCase();
      await apiFetch("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          name: nameEl.value.trim(),
          email,
          phone: phoneEl.value.trim(),
          password: pwEl.value,
          role: "customer",
        }),
      });
      sessionStorage.setItem(PENDING_EMAIL_KEY, email);
      navigate("/verify-email");
    } catch (err) {
      if (err.status === 503 || err.message.toLowerCase().includes("could not send")) {
        bannerText.textContent = "Could not send the code";
        retryWrap.classList.remove("hidden");
      } else {
        bannerText.textContent = err.message;
      }
      banner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
    } finally {
      isSubmitting = false;
      setBtnLoading(submitBtn, false, "Create account", "Creating account…");
    }
  };

  document.getElementById("signupForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    performSignup();
  });
  document.getElementById("signupRetryBtn")?.addEventListener("click", performSignup);

  return motion.cleanup;
}

/* ==========================================================================
   3. VERIFY EMAIL PAGE (/verify-email) — "Verify your email"
   ========================================================================== */
export function renderVerifyEmailPage(root, navigate, queryParams) {
  document.title = "Verify your email · TrailBite";

  const email = (
    queryParams.get("email") ||
    sessionStorage.getItem(PENDING_EMAIL_KEY) ||
    ""
  ).trim().toLowerCase();

  if (!email) {
    navigate("/signup");
    return () => {};
  }
  sessionStorage.setItem(PENDING_EMAIL_KEY, email);

  root.innerHTML = renderAuthShell({
    title: "Verify your email",
    subtitle: `We sent a 6-digit code to ${maskEmail(email)}.`,
    cardBodyHtml: `
      <form id="verifyForm" novalidate>
        <label class="field-label" for="otpBox0">Verification code</label>
        <div class="otp-grid" id="verifyOtpGrid">
          <input id="otpBox0" class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" autocomplete="one-time-code" aria-label="Digit 1" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 2" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 3" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 4" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 5" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="done" aria-label="Digit 6" />
        </div>

        <p class="text-muted" style="font-size:0.84rem;margin:0 0 0.85rem;">
          Code expires in 5 minutes.
        </p>

        <div id="verifyErrBanner" class="auth-error-banner hidden" role="alert"></div>
        <div id="verifyOkBanner" class="auth-success-banner hidden" role="status"></div>

        <button id="verifySubmitBtn" class="btn btn-primary auth-submit-btn" style="width:100%;margin-bottom:0.85rem;" type="submit">Verify email</button>

        <div class="auth-row-between">
          <button id="verifyResendBtn" class="btn btn-outline btn-sm" type="button">Resend code in 0:60</button>
          <div style="display:flex;gap:0.9rem;">
            <a href="/signup" data-link class="auth-link">Change email</a>
            <a href="/login" data-link class="auth-link">Back to sign in</a>
          </div>
        </div>
      </form>
    `,
  });

  const motion = attachAuthEnhancements(root, "/verify-email");
  const errBanner = document.getElementById("verifyErrBanner");
  const okBanner = document.getElementById("verifyOkBanner");
  const submitBtn = document.getElementById("verifySubmitBtn");
  const resendBtn = document.getElementById("verifyResendBtn");
  const otpGridEl = document.getElementById("verifyOtpGrid");
  animateOtpPopIn(otpGridEl);

  let stopTimer = startResendTimer(resendBtn, 60);
  let submitting = false;
  let resending = false;

  const submitCode = async (code) => {
    if (submitting) return;
    errBanner.classList.add("hidden");
    if (!/^\d{6}$/.test(code)) {
      errBanner.textContent = "Enter all 6 digits.";
      errBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
      return;
    }

    submitting = true;
    setBtnLoading(submitBtn, true, "Verify email", "Verifying…");
    try {
      await apiFetch("/api/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ email, code }),
      });
      otpCtrl.markVerified();
      spawnOtpConfetti(otpGridEl);
      showAnimatedSuccess(okBanner, "Email verified! Taking you to sign in…");
      sessionStorage.removeItem(PENDING_EMAIL_KEY);
      showToast("Email verified! You can now sign in.", "success");
      setTimeout(() => navigate("/login"), 1000);
    } catch (err) {
      errBanner.textContent = err.message;
      errBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
      otpCtrl.clear();
    } finally {
      submitting = false;
      setBtnLoading(submitBtn, false, "Verify email", "Verifying…");
    }
  };

  const otpCtrl = mountOtpBoxes(otpGridEl, submitCode);

  document.getElementById("verifyForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    submitCode(otpCtrl.getValue());
  });

  resendBtn?.addEventListener("click", async () => {
    if (resending) return;
    resending = true;
    errBanner.classList.add("hidden");
    resendBtn.disabled = true;
    try {
      const res = await apiFetch("/api/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      showToast(res.message, "success");
      stopTimer();
      stopTimer = startResendTimer(resendBtn, 60);
      otpCtrl.clear();
    } catch (err) {
      errBanner.textContent = err.message;
      errBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
      resendBtn.disabled = false;
    } finally {
      resending = false;
    }
  });

  return () => {
    stopTimer();
    motion.cleanup();
  };
}

/* ==========================================================================
   4. FORGOT PASSWORD PAGE (/forgot-password) — "Forgot your password?"
   ========================================================================== */
export function renderForgotPasswordPage(root, navigate) {
  document.title = "Forgot your password? · TrailBite";

  root.innerHTML = renderAuthShell({
    title: "Forgot your password?",
    subtitle: "Enter your email and we will send a 6-digit code to reset it.",
    cardBodyHtml: `
      <form id="forgotEmailForm" novalidate>
        <div class="auth-field auth-float-field">
          <input id="forgotEmail" class="input" type="email" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" required placeholder=" " />
          <label class="auth-float-label" for="forgotEmail">Email</label>
          <p id="forgotEmailErr" class="field-error hidden"></p>
        </div>

        <div id="forgotErrBanner" class="auth-error-banner hidden" role="alert"></div>
        <button id="forgotSendBtn" class="btn btn-primary auth-submit-btn" style="width:100%;" type="submit">Send code</button>
      </form>

      <form id="forgotCodeForm" class="hidden" novalidate>
        <p class="text-muted" id="forgotCodeSub" style="margin-top:0;font-size:0.92rem;"></p>
        <label class="field-label" for="resetOtp0">6-digit code</label>
        <div class="otp-grid" id="forgotOtpGrid">
          <input id="resetOtp0" class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" autocomplete="one-time-code" aria-label="Digit 1" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 2" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 3" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 4" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="next" aria-label="Digit 5" />
          <input class="otp-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" enterkeyhint="done" aria-label="Digit 6" />
        </div>
        <p class="text-muted" style="font-size:0.84rem;margin:0 0 0.85rem;">Code expires in 5 minutes.</p>
        <div id="forgotCodeErrBanner" class="auth-error-banner hidden" role="alert"></div>
        <button id="forgotVerifyBtn" class="btn btn-primary auth-submit-btn" style="width:100%;margin-bottom:0.85rem;" type="submit">Continue</button>
        <div class="auth-row-between">
          <button id="forgotResendBtn" class="btn btn-outline btn-sm" type="button">Resend code in 0:60</button>
          <button id="forgotChangeEmailBtn" class="auth-link" style="background:none;border:none;cursor:pointer;" type="button">Change email</button>
        </div>
      </form>

      <p class="auth-card-switch">
        Remembered it? <a href="/login" data-link class="auth-link">Back to sign in</a>
      </p>
    `,
  });

  const motion = attachAuthEnhancements(root, "/forgot-password");
  const emailForm = document.getElementById("forgotEmailForm");
  const codeForm = document.getElementById("forgotCodeForm");
  const emailEl = document.getElementById("forgotEmail");
  const emailErr = document.getElementById("forgotEmailErr");
  const errBanner = document.getElementById("forgotErrBanner");
  const codeErrBanner = document.getElementById("forgotCodeErrBanner");
  const sendBtn = document.getElementById("forgotSendBtn");
  const verifyBtn = document.getElementById("forgotVerifyBtn");
  const resendBtn = document.getElementById("forgotResendBtn");

  let targetEmail = "";
  let stopTimer = () => {};
  let otpCtrl = null;
  let sendingEmail = false;
  let checkingCode = false;
  let resending = false;

  const validateEmail = () => {
    const ok = isValidEmail(emailEl.value);
    emailEl.classList.toggle("invalid", !ok);
    emailErr.textContent = ok ? "" : "Enter a valid email";
    emailErr.classList.toggle("hidden", ok);
    return ok;
  };
  emailEl.addEventListener("blur", validateEmail);

  const verifyResetCode = async (code) => {
    if (checkingCode) return;
    codeErrBanner.classList.add("hidden");
    if (!/^\d{6}$/.test(code)) {
      codeErrBanner.textContent = "Enter all 6 digits.";
      codeErrBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
      return;
    }

    checkingCode = true;
    setBtnLoading(verifyBtn, true, "Continue", "Checking…");
    try {
      await apiFetch("/api/auth/verify-reset-code", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail, code }),
      });
      const forgotGrid = document.getElementById("forgotOtpGrid");
      otpCtrl?.markVerified();
      spawnOtpConfetti(forgotGrid);
      sessionStorage.setItem(RESET_EMAIL_KEY, targetEmail);
      sessionStorage.setItem(RESET_CODE_KEY, code);
      setTimeout(() => navigate("/reset-password"), prefersReducedMotion() ? 0 : 420);
    } catch (err) {
      codeErrBanner.textContent = err.message;
      codeErrBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
      otpCtrl?.clear();
    } finally {
      checkingCode = false;
      setBtnLoading(verifyBtn, false, "Continue", "Checking…");
    }
  };

  emailForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sendingEmail) return;
    errBanner.classList.add("hidden");
    if (!validateEmail()) {
      shakeAuthCard(motion.cardEl);
      return;
    }

    sendingEmail = true;
    targetEmail = emailEl.value.trim().toLowerCase();
    setBtnLoading(sendBtn, true, "Send code", "Sending…");
    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      emailForm.classList.add("hidden");
      codeForm.classList.remove("hidden");
      document.getElementById("forgotCodeSub").textContent =
        `We sent a 6-digit code to ${maskEmail(targetEmail)}.`;
      stopTimer();
      stopTimer = startResendTimer(resendBtn, 60);
      const forgotGrid = document.getElementById("forgotOtpGrid");
      otpCtrl = mountOtpBoxes(forgotGrid, verifyResetCode);
      animateOtpPopIn(forgotGrid);
    } catch (err) {
      errBanner.textContent = err.message;
      errBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
    } finally {
      sendingEmail = false;
      setBtnLoading(sendBtn, false, "Send code", "Sending…");
    }
  });

  codeForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (otpCtrl) verifyResetCode(otpCtrl.getValue());
  });

  resendBtn?.addEventListener("click", async () => {
    if (resending) return;
    resending = true;
    codeErrBanner.classList.add("hidden");
    resendBtn.disabled = true;
    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      showToast("A new 6-digit code has been sent.", "success");
      stopTimer();
      stopTimer = startResendTimer(resendBtn, 60);
      otpCtrl?.clear();
    } catch (err) {
      codeErrBanner.textContent = err.message;
      codeErrBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
      resendBtn.disabled = false;
    } finally {
      resending = false;
    }
  });

  document.getElementById("forgotChangeEmailBtn")?.addEventListener("click", () => {
    stopTimer();
    codeForm.classList.add("hidden");
    emailForm.classList.remove("hidden");
    emailEl.focus();
  });

  return () => {
    stopTimer();
    motion.cleanup();
  };
}

/* ==========================================================================
   5. RESET PASSWORD PAGE (/reset-password) — "Set a new password"
   ========================================================================== */
export function renderResetPasswordPage(root, navigate) {
  document.title = "Set a new password · TrailBite";

  const email = sessionStorage.getItem(RESET_EMAIL_KEY) || "";
  const code = sessionStorage.getItem(RESET_CODE_KEY) || "";

  if (!email || !/^\d{6}$/.test(code)) {
    navigate("/forgot-password");
    return () => {};
  }

  root.innerHTML = renderAuthShell({
    title: "Set a new password",
    subtitle: `Choose a strong new password for ${maskEmail(email)}.`,
    cardBodyHtml: `
      <form id="resetForm" novalidate>
        <div class="auth-field">
          <div class="auth-password-wrap auth-float-field">
            <input id="resetNewPw" class="input" type="password" autocomplete="new-password" enterkeyhint="next" required minlength="8" placeholder=" " />
            <label class="auth-float-label" for="resetNewPw">New password</label>
            <button id="resetEye1" class="auth-eye-btn" type="button" aria-label="Show password"></button>
          </div>
          <div class="pw-meter-track" aria-hidden="true">
            <div id="resetMeterFill" class="pw-meter-fill"></div>
          </div>
          <span id="resetMeterLabel" class="text-muted" style="font-size:0.78rem;"></span>
          <ul class="pw-rules" id="resetPwRules">
            <li data-rule="len">• At least 8 characters</li>
            <li data-rule="case">• Uppercase and lowercase letters</li>
            <li data-rule="num">• At least one number or symbol</li>
          </ul>
          <p id="resetPwErr" class="field-error hidden"></p>
        </div>

        <div class="auth-field">
          <div class="auth-password-wrap auth-float-field">
            <input id="resetConfirmPw" class="input" type="password" autocomplete="new-password" enterkeyhint="done" required placeholder=" " />
            <label class="auth-float-label" for="resetConfirmPw">Confirm password</label>
            <button id="resetEye2" class="auth-eye-btn" type="button" aria-label="Show password"></button>
          </div>
          <p id="resetConfirmErr" class="field-error hidden"></p>
        </div>

        <div id="resetBannerErr" class="auth-error-banner hidden" role="alert"></div>
        <div id="resetBannerOk" class="auth-success-banner hidden" role="status"></div>

        <button id="resetSubmitBtn" class="btn btn-primary auth-submit-btn" style="width:100%;" type="submit">Update password</button>
      </form>
    `,
  });

  const motion = attachAuthEnhancements(root, "/reset-password");
  bindPasswordToggle("resetNewPw", "resetEye1");
  bindPasswordToggle("resetConfirmPw", "resetEye2");

  const pwEl = document.getElementById("resetNewPw");
  const confirmEl = document.getElementById("resetConfirmPw");
  const submitBtn = document.getElementById("resetSubmitBtn");
  let isSubmitting = false;

  const updateStrength = () => {
    const res = evaluatePassword(pwEl.value);
    document.getElementById("resetMeterFill").style.width = res.width;
    document.getElementById("resetMeterFill").style.backgroundColor = res.color;
    document.getElementById("resetMeterLabel").textContent = res.label ? `Strength: ${res.label}` : "";
    const rules = document.getElementById("resetPwRules");
    rules?.querySelector('[data-rule="len"]')?.classList.toggle("met", res.hasLen);
    rules?.querySelector('[data-rule="case"]')?.classList.toggle("met", res.hasCases);
    rules?.querySelector('[data-rule="num"]')?.classList.toggle("met", res.hasNumOrSym);
    return res;
  };

  pwEl.addEventListener("input", updateStrength);

  const checkPw = () => {
    const { hasLen, hasCases, hasNumOrSym } = updateStrength();
    const ok = hasLen && hasCases && hasNumOrSym;
    pwEl.classList.toggle("invalid", !ok);
    const err = document.getElementById("resetPwErr");
    err.textContent = ok ? "" : "Use 8+ characters with upper, lower, and a number or symbol";
    err.classList.toggle("hidden", ok);
    return ok;
  };
  const checkConfirm = () => {
    const ok = confirmEl.value.length > 0 && confirmEl.value === pwEl.value;
    confirmEl.classList.toggle("invalid", !ok);
    const err = document.getElementById("resetConfirmErr");
    err.textContent = ok ? "" : "Passwords do not match";
    err.classList.toggle("hidden", ok);
    return ok;
  };

  pwEl.addEventListener("blur", checkPw);
  confirmEl.addEventListener("blur", checkConfirm);

  document.getElementById("resetForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    const errBanner = document.getElementById("resetBannerErr");
    const okBanner = document.getElementById("resetBannerOk");
    errBanner.classList.add("hidden");
    if (!checkPw() || !checkConfirm()) {
      shakeAuthCard(motion.cardEl);
      return;
    }

    isSubmitting = true;
    setBtnLoading(submitBtn, true, "Update password", "Updating…");
    try {
      await apiFetch("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email, code, new_password: pwEl.value }),
      });
      sessionStorage.removeItem(RESET_EMAIL_KEY);
      sessionStorage.removeItem(RESET_CODE_KEY);
      showAnimatedSuccess(okBanner, "Password updated! Redirecting you to sign in…");
      showToast("Password updated!", "success");
      setTimeout(() => navigate("/login"), 1100);
    } catch (err) {
      errBanner.textContent = err.message;
      errBanner.classList.remove("hidden");
      shakeAuthCard(motion.cardEl);
    } finally {
      isSubmitting = false;
      setBtnLoading(submitBtn, false, "Update password", "Updating…");
    }
  });

  return motion.cleanup;
}
