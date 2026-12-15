/**
 * Development-only TrailBite Design System & Style Guide (/style-guide).
 * Showcases Dark Jamun tokens (+ Dark High Contrast, Larger Text, Reduced Motion),
 * typographic wordmark, custom 1.75px line icons, duo-tone SVG illustrations,
 * photo grading + missing-photo placeholders, and shared UI components.
 */

import { ICONS, renderVegSymbol } from "/js/components/icons.js";
import { ILLUSTRATIONS } from "/js/components/illustrations.js";
import { renderMissingPhotoPlaceholder } from "/js/components/logo.js";
import { showToast } from "/js/components/ui.js";

const SWATCHES = [
  { name: "Page Base", varName: "--bg-page", textVar: "--text-main", note: "#0B0E14 Obsidian Night" },
  { name: "Card Surface", varName: "--bg-surface", textVar: "--text-main", note: "#111622 Slate Surface" },
  { name: "Raised Input", varName: "--bg-raised", textVar: "--text-main", note: "#182032 Elevated" },
  { name: "Contrast Band", varName: "--band-contrast-bg", textVar: "--band-contrast-text", note: "#05070B Deep Obsidian" },
  { name: "Primary Action", varName: "--color-primary", textVar: "--text-on-ember", note: "#115FD9 · 5.37:1 with #FFFFFF" },
  { name: "Accent Cobalt", varName: "--color-accent", textVar: "--text-on-saffron", note: "#60A5FA · 8.35:1 with #05070B" },
  { name: "Link / Highlight", varName: "--link-text", textVar: "--bg-surface", note: "#60A5FA · 7.35:1 on #111622" },
  { name: "Fresh Herb", varName: "--fresh-text", textVar: "--bg-surface", note: "#4ADE80 · 9.64:1 on #111622" },
  { name: "Muted Text", varName: "--text-muted", textVar: "--bg-surface", note: "#9CA8BD · 7.10:1 on #111622" },
  { name: "Error Text", varName: "--error-text", textVar: "--bg-surface", note: "#FCA5A5 · High-contrast coral" },
];

