/**
 * TrailBite API client, JWT auth store, INR ₹ formatter, and localStorage cart helpers.
 */

export const BENGALURU_CENTER = [12.9716, 77.6190];
export const DELIVERY_FEE_INR = 39;
export const PLATFORM_FEE_INR = 8;
export const GST_RATE = 0.05;
export const MAX_QTY_PER_ITEM = 20;
export const MAX_ITEMS_PER_BASKET = 50;

const TOKEN_KEY = "trailbite_token";
const USER_KEY = "trailbite_user";
const CART_KEY = "trailbite_cart";
const SELECTED_ADDR_KEY = "trailbite_selected_addr";

let _appConfigCache = {
  app_mode: "demo",
  is_live: false,
  is_demo: true,
  is_dev: false,
  loaded: false,
};

export async function fetchAppMode(force = false) {
  if (_appConfigCache.loaded && !force) return _appConfigCache;
  try {
    const res = await fetch("/api/health");
    if (res.ok) {
      const data = await res.json();
      _appConfigCache = {
        app_mode: data?.app_mode === "live" ? "live" : "demo",
        is_live: Boolean(data?.is_live),
        is_demo: data?.app_mode !== "live",
        is_dev: Boolean(data?.is_dev),
        loaded: true,
      };
    }
  } catch {
    _appConfigCache.loaded = true;
  }
  return _appConfigCache;
}

export function getAppMode() {
  return _appConfigCache;
}

export function isLiveMode() {
  return Boolean(_appConfigCache.is_live);
}

export function isDemoMode() {
  return !_appConfigCache.is_live;
}

export function formatRatingText(rating, ratingCount = null) {
  const num = Number(rating || 0);
  if (num <= 0) return "New";
  const count = Number(ratingCount || 0);
  return count > 0 ? `★ ${num.toFixed(1)} (${count})` : `★ ${num.toFixed(1)}`;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatINR(amount) {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function isTokenExpired(token) {
  if (!token) return true;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (!payload.exp) return false;
    return Date.now() >= payload.exp * 1000;
  } catch {
    return true;
  }
}

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new CustomEvent("trailbite:auth-changed"));
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new CustomEvent("trailbite:auth-changed"));
}

export async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  let res;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    const offlineMsg = !navigator.onLine
      ? "You are offline. Your details are still saved here — reconnect and try again."
      : "Unable to reach TrailBite right now. Check your internet connection and try again.";
    throw new Error(offlineMsg);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/login") && getToken()) {
      logout();
      window.dispatchEvent(new CustomEvent("trailbite:session-expired"));
    }
    const msg =
      (data && (data.detail || data.message)) ||
      `Request failed (${res.status})`;
    const err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
    err.status = res.status;
    throw err;
  }
  return data;
}

/* --------------------------------------------------------------------------
   Per-User Multi-Item Cart Store & Address Selection
   -------------------------------------------------------------------------- */
function getCartStorageKey() {
  const user = getUser();
  return user?.id ? `${CART_KEY}_${user.id}` : CART_KEY;
}

export function getSelectedAddressId() {
  const user = getUser();
  const key = user?.id ? `${SELECTED_ADDR_KEY}_${user.id}` : SELECTED_ADDR_KEY;
  return localStorage.getItem(key) || "";
}

export function setSelectedAddressId(addrId) {
  const user = getUser();
  const key = user?.id ? `${SELECTED_ADDR_KEY}_${user.id}` : SELECTED_ADDR_KEY;
  if (addrId) {
    localStorage.setItem(key, addrId);
  } else {
    localStorage.removeItem(key);
  }
  window.dispatchEvent(new CustomEvent("trailbite:address-changed", { detail: { addressId: addrId } }));
}

export function makeLineKey(dishId, sizeLabel = "", addons = []) {
  const s = String(sizeLabel || "").trim();
  const a = Array.isArray(addons) ? [...addons].sort().join(",") : "";
  return `${dishId}::${s}::${a}`;
}

