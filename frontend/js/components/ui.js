/**
 * Shared UI components: Toasts, Skeletons, Error States, Order Status Icons,
 * Basket Drawer + Mobile Sticky Cart, Instant Search, and Overlay Menu.
 */

import {
  apiFetch,
  escapeHtml,
  formatINR,
  formatRatingText,
  getCart,
  getCartTotals,
  getSelectedAddressId,
  getUser,
  isDemoMode,
  logout,
  restoreCartLine,
  updateCartLineNote,
  updateCartQty,
  updateCartMeta,
} from "/js/api.js";
import { ICONS } from "/js/components/icons.js";
import { MISSING_DISH_IMAGE_PATHS, renderMissingPhotoPlaceholder } from "/js/components/logo.js";

export function showToast(message, type = "info", undoFn = null) {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  if (typeof undoFn === "function") {
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.justifyContent = "space-between";
    el.style.gap = "0.75rem";
    el.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" class="btn btn-outline btn-sm" style="min-height:30px;padding:0.2rem 0.6rem;">Undo</button>`;
    el.querySelector("button")?.addEventListener("click", () => {
      undoFn();
      el.remove();
    });
  } else {
    el.textContent = message;
  }
  container.appendChild(el);
  setTimeout(() => el.remove(), undoFn ? 5000 : 3500);
}

export function renderSkeletonCards(count = 4, gridClass = "grid-2") {
  const cards = Array.from(
    { length: count },
    () => `
      <div class="card" aria-hidden="true">
        <div class="skeleton skeleton-img"></div>
        <div class="skeleton skeleton-line"></div>
        <div class="skeleton skeleton-line short"></div>
      </div>`
  ).join("");
  return `<div class="${gridClass}">${cards}</div>`;
}

export function renderErrorBox(message, retryBtnId = "retryLoadBtn") {
  return `
    <div class="card state-box" role="alert">
      <p class="eyebrow">Something went wrong</p>
      <p class="text-muted" style="margin:0 0 1rem;">${escapeHtml(message || "Unable to load this section right now.")}</p>
      <button id="${escapeHtml(retryBtnId)}" class="btn btn-primary btn-sm" type="button">Try again</button>
    </div>`;
}

export function hydrateLazyImages(container = document) {
  container.querySelectorAll("img[data-blur-img]").forEach((img) => {
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add("is-loaded");
    } else {
      img.addEventListener("load", () => img.classList.add("is-loaded"), { once: true });
      img.addEventListener("error", () => img.classList.add("is-loaded"), { once: true });
    }
  });
}

export function renderRestaurantCard(r) {
  const closedCls = r.is_open === false ? "is-closed" : "";
  const cuisinesText = (r.cuisines && r.cuisines.length ? r.cuisines : [r.category]).join(" · ");
  const etaText = r.delivery_time_range || `${r.delivery_time_mins || r.prep_time_mins || 25} mins`;
  const costText = r.cost_for_two ? `${formatINR(r.cost_for_two)} for two` : "";
  const distText = r.distance_km ? `${r.distance_km} km` : "";
  const metaParts = [etaText, costText, distText].filter(Boolean).join(" · ");

  return `
    <a href="/restaurant/${escapeHtml(r.slug)}" data-link class="rest-card tilt-card ${closedCls}">
      <div>
        <div class="img-blur-wrap rest-media-box">
          ${
            r.image_url
              ? `<img src="${escapeHtml(r.image_url)}" alt="${escapeHtml(r.name)}" loading="lazy" data-blur-img />`
              : ""
          }
          ${r.offer_tag ? `<span class="offer-ribbon">${escapeHtml(r.offer_tag)}</span>` : ""}
          <span class="eta-media-pill">${escapeHtml(etaText)}</span>
          ${(r.is_seeded_catalogue || r.is_sample) && isDemoMode() ? `<span class="closed-pill" style="background:var(--band-contrast-bg);">Sample</span>` : ""}
          ${r.is_open === false ? `<span class="closed-pill">Closed</span>` : ""}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
          <h3 style="margin:0;font-family:var(--font-serif);font-size:1.45rem;font-weight:400;line-height:1.12;">
            ${escapeHtml(r.name)}
          </h3>
          <span class="rating-pill">${escapeHtml(formatRatingText(r.rating))}</span>
        </div>
        <p class="text-muted" style="margin:0.3rem 0 0.55rem;font-size:0.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${r.veg_only ? `<span class="veg-dot" title="Pure Veg"></span>` : ""}${escapeHtml(cuisinesText)}
        </p>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;padding-top:0.5rem;border-top:1px solid var(--border-hairline);">
        <span class="mono text-muted" style="font-size:0.78rem;">${escapeHtml(metaParts)}</span>
        <span class="mono text-muted" style="font-size:0.75rem;">${escapeHtml(r.address?.split(",")[0] || "Bengaluru")}</span>
      </div>
    </a>
  `;
}

