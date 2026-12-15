/**
 * Customer Ordering Pages:
 * - Login & Signup (Customer / Restaurant / Delivery only — never Admin)
 * - Restaurants Directory & Category Filtering
 * - Restaurant Menu with Allergy/Cooking Notes & Fly-to-Cart
 * - Checkout with Bengaluru Leaflet Pin Picker & Non-blocking Celebration
 * - My Orders History
 */

import {
  addToCart,
  apiFetch,
  clearCart,
  escapeHtml,
  formatINR,
  formatRatingText,
  getCart,
  getCartTotals,
  getSelectedAddressId,
  getUser,
  isLiveMode,
  refreshCartPricesFromServer,
  restoreCartLine,
  setAuth,
  setSelectedAddressId,
  updateCartMeta,
  updateCartQty,
} from "/js/api.js";
import {
  attachInteractiveMotion,
  celebrateOrderPlaced,
  flyToCart,
} from "/js/animations/effects.js";
import {
  openAddressFormSheet,
  openAddressPickerSheet,
  resolveActiveAddress,
} from "/js/components/addressBook.js";
import {
  getStatusIconSVG,
  hydrateLazyImages,
  openCartDrawer,
  renderRestaurantCard,
  renderSkeletonCards,
  showToast,
} from "/js/components/ui.js";

