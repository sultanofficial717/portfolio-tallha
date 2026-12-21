# Portfolio QA Audit Report — Talha Rehman

- **Site:** https://portfolio-tallha-olive.vercel.app/
- **Repo:** `sultanofficial717/portfolio-tallha` (branch `main`)
- **Audit date:** 21 Dec 2026
- **Scope:** full functional / logic / security / performance audit, S&P Global
  data-engineering tailoring, and Experience Gallery + ImageKit rebuild.
  Production data was not modified; no destructive tests were run against
  production. Live verification results are recorded in section B.4.

---

## A. Project Overview

### Architecture (after this change)
| Layer | Implementation |
|---|---|
| Frontend | Static multi-page site: `index.html` (portfolio + case-study modal + voice agent), `gallery.html` (filterable photo stacks + lightbox), `admin.html` (gallery manager), `404.html`. Vanilla CSS/JS, GSAP via CDN, Vapi voice SDK via CDN, Google Fonts. |
| Build | `scripts/build.mjs` copies a **public allowlist** into `dist/`; Vercel serves `dist/`. Repo internals (legacy Jekyll `_includes/_layouts/_data`, Next remnants in `app/`+`components/`, `docs/`, `portfolio.txt`, server code) are **not deployed**. |
| Backend | Vercel serverless functions: `api/gallery.js`, `api/imagekit-auth.js`, `api/admin-verify.js`, sharing `lib/gallery-core.js`. Local dev (`server.js`) runs the identical handlers plus an allowlist static server. |
| Data | Gallery events: JSON stored on ImageKit (`/portfolio-gallery/gallery.json`) once configured; bundled seed `data/gallery-data.json` (11 events) otherwise. Photos: browser → ImageKit direct signed upload (`/portfolio-gallery/uploads/`). No database. |
| Auth | Single admin password in server env var `ADMIN_PASSWORD`, verified server-side (constant-time compare), sent as `x-admin-password` header, kept only in `sessionStorage`. No credentials in page code. |
| Third parties | ImageKit (storage/CDN), Vapi (voice agent, public key in client by design), GSAP/ScrollTrigger (cdnjs), Google Fonts, Credly/GitHub/LinkedIn/HackerRank links. |

### Pages, features, roles
- **Visitor:** hero/stats, about, stack, experience, 6 project case-study
  modals, community + certifications, contact/social links, CV download,
  mobile drawer nav, scroll progress, particle/cursor effects, voice agent
  (Vapi WebRTC with speech-synthesis fallback + local knowledge base).
- **Gallery visitor:** category filters (All/Events/Research/Agency/Journey)
  with counts, photo-stack cards, fullscreen lightbox (prev/next, thumbnails,
  keyboard, wheel), facts/actions per event, voice widget.
- **Admin (Talha):** password login, add/edit/delete events, multi-photo
  upload (drag-drop/browse/URL), cover/reorder/remove photos, restore seed,
  stats. Saves publish to ImageKit for all visitors.
- **Dead/legacy code (reported, not deleted):** Jekyll remnants
  (`_config*.yml`, `_data/`, `_includes/`, `_layouts/`, `_scss/`, `old.html`,
  `css/main.css`, `js/main.js`, `gulpfile.js`), Next/Originkit remnants
  (`app/`, `components/originkit/`, `public/` duplicates), `gallery.html`
  duplicates in `build/` (sparse-excluded), unused npm deps
  (tailwind/motion/postcss — not imported by live code). None of it is in the
  deploy allowlist anymore. Deleting it is a safe follow-up Talha can approve.

---

## B. Testing Summary

### B.1 Automated regression suite (`npm test`, node:test, zero deps)
**34 tests, 34 passed, 0 failed.** Covers: ImageKit HMAC-SHA1 signature,
upload-auth expiry/token uniqueness, constant-time compare, gallery schema
validation (base64 rejection, duplicate IDs, `javascript:` URLs, action-URL
filtering), all three API handlers (seed fallback, 503 unconfigured, 401
wrong password, 400 invalid payload, 405 method, private key never returned),
mocked ImageKit save (basic-auth format, overwrite flags) and read
(cache-busting, 404→seed), content consistency (typos/stale dates/figures
banned, current facts present, no fabricated BigQuery/Snowflake/Databricks/
years-of-experience claims), anchors resolve, no duplicate IDs, stack
icon↔label matching, referenced assets exist in repo tree, `rel=noopener`,
no hardcoded credentials, no private keys in live files, XSS escaping sinks,
server traversal protection, vercel.json routing, build allowlist.

