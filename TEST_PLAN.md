# TrailBite QA & Test Plan

- **Primary test runner:** `.\.venv\Scripts\python.exe -m pytest backend\tests -v`
- **Database safety:** All automated tests run against an in-memory MongoDB double and mocked SMTP (`FakeAsyncDatabase`); production MongoDB Atlas and real emails are **never** touched.
- **Tooling notes:** `pytest-cov` (`--cov`) and `playwright` are not currently installed in `.venv`, so coverage percentages and automated headless browser checks at 360px/desktop are marked `Skipped` / `Manual` until installed outside the sandbox.

| Feature | Area | Test Type | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Test plan, `pytest.ini`, shared in-memory fixtures & `BUGS.md` | Setup | Tooling | Passed | Shared fixtures in `backend/tests/conftest.py`; never touches Atlas or SMTP |
| Coverage reporting (`--cov`) & Playwright (360px / desktop) | Setup | Browser / Tooling | Skipped | `pytest-cov` and `playwright` not installed in `.venv` |
| Customer-only signup, duplicate verified & unverified re-signup, SMTP rollback | A · Auth | API | Passed | Verified in `test_area_a_auth.py` & `test_api.py` |
| Email OTP (correct, wrong counter, 5-attempt lockout, 5-min expiry, 60s resend timer) | A · Auth | API | Passed | Single-use hashed OTP + `Retry-After` header verified |
| Login (verified roles, wrong password generic error, unverified/inactive block, 5-fail lockout & dynamic window msg) | A · Auth | API | Passed | Verified `AUTH-01` fix (`900s -> 15 minutes`, `60s -> 1 minute`) |
| Forgot & reset password (unknown email silent, inactive user blocked, verify-code step, single-use reset, lockout cleared) | A · Auth | API | Passed | Old password rejected after reset; new password logs in |
| Blocked access without login, expired/tampered JWT rejected (`401`), public legal routes stay `200` | A · Auth | API | Passed | Verified across auth, restaurants, orders, addresses, coupons, admin |
| Role redirects (`customer`, `restaurant`, `delivery`, `admin`) & client logout token clear | A · Auth | Static / Manual | Passed (Static) / Skipped (Browser) | `roleHomePath`, `PUBLIC_PATHS`, and `logout()` verified in `app.js`/`auth.js`/`api.js`; live UI interaction needs Playwright or manual browser |
| Dijkstra vs A*, unreachable nodes, Geohash widening, Min-Heap, Trie, HashMap, State Machine | B · DSA | Unit | Passed | 6 new tests in `test_area_b_dsa.py` + 13 in `test_dsa.py` (`0` failures) |
| Restaurant list, filters, sort, pagination, menu categories, veg mode, autocomplete, empty states | C · Catalogue | API | Queued | Waiting for `"next"` |
| Basket add/remove/limits/variants/replace-rule/persistence/price-sync/tamper guard | D · Basket | API | Queued | Waiting for `"next"` |
| Coupons (all rules, single coupon, atomic last use, cancel restore, rate limit, admin CRUD) | E · Coupons | API | Queued | Waiting for `"next"` |
| Addresses (CRUD, max 10, validation, out-of-zone reject, ownership, immutable snapshot) | F · Addresses | API | Queued | Waiting for `"next"` |
| Checkout & orders (bill math, distance fee, atomic driver claim, reorder, ratings, receipt) | G · Checkout | API | Queued | Waiting for `"next"` |
| Live tracking (ETA, timestamps, WS ownership, catch-up, demo mode, OTP hash, late states) | H · Tracking | API / WebSocket | Queued | Waiting for `"next"` |
| Staff dashboards & RBAC isolation | I · Dashboards | API | Queued | Waiting for `"next"` |
| Profile, account export/delete, points & tiers | J · Profile | API | Queued | Waiting for `"next"` |
| Unique features (mood, spin, on-time promise, scratch card, streaks, group/scheduled) | K · Unique | API | Queued | Waiting for `"next"` |
| Security (NoSQL injection payloads, XSS escaping, IDOR, JWT, rate limits, CORS, logs) | L · Security | API | Queued | Waiting for `"next"` |
| Performance & reliability (50 concurrent orders, 100 WS clients, offline, Atlas failure) | M · Performance | Load / API | Queued | Waiting for `"next"` |
| UI & accessibility (360px scroll, 44px targets, keyboard nav, contrast, dark/light, 404/offline) | N · UI & A11y | Browser / Manual | Queued | Waiting for Playwright or manual pass |