export async function renderLoginPage(root, navigate) {
  root.innerHTML = `
    <div class="container page-wrap" style="max-width:540px;">
      <p class="eyebrow">ACCOUNT ACCESS</p>
      <h1 class="section-title" style="margin-bottom:1.25rem;">Welcome to <span class="italic-accent">TrailBite</span></h1>

      <div class="pill-row">
        <button id="tabLogin" class="pill active" type="button">Sign In</button>
        <button id="tabSignup" class="pill" type="button">Create Account</button>
      </div>

      <form id="loginForm" class="card" novalidate>
        <div style="margin-bottom:1rem;">
          <label class="field-label" for="loginEmail">Email</label>
          <input id="loginEmail" class="input" type="email" required placeholder="you@example.com" />
        </div>
        <div style="margin-bottom:0.75rem;">
          <label class="field-label" for="loginPassword">Password</label>
          <input id="loginPassword" class="input" type="password" required placeholder="••••••••" />
        </div>
        <div style="display:flex;justify-content:flex-end;margin-bottom:1rem;">
          <a href="/forgot-password" data-link class="text-muted" style="font-size:0.86rem;text-decoration:underline;">Forgot password?</a>
        </div>
        <p id="loginErrorBox" class="field-error hidden" style="margin-bottom:0.9rem;"></p>
        <div id="resendInlineWrap" class="hidden" style="margin-bottom:0.9rem;">
          <button id="resendVerifyBtn" class="btn btn-outline btn-sm" type="button">Resend verification email</button>
        </div>
        <button id="loginSubmitBtn" class="btn btn-primary" style="width:100%;" type="submit">Sign In</button>
      </form>

      <form id="signupForm" class="card hidden" novalidate>
        <div style="margin-bottom:0.9rem;">
          <label class="field-label" for="signupName">Full Name</label>
          <input id="signupName" class="input" type="text" required minlength="2" placeholder="Asha Rao" />
        </div>
        <div style="margin-bottom:0.9rem;">
          <label class="field-label" for="signupEmail">Email</label>
          <input id="signupEmail" class="input" type="email" required placeholder="asha@example.com" />
        </div>
        <div style="margin-bottom:0.9rem;">
          <label class="field-label" for="signupPhone">Phone (optional contact number)</label>
          <input id="signupPhone" class="input" type="tel" placeholder="+91 98450 12345" />
        </div>
        <div style="margin-bottom:0.9rem;">
          <label class="field-label" for="signupRole">Account Role</label>
          <select id="signupRole" class="select">
            <option value="customer">Customer (Browse &amp; Order)</option>
            <option value="restaurant">Restaurant Partner</option>
            <option value="delivery">Delivery Partner</option>
          </select>
        </div>
        <div style="margin-bottom:1rem;">
          <label class="field-label" for="signupPassword">Password (minimum 8 characters)</label>
          <input id="signupPassword" class="input" type="password" required minlength="8" />
        </div>
        <p id="signupErrorBox" class="field-error hidden" style="margin-bottom:0.9rem;"></p>
        <button id="signupSubmitBtn" class="btn btn-primary" style="width:100%;" type="submit">Create Account</button>
      </form>

      <div id="verifyPendingCard" class="card hidden" style="margin-top:1rem;">
        <p class="eyebrow">EMAIL VERIFICATION CODE</p>
        <h2 style="font-family:'Instrument Serif',serif;font-size:2rem;margin:0 0 0.5rem;">Enter 6-digit OTP</h2>
        <p id="verifyPendingMsg" class="text-muted" style="margin-top:0;font-size:0.92rem;">
          We emailed a 6-digit verification code. It expires in 5 minutes (up to 5 attempts).
        </p>
        <form id="verifyOtpForm" novalidate>
          <div style="margin-bottom:0.9rem;">
            <label class="field-label" for="verifyOtpCode">6-Digit Code</label>
            <input
              id="verifyOtpCode"
              class="input mono"
              type="text"
              inputmode="numeric"
              pattern="\\d{6}"
              maxlength="6"
              required
              placeholder="000000"
              style="letter-spacing:0.35em;text-align:center;font-size:1.25rem;"
            />
          </div>
          <p id="verifyOtpError" class="field-error hidden" style="margin-bottom:0.9rem;"></p>
          <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
            <button id="verifyOtpSubmitBtn" class="btn btn-primary btn-sm" type="submit">Verify Email</button>
            <button id="pendingResendBtn" class="btn btn-outline btn-sm" type="button">Resend Code</button>
            <button id="backToSignInBtn" class="btn btn-outline btn-sm" type="button">Back to Sign In</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const loginForm = document.getElementById("loginForm");
  const signupForm = document.getElementById("signupForm");
  const verifyPendingCard = document.getElementById("verifyPendingCard");
  const tabLogin = document.getElementById("tabLogin");
  const tabSignup = document.getElementById("tabSignup");
  const loginErr = document.getElementById("loginErrorBox");
  const signupErr = document.getElementById("signupErrorBox");
  const resendWrap = document.getElementById("resendInlineWrap");

  let pendingEmail = "";

  tabLogin?.addEventListener("click", () => {
    tabLogin.classList.add("active");
    tabSignup?.classList.remove("active");
    loginForm?.classList.remove("hidden");
    signupForm?.classList.add("hidden");
    verifyPendingCard?.classList.add("hidden");
  });
  tabSignup?.addEventListener("click", () => {
    tabSignup.classList.add("active");
    tabLogin?.classList.remove("active");
    signupForm?.classList.remove("hidden");
    loginForm?.classList.add("hidden");
    verifyPendingCard?.classList.add("hidden");
  });

  const redirectAfterAuth = (role) => {
    if (role === "restaurant") navigate("/dashboard/restaurant");
    else if (role === "delivery") navigate("/dashboard/delivery");
    else if (role === "admin") navigate("/dashboard/admin");
    else navigate("/");
  };

  let cooldownTimer = null;
  const startResendCooldown = (seconds = 60) => {
    const resendBtn = document.getElementById("pendingResendBtn");
    if (!resendBtn) return;
    if (cooldownTimer) clearInterval(cooldownTimer);
    let left = seconds;
    resendBtn.disabled = true;
    resendBtn.textContent = `Resend in ${left}s`;
    cooldownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        resendBtn.disabled = false;
        resendBtn.textContent = "Resend Code";
      } else {
        resendBtn.textContent = `Resend in ${left}s`;
      }
    }, 1000);
  };

  const showOtpCardForEmail = (targetEmail, messageText) => {
    pendingEmail = targetEmail;
    loginForm?.classList.add("hidden");
    signupForm?.classList.add("hidden");
    verifyPendingCard?.classList.remove("hidden");
    if (messageText) {
      document.getElementById("verifyPendingMsg").textContent = messageText;
    }
    document.getElementById("verifyOtpCode")?.focus();
  };

  loginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginErr?.classList.add("hidden");
    resendWrap?.classList.add("hidden");
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    if (!email || !password) {
      loginErr.textContent = "Please enter both email and password.";
      loginErr.classList.remove("hidden");
      return;
    }

    const btn = document.getElementById("loginSubmitBtn");
    btn.disabled = true;
    btn.textContent = "Signing in…";
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAuth(data.access_token, data.user);
      showToast(`Welcome back, ${data.user.name}!`, "success");
      redirectAfterAuth(data.user.role);
    } catch (err) {
      loginErr.textContent = err.message;
      loginErr.classList.remove("hidden");
      if (err.status === 403 && err.message.toLowerCase().includes("verify")) {
        pendingEmail = email;
        resendWrap?.classList.remove("hidden");
      }
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Sign In";
    }
  });

  const triggerResend = async (targetEmail) => {
    if (!targetEmail) return;
    const otpErr = document.getElementById("verifyOtpError");
    otpErr?.classList.add("hidden");
    try {
      const res = await apiFetch("/api/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      showOtpCardForEmail(targetEmail, res.message);
      startResendCooldown(60);
      showToast(res.message, "success");
    } catch (err) {
      if (otpErr) {
        otpErr.textContent = err.message;
        otpErr.classList.remove("hidden");
      }
      showToast(err.message, "error");
    }
  };

  document.getElementById("resendVerifyBtn")?.addEventListener("click", () => {
    showOtpCardForEmail(pendingEmail, `Sending a 6-digit verification code to ${pendingEmail}…`);
    triggerResend(pendingEmail);
  });
  document.getElementById("pendingResendBtn")?.addEventListener("click", () => triggerResend(pendingEmail));
  document.getElementById("backToSignInBtn")?.addEventListener("click", () => tabLogin?.click());

  document.getElementById("verifyOtpForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const otpErr = document.getElementById("verifyOtpError");
    const btn = document.getElementById("verifyOtpSubmitBtn");
    otpErr?.classList.add("hidden");
    const code = document.getElementById("verifyOtpCode").value.trim();

    if (!/^\d{6}$/.test(code)) {
      otpErr.textContent = "Please enter the exact 6-digit numeric code.";
      otpErr.classList.remove("hidden");
      return;
    }

    btn.disabled = true;
    btn.textContent = "Verifying…";
    try {
      const res = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ email: pendingEmail, code }),
      });
      showToast(res.message, "success");
      document.getElementById("loginEmail").value = pendingEmail;
      tabLogin?.click();
      document.getElementById("loginPassword")?.focus();
    } catch (err) {
      otpErr.textContent = err.message;
      otpErr.classList.remove("hidden");
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Verify Email";
    }
  });

  signupForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    signupErr?.classList.add("hidden");
    const name = document.getElementById("signupName").value.trim();
    const email = document.getElementById("signupEmail").value.trim();
    const phone = document.getElementById("signupPhone").value.trim();
    const role = document.getElementById("signupRole").value;
    const password = document.getElementById("signupPassword").value;

    if (name.length < 2 || !email.includes("@") || password.length < 8) {
      signupErr.textContent = "Please enter a valid name, email, and an 8+ character password.";
      signupErr.classList.remove("hidden");
      return;
    }

    const btn = document.getElementById("signupSubmitBtn");
    btn.disabled = true;
    btn.textContent = "Sending OTP…";
    try {
      const res = await apiFetch("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({ name, email, phone, role, password }),
      });
      showOtpCardForEmail(email, res.message);
      startResendCooldown(60);
      showToast("6-digit verification code sent!", "success");
    } catch (err) {
      signupErr.textContent = err.message;
      signupErr.classList.remove("hidden");
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "Create Account";
    }
  });
}

export function renderVerifyEmailPage(root, queryParams) {
  const email = queryParams.get("email") || "";
  root.innerHTML = `
    <div class="container page-wrap" style="max-width:520px;">
      <div class="card">
        <p class="eyebrow">EMAIL VERIFICATION</p>
        <h1 class="section-title" style="font-size:2.2rem;margin-bottom:0.5rem;">Verify your <span class="italic-accent">email</span></h1>
        <p class="text-muted">Enter your email and the 6-digit code sent to your inbox.</p>
        <form id="standaloneVerifyForm" novalidate>
          <div style="margin-bottom:0.9rem;">
            <label class="field-label" for="svEmail">Email</label>
            <input id="svEmail" class="input" type="email" required value="${escapeHtml(email)}" />
          </div>
          <div style="margin-bottom:0.9rem;">
            <label class="field-label" for="svCode">6-Digit Code</label>
            <input id="svCode" class="input mono" type="text" inputmode="numeric" maxlength="6" required placeholder="000000" />
          </div>
          <p id="svErr" class="field-error hidden" style="margin-bottom:0.9rem;"></p>
          <button id="svBtn" class="btn btn-primary btn-sm" type="submit">Verify Email</button>
          <a href="/login" data-link class="btn btn-outline btn-sm" style="margin-left:0.5rem;">Back to Sign In</a>
        </form>
      </div>
    </div>`;

  document.getElementById("standaloneVerifyForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("svErr");
    const btn = document.getElementById("svBtn");
    errEl?.classList.add("hidden");
    btn.disabled = true;
    try {
      const res = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({
          email: document.getElementById("svEmail").value.trim(),
          code: document.getElementById("svCode").value.trim(),
        }),
      });
      showToast(res.message, "success");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  });
}

export function renderPublicInfoPage(root, kind) {
  const pages = {
    privacy: {
      eyebrow: "LEGAL · PRIVACY POLICY",
      title: "Privacy Policy",
      body: "TrailBite collects only the account, delivery address, and order details required to prepare and deliver your meals in Bengaluru. Live rider GPS coordinates are used strictly for order tracking and automatically purged from history after 24 hours.",
    },
    terms: {
      eyebrow: "LEGAL · TERMS OF SERVICE",
      title: "Terms of Service",
      body: "Orders placed on TrailBite may be cancelled before kitchen preparation begins. Verified kitchen and delivery partners operate under local food safety and traffic regulations.",
    },
    refund: {
      eyebrow: "LEGAL · REFUND POLICY",
      title: "Cancellation & Refund Policy",
      body: "Orders cancelled before kitchen preparation receive a full refund to the original payment method. Once preparation begins, cancellations are locked except via support review.",
    },
    contact: {
      eyebrow: "SUPPORT · CONTACT US",
      title: "Contact TrailBite",
      body: "Bengaluru Support Desk: support@trailbite.in · Hours: 08:00–23:30 IST daily.",
    },
    grievance: {
      eyebrow: "COMPLIANCE · GRIEVANCE OFFICER",
      title: "Grievance Redressal",
      body: "In accordance with India Consumer Protection (E-Commerce) Rules, reach our Grievance Officer at grievance@trailbite.in. We acknowledge complaints within 48 hours.",
    },
  };
  const info = pages[kind] || pages.contact;
  root.innerHTML = `
    <div class="container page-wrap" style="max-width:720px;">
      <p class="eyebrow">${escapeHtml(info.eyebrow)}</p>
      <h1 class="section-title" style="margin-bottom:1rem;">${escapeHtml(info.title)}</h1>
      <div class="card">
        <p style="margin-top:0;">${escapeHtml(info.body)}</p>
        <a href="/login" data-link class="btn btn-outline btn-sm">Back to Sign In</a>
      </div>
    </div>`;
}

export function renderForgotPasswordPage(root) {
  root.innerHTML = `
    <div class="container page-wrap" style="max-width:520px;">
      <p class="eyebrow">PASSWORD RECOVERY</p>
      <h1 class="section-title" style="margin-bottom:1.2rem;">Reset your <span class="italic-accent">password</span></h1>
      <form id="forgotForm" class="card" novalidate>
        <div style="margin-bottom:1rem;">
          <label class="field-label" for="forgotEmail">Account Email</label>
          <input id="forgotEmail" class="input" type="email" required placeholder="you@example.com" />
        </div>
        <p id="forgotFeedback" class="text-muted hidden" style="font-size:0.9rem;margin-bottom:1rem;"></p>
        <button id="forgotBtn" class="btn btn-primary" style="width:100%;" type="submit">Send Reset Link</button>
      </form>
    </div>`;

  document.getElementById("forgotForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("forgotBtn");
    const fb = document.getElementById("forgotFeedback");
    const email = document.getElementById("forgotEmail").value.trim();
    if (!email.includes("@")) {
      fb.textContent = "Enter a valid email address.";
      fb.className = "field-error";
      fb.classList.remove("hidden");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Sending…";
    try {
      const res = await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      fb.textContent = res.message;
      fb.className = "text-muted";
      fb.classList.remove("hidden");
      showToast("Check your inbox for the reset link.", "success");
    } catch (err) {
      fb.textContent = err.message;
      fb.className = "field-error";
      fb.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Send Reset Link";
    }
  });
}

export function renderResetPasswordPage(root, navigate, queryParams) {
  const token = queryParams.get("token") || "";
  root.innerHTML = `
    <div class="container page-wrap" style="max-width:520px;">
      <p class="eyebrow">CHOOSE NEW PASSWORD</p>
      <h1 class="section-title" style="margin-bottom:1.2rem;">Set new <span class="italic-accent">password</span></h1>
      <form id="resetForm" class="card" novalidate>
        <div style="margin-bottom:1rem;">
          <label class="field-label" for="resetNewPw">New Password (minimum 8 characters)</label>
          <input id="resetNewPw" class="input" type="password" required minlength="8" />
        </div>
        <p id="resetError" class="field-error hidden" style="margin-bottom:0.9rem;"></p>
        <button id="resetSubmitBtn" class="btn btn-primary" style="width:100%;" type="submit">Update Password</button>
      </form>
    </div>`;

  document.getElementById("resetForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("resetError");
    const btn = document.getElementById("resetSubmitBtn");
    const newPassword = document.getElementById("resetNewPw").value;
    if (!token || newPassword.length < 8) {
      errEl.textContent = !token ? "Missing reset token." : "Password must be at least 8 characters.";
      errEl.classList.remove("hidden");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Updating…";
    try {
      const res = await apiFetch("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password: newPassword }),
      });
      showToast(res.message, "success");
      navigate("/login");
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Update Password";
    }
  });
}

export async function renderRestaurantsPage(root, navigate, queryParams) {
  const CUISINES = [
    "All",
    "South Indian Tiffin",
    "Dum Biryani",
    "Andhra Meals",
    "Kerala",
    "North Indian",
    "Mughlai",
    "Chinese",
    "Italian Pizza & Pasta",
    "Burgers",
    "Healthy Bowls",
    "Rolls & Wraps",
    "Street Food",
    "Desserts & Ice Cream",
    "Bakery",
    "Cafe & Coffee",
    "Juices & Shakes",
  ];

  const state = {
    cuisine: queryParams.get("cuisine") || queryParams.get("category") || "All",
    q: queryParams.get("q") || "",
    vegOnly: queryParams.get("veg_only") === "true",
    minRating: queryParams.get("min_rating") ? Number(queryParams.get("min_rating")) : null,
    maxEta: queryParams.get("max_eta") ? Number(queryParams.get("max_eta")) : null,
    maxCost: queryParams.get("max_cost") ? Number(queryParams.get("max_cost")) : null,
    hasOffer: queryParams.get("has_offer") === "true",
    sort: queryParams.get("sort") || "relevance",
    page: 1,
    limit: 12,
    items: [],
    total: 0,
    hasMore: false,
  };

  root.innerHTML = `
    <div class="container page-wrap">
      <p class="eyebrow">BENGALURU KITCHENS · LIVE DIRECTORY</p>
      <div class="section-header" style="margin-bottom:1rem;">
        <h1 class="tb-mixed-headline" style="margin-bottom:0;">ALL <span class="italic-serif">kitchens.</span></h1>
        <div style="display:flex;gap:0.6rem;flex-wrap:wrap;width:min(540px,100%);">
          <input id="restFilterInput" class="input" style="flex:1 1 200px;" type="search" value="${escapeHtml(state.q)}" placeholder="Filter by kitchen, cuisine, area…" />
          <select id="restSortSelect" class="select" style="flex:0 1 180px;" aria-label="Sort restaurants">
            <option value="relevance" ${state.sort === "relevance" ? "selected" : ""}>Sort: Relevance</option>
            <option value="rating" ${state.sort === "rating" ? "selected" : ""}>Top Rated</option>
            <option value="delivery_time" ${state.sort === "delivery_time" ? "selected" : ""}>Fastest Delivery</option>
            <option value="cost_asc" ${state.sort === "cost_asc" ? "selected" : ""}>Cost: Low to High</option>
            <option value="cost_desc" ${state.sort === "cost_desc" ? "selected" : ""}>Cost: High to Low</option>
          </select>
        </div>
      </div>

      <!-- Fluid Glass Discovery Dock (Cuisine Rail + Quick Filters) -->
      <div class="tb-glass-card tb-filter-dock">
        <div id="catPills" class="horiz-rail" style="margin-bottom:0.5rem;">
          ${CUISINES.map(
            (c) =>
              `<button type="button" class="pill ${c.toLowerCase() === state.cuisine.toLowerCase() ? "active" : ""}" style="white-space:nowrap;" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
          ).join("")}
        </div>

        <div class="pill-row" style="margin-bottom:0;">
          <button type="button" class="pill ${state.vegOnly ? "active" : ""}" id="chipVeg">Pure Veg</button>
          <button type="button" class="pill ${state.minRating === 4.0 ? "active" : ""}" id="chipRating">Rating 4.0+</button>
          <button type="button" class="pill ${state.maxEta === 25 ? "active" : ""}" id="chipFast">Fast &lt; 25 mins</button>
          <button type="button" class="pill ${state.maxCost === 350 ? "active" : ""}" id="chipUnder300">Pocket Friendly (&lt; ₹350)</button>
          <button type="button" class="pill ${state.hasOffer ? "active" : ""}" id="chipOffers">Offers</button>
        </div>
      </div>

      <p id="restResultCount" class="mono text-muted" style="font-size:0.84rem;margin:0 0 1rem;"></p>
      <div id="restListGrid">${renderSkeletonCards(6, "grid-3")}</div>
      <div id="restLoadMoreWrap" class="hidden" style="text-align:center;margin-top:var(--space-5);">
        <button id="restLoadMoreBtn" class="btn btn-outline" type="button">Load more kitchens</button>
      </div>
    </div>
  `;

  const countEl = document.getElementById("restResultCount");
  const grid = document.getElementById("restListGrid");
  const loadMoreWrap = document.getElementById("restLoadMoreWrap");
  const loadMoreBtn = document.getElementById("restLoadMoreBtn");

  const loadList = async (append = false) => {
    if (!grid) return;
    if (!append) {
      state.page = 1;
      grid.innerHTML = renderSkeletonCards(6, "grid-3");
    }
    try {
      const qs = new URLSearchParams();
      if (state.cuisine && state.cuisine !== "All") qs.set("cuisine", state.cuisine);
      if (state.q) qs.set("q", state.q);
      if (state.vegOnly) qs.set("veg_only", "true");
      if (state.minRating !== null) qs.set("min_rating", String(state.minRating));
      if (state.maxEta !== null) qs.set("max_eta", String(state.maxEta));
      if (state.maxCost !== null) qs.set("max_cost", String(state.maxCost));
      if (state.hasOffer) qs.set("has_offer", "true");
      qs.set("sort", state.sort);
      qs.set("page", String(state.page));
      qs.set("limit", String(state.limit));

      const data = await apiFetch(`/api/restaurants?${qs.toString()}`);
      const batch = data.restaurants || [];
      state.items = append ? [...state.items, ...batch] : batch;
      state.total = data.total ?? state.items.length;
      state.hasMore = Boolean(data.has_more);

      if (countEl) {
        countEl.textContent = state.total
          ? `Showing ${state.items.length} of ${state.total} Bengaluru kitchens`
          : "0 kitchens found";
      }

      if (!state.items.length) {
        grid.innerHTML = `
          <div class="card state-box">
            <p class="eyebrow">No matches</p>
            <p class="text-muted" style="margin:0 0 1rem;">No kitchens match your current filters.</p>
            <button id="resetRestFiltersBtn" class="btn btn-primary btn-sm" type="button">Reset all filters</button>
          </div>`;
        loadMoreWrap?.classList.add("hidden");
        document.getElementById("resetRestFiltersBtn")?.addEventListener("click", () => {
          state.cuisine = "All";
          state.q = "";
          state.vegOnly = false;
          state.minRating = null;
          state.maxEta = null;
          state.maxCost = null;
          state.hasOffer = false;
          state.sort = "relevance";
          renderRestaurantsPage(root, navigate, new URLSearchParams());
        });
        return;
      }

      grid.innerHTML = `<div class="grid-3">${state.items.map(renderRestaurantCard).join("")}</div>`;
      hydrateLazyImages(grid);
      attachInteractiveMotion(grid);
      loadMoreWrap?.classList.toggle("hidden", !state.hasMore);
    } catch (err) {
      grid.innerHTML = `<div class="card state-box"><p class="text-muted">${escapeHtml(err.message)}</p></div>`;
    }
  };

  root.querySelectorAll("[data-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.cuisine = btn.getAttribute("data-cat") || "All";
      root.querySelectorAll("[data-cat]").forEach((b) => b.classList.toggle("active", b === btn));
      loadList(false);
    });
  });

  document.getElementById("chipVeg")?.addEventListener("click", (e) => {
    state.vegOnly = !state.vegOnly;
    e.currentTarget.classList.toggle("active", state.vegOnly);
    loadList(false);
  });
  document.getElementById("chipRating")?.addEventListener("click", (e) => {
    state.minRating = state.minRating === 4.0 ? null : 4.0;
    e.currentTarget.classList.toggle("active", state.minRating !== null);
    loadList(false);
  });
  document.getElementById("chipFast")?.addEventListener("click", (e) => {
    state.maxEta = state.maxEta === 25 ? null : 25;
    e.currentTarget.classList.toggle("active", state.maxEta !== null);
    loadList(false);
  });
  document.getElementById("chipUnder300")?.addEventListener("click", (e) => {
    state.maxCost = state.maxCost === 350 ? null : 350;
    e.currentTarget.classList.toggle("active", state.maxCost !== null);
    loadList(false);
  });
  document.getElementById("chipOffers")?.addEventListener("click", (e) => {
    state.hasOffer = !state.hasOffer;
    e.currentTarget.classList.toggle("active", state.hasOffer);
    loadList(false);
  });

  document.getElementById("restSortSelect")?.addEventListener("change", (e) => {
    state.sort = e.target.value;
    loadList(false);
  });

  let filterDebounce = null;
  document.getElementById("restFilterInput")?.addEventListener("input", (e) => {
    clearTimeout(filterDebounce);
    state.q = e.target.value.trim();
    filterDebounce = setTimeout(() => loadList(false), 180);
  });

  loadMoreBtn?.addEventListener("click", () => {
    state.page += 1;
    loadList(true);
  });

  await loadList(false);
}