### B.2 Local runtime probes (server actually run)
- **23 path probes:** `/`, index/gallery/admin (clean + `.html`), 404,
  seed JSON, favicon, CV PDF, robots, sitemap → 200 with correct
  content-types. `/server.js`, `/portfolio.txt`, `/package.json`, `/.env`,
  `/.git/config`, `/../server.js`, `/%2e%2e/server.js`, `/img/../server.js`,
  unknown page → 404. **All as expected.**
- **API probes (unconfigured):** `GET /api/gallery` → 200 seed,
  `configured:false`; admin-verify → 503 naming missing env vars;
  legacy `POST /api/upload` → 410 with explanation; `DELETE /api/gallery`
  → 405; `POST /index.html` → 405.
- **API probes (fake ImageKit env, real ImageKit endpoint):** verify OK →
  200; wrong password → 401; imagekit-auth → signed params (signature shape
  verified, private key absent); gallery GET → seed fallback (fake account
  404); gallery POST save → **502 with ImageKit's real error message**
  ("Your account cannot be authenticated") — failure is explicit, never a
  fake success. This exercised the real upload endpoint's error path without
  touching production data.
- **JS syntax:** all 3 inline page scripts + 6 Node files parse clean.
- **Build:** `node scripts/build.mjs` → 10 allowlisted entries in `dist/`
  (warning only for sparse-excluded `img/`, present in the real repo).
- **External links:** GitHub, Credly, HackerRank, HAT, Tajmirul attribution,
  font CSS, all 5 CDN scripts → 200. LinkedIn → 999 (LinkedIn anti-bot
  response to automated checks; URL is the one Talha supplied — **not**
  verified by fetch). Font preconnect roots → 404 as expected.

### B.3 Blocked / not executed (never marked as passed)
| Item | Why |
|---|---|
| Live ImageKit upload + save + cross-visitor visibility | No ImageKit account/env vars yet (Talha setup, section F). Code paths tested with mocks + real-endpoint error path only. |
| Browser visual/console testing, responsive screenshots | No headless browser or jsdom installed in this environment. Responsive verified by CSS breakpoint review only (index: 13 media queries, 480–1024px; gallery/admin have mobile layouts + viewport meta). |
| Voice agent live call | Would consume Vapi production assistant usage; code-reviewed + SDK URLs verified reachable only. |
| `npm audit` | Registry audit endpoint returned 403 (managed-registry policy). Dependencies are unused by live code; see E. |
| LinkedIn URL fetch | 999 anti-bot (above). |

### B.4 Live verification after deploy
Commit `c605933d76db68f2df3af5cc32d6d8078f965268` pushed to `main`
(19 files); Vercel deployed within ~1 minute. Verified live:
- `/` serves the new title "Talha Rehman — Data & AI Engineer | Python, SQL,
  Backend APIs", May 2027 / TechFusion figure (later confirmed as 500+ students and professionals) / Google Developers Group
  Islamabad present, old typo absent; security headers present (CSP subset,
  X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy).
- `/gallery`, `/admin`, `/data/gallery-data.json`, `/talha-cv.pdf`,
  `/robots.txt`, `/sitemap.xml`, stack icon and an existing gallery photo
  → 200. Admin page contains no demo credentials.
- `GET /api/gallery` → 200 JSON, `source: "seed"`, `configured: false`,
  11 events (correct graceful degradation before ImageKit setup).
- `POST /api/admin-verify` → 503 naming the missing env vars.
- `/server.js`, `/portfolio.txt`, `/package.json`, `/docs/QA_AUDIT_REPORT.md`,
  unknown page → 404 (repo internals no longer public; before this change
  `/server.js` and `/portfolio.txt` returned 200 and `/api/gallery` 404).

