/**
 * Staff Dashboards:
 * 1. Restaurant Console: Accept & Start Preparing ONLY + Menu CRUD
 * 2. Delivery Partner Hub: Atomic Claim Delivery + Picked Up / Out for Delivery / Delivered
 *    + Built-in Bengaluru Route GPS Simulator (throttled to 10s DB history on server)
 * 3. Admin Dashboard: All Orders, Users, Emergency Override + Audit Log Viewer
 */

import { apiFetch, escapeHtml, formatINR, getUser, isDemoMode } from "/js/api.js";
import { showToast } from "/js/components/ui.js";

function renderRoleGuard(root, expectedRole, title) {
  const user = getUser();
  if (!user) {
    root.innerHTML = `
      <div class="container page-wrap" style="max-width:560px;">
        <div class="card">
          <p class="eyebrow">${escapeHtml(title)}</p>
          <p>Please sign in with a <strong>${escapeHtml(expectedRole)}</strong> account.</p>
          <a href="/login" data-link class="btn btn-primary btn-sm">Sign In</a>
        </div>
      </div>`;
    return null;
  }
  if (user.role !== expectedRole && user.role !== "admin") {
    root.innerHTML = `
      <div class="container page-wrap" style="max-width:560px;">
        <div class="card">
          <p class="eyebrow">ACCESS RESTRICTED</p>
          <p>Signed in as <strong>${escapeHtml(user.role)}</strong>. This portal is for <strong>${escapeHtml(expectedRole)}</strong> accounts.</p>
          <a href="/" data-link class="btn btn-outline btn-sm">Back Home</a>
        </div>
      </div>`;
    return null;
  }
  return user;
}

/* ==========================================================================
   1. RESTAURANT CONSOLE
   ========================================================================== */
