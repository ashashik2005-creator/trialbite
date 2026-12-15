/**
 * Home Page: Consumer-focused editorial layout.
 * - One clear headline & primary "Order now" CTA
 * - Popular Dishes & Featured Kitchens near the top with loading skeletons
 * - Friendly empty & error states with retry
 * - Zero developer jargon on customer-facing copy
 */

import { addToCart, apiFetch, escapeHtml, formatINR, formatRatingText, getSelectedAddressId, isLiveMode, setSelectedAddressId } from "/js/api.js";
import {
  animateCounters,
  attachInteractiveMotion,
  enableRailScroll,
  flyToCart,
  initCurvedDishWheel,
  initDotMatrixShowcase,
  initHeroSpiceParticles,
  initScrollProgressBar,
  initWordReveal,
} from "/js/animations/effects.js";
import { initHero3DBurger } from "/js/animations/hero3d.js";
import { openAddressPickerSheet, resolveActiveAddress } from "/js/components/addressBook.js";
import {
  hydrateLazyImages,
  renderErrorBox,
  renderRestaurantCard,
  renderSkeletonCards,
  showToast,
} from "/js/components/ui.js";

const SIX_CATEGORIES = [
  "South Indian Tiffin",
  "Dum Biryani",
  "North Indian",
  "Italian Pizza & Pasta",
  "Burgers",
  "Desserts & Ice Cream",
];