export function renderStyleGuidePage(root) {
  document.title = "TrailBite — Midnight Obsidian Style Guide (Dev Only)";

  const renderAll = () => {
    const isHighContrast = document.documentElement.getAttribute("data-contrast") === "high";
    const isLargeFont = document.documentElement.getAttribute("data-font-scale") === "large";

    root.innerHTML = `
      <div class="auth-shell" style="display:block;min-height:100dvh;background:var(--bg-page);padding-top:80px;">
        <div class="style-guide-wrap" style="position:relative;z-index:1;">
          <header class="style-guide-hero">
            <div>
              <p class="eyebrow" style="margin:0 0 6px;">Step 1 · Development Style Guide (Dark Only)</p>
              <h1 class="style-title" style="font-family:var(--font-serif);">
                Midnight <span class="italic-accent">Obsidian</span> System
              </h1>
              <p class="text-muted" style="margin:0;">
                Obsidian &amp; Cobalt studio tokens strictly in <code>frontend/css/theme.css</code> · Active contrast: <strong>${isHighContrast ? "High Contrast" : "Standard"}</strong>.
              </p>
            </div>
            <div style="display:flex;gap:var(--space-2);flex-wrap:wrap;align-items:center;">
              <button id="sgHighContrast" class="pill ${isHighContrast ? "active" : ""}" type="button">High Contrast</button>
              <button id="sgLargeFont" class="pill ${isLargeFont ? "active" : ""}" type="button">Larger Text</button>
            </div>
          </header>

          <!-- 1. PALETTE & CONTRAST TOKENS -->
          <section class="style-section-card">
            <h2>01. Palette <span class="italic-accent">Tokens</span> (Obsidian &amp; Cobalt)</h2>
            <div class="style-swatch-grid">
              ${SWATCHES.map(
                (s) => `
                <div class="style-swatch">
                  <div class="style-swatch-chip" style="background:var(${s.varName});color:var(${s.textVar});">
                    <span>${s.varName}</span>
                  </div>
                  <div class="style-swatch-meta">
                    <strong style="display:block;color:var(--text-main);">${s.name}</strong>
                    <span class="text-muted" style="font-size:0.78rem;">${s.note}</span>
                  </div>
                </div>`
              ).join("")}
            </div>
          </section>

          <!-- 2. WORDMARK TREATMENT -->
          <section class="style-section-card">
            <h2>02. Wordmark <span class="italic-accent">Treatment</span></h2>
            <div class="grid-3" style="margin-top:var(--space-3);">
              <div class="card" style="background:var(--bg-page);display:grid;gap:var(--space-2);">
                <span class="eyebrow">Obsidian Base (#0B0E14)</span>
                <span class="tb-wordmark" style="font-size:1.75rem;">Trail<em class="italic-accent" style="color:var(--color-accent);">Bite</em></span>
              </div>
              <div class="card" style="background:var(--band-contrast-bg);color:var(--band-contrast-text);display:grid;gap:var(--space-2);">
                <span class="eyebrow" style="color:var(--band-contrast-accent);">Deep Obsidian Band (#05070B)</span>
                <span class="tb-wordmark" style="font-size:1.75rem;">Trail<em class="italic-accent" style="color:var(--color-accent);">Bite</em></span>
              </div>
              <div class="card" style="background:var(--bg-raised);color:var(--text-main);display:grid;gap:var(--space-2);">
                <span class="eyebrow" style="color:var(--color-accent);">Raised Input (#182032)</span>
                <span class="tb-wordmark" style="font-size:1.75rem;">Trail<em class="italic-accent" style="color:var(--link-text);">Bite</em></span>
              </div>
            </div>
          </section>

          <!-- 3. TYPOGRAPHY & 8PX SPACING -->
          <section class="style-section-card">
            <h2>03. Typography &amp; 8px <span class="italic-accent">Spacing</span></h2>
            <div class="style-state-grid">
              <div style="background:var(--bg-raised);padding:var(--space-3);border-radius:var(--radius-sm);border:1px solid var(--border-hairline);">
                <p class="eyebrow" style="margin:0 0 var(--space-1);">Fraunces Display + True Italic</p>
                <h3 style="font-family:var(--font-serif);font-size:2.1rem;font-weight:600;margin:0 0 var(--space-1);color:var(--text-main);">
                  Bengaluru kitchens, cooked <span class="italic-accent">fresh.</span>
                </h3>
                <p class="text-muted" style="margin:0;font-size:1rem;">Plus Jakarta Sans 16px body · Tabular figures: <strong class="mono">₹1,248 · 18 mins · OTP 4829</strong></p>
              </div>
              <div style="background:var(--bg-raised);padding:var(--space-3);border-radius:var(--radius-sm);border:1px solid var(--border-hairline);">
                <p class="eyebrow" style="margin:0 0 var(--space-2);">8px Spacing Grid &amp; Dotted Trail</p>
                <p style="margin:0;font-size:0.86rem;" class="mono">4px · 8px · 16px · 24px · 32px · 40px · 48px · 64px</p>
                <hr class="tb-divider-trail" />
                <p class="text-muted" style="margin:0;font-size:0.84rem;">Signature dotted trail divider &amp; border radii (<code>10px</code>, <code>16px</code>, <code>24px</code>).</p>
              </div>
            </div>
          </section>

          <!-- 4. PHOTO GRADING & MISSING DISH PLACEHOLDER -->
          <section class="style-section-card">
            <h2>04. Photo Grading &amp; <span class="italic-accent">Placeholders</span></h2>
            <p class="text-muted" style="margin-top:0;">Food stays the brightest element (no darkening scrims). The 6 mismatched photos listed in <code>MISSING_PHOTOS.md</code> automatically display our clean placeholder.</p>
            <div class="grid-3">
              <div class="card" style="padding:var(--space-3);">
                <div style="height:150px;overflow:hidden;border-radius:var(--radius-sm);margin-bottom:8px;">
                  <img src="/assets/images/dish-dum-biryani.webp" alt="Hyderabadi Dum Biryani" class="tb-photo-graded" style="width:100%;height:100%;object-fit:cover;" />
                </div>
                <strong>${renderVegSymbol(false)}Dum Biryani (Graded WebP)</strong>
              </div>
              <div class="card" style="padding:var(--space-3);">
                <div style="height:150px;overflow:hidden;border-radius:var(--radius-sm);margin-bottom:8px;">
                  <img src="/assets/images/dish-masala-dosa.webp" alt="Crispy Masala Dosa" class="tb-photo-graded" style="width:100%;height:100%;object-fit:cover;" />
                </div>
                <strong>${renderVegSymbol(true)}Masala Dosa (Graded WebP)</strong>
              </div>
              <div class="card" style="padding:var(--space-3);">
                <div style="height:150px;margin-bottom:8px;">
                  ${renderMissingPhotoPlaceholder("Dal Makhani photo pending")}
                </div>
                <strong>${renderVegSymbol(true)}Dal Makhani (Missing Placeholder)</strong>
              </div>
            </div>
          </section>

          <!-- 5. CUSTOM 1.75PX ICONS & ILLUSTRATIONS -->
          <section class="style-section-card">
            <h2>05. 1.75px Icons &amp; Duo-Tone <span class="italic-accent">Illustrations</span></h2>
            <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:var(--space-4);">
              ${Object.entries(ICONS)
                .map(
                  ([name, svg]) => `
                <div style="display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:var(--radius-sm);background:var(--bg-raised);border:1px solid var(--border-hairline);font-size:0.8rem;">
                  ${svg}<span>${name}</span>
                </div>`
                )
                .join("")}
            </div>
            <div class="grid-4">
              ${Object.entries(ILLUSTRATIONS)
                .map(
                  ([name, svg]) => `
                <div class="card" style="text-align:center;padding:var(--space-3);">
                  ${svg}
                  <div class="mono text-muted" style="font-size:0.75rem;margin-top:6px;">${name}</div>
                </div>`
                )
                .join("")}
            </div>
          </section>

          <!-- 6. SHARED COMPONENTS (BUTTONS, INPUTS, CHIPS, STEPPER, STARS, SKELETON, TABS, BOTTOM NAV) -->
          <section class="style-section-card">
            <h2>06. Shared <span class="italic-accent">Components</span></h2>
            <div style="display:flex;gap:var(--space-3);flex-wrap:wrap;align-items:center;margin-bottom:var(--space-3);">
              <button class="btn btn-primary" type="button">Primary Jamun</button>
              <button class="btn btn-primary" type="button" style="box-shadow:var(--focus-glow);">Focus Ring</button>
              <button class="btn btn-primary" type="button" disabled><span class="btn-spinner" aria-hidden="true"></span><span>Loading…</span></button>
              <button class="btn btn-outline" type="button">Outline</button>
              <button class="btn btn-danger" type="button">Cancel Order</button>
              <button id="sgToastBtn" class="btn btn-outline btn-sm" type="button">Trigger Toast</button>
              <button id="sgSheetBtn" class="btn btn-outline btn-sm" type="button">Open Bottom Sheet</button>
            </div>

            <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:var(--space-4);">
              <button type="button" class="pill active">Veg Only</button>
              <button type="button" class="pill">Under ₹300</button>
              <span class="style-badge style-badge-saffron">Jaggery Badge</span>
              <span class="style-badge style-badge-success">Verified</span>
              <span class="style-badge style-badge-error">Sold Out</span>
              <span class="qty-stepper" style="padding:6px 12px;">
                <button type="button" aria-label="Decrease">−</button>
                <span class="mono">2</span>
                <button type="button" aria-label="Increase">+</button>
              </span>
              <span class="tb-rating-stars" aria-label="4 out of 5 stars">
                ${ICONS.star}${ICONS.star}${ICONS.star}${ICONS.star}
              </span>
            </div>

            <div class="style-state-grid" style="margin-bottom:var(--space-4);">
              <div class="auth-float-field is-filled">
                <input id="sgEmail" class="input" type="email" value="ananya@bengaluru.in" placeholder=" " />
                <label class="auth-float-label" for="sgEmail">Email Address</label>
              </div>
              <div>
                <div class="auth-float-field is-filled">
                  <input id="sgErr" class="input invalid" type="text" value="560" placeholder=" " />
                  <label class="auth-float-label" for="sgErr">Pincode</label>
                </div>
                <p class="field-error">Enter a 6-digit Bengaluru pincode</p>
              </div>
            </div>

            <div class="grid-2" style="margin-bottom:var(--space-4);">
              <div class="card skeleton skeleton-card" style="min-height:110px;"></div>
              <div class="tb-tabs" style="align-self:center;justify-self:start;">
                <button type="button" class="tb-tab-btn active">Active</button>
                <button type="button" class="tb-tab-btn">Past</button>
                <button type="button" class="tb-tab-btn">Cancelled</button>
              </div>
            </div>

            <div style="max-width:360px;">
              <p class="eyebrow" style="margin-bottom:6px;">360px Mobile Bottom Navigation</p>
              <nav class="tb-bottom-nav" aria-label="Mobile bottom preview">
                <a href="/design-preview" data-link class="tb-bottom-nav-item active">${ICONS.plate}<span>Home</span></a>
                <a href="/restaurants" data-link class="tb-bottom-nav-item">${ICONS.search}<span>Search</span></a>
                <a href="/orders" data-link class="tb-bottom-nav-item">${ICONS.receipt}<span>Orders</span></a>
                <a href="/checkout" data-link class="tb-bottom-nav-item">${ICONS.bag}<span>Basket</span></a>
                <a href="/profile" data-link class="tb-bottom-nav-item">${ICONS.user}<span>Profile</span></a>
              </nav>
            </div>
          </section>
        </div>
      </div>

      <!-- Bottom Sheet Modal Demo -->
      <div id="sgSheetDemo" class="tb-sheet-overlay hidden" role="dialog" aria-modal="true" aria-label="Bottom sheet preview">
        <div class="tb-sheet-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--space-3);">
            <h3 style="margin:0;font-family:var(--font-serif);">Spring Bottom Sheet</h3>
            <button id="sgSheetClose" class="icon-btn" type="button" aria-label="Close sheet">✕</button>
          </div>
          <p class="text-muted" style="margin:0 0 var(--space-3);">Dark Jamun tokens respond smoothly to High Contrast and Larger Text settings.</p>
          <button id="sgSheetDone" class="btn btn-primary" type="button" style="width:100%;">Got it</button>
        </div>
      </div>
    `;

    document.getElementById("sgHighContrast")?.addEventListener("click", () => {
      const next = isHighContrast ? "normal" : "high";
      if (next === "high") {
        document.documentElement.setAttribute("data-contrast", "high");
        localStorage.setItem("trailbite_contrast", "high");
      } else {
        document.documentElement.removeAttribute("data-contrast");
        localStorage.removeItem("trailbite_contrast");
      }
      renderAll();
    });
    document.getElementById("sgLargeFont")?.addEventListener("click", () => {
      const next = isLargeFont ? "normal" : "large";
      if (next === "large") {
        document.documentElement.setAttribute("data-font-scale", "large");
        localStorage.setItem("trailbite_font_scale", "large");
      } else {
        document.documentElement.removeAttribute("data-font-scale");
        localStorage.removeItem("trailbite_font_scale");
      }
      renderAll();
    });

    document.getElementById("sgToastBtn")?.addEventListener("click", () => {
      showToast("Warming the pans… your order is queued.", "success");
    });
    const sheet = document.getElementById("sgSheetDemo");
    document.getElementById("sgSheetBtn")?.addEventListener("click", () => sheet?.classList.remove("hidden"));
    document.getElementById("sgSheetClose")?.addEventListener("click", () => sheet?.classList.add("hidden"));
    document.getElementById("sgSheetDone")?.addEventListener("click", () => sheet?.classList.add("hidden"));
  };

  renderAll();
}
