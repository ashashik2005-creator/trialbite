/**
 * Live Order Tracking Page:
 * - Leaflet Bengaluru OpenStreetMap with Dark Jamun tiles & readable controls
 * - Split route polyline (dimmed completed leg + glowing ahead trail)
 * - Custom SVG scooter-with-delivery-box marker with pulsing halo & smooth RAF bearing turns
 * - Animated stage scenes (receipt, chef check, steaming pan, bag seal, gliding scooter, delivered)
 * - Authenticated WebSocket with exponential backoff + REST catch-up + tab visibility sync
 * - Optional Demo Ride Preview (only in demo mode; disabled in live mode)
 * - Inline cancel confirmation allowed strictly before Preparing
 */

import {
  apiFetch,
  BENGALURU_CENTER,
  escapeHtml,
  formatINR,
  getToken,
  getUser,
  isDemoMode,
} from "/js/api.js";
import { celebrateOrderPlaced, playSoftStatusChime, prefersReducedMotion } from "/js/animations/effects.js";
import { getStatusIconSVG, showToast } from "/js/components/ui.js";

const ORDER_STEPS = [
  "Placed",
  "Accepted",
  "Preparing",
  "Picked Up",
  "Out for Delivery",
  "Delivered",
];

const STAGE_PROGRESS = {
  Placed: 14,
  Accepted: 30,
  Preparing: 54,
  "Picked Up": 74,
  "Out for Delivery": 90,
  Delivered: 100,
  Cancelled: 0,
};