export async function renderHomePage(root, navigate) {
  const cleanups = [];

  root.innerHTML = `
    <!-- ATMOSPHERIC GRAINY HERO BAND -->
    <section class="tb-hero-band">
      <canvas id="heroSpiceCanvas" class="tb-hero-particles" aria-hidden="true"></canvas>
      <div class="container">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:var(--space-3);">
          <button id="homeDeliverToBtn" type="button" class="btn btn-outline btn-sm" style="color:var(--color-hero-cream);border-color:rgba(246,235,217,0.28);max-width:100%;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            <span id="homeDeliverToText">Choose Bengaluru delivery address…</span> ▾
          </button>
          <a href="/profile" data-link class="mono" style="font-size:0.78rem;color:var(--color-saffron);text-decoration:underline;">Manage saved addresses</a>
        </div>
        <div class="hero-grid">
          <div>
            <p class="eyebrow tb-hero-stagger" style="color:var(--color-saffron);animation-delay:0ms;">BENGALURU · FRESH LOCAL KITCHENS</p>
            <div class="tb-hero-wordmark tb-hero-stagger" data-parallax-speed="-0.05" style="animation-delay:60ms;" aria-hidden="true">Trail<span>Bite</span></div>
            <h1 class="tb-mixed-headline tb-hero-stagger" style="animation-delay:120ms;">
              FRESHLY COOKED MEALS,<br />
              <span class="italic-serif">delivered live.</span>
            </h1>
            <p class="hero-sub tb-hero-stagger" style="animation-delay:180ms;">
              From Indiranagar grills to Koramangala curry houses — explore nearby kitchens,
              order in ₹ INR, and follow your rider on the map.
            </p>
            <div class="hero-ctas tb-hero-stagger" style="animation-delay:240ms;">
              <a href="/restaurants" data-link class="btn btn-primary">Order now →</a>
              <a href="/orders" data-link class="btn btn-outline" style="color:var(--color-hero-cream);border-color:rgba(246,235,217,0.28);">Track an order</a>
            </div>
          </div>

          <div id="hero3dStage" class="hero-3d-stage" aria-label="Fresh off the grill smashed cheeseburger">
            <div class="hero-iso-backdrop" aria-hidden="true"></div>
            <div class="hero-orbit-ring" aria-hidden="true"></div>
            <canvas class="hero-steam-canvas" aria-hidden="true"></canvas>
            <div class="hero-photo-frame">
              <img
                src="/assets/images/hero-burger.webp"
                alt="Double smashed cheeseburger with melted cheddar on toasted brioche"
                class="hero-burger-photo tb-food-photo"
                loading="eager"
                decoding="async"
                fetchpriority="high"
              />
              <div class="hero-rim-sheen" aria-hidden="true"></div>
              <div class="hero-photo-vignette" aria-hidden="true"></div>
            </div>
            <div class="hero-stage-caption">
              <span class="hero-stage-kicker">House Signature</span>
              <span class="hero-stage-title">Double Ember Smash</span>
            </div>
            <div class="hero-stage-pill" aria-hidden="true">18–24 mins · Hot &amp; Crisp</div>
            <div class="hero-stage-rating-badge" aria-hidden="true">4.8 ★ · Wood-Fired</div>
          </div>
        </div>

        <div class="tb-micro-ticker">
          <span>[ EVERY MEAL NEEDS THE RIGHT FLAVOUR ]</span>
          <span>BENGALURU · COOKED TO ORDER · LIVE MAP · ₹ INR</span>
        </div>
      </div>
    </section>

    <!-- CUISINES & COLLECTIONS DISCOVERY -->
    <section class="editorial-section">
      <div class="container">
        <div class="section-header" style="margin-bottom:var(--space-3);">
          <div>
            <p class="eyebrow">(01) EXPLORE CUISINES</p>
            <h2 class="tb-mixed-headline" style="margin-bottom:0;">
              WHAT ARE YOU <span class="italic-serif">craving?</span>
            </h2>
          </div>
          <div class="rail-nav-group">
            <button id="cuisinesPrev" class="rail-nav-btn" type="button" aria-label="Scroll cuisines left">←</button>
            <button id="cuisinesNext" class="rail-nav-btn" type="button" aria-label="Scroll cuisines right">→</button>
            <a href="/restaurants" data-link class="btn btn-outline btn-sm">All 30 kitchens →</a>
          </div>
        </div>
        <div id="cuisinesRailSlot" class="horiz-rail" style="margin-bottom:var(--space-5);"></div>

        <div class="section-header" style="margin-bottom:var(--space-2);">
          <div>
            <p class="eyebrow">CURATED COLLECTIONS · 12 LISTS</p>
            <h2 class="section-title" style="font-size:1.95rem;">Handpicked <span class="italic-accent">for tonight</span></h2>
          </div>
          <div class="rail-nav-group">
            <button id="collectionsPrev" class="rail-nav-btn" type="button" aria-label="Scroll collections left">←</button>
            <button id="collectionsNext" class="rail-nav-btn" type="button" aria-label="Scroll collections right">→</button>
          </div>
        </div>
        <div id="collectionsRailSlot" class="horiz-rail" style="margin-bottom:var(--space-5);"></div>

        <div class="section-header" style="margin-bottom:var(--space-2);">
          <div>
            <p class="eyebrow">DEALS &amp; COUPONS</p>
            <h2 class="section-title" style="font-size:1.95rem;">Offers <span class="italic-accent">for you</span></h2>
          </div>
          <div class="rail-nav-group">
            <button id="offersPrev" class="rail-nav-btn" type="button" aria-label="Scroll offers left">←</button>
            <button id="offersNext" class="rail-nav-btn" type="button" aria-label="Scroll offers right">→</button>
          </div>
        </div>
        <div id="offersRailSlot" class="horiz-rail"></div>
      </div>
    </section>

    <!-- ORDER AGAIN (shown only when user has past orders) -->
    <section id="orderAgainSection" class="editorial-section hidden">
      <div class="container">
        <div class="section-header">
          <div>
            <p class="eyebrow">YOUR REGULARS</p>
            <h2 class="tb-mixed-headline" style="margin-bottom:0;">
              ORDER <span class="italic-serif">again.</span>
            </h2>
          </div>
        </div>
        <div id="orderAgainSlot" class="horiz-rail"></div>
      </div>
    </section>

    <!-- TRENDING DISHES (Curved 3D Arc Wheel + Mood Cravings + Spin to Pick) -->
    <section class="editorial-section">
      <div class="container">
        <div class="section-header">
          <div>
            <p class="eyebrow">(02) TRENDING DISHES · DRAG TO SPIN</p>
            <h2 class="tb-mixed-headline" style="margin-bottom:0;">
              SIGNATURE <span class="italic-serif">dishes.</span>
            </h2>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
            <button id="openSpinWheelBtn" class="btn btn-outline btn-sm" type="button">Spin to pick</button>
            <button id="carouselPrev" class="btn btn-outline btn-sm" type="button" aria-label="Previous dish">←</button>
            <button id="carouselNext" class="btn btn-outline btn-sm" type="button" aria-label="Next dish">→</button>
          </div>
        </div>
        <div class="tb-mood-bar">
          <div id="homeMoodPills" class="tb-mood-pills" role="group" aria-label="Filter dishes by mood">
            <button type="button" class="pill active" data-mood="all">All Cravings</button>
            <button type="button" class="pill" data-mood="spicy">Spicy</button>
            <button type="button" class="pill" data-mood="comfort">Comfort</button>
            <button type="button" class="pill" data-mood="sweet">Sweet</button>
            <button type="button" class="pill" data-mood="healthy">Healthy</button>
            <button type="button" class="pill" data-mood="quick">Quick Bites</button>
          </div>
        </div>
        <div id="popularDishesSlot">
          ${renderSkeletonCards(3, "grid-3")}
        </div>
      </div>
    </section>

    <!-- TOP RATED, QUICK DELIVERY & ALL KITCHENS (Paginated + Endless Load) -->
    <section class="editorial-section">
      <div class="container">
        <div class="section-header">
          <div>
            <p class="eyebrow">(03) DISCOVER BENGALURU</p>
            <h2 class="tb-mixed-headline" style="margin-bottom:0;">
              KITCHENS NEAR <span class="italic-serif">you.</span>
            </h2>
          </div>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <button class="pill active" type="button" data-home-tab="all">All Kitchens</button>
            <button class="pill" type="button" data-home-tab="top">Top Rated</button>
            <button class="pill" type="button" data-home-tab="quick">Quick Delivery</button>
            <button class="pill" type="button" data-home-tab="offers">Offers</button>
          </div>
        </div>
        <p id="homeRestCount" class="mono text-muted" style="font-size:0.82rem;margin:-0.6rem 0 1rem;"></p>
        <div id="featuredKitchensSlot">
          ${renderSkeletonCards(4, "grid-2")}
        </div>
        <div id="homeLoadMoreWrap" style="text-align:center;margin-top:var(--space-5);" class="hidden">
          <button id="homeLoadMoreBtn" class="btn btn-outline" type="button">Load more kitchens</button>
        </div>
        <div id="homeScrollSentinel" aria-hidden="true" style="height:2px;"></div>
      </div>
    </section>

    <!-- CONTRAST EDITORIAL STORY BAND -->
    <section class="tb-story-band">
      <div class="container">
        <p class="eyebrow"><span id="storyMarkerDot" class="tb-story-marker-dot" aria-hidden="true"></span>(03) WHY WE EXIST</p>
        <h2 class="tb-mixed-headline">
          GOOD KITCHENS DESERVE <span class="italic-serif">great delivery.</span>
        </h2>
        <p id="homeStoryQuote" class="tb-story-quote">
          TrailBite connects hungry Bengaluru neighbourhoods with independent cooks — every plate comes from
          <span class="tb-story-mark">local kitchens<sup>01</sup></span>, made
          <span class="tb-story-mark">cooked to order<sup>02</sup></span>, and
          <span class="tb-story-mark">tracked live<sup>03</sup></span> to your doorstep.
        </p>
        <svg class="tb-story-trail-svg" viewBox="0 0 540 58" fill="none" aria-hidden="true">
          <path class="tb-story-trail-base" d="M 16 40 C 110 8, 175 50, 270 28 C 365 6, 430 46, 524 18" />
          <path class="tb-story-trail-draw" data-scroll-draw-path d="M 16 40 C 110 8, 175 50, 270 28 C 365 6, 430 46, 524 18" />
          <circle cx="16" cy="40" r="5" fill="var(--band-contrast-accent)" />
          <circle cx="270" cy="28" r="5" fill="var(--band-contrast-accent)" />
          <circle cx="524" cy="18" r="6" fill="var(--color-primary)" stroke="var(--color-cream)" stroke-width="2" />
        </svg>
      </div>
    </section>

    <!-- TEXTURED EDITORIAL ZONE: CATEGORIES, MARQUEE, STEPS & COUNTERS -->
    <div class="tb-zone-dark">
      <!-- SIX CATEGORIES -->
      <section class="editorial-section">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="eyebrow">(04) SIX CRAVINGS</p>
              <h2 class="tb-mixed-headline" style="margin-bottom:0;">
                WHAT WE <span class="italic-serif">serve.</span>
              </h2>
            </div>
            <p class="text-muted" style="margin:0;">Six flavours, mixed to taste. Tap one to browse.</p>
          </div>
          <div class="tb-category-stack">
            ${SIX_CATEGORIES.map(
              (cat, idx) => `
              <a href="/restaurants?category=${encodeURIComponent(cat)}" data-link class="tb-cat-strip tilt-card">
                <div style="display:flex;align-items:baseline;gap:var(--space-3);">
                  <span class="mono text-muted" style="font-size:0.84rem;">0${idx + 1}</span>
                  <h3 class="tb-cat-title">${escapeHtml(cat)}</h3>
                </div>
                <span class="mono" style="color:var(--saffron-text);font-size:1.1rem;" aria-hidden="true">↗</span>
              </a>`
            ).join("")}
          </div>
        </div>
      </section>

      <!-- DUAL-ROW MIXED-TYPOGRAPHY MARQUEE -->
      <div class="tb-marquee-wrap" aria-hidden="true">
        <div class="tb-marquee-track">
          ${["WOOD-FIRED BURGERS", "spice & curry", "NEAPOLITAN CRUST", "ramen & broths", "ARTISAN BOWLS", "sweet cravings", "WOOD-FIRED BURGERS", "spice & curry", "NEAPOLITAN CRUST", "ramen & broths"]
            .map((label, i) =>
              i % 2 === 0
                ? `<span class="tb-marquee-item">${label}<span class="tb-marquee-dot"></span></span>`
                : `<span class="tb-marquee-item"><span class="serif-word">${label}</span><span class="tb-marquee-dot"></span></span>`
            )
            .join("")}
        </div>
        <div class="tb-marquee-track reverse">
          ${["MADE IN BENGALURU", "cooked fresh", "LIVE RIDER MAP", "transparent ₹ prices", "INDIRANAGAR TO KORAMANGALA", "cooked fresh", "MADE IN BENGALURU", "live rider map"]
            .map((label, i) =>
              i % 2 === 0
                ? `<span class="tb-marquee-item" style="font-size:1.05rem;">${label}<span class="tb-marquee-dot"></span></span>`
                : `<span class="tb-marquee-item" style="font-size:1.1rem;"><span class="serif-word">${label}</span><span class="tb-marquee-dot"></span></span>`
            )
            .join("")}
        </div>
      </div>

      <!-- HOW IT WORKS (Interactive Dot-Matrix Showcase) -->
      <section class="editorial-section">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="eyebrow">(05) OUR RECIPE</p>
              <h2 class="tb-mixed-headline" style="margin-bottom:0;">
                SIMPLE FROM KITCHEN <span class="italic-serif">to doorstep.</span>
              </h2>
            </div>
            <p id="recipeStepCounter" class="mono text-muted" style="margin:0;">01 / 03</p>
          </div>
          <div class="tb-recipe-shell">
            <div class="tb-dotmatrix-panel">
              <canvas id="recipeDotCanvas" class="tb-dotmatrix-canvas" width="184" height="184" aria-hidden="true"></canvas>
              <span id="recipeDotCaption" class="eyebrow" style="margin:0;color:var(--color-accent);">01 · Pick Your Craving</span>
            </div>
            <div style="display:grid;gap:var(--space-2);">
              <button class="tb-recipe-step-btn is-active" type="button" data-recipe-step="0" data-caption="01 · Pick Your Craving">
                <p class="eyebrow" style="margin-bottom:4px;">01 / 03 · UNDERSTAND CRAVING</p>
                <h3 class="tb-step-heading" style="margin-bottom:4px;">PICK YOUR MEAL</h3>
                <p class="text-muted" style="margin:0;font-size:0.9rem;">Filter 30+ Bengaluru kitchens by mood, cuisine, or veg preference with transparent ₹ prices.</p>
                <div class="tb-step-tags" style="margin-top:8px;">MOOD PICKER ▪ CUSTOMIZE ▪ CHECKOUT</div>
              </button>
              <button class="tb-recipe-step-btn" type="button" data-recipe-step="1" data-caption="02 · Cooked Fresh">
                <p class="eyebrow" style="margin-bottom:4px;">02 / 03 · PREPARE TO ORDER</p>
                <h3 class="tb-step-heading" style="margin-bottom:4px;">COOKED FRESH</h3>
                <p class="text-muted" style="margin:0;font-size:0.9rem;">Watch kitchen milestones from Accepted to Preparing. Free cancellation before cooking starts.</p>
                <div class="tb-step-tags" style="margin-top:8px;">ACCEPTED ▪ PREPARING ▪ SEALED</div>
              </button>
              <button class="tb-recipe-step-btn" type="button" data-recipe-step="2" data-caption="03 · Track Live on Map">
                <p class="eyebrow" style="margin-bottom:4px;">03 / 03 · FOLLOW EVERY TURN</p>
                <h3 class="tb-step-heading" style="margin-bottom:4px;">TRACK LIVE</h3>
                <p class="text-muted" style="margin:0;font-size:0.9rem;">Watch your scooter glide along Bengaluru streets on OpenStreetMap with live ETA &amp; OTP handover.</p>
                <div class="tb-step-tags" style="margin-top:8px;">PICKED UP ▪ ON MAP ▪ DELIVERED</div>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- LIVE KITCHEN SNAPSHOT COUNTERS -->
      <section class="editorial-section" id="statsSection" style="border-bottom:none;">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="eyebrow">(06) LIVE SNAPSHOT</p>
              <h2 class="tb-mixed-headline" style="margin-bottom:0;">
                SERVING BENGALURU <span class="italic-serif">today.</span>
              </h2>
            </div>
          </div>
          <div id="liveStatsSlot">
            ${renderSkeletonCards(4, "stats-grid")}
          </div>
        </div>
      </section>
    </div>
  `;

  initHero3DBurger(document.getElementById("hero3dStage"));
  cleanups.push(initHeroSpiceParticles(document.getElementById("heroSpiceCanvas")));
  cleanups.push(initScrollProgressBar());
  cleanups.push(initWordReveal(document.getElementById("homeStoryQuote"), document.getElementById("storyMarkerDot")));
  cleanups.push(enableRailScroll(document.getElementById("cuisinesRailSlot"), document.getElementById("cuisinesPrev"), document.getElementById("cuisinesNext"), 340));
  cleanups.push(enableRailScroll(document.getElementById("collectionsRailSlot"), document.getElementById("collectionsPrev"), document.getElementById("collectionsNext"), 300));
  cleanups.push(enableRailScroll(document.getElementById("offersRailSlot"), document.getElementById("offersPrev"), document.getElementById("offersNext"), 300));

  const dotMatrix = initDotMatrixShowcase(document.getElementById("recipeDotCanvas"));
  cleanups.push(() => dotMatrix.destroy());
  const recipeBtns = Array.from(root.querySelectorAll("[data-recipe-step]"));
  const recipeCounter = document.getElementById("recipeStepCounter");
  const recipeCaption = document.getElementById("recipeDotCaption");
  const activateRecipeStep = (idx) => {
    recipeBtns.forEach((b, i) => b.classList.toggle("is-active", i === idx));
    dotMatrix.setStep(idx);
    if (recipeCounter) recipeCounter.textContent = `0${idx + 1} / 03`;
    if (recipeCaption) recipeCaption.textContent = recipeBtns[idx]?.getAttribute("data-caption") || "";
  };
  recipeBtns.forEach((btn, idx) => {
    btn.addEventListener("click", () => activateRecipeStep(idx));
  });

  attachInteractiveMotion(root);

  const syncHomeDeliverAddress = async () => {
    const labelEl = document.getElementById("homeDeliverToText");
    if (!labelEl) return;
    try {
      const addrRes = await apiFetch("/api/addresses");
      const list = addrRes.addresses || [];
      const active = resolveActiveAddress(list);
      if (active) {
        if (!getSelectedAddressId()) setSelectedAddressId(active.id);
        labelEl.textContent = `Deliver to ${active.label}: ${active.area} (${active.pincode})`;
      } else {
        labelEl.textContent = "No address saved yet — tap to add one";
      }
    } catch {
      labelEl.textContent = "Choose Bengaluru delivery address";
    }
  };

  document.getElementById("homeDeliverToBtn")?.addEventListener("click", () => {
    openAddressPickerSheet({
      forceAddIfEmpty: true,
      onSelected: () => syncHomeDeliverAddress(),
    });
  });
  syncHomeDeliverAddress();

  root.querySelectorAll("[data-cat-old]");
  const loadHomeData = async () => {
    const dishesSlot = document.getElementById("popularDishesSlot");
    const kitchensSlot = document.getElementById("featuredKitchensSlot");
    const statsSlot = document.getElementById("liveStatsSlot");
    const cuisinesSlot = document.getElementById("cuisinesRailSlot");
    const collectionsSlot = document.getElementById("collectionsRailSlot");
    const offersSlot = document.getElementById("offersRailSlot");
    const orderAgainSec = document.getElementById("orderAgainSection");
    const orderAgainSlot = document.getElementById("orderAgainSlot");
    const countLabel = document.getElementById("homeRestCount");
    const loadMoreWrap = document.getElementById("homeLoadMoreWrap");
    const loadMoreBtn = document.getElementById("homeLoadMoreBtn");
    if (!dishesSlot || !kitchensSlot || !statsSlot) return;

    try {
      const [highlights, pagedRes, statsRes] = await Promise.all([
        apiFetch("/api/catalogue/highlights"),
        apiFetch("/api/restaurants?page=1&limit=9"),
        apiFetch("/api/stats"),
      ]);

      // 1. Cuisines Row (16 cuisines)
      if (cuisinesSlot) {
        cuisinesSlot.innerHTML = (highlights.cuisines || [])
          .map(
            (c) => `
          <a href="/restaurants?cuisine=${encodeURIComponent(c.name)}" data-link class="cuisine-chip">
            <div class="img-blur-wrap cuisine-chip-img">
              <img src="${escapeHtml(c.image_url)}" alt="${escapeHtml(c.name)}" loading="lazy" data-blur-img />
            </div>
            <span class="cuisine-chip-label">${escapeHtml(c.name)}</span>
          </a>`
          )
          .join("");
        hydrateLazyImages(cuisinesSlot);
      }

      // 2. Collections Carousel (12 collections)
      if (collectionsSlot) {
        collectionsSlot.innerHTML = (highlights.collections || [])
          .map((col) => {
            const fp = new URLSearchParams(col.filter_params || {});
            return `
            <a href="/restaurants?${fp.toString()}" data-link class="collection-card">
              <div class="img-blur-wrap" style="height:126px;border-radius:0;">
                <img src="${escapeHtml(col.image_url)}" alt="${escapeHtml(col.title)}" loading="lazy" data-blur-img />
                <span class="offer-ribbon">${escapeHtml(col.tag)}</span>
              </div>
              <div style="padding:var(--space-2) var(--space-3);">
                <strong style="display:block;font-size:0.98rem;">${escapeHtml(col.title)}</strong>
                <span class="text-muted" style="font-size:0.8rem;">${escapeHtml(col.subtitle)}</span>
              </div>
            </a>`;
          })
          .join("");
        hydrateLazyImages(collectionsSlot);
      }

      // 3. Offers & Coupons Carousel (8 offers)
      if (offersSlot) {
        offersSlot.innerHTML = (highlights.offers || [])
          .map(
            (o) => `
          <div class="offer-pill-card">
            <div>
              <span class="mono" style="color:var(--saffron-text);font-size:0.75rem;font-weight:700;">${escapeHtml(o.badge_text)}</span>
              <h3 style="margin:4px 0;font-size:1.05rem;">${escapeHtml(o.title)}</h3>
              <p class="text-muted" style="margin:0;font-size:0.82rem;">${escapeHtml(o.description)}</p>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
              <span class="mono" style="font-size:0.82rem;font-weight:700;">CODE: ${escapeHtml(o.code)}</span>
              <button type="button" class="btn btn-outline btn-sm" data-copy-code="${escapeHtml(o.code)}">Copy</button>
            </div>
          </div>`
          )
          .join("");
        offersSlot.querySelectorAll("[data-copy-code]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const code = btn.getAttribute("data-copy-code");
            try {
              await navigator.clipboard?.writeText(code);
            } catch {}
            showToast(`Copied promo code ${code}! Apply at checkout.`, "success");
          });
        });
      }

      // 4. Order Again (if user has recent orders)
      const orderAgainList = highlights.order_again || [];
      if (orderAgainSec && orderAgainSlot && orderAgainList.length) {
        orderAgainSec.classList.remove("hidden");
        orderAgainSlot.innerHTML = orderAgainList
          .map((r) => `<div style="flex:0 0 min(300px,80vw);scroll-snap-align:start;">${renderRestaurantCard(r)}</div>`)
          .join("");
        hydrateLazyImages(orderAgainSlot);
      }

      // 5. Trending Dishes Curved 3D Arc Wheel + Mood Cravings + Spin to Pick
      const allTrending = highlights.trending_dishes || [];
      let wheelCleanup = () => {};

      const matchesMood = (dish, mood) => {
        if (mood === "all") return true;
        const hay = `${dish.name || ""} ${dish.category || ""} ${dish.spice_level || ""} ${dish.description || ""}`.toLowerCase();
        if (mood === "spicy") return dish.spice_level === "Hot" || dish.spice_level === "Spicy" || /chilli|masala|pepper|vindaloo|andhra|biryani|spicy/.test(hay);
        if (mood === "comfort") return /biryani|butter|makhani|noodle|rice|thali|curry|pasta|parotta/.test(hay);
        if (mood === "sweet") return /cake|jamun|kheer|ice|gelato|shake|dessert|brownie|sweet|croissant/.test(hay);
        if (mood === "healthy") return /salad|bowl|soup|idli|grilled|juice/.test(hay);
        if (mood === "quick") return /roll|burger|momo|samosa|puri|fries|sandwich|coffee|dosa|vada/.test(hay);
        return true;
      };

      const renderDishWheel = (mood = "all") => {
        wheelCleanup();
        const filtered = allTrending.filter((d) => matchesMood(d, mood));
        const list = filtered.length ? filtered : allTrending;

        if (!list.length) {
          dishesSlot.innerHTML = `
            <div class="card state-box">
              <p class="eyebrow">${isLiveMode() ? "Coming soon" : "No dishes available"}</p>
              <p class="text-muted" style="margin:0;">${
                isLiveMode()
                  ? "Verified Bengaluru partner dishes are onboarding — check back shortly."
                  : "No dishes are active yet."
              }</p>
            </div>`;
          return;
        }

        dishesSlot.innerHTML = `
          <div id="dishWheelStage" class="tb-wheel-stage">
            <div class="tb-wheel-track">
              ${list
                .map(
                  (d, idx) => `
                <article class="tb-wheel-card" data-wheel-idx="${idx}">
                  <div>
                    <div class="img-blur-wrap" style="height:132px;margin-bottom:var(--space-2);">
                      <img src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.name)}" loading="lazy" data-blur-img />
                      <span class="offer-ribbon">${escapeHtml(formatRatingText(d.rating))}</span>
                    </div>
                    <p class="eyebrow" style="margin-bottom:0.2rem;font-size:0.68rem;">${escapeHtml(d.restaurant_name)}</p>
                    <h3 style="margin:0 0 0.25rem;font-size:0.98rem;line-height:1.25;">
                      <span class="${d.is_veg ? "veg-dot" : "nonveg-dot"}" title="${d.is_veg ? "Vegetarian" : "Non-Vegetarian"}"></span>
                      ${escapeHtml(d.name)}
                    </h3>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:0.55rem;gap:0.4rem;">
                    <span class="mono" style="font-weight:700;">${formatINR(d.price)}</span>
                    <div style="display:flex;gap:0.35rem;">
                      <a href="/restaurant/${escapeHtml(d.restaurant_slug)}" data-link class="btn btn-outline btn-sm">Menu</a>
                      <button class="btn btn-primary btn-sm" type="button" data-carousel-add="${idx}">+ Add</button>
                    </div>
                  </div>
                </article>`
                )
                .join("")}
            </div>
          </div>
          <div class="tb-wheel-now">
            <div>
              <span class="eyebrow" style="margin:0 0 2px;display:block;">NOW SERVING · DRAG OR CLICK CARDS</span>
              <strong id="wheelNowTitle" style="font-size:1.02rem;">${escapeHtml(list[0].name)}</strong>
              <span id="wheelNowMeta" class="text-muted mono" style="font-size:0.84rem;margin-left:8px;">${escapeHtml(list[0].restaurant_name)} · ${formatINR(list[0].price)}</span>
            </div>
            <a id="wheelNowMenuLink" href="/restaurant/${escapeHtml(list[0].restaurant_slug)}" data-link class="btn btn-outline btn-sm">Open kitchen →</a>
          </div>`;

        hydrateLazyImages(dishesSlot);
        dishesSlot.querySelectorAll("[data-carousel-add]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const d = list[Number(btn.getAttribute("data-carousel-add"))];
            if (!d) return;
            const pseudoRest = {
              id: d.restaurant_id,
              name: d.restaurant_name,
              slug: d.restaurant_slug,
            };
            if (addToCart(pseudoRest, d)) {
              flyToCart(btn);
              showToast(`Added ${d.name} to basket`, "success");
            }
          });
        });

        const wheelCards = Array.from(dishesSlot.querySelectorAll("[data-wheel-idx]"));
        wheelCleanup = initCurvedDishWheel({
          stageEl: document.getElementById("dishWheelStage"),
          cards: wheelCards,
          prevBtn: document.getElementById("carouselPrev"),
          nextBtn: document.getElementById("carouselNext"),
          onFocusChange: (idx) => {
            const d = list[idx];
            if (!d) return;
            const titleEl = document.getElementById("wheelNowTitle");
            const metaEl = document.getElementById("wheelNowMeta");
            const linkEl = document.getElementById("wheelNowMenuLink");
            if (titleEl) titleEl.textContent = d.name;
            if (metaEl) metaEl.textContent = `${d.restaurant_name} · ${formatINR(d.price)}`;
            if (linkEl) linkEl.setAttribute("href", `/restaurant/${encodeURIComponent(d.restaurant_slug)}`);
          },
        });
      };

      renderDishWheel("all");
      cleanups.push(() => wheelCleanup());

      document.getElementById("homeMoodPills")?.querySelectorAll("[data-mood]").forEach((pill) => {
        pill.addEventListener("click", () => {
          const mood = pill.getAttribute("data-mood") || "all";
          document.querySelectorAll("#homeMoodPills [data-mood]").forEach((b) => b.classList.toggle("active", b === pill));
          renderDishWheel(mood);
        });
      });

      // Spin-the-Wheel Modal for undecided diners
      document.getElementById("openSpinWheelBtn")?.addEventListener("click", () => {
        if (!allTrending.length) {
          showToast("Dishes are still loading.", "info");
          return;
        }
        document.getElementById("tbSpinSheet")?.remove();
        const sheet = document.createElement("div");
        sheet.id = "tbSpinSheet";
        sheet.className = "tb-sheet-overlay";
        let vegOnly = false;
        let under250 = false;
        let currentDeg = 0;
        let spinning = false;

        const pool = () => {
          const res = allTrending.filter((d) => (!vegOnly || d.is_veg) && (!under250 || Number(d.price) <= 250));
          return (res.length ? res : allTrending).slice(0, 8);
        };

        const paletteSlices = ["#115FD9", "#111622", "#60A5FA", "#182032", "#0E51BD", "#05070B", "#2563EB", "#1F8A5B"];
        const buildDiscGradient = (items) => {
          const step = 360 / items.length;
          return `conic-gradient(${items
            .map((_, idx) => `${paletteSlices[idx % paletteSlices.length]} ${(idx * step).toFixed(1)}deg ${((idx + 1) * step).toFixed(1)}deg`)
            .join(", ")})`;
        };

        sheet.innerHTML = `
          <div class="tb-sheet-backdrop" data-close-spin></div>
          <div class="tb-sheet-panel" role="dialog" aria-modal="true" aria-label="Spin to pick a Bengaluru dish">
            <div class="tb-sheet-head">
              <div>
                <p class="eyebrow" style="margin:0;">UNDECIDED?</p>
                <h3 style="margin:0;font-family:var(--font-serif);">Spin the <span class="italic-accent">Craving Wheel</span></h3>
              </div>
              <button type="button" class="icon-btn" data-close-spin aria-label="Close wheel">✕</button>
            </div>
            <div class="tb-sheet-body" style="text-align:center;">
              <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:8px;">
                <button type="button" class="pill" id="spinVegToggle">Veg Only</button>
                <button type="button" class="pill" id="spinBudgetToggle">Under ₹250</button>
              </div>
              <div class="tb-spinner-wrap">
                <div class="tb-spinner-pointer" aria-hidden="true"></div>
                <div id="spinDiscEl" class="tb-spinner-disc"></div>
              </div>
              <div id="spinResultBox" class="card" style="text-align:left;background:var(--bg-raised);margin-top:10px;">
                <p class="text-muted" style="margin:0;">Tap <strong>Spin now</strong> to pick a fresh dish from Bengaluru kitchens.</p>
              </div>
              <button id="spinGoBtn" type="button" class="btn btn-primary" style="width:100%;margin-top:12px;">Spin now</button>
            </div>
          </div>`;
        document.body.appendChild(sheet);

        const discEl = sheet.querySelector("#spinDiscEl");
        const resultBox = sheet.querySelector("#spinResultBox");
        const goBtn = sheet.querySelector("#spinGoBtn");

        const syncDisc = () => {
          if (discEl) discEl.style.background = buildDiscGradient(pool());
        };
        syncDisc();

        sheet.querySelector("#spinVegToggle")?.addEventListener("click", (e) => {
          vegOnly = !vegOnly;
          e.currentTarget.classList.toggle("active", vegOnly);
          syncDisc();
        });
        sheet.querySelector("#spinBudgetToggle")?.addEventListener("click", (e) => {
          under250 = !under250;
          e.currentTarget.classList.toggle("active", under250);
          syncDisc();
        });

        const closeSpin = () => sheet.remove();
        sheet.querySelectorAll("[data-close-spin]").forEach((el) => el.addEventListener("click", closeSpin));

        goBtn?.addEventListener("click", () => {
          if (spinning) return;
          const items = pool();
          if (!items.length) return;
          spinning = true;
          goBtn.disabled = true;
          goBtn.textContent = "Spinning…";

          const pickIdx = Math.floor(Math.random() * items.length);
          const sliceAngle = 360 / items.length;
          const targetCenter = pickIdx * sliceAngle + sliceAngle / 2;
          const delta = 1440 + ((360 - targetCenter - (currentDeg % 360) + 360) % 360);
          currentDeg += delta;
          if (discEl) discEl.style.transform = `rotate(${currentDeg}deg)`;

          setTimeout(() => {
            spinning = false;
            goBtn.disabled = false;
            goBtn.textContent = "Spin again";
            const picked = items[pickIdx];
            if (!resultBox || !picked) return;
            resultBox.innerHTML = `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div>
                  <span class="eyebrow" style="margin:0;">YOUR PICK · ${escapeHtml(picked.restaurant_name)}</span>
                  <h4 style="margin:2px 0;font-size:1.08rem;">${escapeHtml(picked.name)}</h4>
                  <span class="mono" style="font-weight:700;">${formatINR(picked.price)}</span>
                </div>
                <div style="display:flex;gap:8px;">
                  <a href="/restaurant/${escapeHtml(picked.restaurant_slug)}" data-link class="btn btn-outline btn-sm" data-close-spin>Menu</a>
                  <button type="button" class="btn btn-primary btn-sm" id="spinAddDishBtn">+ Add</button>
                </div>
              </div>`;
            resultBox.querySelectorAll("[data-close-spin]").forEach((el) => el.addEventListener("click", closeSpin));
            resultBox.querySelector("#spinAddDishBtn")?.addEventListener("click", (ev) => {
              const ok = addToCart({ id: picked.restaurant_id, name: picked.restaurant_name, slug: picked.restaurant_slug }, picked);
              if (ok) {
                flyToCart(ev.currentTarget);
                showToast(`Added ${picked.name} to basket`, "success");
              }
            });
          }, 3150);
        });
      });

      // 6. Paginated Kitchens Grid + Tabs (All / Top Rated / Quick / Offers) + Endless Scroll
      let currentPage = 1;
      let loadedRestaurants = pagedRes.restaurants || [];
      let hasMore = Boolean(pagedRes.has_more);
      let totalCount = pagedRes.total ?? loadedRestaurants.length;
      let activeTab = "all";
      let loadingMore = false;

      const renderKitchenGrid = (items, totalLabel) => {
        if (!items.length) {
          kitchensSlot.innerHTML = `
            <div class="card state-box">
              <p class="eyebrow">No kitchens yet</p>
              <p class="text-muted" style="margin:0;">Kitchens will appear here as soon as partners open for orders.</p>
            </div>`;
          if (countLabel) countLabel.textContent = "";
          loadMoreWrap?.classList.add("hidden");
          return;
        }
        kitchensSlot.innerHTML = `<div class="grid-3">${items.map(renderRestaurantCard).join("")}</div>`;
        hydrateLazyImages(kitchensSlot);
        attachInteractiveMotion(kitchensSlot);
        if (countLabel) countLabel.textContent = totalLabel;
        if (activeTab === "all" && hasMore) {
          loadMoreWrap?.classList.remove("hidden");
        } else {
          loadMoreWrap?.classList.add("hidden");
        }
      };

      const fetchNextPage = async () => {
        if (activeTab !== "all" || !hasMore || loadingMore) return;
        loadingMore = true;
        if (loadMoreBtn) {
          loadMoreBtn.disabled = true;
          loadMoreBtn.textContent = "Loading…";
        }
        try {
          currentPage += 1;
          const nextRes = await apiFetch(`/api/restaurants?page=${currentPage}&limit=9`);
          loadedRestaurants = [...loadedRestaurants, ...(nextRes.restaurants || [])];
          hasMore = Boolean(nextRes.has_more);
          totalCount = nextRes.total ?? loadedRestaurants.length;
          renderKitchenGrid(loadedRestaurants, `Showing ${loadedRestaurants.length} of ${totalCount} Bengaluru kitchens`);
        } finally {
          loadingMore = false;
          if (loadMoreBtn) {
            loadMoreBtn.disabled = false;
            loadMoreBtn.textContent = "Load more kitchens";
          }
        }
      };

      renderKitchenGrid(loadedRestaurants, `Showing ${loadedRestaurants.length} of ${totalCount} Bengaluru kitchens`);
      loadMoreBtn?.addEventListener("click", fetchNextPage);

      const sentinel = document.getElementById("homeScrollSentinel");
      if (sentinel && "IntersectionObserver" in window) {
        const io = new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting) && activeTab === "all" && hasMore) {
            fetchNextPage();
          }
        }, { rootMargin: "220px" });
        io.observe(sentinel);
      }

      root.querySelectorAll("[data-home-tab]").forEach((tabBtn) => {
        tabBtn.addEventListener("click", () => {
          activeTab = tabBtn.getAttribute("data-home-tab") || "all";
          root.querySelectorAll("[data-home-tab]").forEach((b) => b.classList.toggle("active", b === tabBtn));
          if (activeTab === "top") {
            const list = highlights.top_rated || [];
            renderKitchenGrid(list, `Top ${list.length} highest-rated kitchens`);
          } else if (activeTab === "quick") {
            const list = highlights.quick_delivery || [];
            renderKitchenGrid(list, `Fastest ${list.length} kitchens near you`);
          } else if (activeTab === "offers") {
            const list = highlights.offers_for_you || [];
            renderKitchenGrid(list, `${list.length} kitchens with active offers`);
          } else {
            renderKitchenGrid(loadedRestaurants, `Showing ${loadedRestaurants.length} of ${totalCount} Bengaluru kitchens`);
          }
        });
      });

      // Live Kitchen Snapshot Counters (strictly from MongoDB, honestly labelled)
      statsSlot.innerHTML = `
        <p class="eyebrow" style="margin-bottom:0.75rem;">${escapeHtml(statsRes.label || "Database Counts")}</p>
        <div class="stats-grid">
          <div class="card">
            <p class="stat-value-outline" data-count-target="${statsRes.open_kitchens}">${statsRes.open_kitchens}</p>
            <p class="text-muted" style="margin:0.55rem 0 0;">Open Kitchens</p>
          </div>
          <div class="card">
            <p class="stat-value" data-count-target="${statsRes.available_dishes}">${statsRes.available_dishes}</p>
            <p class="text-muted" style="margin:0.55rem 0 0;">Fresh Dishes Ready</p>
          </div>
          <div class="card">
            <p class="stat-value-outline" data-count-target="${statsRes.orders_delivered}">${statsRes.orders_delivered}</p>
            <p class="text-muted" style="margin:0.55rem 0 0;">Orders Delivered</p>
          </div>
          <div class="card">
            <p class="stat-value" data-count-target="${statsRes.online_riders}">${statsRes.online_riders}</p>
            <p class="text-muted" style="margin:0.55rem 0 0;">Active Riders</p>
          </div>
        </div>`;

      animateCounters(statsSlot);
      attachInteractiveMotion(root);
    } catch (err) {
      dishesSlot.innerHTML = renderErrorBox(err.message, "retryHomeBtn");
      kitchensSlot.innerHTML = "";
      statsSlot.innerHTML = "";
      document.getElementById("retryHomeBtn")?.addEventListener("click", () => {
        dishesSlot.innerHTML = renderSkeletonCards(3, "grid-3");
        kitchensSlot.innerHTML = renderSkeletonCards(4, "grid-2");
        statsSlot.innerHTML = renderSkeletonCards(4, "stats-grid");
        loadHomeData();
      });
    }
  };

  await loadHomeData();
  return () => {
    cleanups.forEach((fn) => {
      try {
        fn?.();
      } catch {}
    });
  };
}
