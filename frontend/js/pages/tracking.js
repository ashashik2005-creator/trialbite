/**
 * Live Order Tracking Page:
 * - Leaflet Bengaluru OpenStreetMap with Dark Jamun tiles & readable controls
 * - Glowing A* route polyline (outer ember glow + inner crisp saffron path)
 * - Rotating SVG scooter marker smoothly interpolated via requestAnimationFrame
 * - Authenticated WebSocket (/ws/orders/{order_id}?token=...) with live ETA
 * - 6-step animated status timeline + Cancel button allowed strictly before Preparing
 */

import {
  apiFetch,
  BENGALURU_CENTER,
  escapeHtml,
  formatINR,
  getToken,
  getUser,
} from "/js/api.js";
import { getStatusIconSVG, showToast } from "/js/components/ui.js";

const ORDER_STEPS = [
  "Placed",
  "Accepted",
  "Preparing",
  "Picked Up",
  "Out for Delivery",
  "Delivered",
];

function createScooterDivIcon(headingDeg = 0) {
  return window.L.divIcon({
    className: "scooter-marker-wrap",
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    html: `
      <div style="width:38px;height:38px;display:grid;place-items:center;transform:rotate(${headingDeg}deg);transition:transform 0.25s ease;">
        <svg viewBox="0 0 36 36" width="34" height="34">
          <circle cx="18" cy="18" r="16" fill="#B83D10" stroke="#FAF6F0" stroke-width="2.5"/>
          <path d="M18 8 L25 25 L18 21 L11 25 Z" fill="#F4A236"/>
        </svg>
      </div>`,
  });
}