### B.5 Round-2 fixes — LOCAL ONLY, push blocked
Issues #13–#14 below were fixed and tested locally (34/34) after the live
deploy above. The connector push of those 5 files failed once with
`403 Resource not accessible by integration` (GitHub App contents
permission) and was not retried. They are packaged for manual upload in
`portfolio-round2-changed-files.zip`; live verification of round 2 is
pending Talha's upload + Vercel redeploy. Everything in B.4 remains live.

---

## C. Issues Found & Fixed

Severity key: Critical = security/data-loss, High = broken feature,
Medium = wrong content/UX, Low = polish.

| # | Sev | Issue (root cause) | Fix | Verification |
|---|---|---|---|---|
| 1 | Critical | **Hardcoded demo admin credentials** printed on public `admin.html`, checked client-side; anyone could "log in". With uploads this would have meant public write access. | Removed entirely. Server-side `ADMIN_PASSWORD` check (`/api/admin-verify`, constant-time, rate-limited), password only in `sessionStorage`, 401 handling. | Tests: no credential strings in page; 401/503 probes. |
| 2 | Critical | **Repo internals publicly served** on Vercel (verified live: `/server.js` and `/portfolio.txt` returned 200 — the latter contains enrollment number and agent knowledge base). Cause: `outputDirectory: "."`. | Allowlist build to `dist/`; local server mirrors allowlist. | Build output listing; local probes 404 for internals; live re-check in B.4. |
| 3 | High | **Gallery upload/save never worked in production.** `server.js` doesn't run on Vercel static hosting; `/api/gallery` returned 404 HTML live; admin fell back silently to base64 in `localStorage` and showed "synced successfully" even when POST failed. Visitors never saw admin changes. | Vercel serverless API + ImageKit storage (photos direct-upload with signed params, progress/retry/compression/validation; metadata JSON on ImageKit with cache-busted reads; seed fallback). Every failure now surfaces an explicit error; save only reports success on server confirmation; delete/edit roll back on failure. | Handler tests + mocked ImageKit + real-endpoint error probe. Live upload blocked on env setup (F). |
| 4 | High | **Stale per-browser gallery:** gallery page rendered `localStorage` copy first, so visitors/admin saw different data indefinitely. | Server is source of truth; localStorage authority removed from gallery + admin. Focus-refresh throttled to 15s. | Code + tests (no localStorage in admin). |
| 5 | High | **Stored XSS sinks:** gallery/admin interpolated event title/desc/tags/facts/actions/image URLs into `innerHTML` unescaped. | `escapeHtml` on all user-entered fields, `isSafeUrl` allowlist (blocks `javascript:`/`data:`), server-side validation mirrors it, base64 images rejected on save. | Tests for sinks + validation. |
| 6 | Medium | **Path traversal / unsafe static server:** old `server.js` joined URL path directly, CORS `*`, unauthenticated base64 upload writing to disk, no body limits. | Allowlist + normalization + hidden-file block, no CORS wildcard, upload endpoint removed (410), JSON body cap 1MB, correct 404/405. | 23 path probes incl. traversal variants. |
| 7 | Medium | **Catch-all route** in vercel.json rewrote unknown paths to `index.html`, swallowing `/api/*` and masking real 404s. | Removed legacy `routes`; cleanUrls + real `404.html`; API functions reachable. | vercel.json test; live `/api/gallery` check in B.4. |
| 8 | Medium | **Content contradictions:** medical-foot 5000+ vs 500+; TechFusion 350+/400+ and "upcoming"/"organizing 2026" after it ran; internship dates vs CV (Cradle, CoEAI, FAST-NUCES); graduation Jul 2027 vs confirmed May 2027; DSPD "Elsevier major revision / no published papers" vs CV "presented at FIT 2026"; LinkedIn URL mismatch; og:url pointing at GitHub Pages. | Aligned everywhere (pages, seed JSON, agent knowledge base, README, sitemap/robots): initially 500+ samples / 500+ participants — corrected 2026-12-21 after Talha confirmed the true figures: 5000+ medical-foot images, TechFusion 2025 & 2026 with 500+ students and professionals, CV dates, May 2027, FIT 2026 presented + manuscripts "in preparation", current LinkedIn, production og/sitemap URLs. | Consistency tests ban the old strings. Figures confirmed by Talha 2026-12-21 (see F.2); site updated to 5000+ images / 500+ students and professionals. |
| 9 | Medium | **Stack icons mismatched labels** (Python badge loaded `js.png`, PyTorch→React, etc.). No Python/PyTorch icon files exist in repo. | Stack reorganized for data/backend role; badges use correct existing icons (PostgreSQL, JS, TS, Next, React, Git, Docker) or text-only. | Icon↔label test. |
| 10 | Medium | **Typos:** "Google Deveoper Group", "an member", HAT paragraph (`produt/concpet/realated`), voice greeting "specifc". | Rewritten. | Banned-string tests. |
| 11 | Low | `target="_blank"` without `rel=noopener`; burger `aria-expanded` never toggled; gallery had no loading/error state; modal year defaulted to hardcoded 2026; immutable 1-year cache also covered gallery uploads; `Permissions-Policy: microphone=*`; deprecated `X-XSS-Protection`. | All fixed: rel added, aria sync, loading/error+retry states, cache split (immutable only tech/logo/projects, gallery 1d+swr), `microphone=(self)`, CSP subset (`frame-ancestors/base-uri/object-src/form-action`), admin `noindex/no-store`. | Tests + header review. |
| 12 | Low | Sitemap/robots pointed at old GitHub Pages domain; admin indexable. | Production domain, `/admin` + `/api/` disallowed, `X-Robots-Tag` on admin. | File review. |

