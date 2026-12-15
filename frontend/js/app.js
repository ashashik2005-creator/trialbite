/**
 * TrailBite Single-Page Application Router, Session Bootstrap & Auth Guard.
 */

import {
  apiFetch,
  fetchAppMode,
  getToken,
  getUser,
  isTokenExpired,
  logout,
  setAuth,
} from "/js/api.js";
import {
  attachInteractiveMotion,
  initKineticHeadlines,
  initNavbarScrollFX,
  initParallaxLayers,
  initScrollDrawPaths,
  initScrollProgressBar,
  runScooterPreloader,
  triggerRouteCurtain,
} from "/js/animations/effects.js";
import { initNavbarAndOverlays } from "/js/components/ui.js";
import { renderHomePage } from "/js/pages/home.js";
import {
  renderForgotPasswordPage,
  renderLoginPage,
  renderResetPasswordPage,
  renderSignupPage,
  renderVerifyEmailPage,
} from "/js/pages/auth.js";
import {
  renderCheckoutPage,
  renderMenuPage,
  renderOrdersHistoryPage,
  renderProfilePage,
  renderPublicInfoPage,
  renderRestaurantsPage,
} from "/js/pages/ordering.js";
import { renderTrackingPage } from "/js/pages/tracking.js";
import { renderStyleGuidePage } from "/js/pages/styleGuide.js";
import { renderDesignPreviewPage } from "/js/pages/designPreview.js";
import {
  renderAdminDashboard,
  renderDeliveryDashboard,
  renderRestaurantDashboard,
} from "/js/pages/dashboards.js";

async function isDevelopmentMode() {
  const cfg = await fetchAppMode();
  return Boolean(cfg.is_dev);
}

const AUTH_PATHS = new Set([
  "/login",
  "/signup",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
]);

const PUBLIC_PATHS = new Set([
  ...AUTH_PATHS,
  "/privacy",
  "/terms",
  "/refund-policy",
  "/contact",
  "/grievance",
]);

const appView = document.getElementById("appView");
let activeCleanup = null;
let routeDrawCleanup = null;
let routeParallaxCleanup = null;

function roleHomePath(role) {
  if (role === "restaurant") return "/dashboard/restaurant";
  if (role === "delivery") return "/dashboard/delivery";
  if (role === "admin") return "/dashboard/admin";
  return "/";
}

function isSignedIn() {
  const token = getToken();
  const user = getUser();
  if (!token || !user || isTokenExpired(token)) {
    if (token || user) logout();
    return false;
  }
  return true;
}