export async function renderRestaurantDashboard(root) {
  const user = renderRoleGuard(root, "restaurant", "RESTAURANT CONSOLE");
  if (!user) return;

  root.innerHTML = `
    <div class="container page-wrap">
      <div class="section-header">
        <div>
          <p class="eyebrow">KITCHEN CONSOLE · ${escapeHtml(user.name)}</p>
          <h1 class="section-title">Incoming <span class="italic-accent">orders</span></h1>
        </div>
        <button id="refreshRestBtn" class="btn btn-outline btn-sm" type="button">Refresh Queue</button>
      </div>

      <p class="text-muted" style="margin-top:-1rem;margin-bottom:1.5rem;">
        Kitchens can mark <strong>Accepted</strong> and <strong>Preparing</strong>. Pickup &amp; delivery steps are handled by the assigned rider.
      </p>

      <div class="tb-kpi-grid" style="margin-bottom:1.75rem;">
        <div class="tb-kpi-tile tb-glass-card"><span class="eyebrow">INCOMING QUEUE</span><div class="tb-kpi-val" id="restKpiPlaced">0</div></div>
        <div class="tb-kpi-tile tb-glass-card"><span class="eyebrow">PREPARING</span><div class="tb-kpi-val" id="restKpiPrep">0</div></div>
        <div class="tb-kpi-tile tb-glass-card"><span class="eyebrow">TOTAL ACTIVE</span><div class="tb-kpi-val" id="restKpiTotal">0</div></div>
      </div>

      <div id="restOrdersGrid" class="grid-2" style="margin-bottom:2.5rem;"><p class="text-muted">Loading orders…</p></div>

      <div class="card tb-glass-card">
        <p class="eyebrow">ADD DISH TO MY KITCHEN</p>
        <form id="addDishForm" class="grid-3">
          <div>
            <label class="field-label" for="dishKitchen">Kitchen</label>
            <select id="dishKitchen" class="select"></select>
          </div>
          <div>
            <label class="field-label" for="dishName">Dish Name</label>
            <input id="dishName" class="input" required placeholder="Smoked Paneer Burger" />
          </div>
          <div>
            <label class="field-label" for="dishPrice">Price (₹ INR)</label>
            <input id="dishPrice" class="input" type="number" min="10" step="1" required value="299" />
          </div>
          <div style="grid-column:1 / -1;display:flex;gap:0.75rem;align-items:center;flex-wrap:wrap;">
            <input id="dishDesc" class="input" style="flex:1;min-width:220px;" placeholder="Short appetizing description…" />
            <label style="display:flex;align-items:center;gap:0.4rem;">
              <input id="dishVeg" type="checkbox" checked /> Veg
            </label>
            <button class="btn btn-primary btn-sm" type="submit">Add Dish</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const loadOrders = async () => {
    const grid = document.getElementById("restOrdersGrid");
    try {
      const data = await apiFetch("/api/orders");
      const orders = data.orders || [];
      const kp1 = document.getElementById("restKpiPlaced");
      const kp2 = document.getElementById("restKpiPrep");
      const kp3 = document.getElementById("restKpiTotal");
      if (kp1) kp1.textContent = String(orders.filter((o) => o.status === "Placed").length);
      if (kp2) kp2.textContent = String(orders.filter((o) => ["Accepted", "Preparing"].includes(o.status)).length);
      if (kp3) kp3.textContent = String(orders.length);

      if (!orders.length) {
        grid.innerHTML = `<div class="card tb-glass-card"><p class="text-muted" style="margin:0;">No kitchen orders right now.</p></div>`;
        return;
      }
      grid.innerHTML = orders
        .map(
          (o) => `
        <article class="card tb-glass-card tilt-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
            <span class="mono" style="font-weight:700;">${escapeHtml(o.order_code)}</span>
            <span class="status-badge active">${escapeHtml(o.status)}</span>
          </div>
          <p class="text-muted" style="font-size:0.86rem;margin:0 0 0.75rem;">
            ${(o.items || []).map((i) => `${i.qty}× ${escapeHtml(i.name)}`).join(", ")} · <span class="mono">${formatINR(o.total)}</span>
          </p>
          <p class="mono text-muted" style="font-size:0.78rem;margin:-0.45rem 0 0.75rem;">
            Drop-off area: ${escapeHtml(o.delivery_address?.area || "Bengaluru")}
          </p>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${
              o.status === "Placed"
                ? `<button class="btn btn-primary btn-sm" type="button" data-rest-act="${escapeHtml(o.id)}" data-next="Accepted">Accept Order</button>
                   <button class="btn btn-danger btn-sm" type="button" data-rest-cancel="${escapeHtml(o.id)}">Reject</button>`
                : ""
            }
            ${
              o.status === "Accepted"
                ? `<button class="btn btn-primary btn-sm" type="button" data-rest-act="${escapeHtml(o.id)}" data-next="Preparing">Start Preparing</button>`
                : ""
            }
            <a href="/track/${escapeHtml(o.id)}" data-link class="btn btn-outline btn-sm">View Tracker</a>
          </div>
        </article>`
        )
        .join("");

      grid.querySelectorAll("[data-rest-act]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const oid = btn.getAttribute("data-rest-act");
          const next = btn.getAttribute("data-next");
          try {
            await apiFetch(`/api/orders/${oid}/status`, {
              method: "PATCH",
              body: JSON.stringify({ status: next }),
            });
            showToast(`Order marked ${next}`, "success");
            loadOrders();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      grid.querySelectorAll("[data-rest-cancel]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/orders/${btn.getAttribute("data-rest-cancel")}/cancel`, {
              method: "POST",
              body: JSON.stringify({ reason: "Kitchen unable to fulfill" }),
            });
            showToast("Order rejected.", "info");
            loadOrders();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      grid.innerHTML = `<p class="text-muted">${escapeHtml(err.message)}</p>`;
    }
  };

  try {
    const kitchensRes = await apiFetch("/api/restaurant/my-kitchens");
    const sel = document.getElementById("dishKitchen");
    if (sel) {
      sel.innerHTML = (kitchensRes.restaurants || [])
        .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`)
        .join("");
    }
  } catch {
    // ignore
  }

  document.getElementById("addDishForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiFetch("/api/restaurants/menu", {
        method: "POST",
        body: JSON.stringify({
          restaurant_id: document.getElementById("dishKitchen").value,
          name: document.getElementById("dishName").value.trim(),
          price: Number(document.getElementById("dishPrice").value),
          description: document.getElementById("dishDesc").value.trim(),
          is_veg: document.getElementById("dishVeg").checked,
          category: "Mains",
        }),
      });
      showToast("Dish added to menu & SearchTrie!", "success");
      e.target.reset();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("refreshRestBtn")?.addEventListener("click", loadOrders);
  await loadOrders();
}

/* ==========================================================================
   2. DELIVERY PARTNER HUB (with Atomic Claim + Bengaluru GPS Simulator)
   ========================================================================== */
export async function renderDeliveryDashboard(root) {
  const user = renderRoleGuard(root, "delivery", "DELIVERY PARTNER HUB");
  if (!user) return;

  let simTimer = null;

  root.innerHTML = `
    <div class="container page-wrap">
      <div class="section-header">
        <div>
          <p class="eyebrow">RIDER DISPATCH · ${escapeHtml(user.name)}</p>
          <h1 class="section-title">Deliveries &amp; <span class="italic-accent">live GPS</span></h1>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <button id="toggleAvailBtn" class="btn btn-outline btn-sm" type="button">Set Available</button>
          <button id="refreshDriverBtn" class="btn btn-primary btn-sm" type="button">Refresh</button>
        </div>
      </div>

      <div class="tb-kpi-grid" style="margin-bottom:2rem;">
        <div class="tb-kpi-tile tb-glass-card"><span class="eyebrow">LIVE DISPATCH</span><div class="tb-kpi-val" id="drvActiveCnt">0</div></div>
        <div class="tb-kpi-tile tb-glass-card"><span class="eyebrow">OPEN PICKUPS</span><div class="tb-kpi-val" id="drvQueueCnt">0</div></div>
        <div class="tb-kpi-tile tb-glass-card"><span class="eyebrow">GPS STATUS</span><div style="font-weight:700;margin-top:6px;"><span class="tb-live-dot"></span>Ready</div></div>
      </div>

      <h2 style="font-family:var(--font-serif);font-size:2rem;margin-top:0;">My Active Deliveries</h2>
      <div id="myDeliveriesGrid" class="grid-2" style="margin-bottom:2.25rem;"><p class="text-muted">Loading…</p></div>

      <h2 style="font-family:var(--font-serif);font-size:2rem;">Available Dispatch Queue</h2>
      <div id="availDeliveriesGrid" class="grid-2"><p class="text-muted">Loading…</p></div>
    </div>
  `;

  const stopSimulator = () => {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
  };

  const loadAll = async () => {
    const myGrid = document.getElementById("myDeliveriesGrid");
    const availGrid = document.getElementById("availDeliveriesGrid");
    try {
      const [myRes, availRes] = await Promise.all([
        apiFetch("/api/orders"),
        apiFetch("/api/driver/available-orders"),
      ]);

      const myOrders = myRes.orders || [];
      const activeCntEl = document.getElementById("drvActiveCnt");
      if (activeCntEl) activeCntEl.textContent = String(myOrders.length);
      myGrid.innerHTML = myOrders.length
        ? myOrders
            .map((o, idx) => {
              const nextMap = {
                Preparing: "Picked Up",
                "Picked Up": "Out for Delivery",
                "Out for Delivery": "Delivered",
              };
              const nextState = nextMap[o.status];
              return `
                <article class="card tb-glass-card tilt-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
                    <span class="mono" style="font-weight:700;">${escapeHtml(o.order_code)}</span>
                    <span class="status-badge active">${escapeHtml(o.status)}</span>
                  </div>
                  <p class="text-muted" style="font-size:0.86rem;margin:0 0 0.45rem;">
                    ${escapeHtml(o.restaurant_name || "Kitchen")} → ${escapeHtml(o.delivery_address?.text || "")}
                  </p>
                  ${
                    !o.delivery_address?.privacy_masked && o.delivery_address?.landmark
                      ? `<p class="mono text-muted" style="font-size:0.78rem;margin:0 0 0.35rem;">Landmark: ${escapeHtml(o.delivery_address.landmark)}</p>`
                      : ""
                  }
                  ${
                    !o.delivery_address?.privacy_masked && o.delivery_address?.instructions
                      ? `<p class="mono text-muted" style="font-size:0.78rem;margin:0 0 0.55rem;">Instructions: ${escapeHtml(o.delivery_address.instructions)}</p>`
                      : ""
                  }
                  <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                    ${
                      nextState
                        ? `<button class="btn btn-primary btn-sm" type="button" data-drv-step="${escapeHtml(o.id)}" data-next="${nextState}">Mark ${nextState}</button>`
                        : ""
                    }
                    ${
                      !o.delivery_address?.privacy_masked && o.delivery_address?.receiver_phone
                        ? `<a class="btn btn-outline btn-sm" href="tel:${escapeHtml(o.delivery_address.receiver_phone)}">Call Customer</a>`
                        : ""
                    }
                    ${
                      ["Preparing", "Picked Up", "Out for Delivery"].includes(o.status) && isDemoMode()
                        ? `<button class="btn btn-outline btn-sm" type="button" data-sim-route="${idx}">Simulate Scooter Ride</button>`
                        : ["Preparing", "Picked Up", "Out for Delivery"].includes(o.status)
                        ? `<span class="mono text-muted" style="font-size:0.76rem;align-self:center;">Real rider GPS — Coming soon</span>`
                        : ""
                    }
                    <a href="/track/${escapeHtml(o.id)}" data-link class="btn btn-outline btn-sm">Open Map</a>
                  </div>
                </article>`;
            })
            .join("")
        : `<div class="card"><p class="text-muted" style="margin:0;">No assigned deliveries yet. Claim one below!</p></div>`;

      myGrid.querySelectorAll("[data-drv-step]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/orders/${btn.getAttribute("data-drv-step")}/status`, {
              method: "PATCH",
              body: JSON.stringify({ status: btn.getAttribute("data-next") }),
            });
            showToast(`Marked ${btn.getAttribute("data-next")}`, "success");
            loadAll();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      myGrid.querySelectorAll("[data-sim-route]").forEach((btn) => {
        btn.addEventListener("click", () => {
          stopSimulator();
          const order = myOrders[Number(btn.getAttribute("data-sim-route"))];
          const coords =
            order?.route_coordinates?.length >= 2
              ? order.route_coordinates
              : [
                  [12.9784, 77.6408],
                  [12.9752, 77.6395],
                  [12.9719, 77.6412],
                ];
          let stepIdx = 0;
          showToast(`Simulating live Bengaluru GPS for ${order.order_code}…`, "info");

          const sendTick = async () => {
            if (stepIdx >= coords.length) {
              stopSimulator();
              showToast(`Simulator reached drop-off for ${order.order_code}`, "success");
              return;
            }
            const [lat, lng] = coords[stepIdx];
            const nextPt = coords[Math.min(stepIdx + 1, coords.length - 1)];
            const heading =
              (Math.atan2(nextPt[1] - lng, nextPt[0] - lat) * 180) / Math.PI;
            try {
              await apiFetch("/api/driver/location", {
                method: "POST",
                body: JSON.stringify({
                  lat,
                  lng,
                  speed_kmh: 26,
                  heading: (heading + 360) % 360,
                  order_id: order.id,
                  is_simulated: true,
                }),
              });
            } catch {
              stopSimulator();
            }
            stepIdx += 1;
          };

          sendTick();
          simTimer = setInterval(sendTick, 1600);
        });
      });

      const availOrders = availRes.orders || [];
      const qCntEl = document.getElementById("drvQueueCnt");
      if (qCntEl) qCntEl.textContent = String(availOrders.length);
      availGrid.innerHTML = availOrders.length
        ? availOrders
            .map(
              (o) => `
          <article class="card tb-glass-card tilt-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
              <span class="mono" style="font-weight:700;">${escapeHtml(o.order_code)}</span>
              <span class="status-badge">${escapeHtml(o.status)}</span>
            </div>
            <p class="text-muted" style="font-size:0.86rem;margin:0 0 0.8rem;">
              ${escapeHtml(o.restaurant_name || "Kitchen")} · ${
                o.pickup_distance_km != null ? `${o.pickup_distance_km} km away` : ""
              }
            </p>
            <button class="btn btn-primary btn-sm" type="button" data-claim-order="${escapeHtml(o.id)}">
              Accept Delivery
            </button>
          </article>`
            )
            .join("")
        : `<div class="card tb-glass-card"><p class="text-muted" style="margin:0;">No unassigned Accepted/Preparing orders right now.</p></div>`;

      availGrid.querySelectorAll("[data-claim-order]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/driver/orders/${btn.getAttribute("data-claim-order")}/accept`, {
              method: "POST",
            });
            showToast("Delivery accepted!", "success");
            loadAll();
          } catch (err) {
            showToast(err.message, "error");
            loadAll();
          }
        });
      });
    } catch (err) {
      myGrid.innerHTML = `<p class="text-muted">${escapeHtml(err.message)}</p>`;
    }
  };

  document.getElementById("toggleAvailBtn")?.addEventListener("click", async () => {
    try {
      await apiFetch("/api/driver/availability", {
        method: "PATCH",
        body: JSON.stringify({ is_available: true }),
      });
      showToast("Marked available for dispatch", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  document.getElementById("refreshDriverBtn")?.addEventListener("click", loadAll);
  await loadAll();

  return stopSimulator;
}

/* ==========================================================================
   3. ADMIN DASHBOARD (Orders, Users, Emergency Override & Audit Log)
   ========================================================================== */
export async function renderAdminDashboard(root) {
  const user = renderRoleGuard(root, "admin", "ADMIN CONSOLE");
  if (!user) return;

  root.innerHTML = `
    <div class="container page-wrap">
      <p class="eyebrow">ADMINISTRATION &amp; AUDIT</p>
      <div class="section-header">
        <h1 class="section-title">Operations <span class="italic-accent">control</span></h1>
        <span id="adminHashCount" class="status-badge mono">Active Orders: …</span>
      </div>

      <div class="card" style="margin-bottom:2rem;">
        <h3 style="margin-top:0;">Emergency Order Status Override (Audited)</h3>
        <form id="overrideForm" class="grid-3">
          <div>
            <label class="field-label" for="ovOrderId">Order</label>
            <select id="ovOrderId" class="select"></select>
          </div>
          <div>
            <label class="field-label" for="ovStatus">New Status</label>
            <select id="ovStatus" class="select">
              <option>Placed</option>
              <option>Accepted</option>
              <option>Preparing</option>
              <option>Picked Up</option>
              <option>Out for Delivery</option>
              <option>Delivered</option>
              <option>Cancelled</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="ovReason">Reason (required for audit log)</label>
            <input id="ovReason" class="input" required minlength="3" placeholder="Explain override reason…" />
          </div>
          <div style="grid-column:1 / -1;">
            <button class="btn btn-primary btn-sm" type="submit">Apply Audited Override</button>
          </div>
        </form>
      </div>

      <div class="card" style="margin-bottom:2rem;">
        <h3 style="margin-top:0;">All Orders (Privacy-Masked by Default)</h3>
        <div id="adminOrdersTable" class="table-wrap"><p class="text-muted">Loading…</p></div>
      </div>

      <div class="card" style="margin-bottom:2rem;">
        <h3 style="margin-top:0;">Coupon Manager</h3>
        <form id="adminCouponForm" class="grid-3" style="margin-bottom:1.2rem;">
          <div>
            <label class="field-label" for="cpCode">Code</label>
            <input id="cpCode" class="input" required placeholder="SAVE100" style="text-transform:uppercase;" />
          </div>
          <div>
            <label class="field-label" for="cpType">Type</label>
            <select id="cpType" class="select">
              <option value="percent">Percent (%)</option>
              <option value="flat">Flat (₹)</option>
              <option value="delivery">Free Delivery (₹)</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="cpVal">Value</label>
            <input id="cpVal" class="input" type="number" min="1" required value="50" />
          </div>
          <div>
            <label class="field-label" for="cpMax">Max Discount (₹)</label>
            <input id="cpMax" class="input" type="number" min="0" required value="100" />
          </div>
          <div>
            <label class="field-label" for="cpMinOrder">Min Order (₹)</label>
            <input id="cpMinOrder" class="input" type="number" min="0" required value="199" />
          </div>
          <div>
            <label class="field-label" for="cpLimit">Usage Limit</label>
            <input id="cpLimit" class="input" type="number" min="1" required value="500" />
          </div>
          <div style="grid-column:1 / -1;display:flex;gap:0.65rem;flex-wrap:wrap;align-items:center;">
            <input id="cpDesc" class="input" style="flex:1;min-width:220px;" required placeholder="Coupon description…" />
            <label style="display:flex;align-items:center;gap:0.4rem;"><input id="cpFirst" type="checkbox" /> First order only</label>
            <button class="btn btn-primary btn-sm" type="submit">Create Coupon</button>
          </div>
        </form>
        <div id="adminCouponsTable" class="table-wrap"><p class="text-muted">Loading coupons…</p></div>
      </div>

      <div class="card">
        <h3 style="margin-top:0;">Admin Audit Logs (Overrides &amp; Dispute Views)</h3>
        <div id="adminAuditTable" class="table-wrap"><p class="text-muted">Loading…</p></div>
      </div>
    </div>
  `;

  const loadAdmin = async () => {
    try {
      const [ordRes, auditRes, cpRes] = await Promise.all([
        apiFetch("/api/admin/orders"),
        apiFetch("/api/admin/audit-logs"),
        apiFetch("/api/admin/coupons"),
      ]);
      document.getElementById("adminHashCount").textContent =
        `Active Orders: ${ordRes.active_hashmap_count}`;

      const orders = ordRes.orders || [];
      document.getElementById("ovOrderId").innerHTML = orders
        .map(
          (o) =>
            `<option value="${escapeHtml(o.id)}">${escapeHtml(o.order_code)} (${escapeHtml(o.status)})</option>`
        )
        .join("");

      document.getElementById("adminOrdersTable").innerHTML = `
        <table class="data-table">
          <thead><tr><th>Code</th><th>Status</th><th>Area</th><th>Total</th><th>Dispute</th><th>Track</th></tr></thead>
          <tbody>
            ${orders
              .map(
                (o) => `
              <tr>
                <td class="mono">${escapeHtml(o.order_code)}</td>
                <td><span class="status-badge">${escapeHtml(o.status)}</span></td>
                <td>${escapeHtml(o.delivery_address?.area || "Bengaluru")}</td>
                <td class="mono">${formatINR(o.total)}</td>
                <td><button type="button" class="btn btn-outline btn-sm" data-dispute-addr="${escapeHtml(o.id)}">View Address</button></td>
                <td><a href="/track/${escapeHtml(o.id)}" data-link class="btn btn-outline btn-sm">Map</a></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;

      document.querySelectorAll("[data-dispute-addr]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          const reason = window.prompt("Enter order dispute reason (recorded permanently in Audit Log):");
          if (!reason || reason.trim().length < 5) return;
          try {
            const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(btn.getAttribute("data-dispute-addr"))}/dispute-address`, {
              method: "POST",
              body: JSON.stringify({ reason: reason.trim() }),
            });
            const a = res.delivery_address || {};
            window.alert(`Order ${res.order_code}\nReceiver: ${a.receiver_name || ""} (${a.receiver_phone || ""})\nAddress: ${a.text || ""}`);
            loadAdmin();
          } catch (err) {
            showToast(err.message, "error");
          }
        })
      );

      const coupons = cpRes.coupons || [];
      document.getElementById("adminCouponsTable").innerHTML = `
        <table class="data-table">
          <thead><tr><th>Code</th><th>Type / Value</th><th>Min</th><th>Used / Limit</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${coupons
              .map(
                (c) => `
              <tr>
                <td class="mono"><strong>${escapeHtml(c.code)}</strong></td>
                <td class="mono">${escapeHtml(c.type)} · ${c.value}${c.type === "percent" ? "%" : "₹"}</td>
                <td class="mono">${formatINR(c.min_order)}</td>
                <td class="mono">${c.used_count} / ${c.usage_limit}</td>
                <td><span class="status-badge ${c.active ? "delivered" : "cancelled"}">${c.active ? "Active" : "Disabled"}</span></td>
                <td style="display:flex;gap:0.35rem;">
                  <button type="button" class="btn btn-outline btn-sm" data-cp-toggle="${escapeHtml(c.id)}" data-cp-active="${c.active}">${c.active ? "Disable" : "Enable"}</button>
                  <button type="button" class="btn btn-danger btn-sm" data-cp-del="${escapeHtml(c.id)}">Delete</button>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;

      document.querySelectorAll("[data-cp-toggle]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-cp-toggle");
          const nextActive = btn.getAttribute("data-cp-active") !== "true";
          await apiFetch(`/api/admin/coupons/${encodeURIComponent(id)}`, {
            method: "PATCH",
            body: JSON.stringify({ active: nextActive }),
          });
          showToast(nextActive ? "Coupon enabled" : "Coupon disabled", "info");
          loadAdmin();
        })
      );
      document.querySelectorAll("[data-cp-del]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          if (!window.confirm("Delete this coupon?")) return;
          await apiFetch(`/api/admin/coupons/${encodeURIComponent(btn.getAttribute("data-cp-del"))}`, {
            method: "DELETE",
          });
          showToast("Coupon deleted", "info");
          loadAdmin();
        })
      );

      const logs = auditRes.audit_logs || [];
      document.getElementById("adminAuditTable").innerHTML = logs.length
        ? `<table class="data-table">
            <thead><tr><th>When</th><th>Who</th><th>Order</th><th>Old → New</th><th>Reason</th></tr></thead>
            <tbody>
              ${logs
                .map(
                  (l) => `
                <tr>
                  <td class="mono" style="font-size:0.78rem;">${escapeHtml(String(l.created_at).slice(0, 19))}</td>
                  <td>${escapeHtml(l.admin_email)}</td>
                  <td class="mono">${escapeHtml(l.order_code)}</td>
                  <td class="mono">${escapeHtml(l.old_status)} → ${escapeHtml(l.new_status)}</td>
                  <td>${escapeHtml(l.reason)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>`
        : `<p class="text-muted">No overrides logged yet.</p>`;
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("overrideForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const oid = document.getElementById("ovOrderId").value;
    try {
      await apiFetch(`/api/admin/orders/${encodeURIComponent(oid)}/override`, {
        method: "POST",
        body: JSON.stringify({
          new_status: document.getElementById("ovStatus").value,
          reason: document.getElementById("ovReason").value.trim(),
        }),
      });
      showToast("Admin override applied & logged.", "success");
      document.getElementById("ovReason").value = "";
      loadAdmin();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("adminCouponForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiFetch("/api/admin/coupons", {
        method: "POST",
        body: JSON.stringify({
          code: document.getElementById("cpCode").value.trim().toUpperCase(),
          type: document.getElementById("cpType").value,
          value: Number(document.getElementById("cpVal").value),
          max_discount: Number(document.getElementById("cpMax").value),
          min_order: Number(document.getElementById("cpMinOrder").value),
          usage_limit: Number(document.getElementById("cpLimit").value),
          description: document.getElementById("cpDesc").value.trim(),
          first_order_only: document.getElementById("cpFirst").checked,
          active: true,
        }),
      });
      showToast("Coupon created!", "success");
      e.target.reset();
      loadAdmin();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  await loadAdmin();
}