| 13 | High | **Unguarded GSAP:** if the cdnjs script failed, the single inline script died and the preloader overlay trapped the page; ScrollTrigger was loaded/registered but never used; a GitHub stars fetch targeted non-existent elements on every load. | GSAP no-op stub + 3.5s preloader fallback on both pages, ScrollTrigger removed, dead fetch removed, voice temperature 2 → 0.7. | Regression tests + syntax checks. |
| 14 | Medium | **Keyboard traps:** closed mobile drawer links stayed focusable off-screen (no visibility/Escape); project-row Space scrolled the page; voice chips were clickable spans; gallery cards were click-only; lightbox wheel skipped many photos per gesture; modal `<img src="">` fired a junk request. | Drawer visibility transition + Escape-to-close + aria-expanded sync; Space preventDefault; chips are real buttons; gallery cards focusable with Enter/Space; wheel throttled (350ms); empty src removed; local dev server binds 127.0.0.1 by default. | Regression tests. |

### S&P Global tailoring (truthful)
Headline/meta/about/stack/experience reframed to data pipelines + backend
APIs: Python/SQL/PostgreSQL, FastAPI REST, ETL/dedup/filtering at ~490K→~30K
scale merged with market data, OOP/DSA + DBMS coursework, Git/GitHub code
review + CI, GenAI coding tools, Agile-style delivery, open-source
contributions. **Not claimed:** 2–4 years experience (role's basic
qualification — Talha is final-year, flagged to him), BigQuery/Snowflake/
Databricks, C#, CI/CD expertise beyond GitHub PR/CI experience, 1+ year
Copilot. A test guards against those strings appearing.

### PulseGrid slot
A marked slot comment sits at the top of Selected Projects in `index.html`
for the PulseGrid data-fabric card, to be added in a follow-up commit once
that repo is verified live, using its real metrics. It is **not** linked or
described on the portfolio yet.

---

## D. Security Findings