function emptyCartObject() {
  return {
    restaurant_id: null,
    restaurant_name: "",
    restaurant_slug: "",
    items: [],
    allergy_note: "",
    leave_at_door: false,
    coupon_code: "",
  };
}

export function getCart() {
  try {
    const raw = localStorage.getItem(getCartStorageKey());
    if (!raw) return emptyCartObject();
    const parsed = JSON.parse(raw);
    return { ...emptyCartObject(), ...parsed, items: Array.isArray(parsed.items) ? parsed.items : [] };
  } catch {
    return emptyCartObject();
  }
}

export function saveCart(cart) {
  localStorage.setItem(getCartStorageKey(), JSON.stringify(cart));
  window.dispatchEvent(new CustomEvent("trailbite:cart-changed"));
}

export function clearCart() {
  saveCart(emptyCartObject());
}

export function updateCartMeta(updates) {
  const cart = getCart();
  Object.assign(cart, updates);
  saveCart(cart);
}

export function addToCart(restaurant, dish, notes = "", options = {}) {
  const cart = getCart();
  if (cart.restaurant_id && cart.restaurant_id !== restaurant.id && cart.items.length > 0) {
    const ok = window.confirm(
      `Your basket already has dishes from ${cart.restaurant_name}. Replace basket with ${restaurant.name}?`
    );
    if (!ok) return false;
    cart.items = [];
    cart.coupon_code = "";
  }

  const totalCount = cart.items.reduce((s, i) => s + i.qty, 0);
  if (totalCount >= MAX_ITEMS_PER_BASKET) {
    return { error: `Maximum ${MAX_ITEMS_PER_BASKET} items allowed per basket.` };
  }

  const sizeLabel = options.size_label || "";
  const addons = Array.isArray(options.addons) ? options.addons : [];
  const lineKey = makeLineKey(dish.id, sizeLabel, addons);
  const unitPrice = Number(options.unit_price != null ? options.unit_price : dish.price);

  cart.restaurant_id = restaurant.id;
  cart.restaurant_name = restaurant.name;
  cart.restaurant_slug = restaurant.slug;

  const existing = cart.items.find((i) => (i.line_key || i.menu_item_id) === lineKey);
  if (existing) {
    if (existing.qty >= MAX_QTY_PER_ITEM) {
      return { error: `Maximum ${MAX_QTY_PER_ITEM} units allowed per dish.` };
    }
    existing.qty += 1;
    if (notes.trim()) existing.notes = notes.trim();
  } else {
    cart.items.push({
      line_key: lineKey,
      menu_item_id: dish.id,
      name: dish.name,
      price: unitPrice,
      image_url: dish.image_url || "",
      is_veg: dish.is_veg !== false,
      size_label: sizeLabel,
      addons,
      qty: 1,
      notes: notes.trim(),
    });
  }
  saveCart(cart);
  return true;
}

export function restoreCartLine(restaurantInfo, lineItem) {
  const cart = getCart();
  if (!cart.restaurant_id) {
    cart.restaurant_id = restaurantInfo.restaurant_id;
    cart.restaurant_name = restaurantInfo.restaurant_name;
    cart.restaurant_slug = restaurantInfo.restaurant_slug;
  }
  if (cart.restaurant_id !== restaurantInfo.restaurant_id) return;
  const idx = cart.items.findIndex((i) => (i.line_key || i.menu_item_id) === lineItem.line_key);
  if (idx >= 0) {
    cart.items[idx].qty = Math.min(MAX_QTY_PER_ITEM, cart.items[idx].qty + lineItem.qty);
  } else {
    cart.items.push(lineItem);
  }
  saveCart(cart);
}

