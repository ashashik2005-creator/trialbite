/**
 * Phone-First Delivery Address Book Bottom Sheet + Leaflet Map Pin Picker
 * + Light Nominatim Place Search / Reverse Geocode (debounced, graceful offline fallback).
 */

import {
  apiFetch,
  BENGALURU_CENTER,
  escapeHtml,
  getSelectedAddressId,
  getUser,
  setSelectedAddressId,
} from "/js/api.js";
import { showToast } from "/js/components/ui.js";

const DEFAULT_BOUNDS = {
  min_lat: 12.905,
  max_lat: 12.990,
  min_lng: 77.588,
  max_lng: 77.654,
};

let lastNominatimCall = 0;

function isInsideZone(lat, lng, bounds = DEFAULT_BOUNDS) {
  return (
    lat >= bounds.min_lat &&
    lat <= bounds.max_lat &&
    lng >= bounds.min_lng &&
    lng <= bounds.max_lng
  );
}

async function nominatimLookup(url) {
  const now = Date.now();
  if (now - lastNominatimCall < 950) return null;
  lastNominatimCall = now;
  try {
    const res = await fetch(url, {
      headers: {
        "Accept-Language": "en",
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function resolveActiveAddress(addresses) {
  if (!addresses || !addresses.length) return null;
  const savedId = getSelectedAddressId();
  if (savedId) {
    const found = addresses.find((a) => a.id === savedId);
    if (found) return found;
  }
  return addresses.find((a) => a.is_default) || addresses[0];
}

function mountModalShell(title, bodyHtml) {
  document.getElementById("tbAddressSheetOverlay")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "tbAddressSheetOverlay";
  wrap.className = "tb-sheet-overlay";
  wrap.innerHTML = `
    <div class="tb-sheet-backdrop" data-close-sheet></div>
    <div class="tb-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="tbSheetTitle">
      <div class="tb-sheet-head">
        <h2 id="tbSheetTitle" style="font-family:var(--font-serif);font-size:1.65rem;margin:0;">${title}</h2>
        <button type="button" class="icon-btn" data-close-sheet aria-label="Close">✕</button>
      </div>
      <div class="tb-sheet-body">${bodyHtml}</div>
    </div>
  `;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelectorAll("[data-close-sheet]").forEach((el) => el.addEventListener("click", close));
  return { wrap, close };
}

export async function openAddressPickerSheet({ onSelected, forceAddIfEmpty = false } = {}) {
  let list = [];
  let bounds = DEFAULT_BOUNDS;
  try {
    const res = await apiFetch("/api/addresses");
    list = res.addresses || [];
    bounds = res.delivery_zone_bounds || DEFAULT_BOUNDS;
  } catch (err) {
    showToast(err.message, "error");
    return;
  }

  if (forceAddIfEmpty && !list.length) {
    openAddressFormSheet({
      bounds,
      onSaved: (saved) => {
        setSelectedAddressId(saved.id);
        onSelected?.(saved);
      },
    });
    return;
  }

  const active = resolveActiveAddress(list);
  const { wrap, close } = mountModalShell(
    `Choose <span class="italic-accent">delivery address</span>`,
    `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.85rem;flex-wrap:wrap;">
        <span class="mono text-muted" style="font-size:0.8rem;">${list.length} / 10 saved addresses</span>
        <button id="sheetAddAddrBtn" class="btn btn-primary btn-sm" type="button" ${list.length >= 10 ? "disabled" : ""}>+ Add new address</button>
      </div>
      <div id="sheetAddrList" style="display:grid;gap:0.75rem;">
        ${
          !list.length
            ? `<div class="card state-box" style="padding:1.5rem;">
                 <p class="eyebrow">No saved addresses</p>
                 <p class="text-muted" style="margin:0 0 0.85rem;">Pin your home or work address in Bengaluru to speed up checkout.</p>
               </div>`
            : list
                .map(
                  (a) => `
              <div class="card" style="padding:0.9rem;border-color:${active?.id === a.id ? "var(--color-saffron)" : "var(--border-hairline)"};">
                <label style="display:flex;gap:0.75rem;align-items:flex-start;cursor:pointer;">
                  <input type="radio" name="pickAddr" value="${escapeHtml(a.id)}" ${active?.id === a.id ? "checked" : ""} style="margin-top:4px;accent-color:var(--color-ember);" />
                  <div style="flex:1;min-width:0;">
                    <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                      <strong>${escapeHtml(a.label)}</strong>
                      ${a.is_default ? `<span class="style-badge style-badge-saffron" style="padding:2px 8px;font-size:0.7rem;">Default</span>` : ""}
                      <span class="mono text-muted" style="font-size:0.78rem;">· ${escapeHtml(a.receiver_name)} (${escapeHtml(a.receiver_phone)})</span>
                    </div>
                    <p class="text-muted" style="margin:0.35rem 0 0;font-size:0.86rem;">${escapeHtml(a.text)}</p>
                  </div>
                </label>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.65rem;padding-left:1.5rem;">
                  <button type="button" class="btn btn-outline btn-sm" data-addr-use="${escapeHtml(a.id)}">Deliver here</button>
                  <button type="button" class="btn btn-outline btn-sm" data-addr-edit="${escapeHtml(a.id)}">Edit</button>
                  ${!a.is_default ? `<button type="button" class="btn btn-outline btn-sm" data-addr-def="${escapeHtml(a.id)}">Set default</button>` : ""}
                  <button type="button" class="btn btn-outline btn-sm" data-addr-del="${escapeHtml(a.id)}">Delete</button>
                </div>
              </div>`
                )
                .join("")
        }
      </div>
    `
  );

  wrap.querySelector("#sheetAddAddrBtn")?.addEventListener("click", () => {
    close();
    openAddressFormSheet({
      bounds,
      onSaved: (saved) => {
        setSelectedAddressId(saved.id);
        onSelected?.(saved);
      },
    });
  });

  wrap.querySelectorAll("[data-addr-use]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const addr = list.find((x) => x.id === btn.getAttribute("data-addr-use"));
      if (addr) {
        setSelectedAddressId(addr.id);
        onSelected?.(addr);
        close();
      }
    });
  });

  wrap.querySelectorAll('input[name="pickAddr"]').forEach((rad) => {
    rad.addEventListener("change", () => {
      const addr = list.find((x) => x.id === rad.value);
      if (addr) {
        setSelectedAddressId(addr.id);
        onSelected?.(addr);
        close();
      }
    });
  });

  wrap.querySelectorAll("[data-addr-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const addr = list.find((x) => x.id === btn.getAttribute("data-addr-edit"));
      close();
      openAddressFormSheet({
        address: addr,
        bounds,
        onSaved: (saved) => {
          setSelectedAddressId(saved.id);
          onSelected?.(saved);
        },
      });
    });
  });

  wrap.querySelectorAll("[data-addr-def]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await apiFetch(`/api/addresses/${encodeURIComponent(btn.getAttribute("data-addr-def"))}/default`, {
          method: "POST",
        });
        setSelectedAddressId(res.address.id);
        onSelected?.(res.address);
        showToast("Default address updated", "success");
        close();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  wrap.querySelectorAll("[data-addr-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-addr-del");
      const target = list.find((x) => x.id === id);
      const others = list.filter((x) => x.id !== id);
      let repId = "";
      if (target?.is_default && others.length) {
        const choices = others.map((o, idx) => `${idx + 1}. ${o.label} — ${o.area}`).join("\n");
        const pick = window.prompt(
          `You are deleting your default address. Enter the number of the new default address:\n${choices}`,
          "1"
        );
        if (pick === null) return;
        const chosen = others[Math.max(0, Math.min(others.length - 1, Number(pick) - 1))];
        repId = chosen.id;
      } else if (!window.confirm("Delete this saved address?")) {
        return;
      }

      try {
        const qs = repId ? `?replacement_id=${encodeURIComponent(repId)}` : "";
        await apiFetch(`/api/addresses/${encodeURIComponent(id)}${qs}`, { method: "DELETE" });
        if (getSelectedAddressId() === id) {
          setSelectedAddressId(repId || "");
        }
        showToast("Address deleted", "info");
        close();
        openAddressPickerSheet({ onSelected });
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

export function openAddressFormSheet({ address = null, bounds = DEFAULT_BOUNDS, onSaved } = {}) {
  const user = getUser();
  let lat = address ? Number(address.lat) : BENGALURU_CENTER[0];
  let lng = address ? Number(address.lng) : BENGALURU_CENTER[1];
  let activeLabel = address?.label || "Home";

  const { wrap, close } = mountModalShell(
    address ? `Edit <span class="italic-accent">address</span>` : `Add <span class="italic-accent">delivery address</span>`,
    `
      <div style="display:flex;gap:0.5rem;margin-bottom:0.65rem;flex-wrap:wrap;">
        <input id="addrPlaceSearch" class="input" style="flex:1 1 180px;min-height:42px;" type="search" placeholder="Search area or street in Bengaluru…" />
        <button id="addrPlaceSearchBtn" class="btn btn-outline btn-sm" type="button">Find</button>
        <button id="addrGpsBtn" class="btn btn-outline btn-sm" type="button">Use my location</button>
      </div>

      <div id="addrFormMap" class="mini-map-box" style="height:210px;margin-bottom:0.55rem;"></div>
      <p id="addrZoneStatus" class="mono" style="font-size:0.78rem;margin:0 0 0.85rem;"></p>

      <form id="addrBookForm" novalidate style="display:grid;gap:0.75rem;">
        <div style="display:flex;gap:0.5rem;">
          ${["Home", "Work", "Other"]
            .map(
              (lbl) => `<button type="button" class="pill ${lbl === activeLabel ? "active" : ""}" data-addr-lbl="${lbl}">${lbl}</button>`
            )
            .join("")}
        </div>

        <div class="grid-2" style="gap:0.75rem;">
          <div>
            <label class="field-label" for="afName">Receiver Name *</label>
            <input id="afName" class="input" required minlength="2" maxlength="80" value="${escapeHtml(address?.receiver_name || user?.name || "")}" />
          </div>
          <div>
            <label class="field-label" for="afPhone">Mobile (10 digits) *</label>
            <input id="afPhone" class="input" type="tel" inputmode="tel" required maxlength="14" value="${escapeHtml(address?.receiver_phone || user?.phone || "")}" placeholder="9845012345" />
          </div>
        </div>

        <div class="grid-2" style="gap:0.75rem;">
          <div>
            <label class="field-label" for="afFlat">Flat / House No. *</label>
            <input id="afFlat" class="input" required maxlength="80" value="${escapeHtml(address?.flat_house_no || "")}" placeholder="Flat 302, Cedar Apt" />
          </div>
          <div>
            <label class="field-label" for="afStreet">Street / Building *</label>
            <input id="afStreet" class="input" required minlength="2" maxlength="120" value="${escapeHtml(address?.street_building || "")}" placeholder="12th Main Rd" />
          </div>
        </div>

        <div class="grid-3" style="gap:0.75rem;">
          <div>
            <label class="field-label" for="afArea">Area *</label>
            <input id="afArea" class="input" required minlength="2" maxlength="100" value="${escapeHtml(address?.area || "")}" placeholder="Indiranagar" />
          </div>
          <div>
            <label class="field-label" for="afCity">City *</label>
            <input id="afCity" class="input" required maxlength="60" value="${escapeHtml(address?.city || "Bengaluru")}" />
          </div>
          <div>
            <label class="field-label" for="afPin">Pincode (6 digits) *</label>
            <input id="afPin" class="input" inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6" required value="${escapeHtml(address?.pincode || "")}" placeholder="560038" />
          </div>
        </div>

        <div class="grid-2" style="gap:0.75rem;">
          <div>
            <label class="field-label" for="afLandmark">Landmark (optional)</label>
            <input id="afLandmark" class="input" maxlength="100" value="${escapeHtml(address?.landmark || "")}" placeholder="Near Metro Pillar 42" />
          </div>
          <div>
            <label class="field-label" for="afInst">Delivery Instructions (optional)</label>
            <input id="afInst" class="input" maxlength="200" value="${escapeHtml(address?.instructions || "")}" placeholder="Call at main gate" />
          </div>
        </div>

        <label style="display:flex;align-items:center;gap:0.55rem;min-height:40px;cursor:pointer;">
          <input id="afDefault" type="checkbox" ${address?.is_default ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--color-ember);" />
          <span style="font-size:0.9rem;">Set as default delivery address</span>
        </label>

        <p id="afErr" class="field-error hidden" role="alert"></p>
        <button id="afSaveBtn" class="btn btn-primary" style="width:100%;" type="submit">Save address</button>
      </form>
    `
  );

  const zoneStatusEl = wrap.querySelector("#addrZoneStatus");
  const saveBtn = wrap.querySelector("#afSaveBtn");
  const errEl = wrap.querySelector("#afErr");

  const refreshZoneUI = () => {
    const inside = isInsideZone(lat, lng, bounds);
    if (zoneStatusEl) {
      zoneStatusEl.textContent = inside
        ? `Pin inside Bengaluru delivery zone (${lat.toFixed(4)}, ${lng.toFixed(4)})`
        : "We don't deliver here yet — please move pin inside the outlined zone.";
      zoneStatusEl.style.color = inside ? "var(--success-text)" : "var(--error-text)";
    }
    if (saveBtn) saveBtn.disabled = !inside;
    return inside;
  };
  refreshZoneUI();

  let pinMarker = null;
  let map = null;
  let reverseDebounce = null;

  const reversePrefill = async (lt, ln) => {
    clearTimeout(reverseDebounce);
    reverseDebounce = setTimeout(async () => {
      const data = await nominatimLookup(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lt}&lon=${ln}`
      );
      if (!data?.address) return;
      const addrObj = data.address;
      const areaEl = wrap.querySelector("#afArea");
      const pinEl = wrap.querySelector("#afPin");
      const roadEl = wrap.querySelector("#afStreet");
      const detectedArea = addrObj.suburb || addrObj.neighbourhood || addrObj.city_district || "";
      if (areaEl && !areaEl.value.trim() && detectedArea) areaEl.value = detectedArea;
      if (roadEl && !roadEl.value.trim() && addrObj.road) roadEl.value = addrObj.road;
      if (pinEl && !pinEl.value.trim() && /^[1-9]\d{5}$/.test(addrObj.postcode || "")) {
        pinEl.value = addrObj.postcode;
      }
    }, 550);
  };

  if (window.L) {
    setTimeout(() => {
      const mapEl = wrap.querySelector("#addrFormMap");
      if (!mapEl) return;
      map = window.L.map(mapEl).setView([lat, lng], 13);
      window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      }).addTo(map);

      // Soft delivery zone outline styled from active design system accent token
      const zoneColor =
        getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "currentColor";
      window.L.rectangle(
        [
          [bounds.min_lat, bounds.min_lng],
          [bounds.max_lat, bounds.max_lng],
        ],
        { color: zoneColor, weight: 2, dashArray: "6 6", fillColor: zoneColor, fillOpacity: 0.06 }
      ).addTo(map);

      pinMarker = window.L.marker([lat, lng], { draggable: true }).addTo(map);
      const setPin = (newLat, newLng) => {
        lat = newLat;
        lng = newLng;
        pinMarker.setLatLng([lat, lng]);
        refreshZoneUI();
        reversePrefill(lat, lng);
      };
      pinMarker.on("dragend", () => {
        const pos = pinMarker.getLatLng();
        setPin(pos.lat, pos.lng);
      });
      map.on("click", (ev) => setPin(ev.latlng.lat, ev.latlng.lng));
    }, 60);
  }

  wrap.querySelectorAll("[data-addr-lbl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeLabel = btn.getAttribute("data-addr-lbl");
      wrap.querySelectorAll("[data-addr-lbl]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  // Search box (1 Nominatim request per Find tap)
  wrap.querySelector("#addrPlaceSearchBtn")?.addEventListener("click", async () => {
    const q = wrap.querySelector("#addrPlaceSearch")?.value.trim();
    if (!q) return;
    const hits = await nominatimLookup(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(`${q}, Bengaluru, India`)}`
    );
    if (!hits?.length) {
      showToast("Place not found. You can drag the map pin or type your address manually.", "info");
      return;
    }
    lat = Number(hits[0].lat);
    lng = Number(hits[0].lon);
    pinMarker?.setLatLng([lat, lng]);
    map?.setView([lat, lng], 15);
    refreshZoneUI();
    reversePrefill(lat, lng);
  });

  // Explicit Geolocation only when clicked
  wrap.querySelector("#addrGpsBtn")?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      showToast("Location is unavailable on this browser. Please move the pin on the map.", "error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
        pinMarker?.setLatLng([lat, lng]);
        map?.setView([lat, lng], 15);
        refreshZoneUI();
        reversePrefill(lat, lng);
      },
      () => {
        showToast("Location access was denied. Drag the map pin or type your address instead.", "info");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  wrap.querySelector("#addrBookForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    errEl.classList.add("hidden");
    if (!refreshZoneUI()) return;

    const payload = {
      label: activeLabel,
      receiver_name: wrap.querySelector("#afName").value.trim(),
      receiver_phone: wrap.querySelector("#afPhone").value.trim(),
      flat_house_no: wrap.querySelector("#afFlat").value.trim(),
      street_building: wrap.querySelector("#afStreet").value.trim(),
      area: wrap.querySelector("#afArea").value.trim(),
      landmark: wrap.querySelector("#afLandmark").value.trim(),
      city: wrap.querySelector("#afCity").value.trim(),
      pincode: wrap.querySelector("#afPin").value.trim(),
      instructions: wrap.querySelector("#afInst").value.trim(),
      lat,
      lng,
      is_default: wrap.querySelector("#afDefault").checked,
    };

    if (!/^[1-9]\d{5}$/.test(payload.pincode)) {
      errEl.textContent = "Enter a valid 6-digit Indian pincode.";
      errEl.classList.remove("hidden");
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    try {
      const res = address
        ? await apiFetch(`/api/addresses/${encodeURIComponent(address.id)}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await apiFetch("/api/addresses", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      showToast("Delivery address saved!", "success");
      close();
      onSaved?.(res.address);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
      saveBtn.disabled = false;
      saveBtn.textContent = "Save address";
    }
  });
}
