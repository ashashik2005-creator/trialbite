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
  flyToCart,
  initDragCarousel,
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
  root.innerHTML = `
    <!-- ATMOSPHERIC GRAINY HERO BAND -->
    <section class="tb-hero-band">
      <div class="container">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:var(--space-3);">
          <button id="homeDeliverToBtn" type="button" class="btn btn-outline btn-sm" style="color:var(--color-hero-cream);border-color:rgba(246,235,217,0.28);max-width:100%;">
            📍 <span id="homeDeliverToText">Choose Bengaluru delivery address…</span> ▾
          </button>
          <a href="/profile" data-link class="mono" style="font-size:0.78rem;color:var(--color-saffron);text-decoration:underline;">Manage saved addresses</a>
        </div>
        <div class="hero-grid">
          <div>
            <p class="eyebrow" style="color:var(--color-saffron);">BENGALURU · FRESH LOCAL KITCHENS</p>
            <div class="tb-hero-wordmark" aria-hidden="true">Trail<span>Bite</span></div>
            <h1 class="tb-mixed-headline">
              FRESHLY COOKED MEALS,<br />
              <span class="italic-serif">delivered live.</span>
            </h1>
            <p class="hero-sub">
              From Indiranagar grills to Koramangala curry houses — explore nearby kitchens,
              order in ₹ INR, and follow your rider on the map.
            </p>
            <div class="hero-ctas">
              <a href="/restaurants" data-link class="btn btn-primary">Order now →</a>
              <a href="/orders" data-link class="btn btn-outline" style="color:var(--color-hero-cream);border-color:rgba(246,235,217,0.28);">Track an order</a>
            </div>
          </div>

          <div id="hero3dStage" class="hero-3d-stage" aria-label="Layered burger illustration">
            <svg class="burger-svg-fallback" viewBox="0 0 220 210" fill="none" aria-hidden="true">
              <g class="burger-layer" data-shift="-18">
                <path d="M35 80 C35 35, 185 35, 185 80 Z" fill="#D99B52" />
                <circle cx="80" cy="56" r="3" fill="#FAF6F0" />
                <circle cx="112" cy="48" r="3" fill="#FAF6F0" />
                <circle cx="142" cy="58" r="3" fill="#FAF6F0" />
              </g>
              <g class="burger-layer" data-shift="-8">
                <path d="M30 92 Q60 82 90 92 T150 92 T192 92 L188 103 L32 103 Z" fill="#5DA271" />
              </g>
              <g class="burger-layer" data-shift="0">
                <rect x="38" y="103" width="144" height="14" rx="5" fill="#C93B2B" />
              </g>
              <g class="burger-layer" data-shift="8">
                <polygon points="36,117 184,117 166,131 110,121 54,131" fill="#F4A236" />
              </g>
              <g class="burger-layer" data-shift="14">
                <rect x="34" y="124" width="152" height="24" rx="10" fill="#4B2B1F" />
              </g>
              <g class="burger-layer" data-shift="22">
                <path d="M38 152 H182 V168 C182 178 172 184 160 184 H60 C48 184 38 178 38 168 Z" fill="#D99B52" />
              </g>
            </svg>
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
          <a href="/restaurants" data-link class="btn btn-outline btn-sm">All 30 kitchens →</a>
        </div>
        <div id="cuisinesRailSlot" class="horiz-rail" style="margin-bottom:var(--space-5);"></div>

        <div class="section-header" style="margin-bottom:var(--space-2);">
          <div>
            <p class="eyebrow">CURATED COLLECTIONS · 12 LISTS</p>
            <h2 class="section-title" style="font-size:1.95rem;">Handpicked <span class="italic-accent">for tonight</span></h2>
          </div>
        </div>
        <div id="collectionsRailSlot" class="horiz-rail" style="margin-bottom:var(--space-5);"></div>

        <div class="section-header" style="margin-bottom:var(--space-2);">
          <div>
            <p class="eyebrow">DEALS &amp; COUPONS</p>
            <h2 class="section-title" style="font-size:1.95rem;">Offers <span class="italic-accent">for you</span></h2>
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

    <!-- TRENDING DISHES (Drag Carousel) -->
    <section class="editorial-section">
      <div class="container">
        <div class="section-header">
          <div>
            <p class="eyebrow">(02) TRENDING DISHES · DRAG TO SPIN</p>
            <h2 class="tb-mixed-headline" style="margin-bottom:0;">
              SIGNATURE <span class="italic-serif">dishes.</span>
            </h2>
          </div>
          <div style="display:flex;gap:0.5rem;">
            <button id="carouselPrev" class="btn btn-outline btn-sm" type="button" aria-label="Previous dishes">←</button>
            <button id="carouselNext" class="btn btn-outline btn-sm" type="button" aria-label="Next dishes">→</button>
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
        <p class="eyebrow">(03) WHY WE EXIST</p>
        <h2 class="tb-mixed-headline">
          GOOD KITCHENS DESERVE <span class="italic-serif">great delivery.</span>
        </h2>
        <p class="tb-story-quote">
          TrailBite connects hungry Bengaluru neighbourhoods with independent cooks — every plate comes from
          <span class="tb-story-mark">local kitchens<sup>01</sup></span>, made
          <span class="tb-story-mark">cooked to order<sup>02</sup></span>, and
          <span class="tb-story-mark">tracked live<sup>03</sup></span> to your doorstep.
        </p>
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

      <!-- HOW IT WORKS (Editorial Steps) -->
      <section class="editorial-section">
        <div class="container">
          <div class="section-header">
            <div>
              <p class="eyebrow">(05) OUR RECIPE</p>
              <h2 class="tb-mixed-headline" style="margin-bottom:0;">
                SIMPLE FROM KITCHEN <span class="italic-serif">to doorstep.</span>
              </h2>
            </div>
          </div>
          <div class="grid-3">
            <article class="tb-step-card">
              <div>
                <p class="eyebrow">01 / 03 · STEP 01</p>
                <h3 class="tb-step-heading">PICK YOUR MEAL</h3>
                <p class="text-muted" style="margin:0;">Browse nearby Bengaluru kitchens with clear ₹ prices and add cooking or allergy notes.</p>
              </div>
              <div class="tb-step-tags">BROWSE ▪ CUSTOMIZE ▪ CHECKOUT</div>
            </article>
            <article class="tb-step-card">
              <div>
                <p class="eyebrow">02 / 03 · STEP 02</p>
                <h3 class="tb-step-heading">COOKED FRESH</h3>
                <p class="text-muted" style="margin:0;">Watch live kitchen updates from Accepted to Preparing. Cancel anytime before cooking starts.</p>
              </div>
              <div class="tb-step-tags">ACCEPTED ▪ PREPARING ▪ PACKED</div>
            </article>
            <article class="tb-step-card">
              <div>
                <p class="eyebrow">03 / 03 · STEP 03</p>
                <h3 class="tb-step-heading">TRACK LIVE</h3>
                <p class="text-muted" style="margin:0;">Follow your rider across Bengaluru streets on OpenStreetMap with a live arrival countdown.</p>
              </div>
              <div class="tb-step-tags">PICKED UP ▪ ON MAP ▪ DELIVERED</div>
            </article>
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

      // 5. Trending Dishes Carousel
      const trending = highlights.trending_dishes || [];
      if (!trending.length) {
        dishesSlot.innerHTML = `
          <div class="card state-box">
            <p class="eyebrow">${isLiveMode() ? "Coming soon" : "No dishes available"}</p>
            <p class="text-muted" style="margin:0;">${
              isLiveMode()
                ? "Verified Bengaluru partner dishes are onboarding — check back shortly."
                : "No dishes are active yet."
            }</p>
          </div>`;
      } else {
        dishesSlot.innerHTML = `
          <div id="dishCarouselShell" class="carousel-shell">
            <div id="dishCarouselTrack" class="carousel-track">
              ${trending
                .map(
                  (d, idx) => `
                <article class="card carousel-card tilt-card">
                  <div>
                    <div class="img-blur-wrap" style="height:150px;margin-bottom:var(--space-2);">
                      <img src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.name)}" loading="lazy" data-blur-img />
                      <span class="offer-ribbon">${escapeHtml(formatRatingText(d.rating))}</span>
                    </div>
                    <p class="eyebrow" style="margin-bottom:0.2rem;">${escapeHtml(d.restaurant_name)}</p>
                    <h3 style="margin:0 0 0.35rem;font-size:1.05rem;">
                      <span class="${d.is_veg ? "veg-dot" : "nonveg-dot"}" title="${d.is_veg ? "Vegetarian" : "Non-Vegetarian"}"></span>
                      ${escapeHtml(d.name)}
                    </h3>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:0.75rem;">
                    <span class="mono" style="font-weight:700;">${formatINR(d.price)}</span>
                    <div style="display:flex;gap:0.4rem;">
                      <a href="/restaurant/${escapeHtml(d.restaurant_slug)}" data-link class="btn btn-outline btn-sm">Menu</a>
                      <button class="btn btn-primary btn-sm" type="button" data-carousel-add="${idx}">+ Add</button>
                    </div>
                  </div>
                </article>`
                )
                .join("")}
            </div>
          </div>`;

        hydrateLazyImages(dishesSlot);
        dishesSlot.querySelectorAll("[data-carousel-add]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const d = trending[Number(btn.getAttribute("data-carousel-add"))];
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

        initDragCarousel(
          document.getElementById("dishCarouselShell"),
          document.getElementById("dishCarouselTrack"),
          document.getElementById("carouselPrev"),
          document.getElementById("carouselNext")
        );
      }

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
}