export function updateCartQty(idOrKey, delta) {
  const cart = getCart();
  const idx = cart.items.findIndex(
    (i) => (i.line_key || i.menu_item_id) === idOrKey || i.menu_item_id === idOrKey
  );
  if (idx === -1) return { removedItem: null, restaurantInfo: null };

  const current = cart.items[idx];
  const nextQty = current.qty + delta;
  if (delta > 0) {
    if (current.qty >= MAX_QTY_PER_ITEM) {
      return { error: `Maximum ${MAX_QTY_PER_ITEM} units allowed per dish.` };
    }
    const totalCount = cart.items.reduce((s, i) => s + i.qty, 0);
    if (totalCount >= MAX_ITEMS_PER_BASKET) {
      return { error: `Maximum ${MAX_ITEMS_PER_BASKET} items allowed per basket.` };
    }
  }

  let removedItem = null;
  const restaurantInfo = {
    restaurant_id: cart.restaurant_id,
    restaurant_name: cart.restaurant_name,
    restaurant_slug: cart.restaurant_slug,
  };

  if (nextQty <= 0) {
    removedItem = { ...current };
    cart.items.splice(idx, 1);
  } else {
    current.qty = nextQty;
  }

  if (cart.items.length === 0) {
    cart.restaurant_id = null;
    cart.restaurant_name = "";
    cart.restaurant_slug = "";
    cart.coupon_code = "";
  }
  saveCart(cart);
  return { removedItem, restaurantInfo };
}

export function updateCartLineNote(lineKey, noteText) {
  const cart = getCart();
  const found = cart.items.find((i) => (i.line_key || i.menu_item_id) === lineKey);
  if (!found) return;
  found.notes = String(noteText || "").trim();
  saveCart(cart);
}

export async function refreshCartPricesFromServer() {
  const cart = getCart();
  if (!cart.restaurant_id || !cart.items.length) return { notices: [], changed: false };
  try {
    const res = await apiFetch("/api/basket/refresh", {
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
      }),
    });
    const notices = [...(res.notices || [])];
    const freshByKey = new Map();
    (res.items || []).forEach((it) => {
      const key = makeLineKey(it.menu_item_id, it.size_label || "", (it.addons || []).map((a) => a.name));
      freshByKey.set(key, it);
    });
    let changed = false;
    cart.items = cart.items.filter((line) => {
      const key = line.line_key || makeLineKey(line.menu_item_id, line.size_label || "", line.addons || []);
      const srv = freshByKey.get(key);
      if (!srv) return true;
      if (!srv.is_available) {
        changed = true;
        return false;
      }
      if (Number(srv.price) !== Number(line.price)) {
        notices.push(`${line.name} price updated from ₹${line.price} to ₹${srv.price}.`);
        line.price = Number(srv.price);
        changed = true;
      }
      return true;
    });
    if (!cart.items.length) {
      cart.restaurant_id = null;
      cart.restaurant_name = "";
      cart.restaurant_slug = "";
      cart.coupon_code = "";
    }
    if (changed) saveCart(cart);
    return { notices, changed };
  } catch {
    return { notices: [], changed: false };
  }
}

export function getCartTotals(deliveryFeeOverride = null, discountAmount = 0, deliveryDiscount = 0) {
  const cart = getCart();
  const count = cart.items.reduce((sum, i) => sum + i.qty, 0);
  const subtotal = Math.round(cart.items.reduce((sum, i) => sum + Number(i.price) * i.qty, 0) * 100) / 100;
  const baseDelivery = count > 0 ? Number(deliveryFeeOverride != null ? deliveryFeeOverride : DELIVERY_FEE_INR) : 0;
  const effDelivery = Math.max(0, baseDelivery - Number(deliveryDiscount || 0));
  const platformFee = count > 0 ? PLATFORM_FEE_INR : 0;
  const taxable = Math.max(0, subtotal - Number(discountAmount || 0));
  const gst = count > 0 ? Math.round(taxable * GST_RATE * 100) / 100 : 0;
  const total = Math.round((taxable + effDelivery + platformFee + gst) * 100) / 100;
  return { count, subtotal, discount: Number(discountAmount || 0), deliveryFee: effDelivery, baseDelivery, platformFee, gst, total };
}