function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function calcBearingDeg(from, to) {
  const y = Math.sin(((to[1] - from[1]) * Math.PI) / 180) * Math.cos((to[0] * Math.PI) / 180);
  const x =
    Math.cos((from[0] * Math.PI) / 180) * Math.sin((to[0] * Math.PI) / 180) -
    Math.sin((from[0] * Math.PI) / 180) *
      Math.cos((to[0] * Math.PI) / 180) *
      Math.cos(((to[1] - from[1]) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function renderStageSceneSVG(status) {
  if (status === "Placed") {
    return `
      <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect x="16" y="10" width="32" height="44" rx="5" fill="#111622" stroke="#60A5FA" stroke-width="2.2"/>
        <path d="M24 23 H40 M24 31 H38 M24 39 H34" stroke="#F8FAFC" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="46" cy="46" r="8" fill="#115FD9"/>
        <path d="M43 46 L45.5 48.5 L50 43.5" stroke="#F8FAFC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  if (status === "Accepted") {
    return `
      <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M18 32 C12 24 22 14 32 18 C42 14 52 24 46 32 V42 H18 V32 Z" fill="#F8FAFC"/>
        <rect x="18" y="42" width="28" height="7" rx="3" fill="#60A5FA"/>
        <circle cx="47" cy="20" r="8" fill="#4ADE80"/>
        <path d="M44 20 L46.2 22.4 L50.5 17.8" stroke="#05070B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  if (status === "Preparing") {
    return `
      <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path class="tb-steam-line" d="M24 24 C22 18 27 16 25 11 M32 22 C30 16 35 14 33 9 M40 24 C38 18 43 16 41 11" stroke="#60A5FA" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M14 35 H46 C46 46 14 46 14 35 Z" fill="#115FD9" stroke="#F8FAFC" stroke-width="1.8"/>
        <line x1="46" y1="36" x2="57" y2="31" stroke="#F8FAFC" stroke-width="3.2" stroke-linecap="round"/>
      </svg>`;
  }
  if (status === "Picked Up") {
    return `
      <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect x="16" y="20" width="32" height="30" rx="5" fill="#60A5FA"/>
        <path d="M25 20 V16 C25 12 39 12 39 16 V20" stroke="#F8FAFC" stroke-width="2.5" stroke-linecap="round"/>
        <rect x="23" y="30" width="18" height="10" rx="3" fill="#0B0E14"/>
        <path d="M27 35 H37" stroke="#4ADE80" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`;
  }
  if (status === "Out for Delivery") {
    return `
      <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <g class="tb-skyline-track" opacity="0.45">
          <rect x="6" y="20" width="10" height="22" fill="#9CA8BD"/>
          <rect x="20" y="14" width="12" height="28" fill="#9CA8BD"/>
          <rect x="38" y="22" width="10" height="20" fill="#9CA8BD"/>
          <rect x="52" y="16" width="12" height="26" fill="#9CA8BD"/>
        </g>
        <line x1="6" y1="48" x2="58" y2="48" stroke="#60A5FA" stroke-width="2" stroke-dasharray="5 5"/>
        <circle cx="20" cy="43" r="5" fill="#05070B" stroke="#60A5FA" stroke-width="2.4"/>
        <circle cx="44" cy="43" r="5" fill="#05070B" stroke="#60A5FA" stroke-width="2.4"/>
        <rect x="14" y="27" width="14" height="10" rx="2.5" fill="#115FD9"/>
        <path d="M28 40 H39 L43 32 L38 24" stroke="#F8FAFC" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  if (status === "Delivered") {
    return `
      <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="20" fill="var(--fresh-text)"/>
        <path data-draw-path d="M22 32 L29 39 L43 24" stroke="var(--bg-deep)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  return `
    <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="20" fill="#111622" stroke="#FCA5A5" stroke-width="2.4"/>
      <path d="M24 24 L40 40 M40 24 L24 40" stroke="#FCA5A5" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
}

function getStageHeadline(status, remainingKm) {
  if (status === "Placed") return ["Order sent to kitchen", "Waiting for the kitchen to accept your order."];
  if (status === "Accepted") return ["Kitchen accepted your order", "Chef is queueing up your fresh ingredients."];
  if (status === "Preparing") return ["Warming the pans", "Your meal is being cooked and packed fresh."];
  if (status === "Picked Up") return ["Sealed & picked up", "Rider has collected your parcel from the kitchen."];
  if (status === "Out for Delivery") {
    if (remainingKm !== null && remainingKm <= 0.35) {
      return ["Rider is almost here", "Less than 350 m away — keep your handover OTP ready."];
    }
    return ["On the way to your door", "Following the fastest Bengaluru route on live GPS."];
  }
  if (status === "Delivered") return ["Delivered fresh", "Enjoy your meal! Thanks for ordering with TrailBite."];
  return ["Order cancelled", "This order was cancelled before preparation."];
}

function createScooterDivIcon(headingDeg = 0, isMoving = false) {
  return window.L.divIcon({
    className: "scooter-marker-wrap",
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `
      <div style="position:relative;width:44px;height:44px;display:grid;place-items:center;">
        ${isMoving ? `<span class="tb-scooter-ring"></span>` : ""}
        <div style="width:40px;height:40px;display:grid;place-items:center;transform:rotate(${Math.round(headingDeg)}deg);transition:transform 0.22s ease;">
          <svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
            <circle cx="22" cy="22" r="19" fill="#05070B" stroke="#60A5FA" stroke-width="2.5"/>
            <rect x="15" y="23" width="14" height="10" rx="3" fill="#115FD9" stroke="#F8FAFC" stroke-width="1.4"/>
            <circle cx="22" cy="17" r="4.5" fill="#F8FAFC"/>
            <path d="M22 7 L27 14 H17 Z" fill="#60A5FA"/>
          </svg>
        </div>
      </div>`,
  });
}

function formatClockEta(etaMins) {
  const mins = Math.max(1, Number(etaMins || 0));
  const d = new Date(Date.now() + mins * 60000);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export async function renderTrackingPage(root, navigate, orderId) {
  const user = getUser();
  if (!user) {
    navigate("/login");
    return () => {};
  }

  root.innerHTML = `<div class="container page-wrap"><div class="card skeleton skeleton-card" style="min-height:240px;"></div></div>`;

  let order = null;
  let driverLoc = null;
  try {
    const initial = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`);
    order = initial.order;
    driverLoc = initial.driver_location;
  } catch (err) {
    root.innerHTML = `
      <div class="container page-wrap">
        <div class="card state-box">
          <p class="eyebrow">TRACKING ERROR</p>
          <p>${escapeHtml(err.message)}</p>
          <a href="/orders" data-link class="btn btn-outline btn-sm">Back to Orders</a>
        </div>
      </div>`;
    return () => {};
  }

  let map = null;
  let tileLayer = null;
  let routeDone = null;
  let routeGlow = null;
  let routeCore = null;
  let scooterMarker = null;
  let currentScooterLatLng = null;
  let currentHeading = 0;
  let animFrameId = null;
  let socket = null;
  let reconnectTimer = null;
  let reconnectDelay = 1500;
  let closedByNav = false;
  let autoFollow = true;
  let soundEnabled = false;
  let confirmingCancel = false;
  let previewTimer = null;
  let previewSpeed = 0;
  let previewStepIdx = 0;
  let lastNotifiedStatus = order.status;
  const milestoneLog = [
    {
      status: order.status,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ];

  const computeRemainingDistanceKm = () => {
    const coords = order.route_coordinates;
    if (!coords || coords.length < 2) return null;
    const end = coords[coords.length - 1];
    if (currentScooterLatLng) {
      return haversineKm(currentScooterLatLng, end);
    }
    let total = 0;
    for (let i = 0; i < coords.length - 1; i++) {
      total += haversineKm(coords[i], coords[i + 1]);
    }
    return total;
  };

  const drawTimelineAndControls = () => {
    const timelineEl = document.getElementById("trackingTimeline");
    const etaBadge = document.getElementById("trackingEta");
    const statusPill = document.getElementById("trackingStatusPill");
    const cancelWrap = document.getElementById("cancelOrderWrap");
    const stageCardEl = document.getElementById("trackingStageCard");
    const logEl = document.getElementById("trackingMilestoneLog");
    const remKm = computeRemainingDistanceKm();

    const pct = STAGE_PROGRESS[order.status] ?? 20;
    const [stageTitle, stageSub] = getStageHeadline(order.status, remKm);
    const etaVal = Math.max(1, Number(order.eta_minutes || 15));
    const etaRange = `${Math.max(1, etaVal - 2)}–${etaVal + 2} min`;

    if (etaBadge) {
      etaBadge.textContent =
        order.status === "Delivered"
          ? "Delivered"
          : order.status === "Cancelled"
          ? "Cancelled"
          : `${etaRange} ETA`;
    }

    if (statusPill) {
      statusPill.textContent = order.status;
      statusPill.className = `status-badge ${
        order.status === "Delivered"
          ? "delivered"
          : order.status === "Cancelled"
          ? "cancelled"
          : "active"
      }`;
    }

    if (stageCardEl) {
      stageCardEl.innerHTML = `
        <div class="tb-stage-scene">
          <div class="tb-stage-illus">${renderStageSceneSVG(order.status)}</div>
          <div>
            <p class="eyebrow" style="margin:0 0 2px;">${
              order.status === "Delivered" || order.status === "Cancelled"
                ? escapeHtml(order.status.toUpperCase())
                : `ARRIVING ~${formatClockEta(etaVal)}${remKm !== null ? ` · ${remKm.toFixed(1)} KM LEFT` : ""}`
            }</p>
            <h2 style="margin:0 0 4px;font-family:var(--font-serif);font-size:1.38rem;">${escapeHtml(stageTitle)}</h2>
            <p class="text-muted" style="margin:0;font-size:0.88rem;">${escapeHtml(stageSub)}</p>
          </div>
        </div>
        <div class="tb-track-progress-track" aria-label="Order progress ${pct}%">
          <div class="tb-track-progress-fill" style="width:${pct}%;"></div>
        </div>`;
    }

    if (timelineEl) {
      if (order.status === "Cancelled") {
        timelineEl.innerHTML = `
          <li class="timeline-step current">
            ${getStatusIconSVG("Cancelled", false)}
            <div>
              <strong>Order Cancelled</strong>
              <div class="text-muted" style="font-size:0.82rem;">Order was cancelled before preparation.</div>
            </div>
          </li>`;
      } else {
        const currentIdx = ORDER_STEPS.indexOf(order.status);
        timelineEl.innerHTML = ORDER_STEPS.map((step, idx) => {
          const isCurrent = idx === currentIdx;
          const isDone = idx < currentIdx || order.status === "Delivered";
          return `
            <li class="timeline-step ${isCurrent ? "current" : isDone ? "done" : ""}">
              ${getStatusIconSVG(step, isCurrent && order.status !== "Delivered")}
              <div>
                <strong>${step}</strong>
                <div class="text-muted" style="font-size:0.78rem;">
                  ${idx <= 2 ? "Kitchen milestone" : "Delivery partner milestone"}
                </div>
              </div>
            </li>`;
        }).join("");
      }
    }

    if (logEl) {
      logEl.innerHTML = milestoneLog
        .slice(-4)
        .reverse()
        .map(
          (m) =>
            `<div style="display:flex;justify-content:space-between;color:var(--text-muted);">
              <span>${escapeHtml(m.status)}</span>
              <span class="mono">${escapeHtml(m.time)}</span>
            </div>`
        )
        .join("");
    }

    if (cancelWrap) {
      const canCancel =
        ["Placed", "Accepted"].includes(order.status) &&
        ["customer", "restaurant"].includes(user.role);
      if (!canCancel) {
        confirmingCancel = false;
        cancelWrap.innerHTML = `<p class="text-muted" style="font-size:0.8rem;margin:0;">
          ${
            order.status === "Cancelled" || order.status === "Delivered"
              ? ""
              : "Cancellation is locked once kitchen preparation begins."
          }
        </p>`;
      } else if (confirmingCancel) {
        cancelWrap.innerHTML = `
          <div class="tb-confirm-cancel-box">
            <strong style="font-size:0.9rem;">Cancel this order?</strong>
            <span class="text-muted" style="font-size:0.82rem;">Coupon uses (if any) are restored automatically when cancelled before Preparing.</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="confirmCancelYesBtn" class="btn btn-danger btn-sm" type="button">Yes, cancel order</button>
              <button id="confirmCancelNoBtn" class="btn btn-outline btn-sm" type="button">Keep order</button>
            </div>
          </div>`;
        document.getElementById("confirmCancelNoBtn")?.addEventListener("click", () => {
          confirmingCancel = false;
          drawTimelineAndControls();
        });
        document.getElementById("confirmCancelYesBtn")?.addEventListener("click", async (ev) => {
          const btn = ev.currentTarget;
          btn.disabled = true;
          try {
            const res = await apiFetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
              method: "POST",
              body: JSON.stringify({ reason: "Cancelled from live tracking" }),
            });
            order = res.order;
            confirmingCancel = false;
            milestoneLog.push({
              status: order.status,
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            });
            drawTimelineAndControls();
            showToast("Order cancelled.", "info");
          } catch (err) {
            btn.disabled = false;
            showToast(err.message, "error");
          }
        });
      } else {
        cancelWrap.innerHTML = `<button id="cancelOrderBtn" class="btn btn-danger btn-sm" type="button">Cancel Order (Before Preparing)</button>`;
        document.getElementById("cancelOrderBtn")?.addEventListener("click", () => {
          confirmingCancel = true;
          drawTimelineAndControls();
        });
      }
    }
  };

  const canShowDemoPreview = () =>
    isDemoMode() && !["Delivered", "Cancelled"].includes(order.status) && (order.route_coordinates?.length || 0) >= 2;

  root.innerHTML = `
    <div class="container page-wrap">
      <div class="section-header" style="margin-bottom:1.1rem;">
        <div>
          <p class="eyebrow">LIVE BENGALURU TRACKING · <span id="wsStateLabel">CONNECTING…</span></p>
          <h1 class="section-title" style="font-size:2.4rem;">
            Order <span class="italic-accent">${escapeHtml(order.order_code)}</span>
          </h1>
        </div>
        <div style="display:flex;gap:0.55rem;align-items:center;flex-wrap:wrap;">
          <button id="soundToggleBtn" type="button" class="pill" aria-pressed="false">Alerts: Off</button>
          <span id="trackingEta" class="status-badge active mono">${order.eta_minutes} mins ETA</span>
          <span id="trackingStatusPill" class="status-badge">${escapeHtml(order.status)}</span>
        </div>
      </div>

      <div id="trackingStageCard" class="tb-track-hero-stage"></div>

      <div class="tracking-layout">
        <div class="tb-map-shell tb-glass-card" style="padding:var(--space-2);">
          <div class="tb-map-overlay-bar">
            <button id="recenterMapBtn" type="button" class="tb-map-chip">Recenter</button>
            ${
              canShowDemoPreview()
                ? `<button id="demoPreviewBtn" type="button" class="tb-map-chip">Ride Preview</button>`
                : ""
            }
          </div>
          <div id="trackingMap" class="map-box"></div>
          <p class="mono text-muted" style="font-size:0.8rem;margin-top:0.6rem;">
            Kitchen: ${escapeHtml(order.restaurant_name || "Bengaluru Kitchen")} → Drop-off: ${escapeHtml(order.delivery_address?.text || "")}
          </p>
        </div>

        <div class="card tb-glass-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <h3 style="margin:0;"><span class="tb-live-dot" aria-hidden="true"></span>Live Status</h3>
            <a href="/orders" data-link class="mono" style="font-size:0.78rem;color:var(--link-text);">All orders →</a>
          </div>
          <ul id="trackingTimeline" class="timeline-list"></ul>
          <div id="cancelOrderWrap" style="margin-bottom:1.1rem;"></div>

          <div style="border-top:1px solid var(--border-hairline);padding-top:0.85rem;margin-bottom:0.9rem;">
            <p class="eyebrow" style="margin-bottom:0.35rem;">DELIVERY SNAPSHOT</p>
            <p style="margin:0 0 0.25rem;font-size:0.9rem;">
              <strong>${escapeHtml(order.delivery_address?.receiver_name || "Customer")}</strong>
              ${order.delivery_address?.receiver_phone ? `· <span class="mono">${escapeHtml(order.delivery_address.receiver_phone)}</span>` : ""}
            </p>
            <p class="text-muted" style="margin:0 0 0.35rem;font-size:0.85rem;">${escapeHtml(order.delivery_address?.text || "")}</p>
            ${order.handover_otp ? `<span class="style-badge style-badge-saffron mono">Handover OTP: ${escapeHtml(order.handover_otp)}</span>` : ""}
            ${order.leave_at_door ? `<span class="style-badge style-badge-success" style="margin-left:4px;">Leave at door</span>` : ""}
            ${order.allergy_note ? `<p class="text-muted" style="font-size:0.8rem;margin:0.4rem 0 0;">Allergy note: ${escapeHtml(order.allergy_note)}</p>` : ""}
          </div>

          <div style="border-top:1px solid var(--border-hairline);padding-top:0.85rem;margin-bottom:0.9rem;">
            <p class="eyebrow" style="margin-bottom:0.3rem;">RECENT MILESTONES</p>
            <div id="trackingMilestoneLog" class="tb-milestone-log"></div>
          </div>

          <div style="border-top:1px solid var(--border-hairline);padding-top:0.9rem;">
            <p class="eyebrow" style="margin-bottom:0.4rem;">ITEMS &amp; BILL BREAKDOWN</p>
            ${(order.items || [])
              .map(
                (i) =>
                  `<div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:0.2rem;">
                    <span>${i.qty}× ${escapeHtml(i.name)} ${i.size_label ? `(${escapeHtml(i.size_label)})` : ""}</span>
                    <span class="mono">${formatINR(i.price * i.qty)}</span>
                  </div>`
              )
              .join("")}
            <div style="border-top:1px dashed var(--border-hairline);margin-top:0.5rem;padding-top:0.45rem;font-size:0.84rem;display:grid;gap:0.2rem;">
              <div style="display:flex;justify-content:space-between;"><span class="text-muted">Item total</span><span class="mono">${formatINR(order.subtotal)}</span></div>
              ${order.discount > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--success-text);"><span>Coupon (${escapeHtml(order.coupon_code)})</span><span class="mono">−${formatINR(order.discount)}</span></div>` : ""}
              <div style="display:flex;justify-content:space-between;"><span class="text-muted">Delivery fee</span><span class="mono">${order.delivery_fee === 0 ? "FREE" : formatINR(order.delivery_fee)}</span></div>
              ${order.platform_fee != null ? `<div style="display:flex;justify-content:space-between;"><span class="text-muted">Platform fee</span><span class="mono">${formatINR(order.platform_fee)}</span></div>` : ""}
              ${order.gst != null ? `<div style="display:flex;justify-content:space-between;"><span class="text-muted">GST (5%)</span><span class="mono">${formatINR(order.gst)}</span></div>` : ""}
              <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.96rem;margin-top:0.25rem;"><span>Grand Total</span><span class="mono">${formatINR(order.total)}</span></div>
              ${order.savings > 0 ? `<div class="mono" style="color:var(--success-text);font-size:0.8rem;">You saved ${formatINR(order.savings)}!</div>` : ""}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("soundToggleBtn")?.addEventListener("click", (ev) => {
    soundEnabled = !soundEnabled;
    const btn = ev.currentTarget;
    btn.classList.toggle("active", soundEnabled);
    btn.setAttribute("aria-pressed", String(soundEnabled));
    btn.textContent = soundEnabled ? "Alerts: On" : "Alerts: Off";
    if (soundEnabled) playSoftStatusChime();
  });

  drawTimelineAndControls();

  const setMapTiles = () => {
    if (!map || !window.L || tileLayer) return;
    tileLayer = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);
  };

  const drawRoute = (coords, splitAtIdx = 0) => {
    if (!map || !window.L || !coords || coords.length < 2) return;
    if (routeDone) map.removeLayer(routeDone);
    if (routeGlow) map.removeLayer(routeGlow);
    if (routeCore) map.removeLayer(routeCore);

    const safeIdx = Math.max(0, Math.min(coords.length - 2, splitAtIdx));
    if (safeIdx > 0) {
      routeDone = window.L.polyline(coords.slice(0, safeIdx + 1), {
        color: "#DBBFCF",
        weight: 4,
        opacity: 0.42,
        dashArray: "6 8",
      }).addTo(map);
    }

    const ahead = coords.slice(safeIdx);
    routeGlow = window.L.polyline(ahead, {
      color: "#115FD9",
      weight: 11,
      opacity: 0.45,
    }).addTo(map);
    routeCore = window.L.polyline(ahead, {
      color: "#60A5FA",
      weight: 4,
      opacity: 0.96,
    }).addTo(map);
  };

  const moveScooterSmoothly = (targetLat, targetLng, heading = null, isMoving = true) => {
    if (!map || !window.L) return;
    if (heading === null && currentScooterLatLng) {
      if (haversineKm(currentScooterLatLng, [targetLat, targetLng]) > 0.004) {
        currentHeading = calcBearingDeg(currentScooterLatLng, [targetLat, targetLng]);
      }
    } else if (heading !== null) {
      currentHeading = heading;
    }

    if (!scooterMarker) {
      currentScooterLatLng = [targetLat, targetLng];
      scooterMarker = window.L.marker(currentScooterLatLng, {
        icon: createScooterDivIcon(currentHeading, isMoving),
      })
        .addTo(map)
        .bindPopup("Delivery Partner");
      return;
    }

    if (animFrameId) cancelAnimationFrame(animFrameId);
    const startLat = currentScooterLatLng[0];
    const startLng = currentScooterLatLng[1];
    const startTime = performance.now();
    const duration = prefersReducedMotion() ? 10 : 680;

    scooterMarker.setIcon(createScooterDivIcon(currentHeading, isMoving));

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - (1 - t) * (1 - t);
      const lat = startLat + (targetLat - startLat) * ease;
      const lng = startLng + (targetLng - startLng) * ease;
      currentScooterLatLng = [lat, lng];
      scooterMarker.setLatLng(currentScooterLatLng);
      if (autoFollow && map) {
        map.panTo(currentScooterLatLng, { animate: false });
      }
      if (t < 1) {
        animFrameId = requestAnimationFrame(step);
      }
    };
    animFrameId = requestAnimationFrame(step);
  };

  const stopDemoPreview = () => {
    clearInterval(previewTimer);
    previewTimer = null;
    previewSpeed = 0;
    const btn = document.getElementById("demoPreviewBtn");
    if (btn) {
      btn.classList.remove("active");
      btn.textContent = "Ride Preview";
    }
  };

  if (window.L) {
    const restCoords = order.restaurant_location?.coordinates; // [lng, lat]
    const custCoords = order.delivery_address?.location?.coordinates;
    const center = restCoords ? [restCoords[1], restCoords[0]] : BENGALURU_CENTER;

    map = window.L.map("trackingMap").setView(center, 13);
    setMapTiles();

    map.on("dragstart zoomstart", () => {
      autoFollow = false;
    });

    if (restCoords) {
      window.L.circleMarker([restCoords[1], restCoords[0]], {
        radius: 8,
        color: "#60A5FA",
        fillColor: "#115FD9",
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup(`Kitchen: ${escapeHtml(order.restaurant_name || "Kitchen")}`);
    }

    if (custCoords) {
      window.L.circleMarker([custCoords[1], custCoords[0]], {
        radius: 8,
        color: "#9CC27A",
        fillColor: "#3A6B29",
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup(`Drop-off: ${escapeHtml(order.delivery_address?.receiver_name || "")} · ${escapeHtml(order.delivery_address?.text || "")}`);
    }

    if (order.route_coordinates?.length >= 2) {
      drawRoute(order.route_coordinates, 0);
      map.fitBounds(window.L.latLngBounds(order.route_coordinates).pad(0.2));
    }

    if (driverLoc) {
      moveScooterSmoothly(driverLoc.lat, driverLoc.lng, 0, true);
    }

    document.getElementById("recenterMapBtn")?.addEventListener("click", () => {
      autoFollow = true;
      if (currentScooterLatLng) {
        map.setView(currentScooterLatLng, 15, { animate: true });
      } else if (order.route_coordinates?.length >= 2) {
        map.fitBounds(window.L.latLngBounds(order.route_coordinates).pad(0.2));
      }
    });

    document.getElementById("demoPreviewBtn")?.addEventListener("click", (ev) => {
      if (!canShowDemoPreview()) return;
      const btn = ev.currentTarget;
      const coords = order.route_coordinates;
      if (previewSpeed === 0) {
        previewSpeed = 1;
        previewStepIdx = 0;
        btn.classList.add("active");
        btn.textContent = "Preview 1x (Tap 2x)";
      } else if (previewSpeed === 1) {
        previewSpeed = 2;
        btn.textContent = "Preview 2x (Tap Stop)";
      } else {
        stopDemoPreview();
        return;
      }

      clearInterval(previewTimer);
      autoFollow = true;
      const tickMs = previewSpeed === 2 ? 480 : 900;
      previewTimer = setInterval(() => {
        if (previewStepIdx >= coords.length) {
          stopDemoPreview();
          return;
        }
        const pt = coords[previewStepIdx];
        drawRoute(coords, Math.max(0, previewStepIdx - 1));
        moveScooterSmoothly(pt[0], pt[1], null, true);
        drawTimelineAndControls();
        previewStepIdx += 1;
      }, tickMs);
    });
  }

  const handleOrderUpdate = (nextOrder, notifyToast = true) => {
    if (!nextOrder) return;
    const changed = nextOrder.status !== lastNotifiedStatus;
    order = nextOrder;
    if (changed) {
      lastNotifiedStatus = order.status;
      milestoneLog.push({
        status: order.status,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });
      if (soundEnabled) playSoftStatusChime();
      if (notifyToast) showToast(`Order status: ${order.status}`, "success");
      if (order.status === "Delivered") celebrateOrderPlaced(order.order_code);
    }
    drawTimelineAndControls();
  };

  const syncFromRest = async () => {
    if (closedByNav) return;
    try {
      const fresh = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`);
      if (fresh.order) handleOrderUpdate(fresh.order, false);
      if (fresh.driver_location) {
        stopDemoPreview();
        moveScooterSmoothly(fresh.driver_location.lat, fresh.driver_location.lng, null, true);
      }
    } catch {}
  };

  const connectWS = () => {
    if (closedByNav) return;
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${proto}://${window.location.host}/ws/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(getToken())}`;
    socket = new WebSocket(wsUrl);

    const wsLabel = document.getElementById("wsStateLabel");
    socket.onopen = () => {
      reconnectDelay = 1500;
      if (wsLabel) wsLabel.textContent = "LIVE WEBSOCKET CONNECTED";
    };
    socket.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.event === "snapshot" && msg.data?.order) {
        handleOrderUpdate(msg.data.order, false);
        if (msg.data.driver_location) {
          stopDemoPreview();
          moveScooterSmoothly(msg.data.driver_location.lat, msg.data.driver_location.lng, null, true);
        }
      } else if (msg.event === "status_changed" && msg.data?.order) {
        handleOrderUpdate(msg.data.order, true);
      } else if (msg.event === "driver_assigned" && msg.data?.order) {
        handleOrderUpdate(msg.data.order, false);
        showToast(`${msg.data.driver_name || "Rider"} assigned!`, "info");
      } else if (msg.event === "driver_location" && msg.data) {
        stopDemoPreview();
        order.eta_minutes = msg.data.eta_minutes ?? order.eta_minutes;
        if (msg.data.route_coordinates) {
          order.route_coordinates = msg.data.route_coordinates;
          drawRoute(msg.data.route_coordinates, 0);
        }
        moveScooterSmoothly(msg.data.lat, msg.data.lng, msg.data.heading ?? null, true);
        drawTimelineAndControls();
      }
    };
    socket.onclose = () => {
      if (wsLabel) wsLabel.textContent = "RECONNECTING…";
      if (!closedByNav) {
        reconnectTimer = setTimeout(() => {
          reconnectDelay = Math.min(10000, Math.round(reconnectDelay * 1.8));
          if (!closedByNav) {
            syncFromRest();
            connectWS();
          }
        }, reconnectDelay);
      }
    };
  };
  connectWS();

  const onVisibility = () => {
    if (!document.hidden) syncFromRest();
  };
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    closedByNav = true;
    stopDemoPreview();
    clearTimeout(reconnectTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    if (animFrameId) cancelAnimationFrame(animFrameId);
    if (socket) socket.close();
    if (map) map.remove();
  };
}