export async function renderMenuPage(root, navigate, slug) {
  root.innerHTML = `<div class="container page-wrap">${renderSkeletonCards(6, "grid-2")}</div>`;
  try {
    const data = await apiFetch(`/api/restaurants/${encodeURIComponent(slug)}`);
    const rest = data.restaurant;
    const allDishes = data.menu || [];
    const categories = data.categories || [];
    const cuisinesText = (rest.cuisines && rest.cuisines.length ? rest.cuisines : [rest.category]).join(" · ");

    let menuSearch = "";
    let vegOnly = false;
    let activeCat = "All";

    root.innerHTML = `
      <div class="container page-wrap">
        <a href="/restaurants" data-link class="btn btn-outline btn-sm" style="margin-bottom:1.1rem;">← All Kitchens</a>

        <div class="card tilt-card tb-menu-hero-card tb-glass-card" style="margin-bottom:1.5rem;">
          <div class="grid-2" style="align-items:center;">
            <div>
              <p class="eyebrow">${escapeHtml(cuisinesText)}</p>
              <h1 class="tb-mixed-headline" style="font-size:clamp(2rem,4vw,3rem);margin-bottom:0.45rem;">${escapeHtml(rest.name)}</h1>
              <p class="text-muted" style="margin:0 0 0.75rem;">${escapeHtml(rest.description)}</p>
              <div style="display:flex;flex-wrap:wrap;gap:0.6rem;align-items:center;">
                <span class="rating-pill">${escapeHtml(formatRatingText(rest.rating, rest.rating_count))}</span>
                <span class="mono text-muted" style="font-size:0.84rem;">${escapeHtml(rest.delivery_time_range || `${rest.prep_time_mins} mins`)}</span>
                ${rest.cost_for_two ? `<span class="mono text-muted" style="font-size:0.84rem;">· ${formatINR(rest.cost_for_two)} for two</span>` : ""}
                ${rest.distance_km ? `<span class="mono text-muted" style="font-size:0.84rem;">· ${rest.distance_km} km</span>` : ""}
              </div>
              <p class="mono text-muted" style="font-size:0.8rem;margin:0.55rem 0 0;">
                ${escapeHtml(rest.address)} ${rest.opening_hours ? `· ${escapeHtml(rest.opening_hours)}` : ""}
              </p>
              ${rest.offer_tag ? `<p style="margin:0.75rem 0 0;"><span class="style-badge style-badge-saffron">${escapeHtml(rest.offer_tag)}</span></p>` : ""}
            </div>
            <div class="img-blur-wrap menu-hero-photo-3d">
              ${
                rest.image_url
                  ? `<img src="${escapeHtml(rest.image_url)}" alt="${escapeHtml(rest.name)}" loading="lazy" data-blur-img />`
                  : ""
              }
              ${rest.is_open === false ? `<span class="closed-pill">Currently Closed</span>` : ""}
            </div>
          </div>
        </div>

        <!-- Sticky Category Tabs + Pure Veg Toggle + In-Menu Search -->
        <div class="sticky-menu-bar">
          <div style="display:flex;gap:0.65rem;flex-wrap:wrap;align-items:center;">
            <input id="menuSearchInput" class="input" style="flex:1 1 200px;min-height:42px;" type="search" placeholder="Search dishes in ${escapeHtml(rest.name)}…" />
            <button id="menuVegToggle" class="pill ${vegOnly ? "active" : ""}" type="button">Pure Veg Only</button>
            <button id="menuToggleAllBtn" class="btn btn-outline btn-sm" type="button">Collapse all</button>
          </div>
          <div class="horiz-rail" style="padding:2px 0;" id="menuCatTabs">
            <button type="button" class="pill active" style="white-space:nowrap;" data-menu-cat="All">All (${allDishes.length})</button>
            ${categories
              .map(
                (c) => `<button type="button" class="pill" style="white-space:nowrap;" data-menu-cat="${escapeHtml(c.name)}">${escapeHtml(c.name)} (${c.count})</button>`
              )
              .join("")}
          </div>
        </div>

        <div id="menuSectionsSlot"></div>
      </div>

      <button id="menuFloatingCartBtn" type="button" class="tb-menu-cart-bar hidden">
        <span id="menuFloatingCartLabel">0 items</span>
        <span class="mono" id="menuFloatingCartTotal">₹0 | View basket →</span>
      </button>
    `;

    hydrateLazyImages(root);
    const sectionsSlot = document.getElementById("menuSectionsSlot");
    const floatingBar = document.getElementById("menuFloatingCartBtn");
    const floatingLbl = document.getElementById("menuFloatingCartLabel");
    const floatingTot = document.getElementById("menuFloatingCartTotal");
    let allExpanded = true;

    const syncMenuFloatingBar = () => {
      if (!floatingBar) return;
      const t = getCartTotals();
      if (t.count > 0) {
        floatingBar.classList.remove("hidden");
        if (floatingLbl) floatingLbl.textContent = `${t.count} ${t.count === 1 ? "item" : "items"}`;
        if (floatingTot) floatingTot.textContent = `${formatINR(t.subtotal)} | View basket →`;
      } else {
        floatingBar.classList.add("hidden");
      }
    };
    floatingBar?.addEventListener("click", openCartDrawer);
    syncMenuFloatingBar();

    const getDishBasketQty = (dishId) => {
      const cart = getCart();
      if (cart.restaurant_id !== rest.id) return 0;
      return cart.items
        .filter((i) => i.menu_item_id === dishId)
        .reduce((sum, i) => sum + i.qty, 0);
    };

    const openDishCustomizer = (dish, noteText, triggerBtn) => {
      const sizes = dish.sizes || [];
      const addons = dish.addons || [];
      let selectedSize = sizes.length ? sizes[0] : null;
      const chosenAddons = new Set();

      document.getElementById("tbDishPopup")?.remove();
      const pop = document.createElement("div");
      pop.id = "tbDishPopup";
      pop.className = "tb-sheet-overlay";
      const computeTotal = () =>
        Number(dish.price) +
        (selectedSize ? Number(selectedSize.price_delta || 0) : 0) +
        Array.from(chosenAddons).reduce((s, name) => {
          const found = addons.find((a) => a.name === name);
          return s + (found ? Number(found.price || 0) : 0);
        }, 0);

      pop.innerHTML = `
        <div class="tb-sheet-backdrop" data-close-pop></div>
        <div class="tb-sheet-panel" role="dialog" aria-modal="true">
          <div class="tb-sheet-head">
            <h2 style="font-family:var(--font-serif);font-size:1.55rem;margin:0;">Customize ${escapeHtml(dish.name)}</h2>
            <button type="button" class="icon-btn" data-close-pop aria-label="Close">✕</button>
          </div>
          <div class="tb-sheet-body" style="display:grid;gap:0.9rem;">
            ${
              sizes.length
                ? `<div>
                     <p class="eyebrow" style="margin-bottom:0.4rem;">Choose Size</p>
                     <div style="display:grid;gap:0.4rem;">
                       ${sizes
                         .map(
                           (s, idx) => `
                         <label style="display:flex;justify-content:space-between;align-items:center;padding:0.55rem 0.75rem;border:1px solid var(--border-hairline);border-radius:var(--radius-sm);cursor:pointer;">
                           <span><input type="radio" name="dishSizePick" value="${idx}" ${idx === 0 ? "checked" : ""} /> ${escapeHtml(s.label)}</span>
                           <span class="mono">${s.price_delta > 0 ? `+${formatINR(s.price_delta)}` : "Included"}</span>
                         </label>`
                         )
                         .join("")}
                     </div>
                   </div>`
                : ""
            }
            ${
              addons.length
                ? `<div>
                     <p class="eyebrow" style="margin-bottom:0.4rem;">Optional Add-ons</p>
                     <div style="display:grid;gap:0.4rem;">
                       ${addons
                         .map(
                           (a) => `
                         <label style="display:flex;justify-content:space-between;align-items:center;padding:0.55rem 0.75rem;border:1px solid var(--border-hairline);border-radius:var(--radius-sm);cursor:pointer;">
                           <span><input type="checkbox" data-addon-pick="${escapeHtml(a.name)}" /> ${escapeHtml(a.name)}</span>
                           <span class="mono">${a.price > 0 ? `+${formatINR(a.price)}` : "Free"}</span>
                         </label>`
                         )
                         .join("")}
                     </div>
                   </div>`
                : ""
            }
            <button id="confirmCustomDishBtn" class="btn btn-primary" style="width:100%;" type="button">
              Add Item · ${formatINR(computeTotal())}
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(pop);
      const closePop = () => pop.remove();
      pop.querySelectorAll("[data-close-pop]").forEach((b) => b.addEventListener("click", closePop));

      const confirmBtn = pop.querySelector("#confirmCustomDishBtn");
      const refreshBtn = () => {
        if (confirmBtn) confirmBtn.textContent = `Add Item · ${formatINR(computeTotal())}`;
      };

      pop.querySelectorAll('input[name="dishSizePick"]').forEach((r) =>
        r.addEventListener("change", () => {
          selectedSize = sizes[Number(r.value)] || null;
          refreshBtn();
        })
      );
      pop.querySelectorAll("[data-addon-pick]").forEach((c) =>
        c.addEventListener("change", () => {
          const nm = c.getAttribute("data-addon-pick");
          if (c.checked) chosenAddons.add(nm);
          else chosenAddons.delete(nm);
          refreshBtn();
        })
      );

      confirmBtn?.addEventListener("click", () => {
        const res = addToCart(rest, dish, noteText, {
          size_label: selectedSize ? selectedSize.label : "",
          addons: Array.from(chosenAddons),
          unit_price: computeTotal(),
        });
        if (res?.error) {
          showToast(res.error, "error");
          return;
        }
        if (res) {
          flyToCart(triggerBtn);
          showToast(`Added ${dish.name}`, "success");
          closePop();
          renderMenuSections();
          syncMenuFloatingBar();
        }
      });
    };

    const renderMenuSections = () => {
      if (!sectionsSlot) return;
      const filtered = allDishes.filter((d) => {
        if (vegOnly && !d.is_veg) return false;
        if (activeCat !== "All" && (d.category || "Mains") !== activeCat) return false;
        if (menuSearch) {
          const hay = `${d.name} ${d.description}`.toLowerCase();
          if (!hay.includes(menuSearch)) return false;
        }
        return true;
      });

      if (!filtered.length) {
        sectionsSlot.innerHTML = `
          <div class="card state-box">
            <p class="eyebrow">No matching dishes</p>
            <p class="text-muted" style="margin:0;">Try clearing your search or veg filter.</p>
          </div>`;
        return;
      }

      const byCat = new Map();
      const order = ["Bestsellers", "Starters", "Soups", "Mains", "Breads", "Rice & Biryani", "Combos", "Desserts", "Beverages"];
      filtered.forEach((d) => {
        const cat = d.category || "Mains";
        if (!byCat.has(cat)) byCat.set(cat, []);
        byCat.get(cat).push(d);
      });
      const orderedCats = Array.from(byCat.keys()).sort(
        (a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b))
      );

      sectionsSlot.innerHTML = orderedCats
        .map((catName) => {
          const items = byCat.get(catName);
          return `
          <details class="menu-cat-accordion" ${allExpanded ? "open" : ""}>
            <summary class="menu-cat-summary">
              <span>${escapeHtml(catName)} <span class="mono text-muted" style="font-size:0.86rem;">(${items.length})</span></span>
              <span class="mono text-muted" style="font-size:0.9rem;">▾</span>
            </summary>
            <div class="menu-dish-list">
              ${items
                .map((dish) => {
                  const qty = getDishBasketQty(dish.id);
                  const hasCustom = (dish.sizes?.length || 0) > 0 || (dish.addons?.length || 0) > 0;
                  return `
                  <article class="dish-card" data-dish-id="${escapeHtml(dish.id)}">
                    <div style="min-width:0;flex:1;">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                        <span class="${dish.is_veg ? "veg-dot" : "nonveg-dot"}" title="${dish.is_veg ? "Veg" : "Non-Veg"}"></span>
                        ${dish.is_bestseller ? `<span class="mono" style="color:var(--ember-text);font-size:0.72rem;font-weight:700;">★ BESTSELLER</span>` : ""}
                        ${dish.spice_level ? `<span class="mono text-muted" style="font-size:0.72rem;">· ${escapeHtml(dish.spice_level)}</span>` : ""}
                      </div>
                      <h3 style="margin:0 0 4px;font-size:1.02rem;">${escapeHtml(dish.name)}</h3>
                      <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                        <span class="mono" style="font-weight:700;">${formatINR(dish.price)}</span>
                        ${dish.rating ? `<span class="mono text-muted" style="font-size:0.78rem;">★ ${Number(dish.rating).toFixed(1)}</span>` : ""}
                      </div>
                      <p class="text-muted" style="font-size:0.84rem;margin:0 0 6px;">${escapeHtml(dish.description)}</p>
                      ${
                        dish.addons?.length || dish.sizes?.length
                          ? `<p class="mono text-muted" style="font-size:0.74rem;margin:0;">Customizable sizes / add-ons</p>`
                          : ""
                      }
                      <input class="input" style="font-size:0.8rem;min-height:36px;padding:0.35rem 0.65rem;margin-top:6px;"
                        type="text" data-note-for="${escapeHtml(dish.id)}" placeholder="Cooking note / spice / add-on…" />
                    </div>

                    <div class="dish-thumb-wrap">
                      <div class="img-blur-wrap dish-thumb-box">
                        ${dish.image_url ? `<img src="${escapeHtml(dish.image_url)}" alt="${escapeHtml(dish.name)}" loading="lazy" data-blur-img />` : ""}
                      </div>
                      ${
                        !dish.is_available
                          ? `<button class="btn btn-outline btn-sm" style="width:100%;" disabled>Sold Out</button>`
                          : qty > 0
                          ? `<div class="dish-stepper">
                               <button type="button" data-step-dec="${escapeHtml(dish.id)}" aria-label="Remove one">−</button>
                               <span class="mono">${qty}</span>
                               <button type="button" data-step-inc="${escapeHtml(dish.id)}" aria-label="Add one">+</button>
                             </div>`
                          : `<button class="btn btn-primary btn-sm" style="width:100%;" type="button" data-add-id="${escapeHtml(dish.id)}">+ ADD</button>`
                      }
                    </div>
                  </article>`;
                })
                .join("")}
            </div>
          </details>`;
        })
        .join("");

      hydrateLazyImages(sectionsSlot);

                      sectionsSlot.querySelectorAll("[data-add-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const did = btn.getAttribute("data-add-id");
          const dish = allDishes.find((x) => x.id === did);
          const note = sectionsSlot.querySelector(`[data-note-for="${CSS.escape(did)}"]`)?.value || "";
          if (!dish) return;
          if ((dish.sizes?.length || 0) > 0 || (dish.addons?.length || 0) > 0) {
            openDishCustomizer(dish, note, btn);
            return;
          }
          const res = addToCart(rest, dish, note);
          if (res?.error) {
            showToast(res.error, "error");
          } else if (res) {
            flyToCart(btn);
            showToast(`Added ${dish.name}`, "success");
            renderMenuSections();
            syncMenuFloatingBar();
          }
        });
      });

      sectionsSlot.querySelectorAll("[data-step-inc]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const did = btn.getAttribute("data-step-inc");
          const dish = allDishes.find((x) => x.id === did);
          if (dish && ((dish.sizes?.length || 0) > 0 || (dish.addons?.length || 0) > 0)) {
            openDishCustomizer(dish, "", btn);
            return;
          }
          const res = updateCartQty(did, 1);
          if (res?.error) showToast(res.error, "error");
          renderMenuSections();
          syncMenuFloatingBar();
        });
      });
      sectionsSlot.querySelectorAll("[data-step-dec]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const res = updateCartQty(btn.getAttribute("data-step-dec"), -1);
          if (res?.removedItem) {
            showToast(`Removed ${res.removedItem.name}`, "info", () => {
              restoreCartLine(res.restaurantInfo, res.removedItem);
              renderMenuSections();
              syncMenuFloatingBar();
            });
          }
          renderMenuSections();
          syncMenuFloatingBar();
        });
      });
    };

    root.querySelectorAll("[data-menu-cat]").forEach((tab) => {
      tab.addEventListener("click", () => {
        activeCat = tab.getAttribute("data-menu-cat") || "All";
        root.querySelectorAll("[data-menu-cat]").forEach((t) => t.classList.toggle("active", t === tab));
        renderMenuSections();
      });
    });

    document.getElementById("menuVegToggle")?.addEventListener("click", (e) => {
      vegOnly = !vegOnly;
      e.currentTarget.classList.toggle("active", vegOnly);
      renderMenuSections();
    });

    document.getElementById("menuToggleAllBtn")?.addEventListener("click", (e) => {
      allExpanded = !allExpanded;
      e.currentTarget.textContent = allExpanded ? "Collapse all" : "Expand all";
      sectionsSlot?.querySelectorAll("details.menu-cat-accordion").forEach((d) => {
        d.open = allExpanded;
      });
    });

    document.getElementById("menuSearchInput")?.addEventListener("input", (e) => {
      menuSearch = e.target.value.trim().toLowerCase();
      renderMenuSections();
    });

    renderMenuSections();
  } catch (err) {
    root.innerHTML = `<div class="container page-wrap"><div class="card state-box"><p class="text-muted">${escapeHtml(err.message)}</p></div></div>`;
  }
}

export async function renderCheckoutPage(root, navigate) {
  const user = getUser();
  if (!user) {
    navigate("/login");
    return;
  }

  // Refresh authoritative prices & availability from DB first
  const refreshRes = await refreshCartPricesFromServer();
  const cart = getCart();

  if (!cart.items.length) {
    root.innerHTML = `
      <div class="container page-wrap" style="max-width:640px;">
        <div class="card state-box">
          <p class="eyebrow">CHECKOUT</p>
          <h1 class="section-title" style="font-size:2.4rem;">Your basket is <span class="italic-accent">empty</span></h1>
          <p class="text-muted">Pick a Bengaluru kitchen first before checking out.</p>
          <a href="/restaurants" data-link class="btn btn-primary">Browse Kitchens</a>
        </div>
      </div>`;
    return;
  }

  let savedAddresses = [];
  try {
    const aRes = await apiFetch("/api/addresses");
    savedAddresses = aRes.addresses || [];
  } catch {
    savedAddresses = [];
  }

  let activeAddr = resolveActiveAddress(savedAddresses);
  if (activeAddr && !getSelectedAddressId()) {
    setSelectedAddressId(activeAddr.id);
  }

  let quote = null;
  let couponEval = null;

  const refreshQuoteAndCoupon = async () => {
    const freshCart = getCart();
    if (activeAddr) {
      try {
        quote = await apiFetch(
          `/api/addresses/quote?restaurant_id=${encodeURIComponent(freshCart.restaurant_id)}&address_id=${encodeURIComponent(activeAddr.id)}`
        );
      } catch (err) {
        quote = { error: err.message, delivery_fee: 39, distance_km: 0, eta_minutes: 30, too_far: false };
      }
    } else {
      quote = null;
    }

    if (freshCart.coupon_code) {
      try {
        const res = await apiFetch("/api/coupons/validate", {
          method: "POST",
          body: JSON.stringify({
            restaurant_id: freshCart.restaurant_id,
            items: freshCart.items.map((i) => ({
              menu_item_id: i.menu_item_id,
              qty: i.qty,
              notes: i.notes || "",
              size_label: i.size_label || "",
              addons: i.addons || [],
            })),
            code: freshCart.coupon_code,
            address_id: activeAddr?.id || null,
          }),
        });
        if (res.valid) {
          couponEval = res;
        } else {
          showToast(`Coupon ${freshCart.coupon_code} removed: ${res.message}`, "info");
          updateCartMeta({ coupon_code: "" });
          couponEval = null;
        }
      } catch {
        couponEval = null;
      }
    } else {
      couponEval = null;
    }
  };

  await refreshQuoteAndCoupon();

  const feeBase = quote?.delivery_fee ?? 39;
  const discAmt = couponEval?.discount || 0;
  const delDiscAmt = couponEval?.delivery_fee_discount || 0;
  const totals = getCartTotals(feeBase, discAmt, delDiscAmt);
  const totalSavings = Math.round((discAmt + delDiscAmt) * 100) / 100;

  root.innerHTML = `
    <div class="container page-wrap">
      <p class="eyebrow">CHECKOUT · BENGALURU</p>
      <h1 class="tb-mixed-headline" style="margin-bottom:1.2rem;">CONFIRM &amp; <span class="italic-serif">place order.</span></h1>

      ${
        refreshRes.notices.length
          ? `<div class="auth-error-banner" role="status" style="margin-bottom:1rem;">
               ${refreshRes.notices.map((n) => `<div>• ${escapeHtml(n)}</div>`).join("")}
             </div>`
          : ""
      }

      <div class="tracking-layout">
        <form id="checkoutForm" class="card tb-glass-card" style="display:grid;gap:1.25rem;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.5rem;">
              <h3 style="margin:0;">1. Deliver to</h3>
              <button id="coChangeAddrBtn" class="btn btn-outline btn-sm" type="button">${activeAddr ? "Change" : "+ Add address"}</button>
            </div>
            ${
              activeAddr
                ? `<div class="card" style="padding:0.9rem;background:var(--bg-raised);">
                     <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                       <strong>${escapeHtml(activeAddr.label)}</strong>
                       ${activeAddr.is_default ? `<span class="style-badge style-badge-saffron" style="padding:2px 8px;font-size:0.7rem;">Default</span>` : ""}
                       <span class="mono text-muted" style="font-size:0.8rem;">· ${escapeHtml(activeAddr.receiver_name)} · ${escapeHtml(activeAddr.receiver_phone)}</span>
                     </div>
                     <p class="text-muted" style="margin:0.35rem 0 0;font-size:0.88rem;">${escapeHtml(activeAddr.text)}</p>
                     ${
                       quote
                         ? `<p class="mono" style="font-size:0.8rem;margin:0.45rem 0 0;color:${quote.too_far || quote.error ? "var(--error-text)" : "var(--success-text)"};">
                              ${
                                quote.error
                                  ? escapeHtml(quote.error)
                                  : quote.too_far
                                  ? `Too far to deliver (${quote.distance_km} km away)`
                                  : `Distance: ${quote.distance_km} km · Est. ${quote.eta_minutes} mins · Delivery ${formatINR(quote.delivery_fee)}`
                              }
                            </p>`
                         : ""
                     }
                   </div>`
                : `<div class="auth-error-banner" style="margin:0;">
                     Please add a Bengaluru delivery address to calculate delivery fee and place your order.
                   </div>`
            }
          </div>

          <div>
            <h3 style="margin:0 0 0.5rem;">2. Delivery Time &amp; Preferences</h3>
            <div class="tb-scheduler-chips" role="group" aria-label="Quick delivery time slots">
              <button type="button" class="pill active" data-sched-pick="now">Deliver Now (~${quote?.eta_minutes || 28}m)</button>
              <button type="button" class="pill" data-sched-pick="In 45 mins">In 45 mins</button>
              <button type="button" class="pill" data-sched-pick="In 60 mins">In 60 mins</button>
              <button type="button" class="pill" data-sched-pick="Tonight 8:30 PM">Tonight 8:30 PM</button>
            </div>
            <div class="grid-2" style="gap:0.75rem;margin-bottom:0.75rem;">
              <div>
                <label class="field-label" for="coSchedule">Selected Slot</label>
                <select id="coSchedule" class="select">
                  <option value="now">Deliver Now (~${quote?.eta_minutes || 28} mins)</option>
                  <option value="In 45 mins">Schedule: In 45 mins</option>
                  <option value="In 60 mins">Schedule: In 60 mins</option>
                  <option value="Tonight 8:30 PM">Schedule: Tonight 8:30 PM</option>
                </select>
              </div>
              <div>
                <label class="field-label" for="coAllergy">Allergy / Cooking Note</label>
                <input id="coAllergy" class="input" value="${escapeHtml(cart.allergy_note || "")}" placeholder="No peanuts, less spicy…" />
              </div>
            </div>
            <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;font-size:0.9rem;">
              <input id="coLeaveDoor" type="checkbox" ${cart.leave_at_door ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--color-ember);" />
              <span>Leave at door (contactless drop)</span>
            </label>
          </div>

          ${
            isLiveMode()
              ? `<div>
                  <h3 style="margin:0 0 0.5rem;">3. Payment</h3>
                  <div class="card" style="padding:0.85rem;background:var(--bg-surface);">
                    <p style="margin:0;font-weight:600;">Online payments — Coming soon</p>
                    <p class="text-muted" style="font-size:0.82rem;margin:0.25rem 0 0;">
                      Live mode is active. Checkout will unlock once real UPI and card processing is connected.
                    </p>
                  </div>
                </div>
                <button id="placeOrderBtn" class="btn btn-primary" style="width:100%;" type="submit" disabled>
                  Payments Coming Soon · ${formatINR(totals.total)}
                </button>`
              : `<div>
                  <h3 style="margin:0 0 0.5rem;">3. Simulated Payment</h3>
                  <p class="mono text-muted" style="font-size:0.78rem;margin:0 0 0.65rem;">
                    Demo project, no real orders · Do not enter real card or UPI details.
                  </p>
                  <div class="tb-pay-grid" role="group" aria-label="Choose simulated payment mode">
                    <button type="button" class="tb-pay-card is-selected" data-pay-pick="upi_sim">
                      <strong style="display:block;font-size:0.9rem;">UPI Instant</strong>
                      <span class="text-muted" style="font-size:0.74rem;">Simulated GPay / PhonePe</span>
                    </button>
                    <button type="button" class="tb-pay-card" data-pay-pick="card_sim">
                      <strong style="display:block;font-size:0.9rem;">Card (Demo)</strong>
                      <span class="text-muted" style="font-size:0.74rem;">Simulated Visa / RuPay</span>
                    </button>
                    <button type="button" class="tb-pay-card" data-pay-pick="cod_sim">
                      <strong style="display:block;font-size:0.9rem;">Cash on Drop</strong>
                      <span class="text-muted" style="font-size:0.74rem;">Pay rider at doorstep</span>
                    </button>
                  </div>
                  <select id="paymentMethod" class="select" aria-label="Payment method">
                    <option value="upi_sim">UPI (Simulated Instant Pay)</option>
                    <option value="card_sim">Card (Simulated)</option>
                    <option value="cod_sim">Cash on Delivery (Simulated)</option>
                  </select>
                </div>
                <button id="placeOrderBtn" class="btn btn-primary" style="width:100%;" type="submit"
                  ${!activeAddr || quote?.too_far || quote?.error || user.role !== "customer" ? "disabled" : ""}>
                  Place Order · ${formatINR(totals.total)}
                </button>`
          }
          ${user.role !== "customer" ? `<p class="text-muted" style="font-size:0.82rem;margin:0;">Logged in as '${escapeHtml(user.role)}'. Sign in as a customer to place orders.</p>` : ""}
        </form>

        <div class="card tb-glass-card tb-checkout-sticky-summary">
          <p class="eyebrow">FROM ${escapeHtml(cart.restaurant_name)}</p>
          ${cart.items
            .map((item) => {
              const lkey = item.line_key || item.menu_item_id;
              const customParts = [item.size_label, ...(Array.isArray(item.addons) ? item.addons : [])].filter(Boolean);
              return `
              <div class="cart-item-row">
                ${
                  item.image_url
                    ? `<img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" class="tb-photo-graded" style="width:46px;height:46px;object-fit:cover;border-radius:10px;flex-shrink:0;" />`
                    : ""
                }
                <div style="flex:1;min-width:0;">
                  <strong><span class="${item.is_veg !== false ? "veg-dot" : "nonveg-dot"}"></span>${escapeHtml(item.name)}</strong>
                  ${customParts.length ? `<div class="text-muted" style="font-size:0.78rem;">${escapeHtml(customParts.join(" · "))}</div>` : ""}
                  <div class="mono text-muted" style="font-size:0.82rem;">${item.qty} × ${formatINR(item.price)}</div>
                </div>
                <div class="qty-stepper">
                  <button type="button" data-co-dec="${escapeHtml(lkey)}">-</button>
                  <span class="mono">${item.qty}</span>
                  <button type="button" data-co-inc="${escapeHtml(lkey)}">+</button>
                </div>
              </div>`;
            })
            .join("")}

          <!-- Coupon Input + List -->
          <div style="margin:1rem 0;padding:0.75rem 0;border-top:1px solid var(--border-hairline);border-bottom:1px solid var(--border-hairline);">
            <label class="field-label" for="coCouponInput">Promo Coupon</label>
            <div style="display:flex;gap:0.45rem;">
              <input id="coCouponInput" class="input" style="min-height:42px;text-transform:uppercase;" value="${escapeHtml(cart.coupon_code || "")}" placeholder="Enter coupon (e.g. WELCOME50)" />
              ${
                cart.coupon_code
                  ? `<button id="coCouponRemove" class="btn btn-outline btn-sm" type="button">Remove</button>`
                  : `<button id="coCouponApply" class="btn btn-primary btn-sm" type="button">Apply</button>`
              }
            </div>
            <div id="coAvailCoupons" style="display:grid;gap:0.4rem;margin-top:0.65rem;"></div>
          </div>

          <!-- Exact Order Bill Breakdown -->
          <div style="display:grid;gap:0.35rem;font-size:0.9rem;">
            <div style="display:flex;justify-content:space-between;"><span>Item total</span><span class="mono">${formatINR(totals.subtotal)}</span></div>
            ${
              totals.discount > 0
                ? `<div style="display:flex;justify-content:space-between;color:var(--success-text);"><span>Coupon discount (${escapeHtml(cart.coupon_code)})</span><span class="mono">−${formatINR(totals.discount)}</span></div>`
                : ""
            }
            <div style="display:flex;justify-content:space-between;">
              <span>Delivery fee ${delDiscAmt > 0 ? `(−${formatINR(delDiscAmt)})` : ""}</span>
              <span class="mono">${totals.deliveryFee === 0 ? "FREE" : formatINR(totals.deliveryFee)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;"><span>Platform fee</span><span class="mono">${formatINR(totals.platformFee)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>GST (5%)</span><span class="mono">${formatINR(totals.gst)}</span></div>
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:1.12rem;margin-top:0.45rem;padding-top:0.45rem;border-top:1px solid var(--border-hairline);">
              <span>Grand Total</span><span class="mono">${formatINR(totals.total)}</span>
            </div>
            ${
              totalSavings > 0
                ? `<div class="auth-success-banner" style="margin-top:0.5rem;margin-bottom:0;padding:0.5rem 0.75rem;">
                     You saved ${formatINR(totalSavings)} on this order!
                   </div>`
                : ""
            }
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("coChangeAddrBtn")?.addEventListener("click", () => {
    if (!savedAddresses.length) {
      openAddressFormSheet({
        onSaved: (saved) => {
          setSelectedAddressId(saved.id);
          renderCheckoutPage(root, navigate);
        },
      });
    } else {
      openAddressPickerSheet({
        onSelected: (picked) => {
          setSelectedAddressId(picked.id);
          renderCheckoutPage(root, navigate);
        },
      });
    }
  });

  document.getElementById("coAllergy")?.addEventListener("change", (e) => {
    updateCartMeta({ allergy_note: e.target.value.trim() });
  });
  document.getElementById("coLeaveDoor")?.addEventListener("change", (e) => {
    updateCartMeta({ leave_at_door: Boolean(e.target.checked) });
  });

  const coSchedSel = document.getElementById("coSchedule");
  const schedPills = root.querySelectorAll("[data-sched-pick]");
  schedPills.forEach((btn) =>
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-sched-pick") || "now";
      if (coSchedSel) coSchedSel.value = val;
      schedPills.forEach((p) => p.classList.toggle("active", p === btn));
    })
  );
  coSchedSel?.addEventListener("change", () => {
    schedPills.forEach((p) => p.classList.toggle("active", p.getAttribute("data-sched-pick") === coSchedSel.value));
  });

  const paySel = document.getElementById("paymentMethod");
  const payCards = root.querySelectorAll("[data-pay-pick]");
  payCards.forEach((btn) =>
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-pay-pick") || "upi_sim";
      if (paySel) paySel.value = val;
      payCards.forEach((c) => c.classList.toggle("is-selected", c === btn));
    })
  );
  paySel?.addEventListener("change", () => {
    payCards.forEach((c) => c.classList.toggle("is-selected", c.getAttribute("data-pay-pick") === paySel.value));
  });

  root.querySelectorAll("[data-co-dec]").forEach((b) =>
    b.addEventListener("click", () => {
      updateCartQty(b.getAttribute("data-co-dec"), -1);
      renderCheckoutPage(root, navigate);
    })
  );
  root.querySelectorAll("[data-co-inc]").forEach((b) =>
    b.addEventListener("click", () => {
      const res = updateCartQty(b.getAttribute("data-co-inc"), 1);
      if (res?.error) showToast(res.error, "error");
      renderCheckoutPage(root, navigate);
    })
  );

  const tryApplyCoupon = async (rawCode) => {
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
          address_id: activeAddr?.id || null,
        }),
      });
      if (!res.valid) {
        showToast(res.message, "error");
        return;
      }
      updateCartMeta({ coupon_code: code });
      showToast(res.message, "success");
      renderCheckoutPage(root, navigate);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("coCouponApply")?.addEventListener("click", () =>
    tryApplyCoupon(document.getElementById("coCouponInput")?.value)
  );
  document.getElementById("coCouponRemove")?.addEventListener("click", () => {
    updateCartMeta({ coupon_code: "" });
    renderCheckoutPage(root, navigate);
  });

  // Load available & locked coupons list
  apiFetch(
    `/api/coupons/available?restaurant_id=${encodeURIComponent(cart.restaurant_id)}&subtotal=${totals.subtotal}`
  )
    .then((cRes) => {
      const slot = document.getElementById("coAvailCoupons");
      if (!slot) return;
      slot.innerHTML = (cRes.coupons || [])
        .map(
          (c) => `
        <div class="coupon-row-item ${c.eligible ? "" : "is-locked"}">
          <div>
            <strong class="mono" style="font-size:0.82rem;">${escapeHtml(c.code)}</strong>
            <div class="text-muted" style="font-size:0.78rem;">
              ${c.eligible ? `${escapeHtml(c.description)} (Save ${formatINR(c.discount_preview)})` : escapeHtml(c.reason)}
            </div>
          </div>
          ${
            c.eligible
              ? `<button type="button" class="btn btn-outline btn-sm" data-co-pick="${escapeHtml(c.code)}">Apply</button>`
              : `<span class="mono text-muted" style="font-size:0.74rem;">Locked</span>`
          }
        </div>`
        )
        .join("");
      slot.querySelectorAll("[data-co-pick]").forEach((b) =>
        b.addEventListener("click", () => tryApplyCoupon(b.getAttribute("data-co-pick")))
      );
    })
    .catch(() => {});

  document.getElementById("checkoutForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeAddr) {
      showToast("Please add a delivery address first.", "error");
      return;
    }
    const btn = document.getElementById("placeOrderBtn");
    if (btn) btn.disabled = true;

    try {
      const payload = {
        restaurant_id: cart.restaurant_id,
        items: cart.items.map((i) => ({
          menu_item_id: i.menu_item_id,
          qty: i.qty,
          notes: i.notes || "",
          size_label: i.size_label || "",
          addons: i.addons || [],
        })),
        address_id: activeAddr.id,
        coupon_code: getCart().coupon_code || null,
        allergy_note: document.getElementById("coAllergy").value.trim(),
        leave_at_door: document.getElementById("coLeaveDoor").checked,
        scheduled_for: document.getElementById("coSchedule").value,
        payment_method: document.getElementById("paymentMethod").value,
      };
      const res = await apiFetch("/api/orders", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      clearCart();
      celebrateOrderPlaced(res.order.order_code);
      navigate(`/track/${res.order.id}`);
    } catch (err) {
      showToast(err.message, "error");
      if (btn) btn.disabled = false;
    }
  });
}

export async function renderOrdersHistoryPage(root, navigate) {
  const user = getUser();
  if (!user) {
    navigate("/login");
    return;
  }

  root.innerHTML = `
    <div class="container page-wrap">
      <div class="section-header" style="margin-bottom:1rem;">
        <div>
          <p class="eyebrow">ORDER HISTORY</p>
          <h1 class="tb-mixed-headline" style="margin-bottom:0;">YOUR <span class="italic-serif">orders.</span></h1>
        </div>
        <div id="ordersFilterPills" style="display:flex;gap:0.45rem;flex-wrap:wrap;">
          <button type="button" class="pill active" data-ord-filter="all">All</button>
          <button type="button" class="pill" data-ord-filter="active">Active</button>
          <button type="button" class="pill" data-ord-filter="delivered">Delivered</button>
          <button type="button" class="pill" data-ord-filter="cancelled">Cancelled</button>
        </div>
      </div>
      <div id="ordersList" class="grid-2">${renderSkeletonCards(4, "grid-2")}</div>
    </div>
  `;

  try {
    const data = await apiFetch("/api/orders");
    const orders = data.orders || [];
    const container = document.getElementById("ordersList");
    if (!orders.length) {
      container.innerHTML = `
        <div class="card tb-glass-card state-box" style="grid-column:1 / -1;">
          <p class="eyebrow">No Orders Yet</p>
          <p class="text-muted">Place your first Bengaluru order to see live tracking and reorder shortcuts here.</p>
          <a href="/restaurants" data-link class="btn btn-primary btn-sm">Order Something Good</a>
        </div>`;
      return;
    }

    const renderFilteredOrders = (filterMode = "all") => {
      const list = orders.filter((o) => {
        if (filterMode === "active") return !["Delivered", "Cancelled"].includes(o.status);
        if (filterMode === "delivered") return o.status === "Delivered";
        if (filterMode === "cancelled") return o.status === "Cancelled";
        return true;
      });
      if (!list.length) {
        container.innerHTML = `
          <div class="card tb-glass-card state-box" style="grid-column:1 / -1;">
            <p class="eyebrow">No ${escapeHtml(filterMode)} orders</p>
            <p class="text-muted" style="margin:0;">Switch tabs above to view your other orders.</p>
          </div>`;
        return;
      }

      container.innerHTML = list
        .map((o) => {
          const origIdx = orders.indexOf(o);
          const badgeCls =
            o.status === "Delivered" ? "delivered" : o.status === "Cancelled" ? "cancelled" : "active";
          return `
            <article class="card tb-glass-card order-card tilt-card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;">
                <span class="mono" style="font-weight:700;">${escapeHtml(o.order_code)}</span>
                <span class="status-badge ${badgeCls}">${escapeHtml(o.status)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:0.65rem;">
                ${getStatusIconSVG(o.status, badgeCls === "active")}
                <div>
                  <strong style="font-size:1.05rem;">${escapeHtml(o.restaurant_name || "Bengaluru Kitchen")}</strong>
                  <div class="mono text-muted" style="font-size:0.84rem;">${o.items.length} item(s) · ${formatINR(o.total)}</div>
                </div>
              </div>
              ${
                o.coupon_code
                  ? `<p class="mono" style="font-size:0.78rem;color:var(--success-text);margin:0 0 0.35rem;">
                       Coupon ${escapeHtml(o.coupon_code)} · Saved ${formatINR(o.savings || o.discount || 0)}
                     </p>`
                  : ""
              }
              <p class="text-muted" style="font-size:0.82rem;margin:0 0 0.85rem;">
                Delivered to: ${escapeHtml(o.delivery_address?.text || "")}
              </p>
              <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                <a href="/track/${escapeHtml(o.id)}" data-link class="btn btn-primary btn-sm">Open Live Tracking →</a>
                ${
                  user.role === "customer"
                    ? `<button type="button" class="btn btn-outline btn-sm" data-reorder-idx="${origIdx}">Reorder</button>`
                    : ""
                }
              </div>
            </article>`;
        })
        .join("");

      container.querySelectorAll("[data-reorder-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const o = orders[Number(btn.getAttribute("data-reorder-idx"))];
          if (!o || !o.items?.length) return;
          const restStub = { id: o.restaurant_id, name: o.restaurant_name, slug: "" };
          clearCart();
          o.items.forEach((it) => {
            addToCart(
              restStub,
              { id: it.menu_item_id, name: it.name, price: it.price, image_url: it.image_url || "", is_veg: it.is_veg !== false },
              it.notes || "",
              { size_label: it.size_label || "", addons: (it.addons || []).map((a) => a.name), unit_price: it.price }
            );
          });
          showToast("Order items added to basket!", "success");
          openCartDrawer();
        });
      });
    };

    renderFilteredOrders("all");
    document.getElementById("ordersFilterPills")?.querySelectorAll("[data-ord-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll("#ordersFilterPills [data-ord-filter]").forEach((p) => p.classList.toggle("active", p === pill));
        renderFilteredOrders(pill.getAttribute("data-ord-filter") || "all");
      });
    });
  } catch (err) {
    document.getElementById("ordersList").innerHTML = `<p class="text-muted">${escapeHtml(err.message)}</p>`;
  }
}

export async function renderProfilePage(root, navigate) {
  const user = getUser();
  if (!user) {
    navigate("/login");
    return;
  }

  const initials = String(user.name || "TB")
    .trim()
    .split(/\s+/)
    .map((p) => p[0] || "")
    .join("")
    .slice(0, 2)
    .toUpperCase() || "TB";

  root.innerHTML = `
    <div class="container page-wrap">
      <div class="tb-profile-hero">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:1rem;flex-wrap:wrap;">
            <div class="tb-avatar-orb" aria-hidden="true">${escapeHtml(initials)}</div>
            <div>
              <p class="eyebrow" style="margin:0 0 4px;">ACCOUNT HUB · ${escapeHtml(user.role.toUpperCase())}</p>
              <h1 class="tb-mixed-headline" style="font-size:clamp(1.8rem,4vw,2.75rem);margin:0 0 4px;">${escapeHtml(user.name)}</h1>
              <p class="mono text-muted" style="margin:0;font-size:0.86rem;">${escapeHtml(user.email)}</p>
            </div>
          </div>
          <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
            <a href="/orders" data-link class="btn btn-outline btn-sm">My Orders</a>
            <a href="/restaurants" data-link class="btn btn-outline btn-sm">Kitchens</a>
            <button id="profAddAddrBtn" class="btn btn-primary btn-sm" type="button">+ Add Address</button>
          </div>
        </div>
        <div id="profileKpiGrid" class="tb-kpi-grid">
          <div class="tb-kpi-tile"><span class="eyebrow">ORDERS</span><div class="tb-kpi-val" id="profOrderCount">—</div></div>
          <div class="tb-kpi-tile"><span class="eyebrow">COUPON SAVINGS</span><div class="tb-kpi-val" id="profSavingsTotal">—</div></div>
          <div class="tb-kpi-tile"><span class="eyebrow">SAVED ADDRESSES</span><div class="tb-kpi-val" id="profAddrCount">—</div></div>
        </div>
      </div>

      <h2 class="section-title" style="font-size:1.95rem;margin-bottom:1rem;">Saved <span class="italic-accent">addresses</span></h2>
      <div id="profileAddrGrid" class="grid-2">${renderSkeletonCards(2, "grid-2")}</div>
    </div>
  `;

  apiFetch("/api/orders")
    .then((ordRes) => {
      const orders = ordRes.orders || [];
      const countEl = document.getElementById("profOrderCount");
      const savEl = document.getElementById("profSavingsTotal");
      const savedSum = orders.reduce((acc, o) => acc + Number(o.savings || o.discount || 0), 0);
      if (countEl) countEl.textContent = String(orders.length);
      if (savEl) savEl.textContent = formatINR(savedSum);
    })
    .catch(() => {});

  const loadAddresses = async () => {
    const grid = document.getElementById("profileAddrGrid");
    if (!grid) return;
    try {
      const res = await apiFetch("/api/addresses");
      const list = res.addresses || [];
      const addrCntEl = document.getElementById("profAddrCount");
      if (addrCntEl) addrCntEl.textContent = `${list.length} / 10`;
      const addBtn = document.getElementById("profAddAddrBtn");
      if (addBtn) addBtn.disabled = list.length >= 10;

      if (!list.length) {
        grid.innerHTML = `
          <div class="card tb-glass-card state-box" style="grid-column:1 / -1;">
            <p class="eyebrow">Empty Address Book</p>
            <p class="text-muted" style="margin:0 0 1rem;">Save your home or office in Bengaluru for instant checkout.</p>
            <button id="emptyAddAddrBtn" class="btn btn-primary btn-sm" type="button">Add address</button>
          </div>`;
        document.getElementById("emptyAddAddrBtn")?.addEventListener("click", () =>
          openAddressFormSheet({ bounds: res.delivery_zone_bounds, onSaved: loadAddresses })
        );
        return;
      }

      grid.innerHTML = list
        .map(
          (a) => `
        <article class="card tb-glass-card tilt-card" style="display:flex;flex-direction:column;justify-content:space-between;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.4rem;">
              <strong style="font-size:1.1rem;">${escapeHtml(a.label)}</strong>
              ${a.is_default ? `<span class="style-badge style-badge-saffron">Default</span>` : ""}
            </div>
            <p style="margin:0 0 0.25rem;font-weight:600;">${escapeHtml(a.receiver_name)} · <span class="mono">${escapeHtml(a.receiver_phone)}</span></p>
            <p class="text-muted" style="margin:0 0 0.45rem;font-size:0.9rem;">${escapeHtml(a.text)}</p>
            ${a.instructions ? `<p class="mono text-muted" style="font-size:0.78rem;margin:0;">Note: ${escapeHtml(a.instructions)}</p>` : ""}
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.9rem;">
            <button type="button" class="btn btn-outline btn-sm" data-p-edit="${escapeHtml(a.id)}">Edit</button>
            ${!a.is_default ? `<button type="button" class="btn btn-outline btn-sm" data-p-def="${escapeHtml(a.id)}">Set default</button>` : ""}
            <button type="button" class="btn btn-outline btn-sm" data-p-del="${escapeHtml(a.id)}">Delete</button>
          </div>
        </article>`
        )
        .join("");

      grid.querySelectorAll("[data-p-edit]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const addr = list.find((x) => x.id === btn.getAttribute("data-p-edit"));
          openAddressFormSheet({ address: addr, bounds: res.delivery_zone_bounds, onSaved: loadAddresses });
        })
      );
      grid.querySelectorAll("[data-p-def]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          try {
            const out = await apiFetch(`/api/addresses/${encodeURIComponent(btn.getAttribute("data-p-def"))}/default`, {
              method: "POST",
            });
            setSelectedAddressId(out.address.id);
            showToast("Default address updated", "success");
            loadAddresses();
          } catch (err) {
            showToast(err.message, "error");
          }
        })
      );
      grid.querySelectorAll("[data-p-del]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-p-del");
          const target = list.find((x) => x.id === id);
          const others = list.filter((x) => x.id !== id);
          let repId = "";
          if (target?.is_default && others.length) {
            const choices = others.map((o, idx) => `${idx + 1}. ${o.label} — ${o.area}`).join("\n");
            const pick = window.prompt(
              `Pick another address as default before deleting this one:\n${choices}`,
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
            if (getSelectedAddressId() === id) setSelectedAddressId(repId || "");
            showToast("Address deleted", "info");
            loadAddresses();
          } catch (err) {
            showToast(err.message, "error");
          }
        })
      );
    } catch (err) {
      grid.innerHTML = `<div class="card"><p class="text-muted">${escapeHtml(err.message)}</p></div>`;
    }
  };

  document.getElementById("profAddAddrBtn")?.addEventListener("click", () =>
    openAddressFormSheet({ onSaved: loadAddresses })
  );
  await loadAddresses();
}