export function getStatusIconSVG(status, isCurrent = false) {
  const cls = isCurrent ? "status-icon-pulse" : "";
  const icons = {
    Placed: `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="12" y2="16"/></svg>`,
    Accepted: `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path data-draw-path d="M8 12.5l2.5 2.5 5.5-5.5"/></svg>`,
    Preparing: `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 14h12a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M16 14h5"/><path class="tb-steam-line" d="M8 9c0-1.5 1-2 1-3.5M12 9c0-1.5 1-2 1-3.5"/></svg>`,
    "Picked Up": `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>`,
    "Out for Delivery": `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M6.5 15L10 9h4l2 4h2"/><rect x="4" y="6" width="5" height="4" rx="1"/></svg>`,
    Delivered: `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--fresh-text)" stroke-width="2.2" aria-hidden="true"><path d="M12 2l2.4 4.8L20 7.6l-4 3.9.9 5.5L12 14.4 7.1 17l.9-5.5-4-3.9 5.6-.8z"/></svg>`,
    Cancelled: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--error-text)" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>`,
  };
  return icons[status] || icons.Placed;
}

let drawerCouponValidation = null;
let lastCartNavigate = () => {};

export async function renderCartDrawer(navigate) {
  if (typeof navigate === "function") lastCartNavigate = navigate;
  const cart = getCart();
  const baseTotals = getCartTotals();

  const badge = document.getElementById("cartCountBadge");
  if (badge) badge.textContent = String(baseTotals.count);

  // Mobile Sticky Cart Bar ("X items | ₹total | View basket")
  const stickyBar = document.getElementById("mobileStickyCart");
  const stickySummary = document.getElementById("mobileStickyCartSummary");
  const stickyTotal = document.getElementById("mobileStickyCartTotal");
  const signedIn = Boolean(getUser());
  if (stickyBar) {
    if (signedIn && baseTotals.count > 0) {
      stickyBar.classList.remove("hidden");
      if (stickySummary) {
        stickySummary.textContent = `${baseTotals.count} ${baseTotals.count === 1 ? "item" : "items"} | View basket`;
      }
      if (stickyTotal) stickyTotal.textContent = formatINR(baseTotals.subtotal);
    } else {
      stickyBar.classList.add("hidden");
    }
  }

  const body = document.getElementById("cartDrawerBody");
  const footer = document.getElementById("cartDrawerFooter");
  const drawer = document.getElementById("cartDrawer");
  if (!body || !footer) return;
  if (drawer && drawer.classList.contains("hidden")) return;

  if (cart.items.length === 0) {
    drawerCouponValidation = null;
    body.innerHTML = `
      <div class="card state-box">
        <p class="eyebrow">Empty Basket</p>
        <p class="text-muted">Add dishes from any Bengaluru kitchen to begin your order.</p>
        <button id="drawerBrowseBtn" class="btn btn-primary btn-sm" type="button">Browse Kitchens</button>
      </div>`;
    footer.innerHTML = "";
    document.getElementById("drawerBrowseBtn")?.addEventListener("click", () => {
      closeCartDrawer();
      navigate("/restaurants");
    });
    return;
  }

  // Re-validate applied coupon whenever cart changes
  if (cart.coupon_code && signedIn) {
    try {
      const valRes = await apiFetch("/api/coupons/validate", {
        method: "POST",
        body: JSON.stringify({
          restaurant_id: cart.restaurant_id,
          items: cart.items.map((i) => ({
            menu_item_id: i.menu_item_id,
            qty: i.qty,
            notes: i.notes || "",
            size_label: i.size_label || "",
            addons: i.addons || [],
          })),
          code: cart.coupon_code,
          address_id: getSelectedAddressId() || null,
        }),
      });
      if (valRes.valid) {
        drawerCouponValidation = valRes;
      } else {
        const msg = valRes.message || "Coupon no longer applies.";
        drawerCouponValidation = null;
        updateCartMeta({ coupon_code: "" });
        showToast(`Coupon ${cart.coupon_code} removed: ${msg}`, "info");
        return;
      }
    } catch {
      drawerCouponValidation = null;
    }
  } else {
    drawerCouponValidation = null;
  }

  const bill = drawerCouponValidation?.bill || getCartTotals();
  const freeGoal = 299;
  const subVal = Number(bill.subtotal || 0);
  const freePct = Math.min(100, Math.round((subVal / freeGoal) * 100));
  const remForFree = Math.max(0, Math.ceil(freeGoal - subVal));

  body.innerHTML = `
    <div class="tb-free-del-box">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:0.8rem;">
        <span>${
          remForFree > 0
            ? `Add <strong>${formatINR(remForFree)}</strong> more to unlock <strong>FREEDEL</strong>`
            : `<strong style="color:var(--fresh-text);">Free delivery unlocked!</strong> Apply <code>FREEDEL</code>`
        }</span>
        <span class="mono text-muted">${freePct}%</span>
      </div>
      <div class="tb-free-del-bar"><div class="tb-free-del-fill" style="width:${freePct}%;"></div></div>
    </div>
    <p class="eyebrow">From ${escapeHtml(cart.restaurant_name)}</p>
    ${cart.items
      .map((item) => {
        const lkey = item.line_key || item.menu_item_id;
        const customParts = [
          item.size_label,
          ...(Array.isArray(item.addons) ? item.addons : []),
        ].filter(Boolean);
        return `
        <div class="cart-item-row" style="align-items:flex-start;">
          ${
            item.image_url && !MISSING_DISH_IMAGE_PATHS.has(item.image_url)
              ? `<img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" class="tb-photo-graded" style="width:48px;height:48px;object-fit:cover;border-radius:8px;flex-shrink:0;" />`
              : item.image_url
              ? `<div style="width:48px;height:48px;flex-shrink:0;">${renderMissingPhotoPlaceholder()}</div>`
              : ""
          }
          <div style="flex:1;min-width:0;">
            <strong style="display:block;font-size:0.94rem;">
              <span class="${item.is_veg !== false ? "veg-dot" : "nonveg-dot"}"></span>
              ${escapeHtml(item.name)}
            </strong>
            ${
              customParts.length
                ? `<div class="text-muted" style="font-size:0.78rem;">${escapeHtml(customParts.join(" · "))}</div>`
                : ""
            }
            <div class="mono text-muted" style="font-size:0.82rem;">${formatINR(item.price)} each</div>
            <input class="input" style="font-size:0.78rem;min-height:32px;padding:0.25rem 0.55rem;margin-top:4px;"
              type="text" data-drawer-note="${escapeHtml(lkey)}" value="${escapeHtml(item.notes || "")}" placeholder="Cooking note…" />
          </div>
          <div class="qty-stepper">
            <button type="button" data-qty-dec="${escapeHtml(lkey)}" aria-label="Decrease quantity of ${escapeHtml(item.name)}">-</button>
            <span class="mono">${item.qty}</span>
            <button type="button" data-qty-inc="${escapeHtml(lkey)}" aria-label="Increase quantity of ${escapeHtml(item.name)}">+</button>
          </div>
        </div>`;
      })
      .join("")}

    <div style="margin-top:0.85rem;padding-top:0.75rem;border-top:1px solid var(--border-hairline);display:grid;gap:0.6rem;">
      <div>
        <label class="field-label" for="drawerAllergyInput">Order Allergy Note (optional)</label>
        <input id="drawerAllergyInput" class="input" style="min-height:38px;font-size:0.85rem;" value="${escapeHtml(cart.allergy_note || "")}" placeholder="e.g. No peanuts, keep sauce separate" />
      </div>
      <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.88rem;cursor:pointer;">
        <input id="drawerLeaveDoor" type="checkbox" ${cart.leave_at_door ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--color-ember);" />
        <span>Leave order at door (contactless drop)</span>
      </label>
    </div>

    <div style="margin-top:0.85rem;padding-top:0.75rem;border-top:1px solid var(--border-hairline);">
      <label class="field-label" for="drawerCouponInput">Apply Coupon</label>
      <div style="display:flex;gap:0.45rem;">
        <input id="drawerCouponInput" class="input" style="min-height:40px;text-transform:uppercase;" value="${escapeHtml(cart.coupon_code || "")}" placeholder="WELCOME50" />
        ${
          cart.coupon_code
            ? `<button id="drawerCouponRemoveBtn" class="btn btn-outline btn-sm" type="button">Remove</button>`
            : `<button id="drawerCouponApplyBtn" class="btn btn-primary btn-sm" type="button">Apply</button>`
        }
      </div>
      <div id="drawerCouponList" style="display:grid;gap:0.45rem;margin-top:0.6rem;"></div>
    </div>
  `;

  body.querySelectorAll("[data-qty-dec]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const res = updateCartQty(btn.getAttribute("data-qty-dec"), -1);
      if (res?.removedItem) {
        showToast(`Removed ${res.removedItem.name}`, "info", () =>
          restoreCartLine(res.restaurantInfo, res.removedItem)
        );
      }
    })
  );
  body.querySelectorAll("[data-qty-inc]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const res = updateCartQty(btn.getAttribute("data-qty-inc"), 1);
      if (res?.error) showToast(res.error, "error");
    })
  );
  body.querySelectorAll("[data-drawer-note]").forEach((inp) =>
    inp.addEventListener("change", () => updateCartLineNote(inp.getAttribute("data-drawer-note"), inp.value))
  );

  document.getElementById("drawerAllergyInput")?.addEventListener("change", (e) => {
    updateCartMeta({ allergy_note: e.target.value.trim() });
  });
  document.getElementById("drawerLeaveDoor")?.addEventListener("change", (e) => {
    updateCartMeta({ leave_at_door: Boolean(e.target.checked) });
  });

  const applyCode = async (rawCode) => {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return;
    try {
      const res = await apiFetch("/api/coupons/validate", {
        method: "POST",
        body: JSON.stringify({
          restaurant_id: cart.restaurant_id,
          items: cart.items.map((i) => ({
            menu_item_id: i.menu_item_id,
            qty: i.qty,
            notes: i.notes || "",
            size_label: i.size_label || "",
            addons: i.addons || [],
          })),
          code,
          address_id: getSelectedAddressId() || null,
        }),
      });
      if (!res.valid) {
        showToast(res.message, "error");
        return;
      }
      updateCartMeta({ coupon_code: code });
      showToast(res.message, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("drawerCouponApplyBtn")?.addEventListener("click", () =>
    applyCode(document.getElementById("drawerCouponInput")?.value)
  );
  document.getElementById("drawerCouponRemoveBtn")?.addEventListener("click", () => {
    updateCartMeta({ coupon_code: "" });
    showToast("Coupon removed", "info");
  });

  if (signedIn && cart.restaurant_id) {
    apiFetch(
      `/api/coupons/available?restaurant_id=${encodeURIComponent(cart.restaurant_id)}&subtotal=${baseTotals.subtotal}`
    )
      .then((cRes) => {
        const listEl = document.getElementById("drawerCouponList");
        if (!listEl) return;
        listEl.innerHTML = (cRes.coupons || [])
          .slice(0, 6)
          .map(
            (c) => `
          <div class="coupon-row-item ${c.eligible ? "" : "is-locked"}">
            <div style="min-width:0;">
              <strong class="mono" style="font-size:0.8rem;">${escapeHtml(c.code)}</strong>
              <div class="text-muted" style="font-size:0.76rem;">
                ${c.eligible ? escapeHtml(c.description) : escapeHtml(c.reason)}
              </div>
            </div>
            ${
              c.eligible
                ? `<button type="button" class="btn btn-outline btn-sm" style="min-height:32px;padding:0.2rem 0.6rem;" data-pick-coupon="${escapeHtml(c.code)}">Apply</button>`
                : `<span class="mono text-muted" style="font-size:0.72rem;">Locked</span>`
            }
          </div>`
          )
          .join("");
        listEl.querySelectorAll("[data-pick-coupon]").forEach((b) =>
          b.addEventListener("click", () => applyCode(b.getAttribute("data-pick-coupon")))
        );
      })
      .catch(() => {});
  }

  const discountVal = Number(bill.discount || 0);
  const effDelivery = Number(bill.effective_delivery_fee ?? bill.deliveryFee ?? 39);
  const platVal = Number(bill.platform_fee ?? bill.platformFee ?? 8);
  const gstVal = Number(bill.gst ?? 0);
  const savingsVal = Number(bill.savings ?? 0);

  footer.innerHTML = `
    ${
      savingsVal > 0
        ? `<div class="auth-success-banner" style="padding:0.45rem 0.7rem;margin-bottom:0.65rem;font-size:0.84rem;">
             You saved ${formatINR(savingsVal)} with ${escapeHtml(cart.coupon_code)}!
           </div>`
        : ""
    }
    <div style="display:flex;justify-content:space-between;font-size:0.86rem;margin-bottom:0.25rem;">
      <span class="text-muted">Item total</span><span class="mono">${formatINR(bill.subtotal)}</span>
    </div>
    ${
      discountVal > 0
        ? `<div style="display:flex;justify-content:space-between;font-size:0.86rem;margin-bottom:0.25rem;color:var(--success-text);">
             <span>Coupon discount</span><span class="mono">−${formatINR(discountVal)}</span>
           </div>`
        : ""
    }
    <div style="display:flex;justify-content:space-between;font-size:0.86rem;margin-bottom:0.25rem;">
      <span class="text-muted">Delivery fee (est.)</span><span class="mono">${effDelivery === 0 ? "FREE" : formatINR(effDelivery)}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:0.86rem;margin-bottom:0.25rem;">
      <span class="text-muted">Platform fee</span><span class="mono">${formatINR(platVal)}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:0.86rem;margin-bottom:0.55rem;">
      <span class="text-muted">GST (5%)</span><span class="mono">${formatINR(gstVal)}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-weight:700;font-size:1.05rem;margin-bottom:0.85rem;">
      <span>Grand Total</span><span class="mono">${formatINR(bill.total)}</span>
    </div>
    <button id="drawerCheckoutBtn" class="btn btn-primary" style="width:100%;" type="button">
      Proceed to Checkout
    </button>
  `;

  document.getElementById("drawerCheckoutBtn")?.addEventListener("click", () => {
    closeCartDrawer();
    lastCartNavigate("/checkout");
  });
}

let lastFocusBeforeOverlay = null;

export function openCartDrawer() {
  const drawer = document.getElementById("cartDrawer");
  if (!drawer) return;
  lastFocusBeforeOverlay = document.activeElement;
  drawer.classList.remove("hidden");
  drawer.setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => drawer.classList.add("is-open"));
  renderCartDrawer(lastCartNavigate);
  document.getElementById("cartCloseBtn")?.focus();
}

export function closeCartDrawer() {
  const drawer = document.getElementById("cartDrawer");
  if (!drawer || drawer.classList.contains("hidden")) return;
  drawer.classList.remove("is-open");
  drawer.classList.add("hidden");
  drawer.setAttribute("aria-hidden", "true");
  lastFocusBeforeOverlay?.focus?.();
}

export function initNavbarAndOverlays(navigate) {
  try {
    localStorage.removeItem("trailbite_theme");
  } catch {}
  document.documentElement.setAttribute("data-theme", "dark");
  document.documentElement.removeAttribute("data-theme-pref");
  document.documentElement.style.colorScheme = "dark";
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", "#0B0E14");
  }

  document.getElementById("cartBtn")?.addEventListener("click", openCartDrawer);
  document.getElementById("mobileStickyCartBtn")?.addEventListener("click", openCartDrawer);
  document.getElementById("cartCloseBtn")?.addEventListener("click", closeCartDrawer);
  document.getElementById("cartBackdrop")?.addEventListener("click", closeCartDrawer);

  // Full-screen numbered menu overlay
  const menuOverlay = document.getElementById("menuOverlay");
  const openBtn = document.getElementById("menuOpenBtn");
  const closeBtn = document.getElementById("menuCloseBtn");
  const closeMenu = () => {
    if (!menuOverlay || menuOverlay.classList.contains("hidden")) return;
    menuOverlay.classList.remove("is-open");
    menuOverlay.classList.add("hidden");
    menuOverlay.setAttribute("aria-hidden", "true");
    openBtn?.setAttribute("aria-expanded", "false");
    openBtn?.focus();
  };
  openBtn?.addEventListener("click", () => {
    menuOverlay?.classList.remove("hidden");
    menuOverlay?.setAttribute("aria-hidden", "false");
    openBtn?.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => menuOverlay?.classList.add("is-open"));
    closeBtn?.focus();
  });
  closeBtn?.addEventListener("click", closeMenu);
  menuOverlay?.querySelectorAll("[data-menu-link]").forEach((a) => a.addEventListener("click", closeMenu));

  // Instant Search Autocomplete (Trie-powered, grouped + recent & trending)
  const searchInput = document.getElementById("globalSearchInput");
  const dropdown = document.getElementById("searchDropdown");
  const RECENT_SEARCH_KEY = "trailbite_recent_searches";
  const TRENDING_TERMS = ["Biryani", "Masala Dosa", "Burger", "Margherita", "Momos", "Filter Kaapi"];
  let searchTimer = null;

  const getRecentSearches = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_SEARCH_KEY) || "[]");
      return Array.isArray(raw) ? raw.slice(0, 5) : [];
    } catch {
      return [];
    }
  };

  const saveRecentSearch = (term) => {
    const clean = String(term || "").trim();
    if (!clean) return;
    const prev = getRecentSearches().filter((t) => t.toLowerCase() !== clean.toLowerCase());
    localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify([clean, ...prev].slice(0, 5)));
  };

  const renderQuickSuggestions = () => {
    if (!dropdown) return;
    const recent = getRecentSearches();
    dropdown.innerHTML = `
      ${
        recent.length
          ? `<div class="search-group-label">Recent Searches</div>
             <div class="trending-chips">
               ${recent
                 .map(
                   (t) => `<button type="button" class="pill" data-quick-term="${escapeHtml(t)}">${escapeHtml(t)}</button>`
                 )
                 .join("")}
             </div>`
          : ""
      }
      <div class="search-group-label">Trending in Bengaluru</div>
      <div class="trending-chips">
        ${TRENDING_TERMS.map(
          (t) => `<button type="button" class="pill" data-quick-term="${escapeHtml(t)}">${escapeHtml(t)}</button>`
        ).join("")}
      </div>
    `;
    dropdown.querySelectorAll("[data-quick-term]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const term = btn.getAttribute("data-quick-term") || "";
        if (searchInput) searchInput.value = term;
        searchInput?.dispatchEvent(new Event("input"));
      });
    });
    dropdown.classList.remove("hidden");
  };

  const renderSearchGroup = (label, items) => {
    if (!items || !items.length) return "";
    return `
      <div class="search-group-label">${escapeHtml(label)}</div>
      ${items
        .map(
          (r) => `
        <div class="search-item" tabindex="0" data-kind="${escapeHtml(r.kind)}" data-slug="${escapeHtml(r.slug)}" data-title="${escapeHtml(r.title)}" role="option">
          <div>
            <strong>${escapeHtml(r.title)}</strong>
            <div class="text-muted" style="font-size:0.8rem;">${escapeHtml(r.subtitle)}</div>
          </div>
          <span class="status-badge">${escapeHtml(r.kind)}</span>
        </div>`
        )
        .join("")}
    `;
  };

  searchInput?.addEventListener("focus", () => {
    if (!searchInput.value.trim()) renderQuickSuggestions();
  });

  searchInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (!q) {
      renderQuickSuggestions();
      return;
    }
    searchTimer = setTimeout(async () => {
      try {
        const data = await apiFetch(`/api/search/autocomplete?q=${encodeURIComponent(q)}`);
        const grouped = data.grouped || {};
        const total =
          (grouped.restaurants?.length || 0) +
          (grouped.dishes?.length || 0) +
          (grouped.cuisines?.length || 0);

        if (!total && !(data.results || []).length) {
          dropdown.innerHTML = `<div class="search-item text-muted">No kitchens, cuisines, or dishes match "${escapeHtml(q)}"</div>`;
        } else {
          dropdown.innerHTML =
            renderSearchGroup("Restaurants", grouped.restaurants) +
            renderSearchGroup("Cuisines", grouped.cuisines) +
            renderSearchGroup("Dishes", grouped.dishes);

          const openMatch = (row) => {
            const kind = row.getAttribute("data-kind");
            const slug = row.getAttribute("data-slug");
            const title = row.getAttribute("data-title");
            saveRecentSearch(title || q);
            dropdown.classList.add("hidden");
            searchInput.value = "";
            if (kind === "cuisine") {
              navigate(`/restaurants?cuisine=${encodeURIComponent(slug)}`);
            } else {
              navigate(`/restaurant/${encodeURIComponent(slug)}`);
            }
          };

          dropdown.querySelectorAll("[data-slug]").forEach((row) => {
            row.addEventListener("click", () => openMatch(row));
            row.addEventListener("keydown", (ev) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                openMatch(row);
              }
            });
          });
        }
        dropdown?.classList.remove("hidden");
      } catch {
        dropdown?.classList.add("hidden");
      }
    }, 150);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".nav-search-wrap")) {
      dropdown?.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      searchInput?.focus();
    } else if (e.key === "Escape") {
      closeMenu();
      closeCartDrawer();
      dropdown?.classList.add("hidden");
    }
  });

  const syncAuthUI = () => {
    const user = getUser();
    const accountLink = document.getElementById("navAccountLink");
    const menuSummary = document.getElementById("menuAuthSummary");
    const centerPill = document.querySelector(".nav-center-pill");
    const searchWrap = document.querySelector(".nav-search-wrap");
    const cartBtn = document.getElementById("cartBtn");
    const menuBtn = document.getElementById("menuOpenBtn");

    centerPill?.classList.toggle("hidden", !user);
    searchWrap?.classList.toggle("hidden", !user);
    cartBtn?.classList.toggle("hidden", !user);
    menuBtn?.classList.toggle("hidden", !user);

    if (user && accountLink) {
      accountLink.textContent = `${user.name.split(" ")[0]}`;
      accountLink.setAttribute(
        "href",
        user.role === "customer" ? "/profile" : `/dashboard/${user.role === "delivery" ? "delivery" : user.role}`
      );
    } else if (accountLink) {
      accountLink.textContent = "Sign In";
      accountLink.setAttribute("href", "/login");
    }

    renderCartDrawer(navigate);

    if (menuSummary) {
      if (user) {
        menuSummary.innerHTML = `
          <p style="margin:0 0 0.5rem;">Signed in as <strong>${escapeHtml(user.name)}</strong> (${escapeHtml(user.role)})</p>
          <button id="menuLogoutBtn" class="btn btn-outline btn-sm" type="button">Log Out</button>
        `;
        document.getElementById("menuLogoutBtn")?.addEventListener("click", () => {
          logout();
          closeMenu();
          showToast("Signed out.");
          navigate("/");
        });
      } else {
        menuSummary.innerHTML = `
          <p class="text-muted" style="margin:0 0 0.75rem;">Sign in to order, manage your kitchen, or deliver.</p>
          <a href="/login" data-link data-menu-link class="btn btn-primary btn-sm">Sign In / Register</a>
        `;
        menuSummary.querySelector("[data-menu-link]")?.addEventListener("click", closeMenu);
      }
    }
  };

  window.addEventListener("trailbite:auth-changed", syncAuthUI);
  window.addEventListener("trailbite:cart-changed", () => renderCartDrawer(navigate));
  syncAuthUI();
  renderCartDrawer(navigate);

  document.getElementById("backToTopBtn")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Auto-hide navbar slightly on downward scroll, reveal immediately on scroll up
  const navbar = document.getElementById("navbar");
  let lastScrollY = window.scrollY || 0;
  window.addEventListener(
    "scroll",
    () => {
      if (!navbar) return;
      const currY = window.scrollY || 0;
      const menuOpen = menuOverlay && !menuOverlay.classList.contains("hidden");
      const searchFocused = searchInput && document.activeElement === searchInput;
      if (menuOpen || searchFocused || currY < 84) {
        navbar.classList.remove("is-hidden-scroll");
      } else if (currY > lastScrollY + 10) {
        navbar.classList.add("is-hidden-scroll");
      } else if (currY < lastScrollY - 8) {
        navbar.classList.remove("is-hidden-scroll");
      }
      lastScrollY = currY;
    },
    { passive: true }
  );
}