export async function navigate(path, pushState = true) {
  if (typeof routeDrawCleanup === "function") {
    routeDrawCleanup();
    routeDrawCleanup = null;
  }
  if (typeof routeParallaxCleanup === "function") {
    routeParallaxCleanup();
    routeParallaxCleanup = null;
  }
  if (typeof activeCleanup === "function") {
    activeCleanup();
    activeCleanup = null;
  }

  const url = new URL(path, window.location.origin);
  let targetPath = url.pathname;
  let params = url.searchParams;

  if (pushState) {
    triggerRouteCurtain();
  }

  const authed = isSignedIn();
  const modeCfg = await fetchAppMode();
  const isDevStyleGuide = targetPath === "/style-guide" && Boolean(modeCfg.is_dev);
  const isDevPreview = targetPath === "/design-preview" && Boolean(modeCfg.is_dev);

  // Enforce login-first screen: visitors cannot open home, menus, cart, or app pages
  if (!authed && !PUBLIC_PATHS.has(targetPath) && !isDevStyleGuide && !isDevPreview) {
    targetPath = "/login";
    params = new URLSearchParams();
  } else if (authed && (targetPath === "/login" || targetPath === "/signup")) {
    targetPath = roleHomePath(getUser().role);
    params = new URLSearchParams();
  }

  document.body.classList.toggle("is-auth-route", AUTH_PATHS.has(targetPath) || isDevStyleGuide || isDevPreview);

  const finalFullUrl = targetPath + (params.toString() ? `?${params.toString()}` : "");
  if (pushState && window.location.pathname + window.location.search !== finalFullUrl) {
    window.history.pushState({}, "", finalFullUrl);
  } else if (!pushState && window.location.pathname !== targetPath) {
    window.history.replaceState({}, "", finalFullUrl);
  }

  window.scrollTo(0, 0);

  if (targetPath === "/") {
    document.title = "TrailBite — Fresh Food Delivery in Bengaluru";
    activeCleanup = await renderHomePage(appView, navigate);
  } else if (targetPath === "/login") {
    activeCleanup = renderLoginPage(appView, navigate);
  } else if (targetPath === "/signup") {
    activeCleanup = renderSignupPage(appView, navigate);
  } else if (targetPath === "/verify-email") {
    activeCleanup = renderVerifyEmailPage(appView, navigate, params);
  } else if (targetPath === "/forgot-password") {
    activeCleanup = renderForgotPasswordPage(appView, navigate);
  } else if (targetPath === "/reset-password") {
    activeCleanup = renderResetPasswordPage(appView, navigate);
  } else if (isDevStyleGuide) {
    renderStyleGuidePage(appView, navigate);
  } else if (isDevPreview) {
    renderDesignPreviewPage(appView);
  } else if (targetPath === "/privacy") {
    renderPublicInfoPage(appView, "privacy");
  } else if (targetPath === "/terms") {
    renderPublicInfoPage(appView, "terms");
  } else if (targetPath === "/refund-policy") {
    renderPublicInfoPage(appView, "refund");
  } else if (targetPath === "/contact") {
    renderPublicInfoPage(appView, "contact");
  } else if (targetPath === "/grievance") {
    renderPublicInfoPage(appView, "grievance");
  } else if (targetPath === "/restaurants") {
    await renderRestaurantsPage(appView, navigate, params);
  } else if (targetPath.startsWith("/restaurant/")) {
    const slug = decodeURIComponent(targetPath.replace("/restaurant/", ""));
    await renderMenuPage(appView, navigate, slug);
  } else if (targetPath === "/checkout") {
    await renderCheckoutPage(appView, navigate);
  } else if (targetPath === "/orders") {
    await renderOrdersHistoryPage(appView, navigate);
  } else if (targetPath === "/profile" || targetPath === "/addresses") {
    await renderProfilePage(appView, navigate);
  } else if (targetPath.startsWith("/track/")) {
    const orderId = decodeURIComponent(targetPath.replace("/track/", ""));
    activeCleanup = await renderTrackingPage(appView, navigate, orderId);
  } else if (targetPath === "/dashboard/restaurant") {
    await renderRestaurantDashboard(appView);
  } else if (targetPath === "/dashboard/delivery") {
    activeCleanup = await renderDeliveryDashboard(appView);
  } else if (targetPath === "/dashboard/admin") {
    await renderAdminDashboard(appView);
  } else {
    appView.innerHTML = `
      <div class="container page-wrap" style="max-width:560px;">
        <div class="card state-box">
          <p class="eyebrow">404 · PAGE NOT FOUND</p>
          <h1 class="section-title" style="font-size:2.4rem;margin-bottom:0.75rem;">
            We couldn't find that <span class="italic-accent">page</span>
          </h1>
          <p class="text-muted" style="margin:0 0 1.4rem;">
            The link may have moved or been mistyped.
          </p>
          <div style="display:flex;justify-content:center;gap:0.75rem;flex-wrap:wrap;">
            <a href="/" data-link class="btn btn-primary btn-sm">Back to Home</a>
          </div>
        </div>
      </div>`;
  }

  // Smooth SPA transition without full-screen blink or synchronous reflow
  if (appView) {
    attachInteractiveMotion(appView);
    routeDrawCleanup = initScrollDrawPaths(appView);
    routeParallaxCleanup = initParallaxLayers(appView);
  }
}

document.addEventListener("click", (e) => {
  const link = e.target.closest("a[data-link]");
  if (!link) return;
  const href = link.getAttribute("href");
  if (!href || href.startsWith("http")) return;
  e.preventDefault();
  navigate(href);
});

window.addEventListener("popstate", () => {
  navigate(window.location.pathname + window.location.search, false);
});

window.addEventListener("trailbite:session-expired", () => {
  navigate("/login");
});

async function bootstrap() {
  runScooterPreloader();
  initNavbarAndOverlays(navigate);
  initNavbarScrollFX();
  initScrollProgressBar();

  // Keep existing session signed in across reloads until JWT expires
  const token = getToken();
  if (token && !isTokenExpired(token)) {
    try {
      const freshUser = await apiFetch("/api/auth/me");
      setAuth(token, freshUser);
    } catch {
      logout();
    }
  } else if (token) {
    logout();
  }

  await navigate(window.location.pathname + window.location.search, false);
}

bootstrap();