Fixed: hardcoded credentials (#1), public repo internals (#2), stored XSS
(#5), traversal/CORS/unauthenticated upload (#6), cache/header hardening
(#11). Secrets scan of live files: no private keys/API secrets found. Vapi
public key + assistant ID in client code are public-by-design identifiers
(restrict by domain in the Vapi dashboard if available — recommended).
Admin password travels as a header over HTTPS and lives in `sessionStorage`
(tab-scoped); rate limiting is best-effort per serverless instance, so a
long unique `ADMIN_PASSWORD` matters. ImageKit private key is server-only;
upload signatures are single-use, expire in 30 min, and are minted only
after admin auth. Remaining: unpinned `@latest` Vapi CDN bundles (two
different bundles on index, ~604KB) — pin versions or lazy-load on first
voice click (not changed here to avoid breaking the voice feature blind);
full CSP not applied because inline scripts/styles + Vapi/WebRTC origins
need careful allowlisting with live testing.

## E. Performance Findings

- `index.html` 139KB inline (CSS+JS+agent KB), gallery 66KB, admin 47KB —
  acceptable for a portfolio, but index also loads GSAP (~115KB) and **two**
  Vapi bundles (~604KB total) up front. Lazy-loading voice SDK on first
  click is the biggest easy win (deferred, see D).
- Existing gallery photos in-repo are large (largest cover ~15MB, several
  2–4MB) and served as-is with lazy loading. New uploads are compressed
  client-side (max 1920px, JPEG q0.85) and delivered via ImageKit
  transformations (`tr=w-900/1600,q-80,f-auto`). Migrating existing covers
  to ImageKit after setup would cut gallery weight dramatically.
- Fonts: 3 families, multiple weights, `display=swap`, preconnect — fine.
- Caching: HTML revalidates, static tech/logo/project images immutable 1y,
  gallery images 1d + stale-while-revalidate, API `no-store`.
- npm deps (tailwind/motion/postcss) are unused by live code but still
  installed by Vercel; removing them + lockfile is a safe follow-up
  (`npm audit` itself was blocked by registry policy, B.3).

## F. Remaining Problems / Blocked on Talha

1. **ImageKit + env vars (required for uploads/saves):** create free
   ImageKit account → Developer options → API keys → copy public key,
   private key, URL endpoint → Vercel project → Settings → Environment
   Variables → add `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`,
   `IMAGEKIT_URL_ENDPOINT`, `ADMIN_PASSWORD` (Production) → redeploy →
   test `/admin` upload + save, check `/gallery` in a private window.
   Step-by-step also in README. Do not paste keys in chat.
2. **Figures — RESOLVED 2026-12-21:** Talha confirmed TechFusion =
   500+ students and professionals joined, and medical-foot dataset =
   5000+ images (the audit's initial alignment to 500+ samples was wrong;
   the original experience section's 5000+ was correct). Site, gallery
   seed, agent KB and tests updated accordingly. Still open: DSPD status
   (FIT 2026 presented per CV vs older Elsevier-major-revision text).
3. **CV PDF** (`talha-cv.pdf`) still says Jul 2027 — replace with corrected
   CV when ready; portfolio text now says May 2027.
4. **Gallery.json version limit:** each save creates a new ImageKit file
   version (max 100/file). After ~100 saves, delete old versions in the
   ImageKit media library. Reads cache-bust with `?v=<timestamp>` because
   ImageKit CDN caches files up to 1 year by default.
5. **Follow-ups not done:** PulseGrid card (slot left, awaiting verified
   repo), delete legacy Jekyll/Next remnants (the dead `_includes/` still
   contains the original template author's name/email — no longer deployed,
   but should be deleted from the repo) + unused deps, pin/lazy-load Vapi
   bundles, migrate existing gallery covers to ImageKit, full CSP with
   live testing, visual/responsive browser pass.
6. **Vapi mismatch:** index and gallery use different Vapi public
   key/assistant ID pairs and different SDK builds; at most one is the
   intended assistant and gallery likely always falls back to speech
   synthesis. Talha should confirm which assistant is live, then unify +
   pin one official SDK version and domain-restrict the key.

## G. Final Quality Assessment

**Functionally stable but needs improvement — ready pending ImageKit env
setup.** Content, gallery rendering, API error handling, security fixes and
the deploy pipeline are tested (34/34 automated + local runtime probes).
The one unproven path is a real ImageKit upload/save, which is blocked
solely on Talha's account/env vars; until then the site degrades honestly
(seed gallery, explicit admin errors) instead of faking success.