export async function renderTrackingPage(root, navigate, orderId) {
  const user = getUser();
  if (!user) {
    navigate("/login");
    return () => {};
  }

  root.innerHTML = `<div class="container page-wrap"><p class="text-muted">Connecting to live tracking…</p></div>`;

  let order = null;
  let driverLoc = null;
  try {
    const initial = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`);
    order = initial.order;
    driverLoc = initial.driver_location;
  } catch (err) {
    root.innerHTML = `
      <div class="container page-wrap">
        <div class="card">
          <p class="eyebrow">TRACKING ERROR</p>
          <p>${escapeHtml(err.message)}</p>
          <a href="/orders" data-link class="btn btn-outline btn-sm">Back to Orders</a>
        </div>
      </div>`;
    return () => {};
  }

  let map = null;
  let tileLayer = null;
  let routeGlow = null;
  let routeCore = null;
  let scooterMarker = null;
  let currentScooterLatLng = null;
  let animFrameId = null;
  let socket = null;
  let closedByNav = false;

  const drawTimelineAndControls = () => {
    const timelineEl = document.getElementById("trackingTimeline");
    const etaBadge = document.getElementById("trackingEta");
    const statusPill = document.getElementById("trackingStatusPill");
    const cancelWrap = document.getElementById("cancelOrderWrap");

    if (etaBadge) {
      etaBadge.textContent =
        order.status === "Delivered"
          ? "Delivered"
          : order.status === "Cancelled"
          ? "Cancelled"
          : `${order.eta_minutes} mins ETA`;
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
                  ${
                    idx <= 2
                      ? "Kitchen milestone"
                      : "Delivery partner milestone"
                  }
                </div>
              </div>
            </li>`;
        }).join("");
      }
    }

    if (cancelWrap) {
      const canCancel =
        ["Placed", "Accepted"].includes(order.status) &&
        ["customer", "restaurant"].includes(user.role);
      cancelWrap.innerHTML = canCancel
        ? `<button id="cancelOrderBtn" class="btn btn-danger btn-sm" type="button">Cancel Order (Before Preparing)</button>`
        : `<p class="text-muted" style="font-size:0.8rem;margin:0;">
            ${
              order.status === "Cancelled" || order.status === "Delivered"
                ? ""
                : "Cancellation is locked once kitchen preparation begins."
            }
          </p>`;

      document.getElementById("cancelOrderBtn")?.addEventListener("click", async () => {
        try {
          const res = await apiFetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
            method: "POST",
            body: JSON.stringify({ reason: "Cancelled from live tracking" }),
          });
          order = res.order;
          drawTimelineAndControls();
          showToast("Order cancelled.", "info");
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }
  };

  root.innerHTML = `
    <div class="container page-wrap">
      <div class="section-header" style="margin-bottom:1.25rem;">
        <div>
          <p class="eyebrow">LIVE BENGALURU TRACKING · <span id="wsStateLabel">CONNECTING…</span></p>
          <h1 class="section-title" style="font-size:2.6rem;">
            Order <span class="italic-accent">${escapeHtml(order.order_code)}</span>
          </h1>
        </div>
        <div style="display:flex;gap:0.65rem;align-items:center;">
          <span id="trackingEta" class="status-badge active mono">${order.eta_minutes} mins ETA</span>
          <span id="trackingStatusPill" class="status-badge">${escapeHtml(order.status)}</span>
        </div>
      </div>

      <div class="tracking-layout">
        <div>
          <div id="trackingMap" class="map-box"></div>
          <p class="mono text-muted" style="font-size:0.8rem;margin-top:0.6rem;">
            Kitchen: ${escapeHtml(order.restaurant_name || "Bengaluru Kitchen")} → Drop-off: ${escapeHtml(order.delivery_address?.text || "")}
          </p>
        </div>

        <div class="card">
          <h3 style="margin-top:0;">Live Status</h3>
          <ul id="trackingTimeline" class="timeline-list"></ul>
          <div id="cancelOrderWrap" style="margin-bottom:1.2rem;"></div>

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

  drawTimelineAndControls();

  // Initialize Leaflet Map + Glowing Route + Scooter Marker
  const setMapTiles = () => {
    if (!map || !window.L || tileLayer) return;
    tileLayer = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);
  };

  const drawRoute = (coords) => {
    if (!map || !window.L || !coords || coords.length < 2) return;
    if (routeGlow) map.removeLayer(routeGlow);
    if (routeCore) map.removeLayer(routeCore);

    routeGlow = window.L.polyline(coords, {
      color: "#F0713D",
      weight: 10,
      opacity: 0.35,
    }).addTo(map);
    routeCore = window.L.polyline(coords, {
      color: "#F4A236",
      weight: 4,
      opacity: 0.95,
    }).addTo(map);
  };

  const moveScooterSmoothly = (targetLat, targetLng, heading = 0) => {
    if (!map || !window.L) return;
    if (!scooterMarker) {
      currentScooterLatLng = [targetLat, targetLng];
      scooterMarker = window.L.marker(currentScooterLatLng, {
        icon: createScooterDivIcon(heading),
      })
        .addTo(map)
        .bindPopup("Delivery Partner");
      return;
    }

    if (animFrameId) cancelAnimationFrame(animFrameId);
    const startLat = currentScooterLatLng[0];
    const startLng = currentScooterLatLng[1];
    const startTime = performance.now();
    const duration = 650;

    scooterMarker.setIcon(createScooterDivIcon(heading));

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const lat = startLat + (targetLat - startLat) * t;
      const lng = startLng + (targetLng - startLng) * t;
      currentScooterLatLng = [lat, lng];
      scooterMarker.setLatLng(currentScooterLatLng);
      if (t < 1) {
        animFrameId = requestAnimationFrame(step);
      }
    };
    animFrameId = requestAnimationFrame(step);
  };

  if (window.L) {
    const restCoords = order.restaurant_location?.coordinates; // [lng, lat]
    const custCoords = order.delivery_address?.location?.coordinates;
    const center = restCoords ? [restCoords[1], restCoords[0]] : BENGALURU_CENTER;

    map = window.L.map("trackingMap").setView(center, 13);
    setMapTiles();

    if (restCoords) {
      window.L.circleMarker([restCoords[1], restCoords[0]], {
        radius: 8,
        color: "#F4A236",
        fillColor: "#B83D10",
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup(`Kitchen: ${escapeHtml(order.restaurant_name || "Kitchen")}`);
    }

    if (custCoords) {
      window.L.circleMarker([custCoords[1], custCoords[0]], {
        radius: 8,
        color: "#6EBE82",
        fillColor: "#276338",
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup(`Drop-off: ${escapeHtml(order.delivery_address?.receiver_name || "")} · ${escapeHtml(order.delivery_address?.text || "")}`);
    }

    if (order.route_coordinates?.length >= 2) {
      drawRoute(order.route_coordinates);
      map.fitBounds(window.L.latLngBounds(order.route_coordinates).pad(0.2));
    }

    if (driverLoc) {
      moveScooterSmoothly(driverLoc.lat, driverLoc.lng, 0);
    }
  }

  // Connect authenticated WebSocket for real-time updates
  const connectWS = () => {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${proto}://${window.location.host}/ws/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(getToken())}`;
    socket = new WebSocket(wsUrl);

    const wsLabel = document.getElementById("wsStateLabel");
    socket.onopen = () => {
      if (wsLabel) wsLabel.textContent = "LIVE WEBSOCKET CONNECTED";
    };
    socket.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.event === "snapshot" && msg.data?.order) {
        order = msg.data.order;
        drawTimelineAndControls();
        if (msg.data.driver_location) {
          moveScooterSmoothly(msg.data.driver_location.lat, msg.data.driver_location.lng, 0);
        }
      } else if (msg.event === "status_changed" && msg.data?.order) {
        order = msg.data.order;
        drawTimelineAndControls();
        showToast(`Order status: ${order.status}`, "success");
      } else if (msg.event === "driver_assigned" && msg.data?.order) {
        order = msg.data.order;
        drawTimelineAndControls();
        showToast(`${msg.data.driver_name || "Rider"} assigned!`, "info");
      } else if (msg.event === "driver_location" && msg.data) {
        order.eta_minutes = msg.data.eta_minutes ?? order.eta_minutes;
        if (msg.data.route_coordinates) {
          drawRoute(msg.data.route_coordinates);
        }
        moveScooterSmoothly(msg.data.lat, msg.data.lng, msg.data.heading || 0);
        drawTimelineAndControls();
      }
    };
    socket.onclose = () => {
      if (wsLabel) wsLabel.textContent = "DISCONNECTED";
      if (!closedByNav) {
        setTimeout(() => {
          if (!closedByNav) connectWS();
        }, 3000);
      }
    };
  };
  connectWS();

  // Cleanup function returned to router when navigating away
  return () => {
    closedByNav = true;
    if (animFrameId) cancelAnimationFrame(animFrameId);
    if (socket) socket.close();
    if (map) map.remove();
  };
}
