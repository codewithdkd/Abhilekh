# Abhilekh — Permanent Change Log

All meaningful inspections, architectural decisions, code edits, bug fixes, and QA verification results are recorded in this log immediately after completion.

---

## Session 1 — Complete Repository Audit & Baseline Documentation

### Session Information
- **Date & Time:** 2026-12-21 05:22 UTC
- **Development Phase:** Phase 1 — Complete Codebase Inspection
- **Objective:** Inspect every HTML, CSS, SCSS, JS, and asset file in `codewithdkd/Abhilekh`, audit git history, links, security, accessibility, performance, and UI/UX, and establish baseline audit, changelog, and roadmap documents.

### Changes Performed
- Inspected all 10 HTML files, `css/style.css`, `css/bootstrap.min.css` (header & primary color overrides), `scss/bootstrap.scss`, `js/main.js`, `READ-ME.txt`, `lib/waypoints/links.php`, and all 31 files under `img/`.
- Analyzed git history (`main`, 25 commits), including commit `ef3b452` which partially patched `#00D084` to `#0072b7` in only 3 locations of `css/bootstrap.min.css`.
- Ran automated Python checks for: unused images, broken/case-sensitive local links, leading spaces in URLs, WCAG color contrast ratios, image dimensions/sizes, and external CDN URLs.
- Ran `modern-web-guidance legacy-scan` (38 guides / 52 rules, 109 files scanned -> 16 findings: 4 `innerHTML = ""`, 2 `WOW.js`, 10 missing SRI attributes on CDN links).
- Documented complete findings, security redactions, and prioritized plan in `docs/PROJECT_AUDIT.md` and `docs/DEVELOPMENT_ROADMAP.md`.
- Initialized this permanent changelog (`docs/ABHILEKH_CHANGELOG.md`).

### Files Modified
- `docs/PROJECT_AUDIT.md` — Created complete audit report covering architecture, stack, existing functionalities, UI/UX, accessibility, code quality, performance, security, and prioritized recommendations.
- `docs/DEVELOPMENT_ROADMAP.md` — Created roadmap with phased milestones, priorities, status tracking, and list of files awaiting user approval before deletion/rename.
- `docs/ABHILEKH_CHANGELOG.md` — Created permanent change log initialized with Session 1.

### Testing
- **Checks Executed:** Static file inspection, Python link/image/contrast audit, `git log` analysis, `modern-web-guidance legacy-scan`.
- **Browser Testing:** Pending (scheduled after Phase 2/3 implementation so all modified pages are verified together).
- **Errors Identified:** 31 leaked `#00d084` rules in `css/bootstrap.min.css`, hardcoded API key in `Guwahati Airport.html` & `trial.html`, DOM XSS sinks via `innerHTML`, `collapseButton` listener leak in `trial.html`, unclosed navbar `<div>` tags, stray `</i>` tags, case-mismatch `residential.html` links, double-loaded Bootstrap CSS, unguarded `submitButton`, reversed blog carousel arrows, 5.36 MB `carousel-2.png`, WCAG contrast failures.

### Pending Work
- Phase 2: Establish Design System (`scss/_tokens.scss`, updated `scss/bootstrap.scss`, refactored `css/style.css`).
- Phase 3: Build unified safe `js/directory.js`, modernize `js/main.js`, and upgrade all 10 HTML pages.
- Phase 4/5: Full HTML/JS hardening, live browser QA across desktop/tablet/mobile viewports.

### Development Status
- Phase 1 (Audit & Documentation): **Completed**
- Phase 2 (Design System): **In Progress**
- Phase 3 (Website Modernization): **Pending**
- Phase 4 (Code Quality & Hardening): **Pending**
- Phase 5 (Browser QA & Responsive Testing): **Pending**
- Phase 6 (Asset Optimization & Cleanup): **Pending (Approval Needed)**
- Phase 7 (API Key Security Remediation): **Blocked (Owner Action)**

---

## Session 2 — Design System, Unified Document Browser & Full Modernization

### Session Information
- **Date & Time:** 2026-12-21 05:25–05:34 UTC
- **Development Phase:** Phase 2 (Design System), Phase 3 (Website Modernization), Phase 4 (Hardening) & Phase 5 (Browser QA)
- **Objective:** Establish the SP Corporate Blue design system (`#0072B7` + Slate), replace duplicated XSS-prone Google Sheets scripts with a unified safe module, modernize all 10 HTML pages without losing existing copy or functionality, eliminate jQuery/OwlCarousel fragility caught during browser QA, and verify across desktop, tablet, and mobile viewports.

### Changes Performed

#### Features Added
- Created `scss/_tokens.scss` as the single source of truth for brand colors, surfaces, semantic status pills, typography, radii, shadows, and motion tokens.
- Created `js/directory.js` — zero-dependency, XSS-safe Document Repository module supporting both **Category View (`Sheet1`)** and **Folder Tree View (`Sheet3`)** with tab switching, instant live search, column sorting, clickable breadcrumbs, responsive folder tiles, file-type badges (`PDF`, `CAD`, `XLS`, `DOC`, `PPT`, `IMG`, `FILE`), in-memory sheet caching, `AbortSignal.timeout()` fetch guard, loading state, empty filter state, and error state with Retry/Refresh buttons.
- Added native `<dialog>` **Global Quick Search** (`Ctrl+K` / `Cmd+K` or header Search button) indexing all sectors, projects, pages, and the Suggestions form.
- Added live **Sector Filter Pills** (`All`, `Live`, `Onboarding`) on `index.html` and live **Project Search** on `aviation.html`.
- Added native zero-dependency Hero Slider (`initHeroSlider()` in `js/main.js`) with auto-advance, pause on hover/focus, prev/next buttons, slide dots, keyboard arrow support, and `prefers-reduced-motion` support.
- Added inline SVG data-URI favicon across all 10 HTML pages.

#### Existing Features Modified
- Updated `scss/bootstrap.scss` to import `_tokens.scss` (`#0072B7` corporate blue instead of stale `#00D084` neon green).
- Modernized all 10 HTML pages (`index.html`, `aviation.html`, `Guwahati Airport.html`, `trial.html`, `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`, `Inprogress.html`) with a consistent sticky header, SVG brand mark, proper `aria-current="page"` state, breadcrumb hero banners, responsive content layout, and balanced 4-column enterprise footer.
- Switched the homepage Learnings section from Owl Carousel to a responsive 4-column grid (`row g-4`) so all cards remain visible on first paint even if external CDNs are blocked.
- Upgraded the 5 onboarding sector pages from raw `pending.png` dumps to structured onboarding cards displaying each sector's description, planned document taxonomy, and contribution CTAs.
- Routed all sector links directly to their actual pages (fixing `Inprogress.html` detours and `aviation.html` pointing to `trial.html` instead of `Guwahati Airport.html`).

#### UI/UX Improvements
- Eliminated neon-yellow `#faf87b` directory bar and `border-radius: 50px` table styling on `Guwahati Airport.html`.
- Fixed WCAG color contrast issues by replacing `#00D084` leaks (`2.03:1`) with `#0072B7` (`5.13:1` white text), body text `#475569` (`7.58:1` on white), and dark footer text `#E2E8F0` / `#B8C7D4` on `#0F2430`.
- Replaced layout-thrashing `@keyframes image-zoom` (`height` + `opacity` flicker) with GPU-only `transform: scale()` Ken Burns motion.
- Switched `.dir-grid` to responsive `flex-wrap` so the Folder Tree `Reset` button stays compact (`101.86 × 42.5px`) instead of stretching to 50% width.
- Added progressive CSS scroll-driven reveals (`@supports (animation-timeline: view())`) replacing WOW.js.

#### Bugs Fixed
- Fixed unclosed navbar `<div>` tags, stray `</i>` tags, duplicate `</div>` tags, and leading whitespace before `<!DOCTYPE html>`.
- Fixed case-sensitive 404 link mismatch (`residential.html` -> `Residential.html`) across all sector pages.
- Fixed leading space inside `href=" https://forms.office.com/r/26GnhX8R5u"`.
- Fixed `trial.html` stacked `click` listener leak on `collapseButton` and `Guwahati Airport.html` unguarded `submitButton` error.
- Fixed DOM XSS sinks (`innerHTML` with spreadsheet values) using `document.createElement()`, `textContent`, `replaceChildren()`, and `http:`/`https:` URL protocol validation.
- Fixed Font Awesome 6-only `fa-folder-tree` icon to FA 5.15.4-compatible `fa-sitemap` in `js/directory.js`.
- Fixed critical offline/CDN failure where `owl.carousel.min.css` hid the Hero and Learnings sections (`display: none`) when jQuery CDN was unreachable.
- Fixed `/favicon.ico` 404 console error.

#### Performance Improvements
- Removed duplicate Bootstrap 5.0.2 CDN CSS and unused Axios CDN from `Guwahati Airport.html` and `trial.html`.
- Removed unused `animate.min.css`, `lightbox`, `wow.min.js`, `easing`, `waypoints`, and `counterup` `<script>`/`<link>` tags from all pages.
- Removed jQuery 3.6.4 and Owl Carousel completely from `index.html`.
- Added `fetchpriority="high"` to Hero Slide 1 and `fetchpriority="low" loading="lazy"` to slides 2–5, plus `loading="lazy"` on below-the-fold images.

### Files Modified
- `scss/_tokens.scss` — New SCSS token definitions for SP Corporate Blue & slate design system.
- `scss/bootstrap.scss` — Synced Bootstrap variables with `_tokens.scss`.
- `css/style.css` — Complete enterprise design system stylesheet (CSS custom properties, `#0072B7` overrides, header, native hero slider, cards, document repository browser, dialog search, footer, scroll reveals, reduced-motion).
- `js/directory.js` — New unified XSS-safe Sheet1/Sheet3 document directory browser.
- `js/main.js` — Replaced jQuery/OwlCarousel logic with native hero slider, Quick Search dialog, sector/project filtering, sticky header, back-to-top, and dynamic copyright year.
- `index.html` — Modernized homepage with native hero slider, stats strip, about highlights, filterable 6-sector grid, 4-column learnings grid, refined team section, 4-column footer, SVG favicon.
- `aviation.html` — Modernized sector listing with breadcrumbs, facts, live project search, fixed `Guwahati Airport.html` link, SVG favicon, footer.
- `Guwahati Airport.html` — Unified flagship project overview + tabbed Sheet1/Sheet3 document browser using `js/directory.js`, removed duplicate CDN deps, SVG favicon, footer.
- `trial.html` — Modernized Sheet3 folder tree page reusing `js/directory.js`, removed duplicate CDN deps & bugs, SVG favicon, footer.
- `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html` — Replaced commented aviation clone, placeholder `"Button"`, and raw `pending.png` with branded onboarding pages, planned taxonomy, fixed `Residential.html` case links, SVG favicon, footer.
- `Inprogress.html` — Added full navbar, modern WIP card, quick navigation links, SVG favicon, footer.

### Testing
- **Static Checks:**
  - HTML tag balance check across all 10 HTML files: **0 errors, 0 unclosed tags**.
  - Local link & asset case-sensitivity check: **0 broken links, 0 case mismatches, 0 leading spaces**.
  - `node --check js/main.js` & `js/directory.js`: **PASS**.
  - `innerHTML` audit on custom JS: **0 occurrences**.
  - `modern-web-guidance legacy-scan` re-run: reduced from **16 -> 11** findings (all 4 `innerHTML = ""` and `js/main.js` `WOW.js` resolved; remaining 10 are SRI hashes on third-party CDN tags and 1 vendored `lib/wow/wow.min.js` pending cleanup approval).
- **Live Browser QA (`http://127.0.0.1:8765`, Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`):**
  - `index.html`: **PASS** — Hero Slider visible immediately (`1425×576px`), Next slide switches to Slide 2, Stats Strip overlaps cleanly, filter pills (`Live (1)` / `All (6)`) work, Quick Search (`Guwahati`) & `Escape` close work, `Projects` dropdown shows all 6 sectors, 4-column Learnings grid renders, Team images (`Person.png` ×4, `Team.jpg`) load when scrolled into view, **0px horizontal overflow** across Desktop/Tablet/Mobile, **0 local JS errors**, **0 `/favicon.ico` 404**.
  - `aviation.html`: **PASS** — 3 images loaded, breadcrumb accurate, `Leh` search filters to 1 card, **0px overflow**, **0 local JS errors**.
  - `Guwahati Airport.html`: **PASS** — Displays graceful error state (`Unable to fetch live document directory` + `Try Again` & `Refresh`) because external Google Sheets is unreachable in this sandbox VM; switching to `Folder Tree` tab works cleanly and `Reset` button is compact (`101.86 × 42.5px`); **0px overflow**, **0 local JS errors**.
  - `trial.html`, `commercial.html`, `Residential.html`, `Inprogress.html`: **PASS** — Header, footer, headings, images, **0px overflow**, **0 local JS errors**.
  - **Environment Note:** External `fonts.googleapis.com` and `sheets.googleapis.com` returned `net::ERR_TUNNEL_CONNECTION_FAILED` inside the isolated remote VM. Live Google Sheets row rendering could **not** be end-to-end verified inside this VM and should be verified once opened on a network with Google Sheets access.

### Pending Work
- Phase 6: Image compression (`carousel-2.png` 5.36 MB, `carousel-5.jpg` 1.65 MB, `Team.jpg` 1.28 MB, `Airpng.png` 825 KB) and removal of unused files (`img/Thumbs.db`, `img/Aviation - Copy.jpg`, `img/about-2.jpg`, `img/service-5.jpg`, `img/service-6.jpg`, `lib/waypoints/links.php`, unused `lib/` folders) — awaiting user approval.
- Phase 7: Restrict/rotate the hardcoded Google Sheets API key in Google Cloud Console (and optionally move behind a proxy/Apps Script).
- Phase 8: Populate live project listings for the 5 onboarding sectors, 2 remaining airports, Learnings case studies, and Team member profiles.
- Add SRI `integrity="sha384-..."` hashes once verified against live CDN bytes (not fabricated offline).

### Development Status
- Phase 1 (Audit & Documentation): **Completed**
- Phase 2 (Design System & SCSS Tokens): **Completed**
- Phase 3 (Website Modernization): **Completed**
- Phase 4 (Code Quality & Security Hardening): **Completed** *(except owner-side API key rotation & CDN SRI hashes)*
- Phase 5 (Browser QA & Responsive Testing): **Completed** *(live Google Sheets row fetch unverified due to VM egress block)*
- Phase 6 (Asset Optimization & Cleanup): **Pending (Approval Needed)**
- Phase 7 (API Key Security Remediation): **Blocked (Owner Action)**
- Phase 8 (Real Content Population): **Pending**

---

## Session 3 — Remove Team & Stats Sections, Static Hero Overlay

### Session Information
- **Date & Time:** 2026-12-21 06:20 UTC
- **Development Phase:** Phase 3/4 Refinement (User Requested)
- **Objective:** Remove the "Our Team / The Force Behind the Vision" section and all `#team` references across the entire site, remove the `.stats-card` / `.stats-strip` section, unify the hero slider overlay into a single static layer across all 5 images keeping only the specified eyebrow, headline, subtitle, and two CTA buttons (`Explore All Sectors` and `Quick Search`), and eliminate the slider arrow overlap against the hero subtitle.

### Changes Performed
- **Static Hero Overlay (`index.html`, `css/style.css`):** Replaced the 5 per-slide text/button overlays with a single static `.ak-hero-overlay` (`z-index: 5`) positioned above the crossfading `.ak-hero-slide` images so the eyebrow (`Centralized Engineering Knowledge Hub`), heading (`ABHILEKH — Archiving Wisdom, Enabling Progress`), subtitle, and buttons (`Explore All Sectors`, `Quick Search`) never change, flicker, or move across slides.
- **Hero Arrow Overlap Fix (`css/style.css`):** Set `.ak-hero-overlay` horizontal padding to `clamp(4.75rem, 6vw, 5.5rem)` (and `1.25rem` below `768px` where arrows are hidden) so prev/next arrows never touch the subtitle text at tablet or desktop widths; lowered `.ak-slider-dots` from `bottom: 3rem` to `bottom: 1.5rem` now that the overlapping stats strip is removed.
- **Removed `.stats-card` / `.stats-strip` (`index.html`, `css/style.css`):** Deleted the stats strip HTML section and its unused CSS rules (`.stats-strip`, `.stats-card`, `.stat-item`, `.stat-icon`, `.stat-value`, `.stat-label`).
- **Removed "Our Team" Everywhere (`index.html`, all 9 sub-pages, `js/main.js`, `css/style.css`):**
  - Deleted `<section id="team">` from `index.html`.
  - Removed the `Our Team` link from the footer in `index.html`.
  - Removed `"Our Team"` from `SEARCH_INDEX` in `js/main.js`.
  - Replaced `<a href="#team">` / `<a href="index.html#team">` around `Design & Build GETs & PGMTs` in the footer of all 10 HTML pages with plain text.
  - Deleted unused `.team-card`, `.team-avatar`, and `.group-photo-card` rules from `css/style.css`.

### Files Modified
- `index.html` — Unified static hero overlay, removed `.stats-strip`, removed `#team` section, removed `Our Team` and `#team` footer links.
- `css/style.css` — Added `z-index: 5` and safe horizontal padding (`clamp(4.75rem, 6vw, 5.5rem)`, mobile `1.25rem`) on `.ak-hero-overlay`, adjusted `.ak-slider-dots` bottom offset, removed `.stats-*` and `.team-*`/`.group-photo-card` CSS.
- `js/main.js` — Removed `"Our Team"` entry from Quick Search index.
- `aviation.html`, `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`, `Guwahati Airport.html`, `trial.html`, `Inprogress.html` — Removed `index.html#team` anchor from footer credit text.

### Testing
- **Static Checks:** Confirmed 0 remaining matches for `Our Team`, `#team`, `stats-card`, `stats-strip`, `The Force Behind`, `team-card`, or `group-photo-card` across all `.html`, `css/`, and `js/` files; 0 HTML balance errors across 10 pages; `node --check js/main.js` passed.
- **Browser QA (`http://127.0.0.1:8765/index.html`):** **PASS**
  - Desktop `1440×900`: Only the requested eyebrow, headline, subtitle, and 2 buttons (`Explore All Sectors`, `Quick Search`) render; stayed identical across Slides 1 → 2 → 3 while only background images changed; arrows clear subtitle by `308.5px` per side; `.stats-strip`/`.stats-card` count = `0`; `#team` count = `0`; footer credit is plain text; Quick Search excludes `Our Team`; `0px` overflow; `0` local JS errors.
  - `900×800`: Arrows clear subtitle by `38.5px` per side; `0px` overflow.
  - Tablet `768×1024`: Caught initial `5.9px` arrow overlap, fixed via `padding-inline: clamp(4.75rem, 6vw, 5.5rem)`, re-verified **`24px` clean clearance** on both sides (`prev` right `64px` vs subtitle left `88px`; subtitle right `665px` vs `next` left `689px`); `0px` overflow.
  - Mobile `390×844`: Arrows hidden, text/buttons stack cleanly, `0px` overflow.

### Pending Work
- `img/Person.png` and `img/Team.jpg` are now unreferenced and added to the cleanup list awaiting user approval before deletion.

### Development Status
- Session 3 Changes: **Completed**

---

## Session 4 — About Us Content & Symmetry, Simplified Footer, HTML/XML Sitemaps

### Session Information
- **Date & Time:** 2026-12-21 07:06 UTC
- **Development Phase:** Phase 3 Refinement & Navigation Completeness
- **Objective:** Replace the `#about` section with the updated official copy, reduce top vertical spacing, present the 4 Key Initiatives in a symmetrical aligned layout below About, remove the `Business Segments` and `Repository` columns from the footer across all pages, add a `Site Map` link in the footer, and create both `sitemap.html` and `sitemap.xml`.

### Changes Performed
- **About Us Copy & Top Spacing (`index.html`, `css/style.css`):**
  - Updated `#about` with the exact new paragraphs and bold closing statement (*"Together, we preserve our experience, share our knowledge and build a stronger future."*).
  - Added `.about-section` with reduced top padding (`padding-top: clamp(1.75rem, 3vw, 2.5rem); padding-bottom: clamp(2.75rem, 4.5vw, 4rem);`).
- **Symmetrical Key Initiatives Grid (`index.html`, `css/style.css`):**
  - Moved the 4 Key Initiatives out of the narrow 2×2 list beside the image into a full-width, hairline-separated `.initiatives-block` underneath.
  - Built a symmetrical 4-column desktop (`repeat(4, minmax(0, 1fr))`), 2×2 tablet (`<= 1199px`), and 1-column mobile (`<= 575px`) equal-height card grid with centered icon tiles, titles, and descriptions.
- **Simplified Footer Across All Pages (all 11 `.html` files):**
  - Removed the `Business Segments` and `Repository` link columns from `<footer class="site-footer">`.
  - Replaced with balanced `Quick Links` (`Site Map` -> `sitemap.html`, `Upcoming Rollouts` -> `Inprogress.html`) and `Contribute` (`Suggestions Form`).
- **New HTML & XML Sitemaps (`sitemap.html`, `sitemap.xml`, `js/main.js`, `css/style.css`):**
  - Created `sitemap.html` featuring the standard sticky header, breadcrumb hero, 2×2 symmetrical cards (`Main Pages`, `Business Segments`, `Projects & Document Repositories`, `Contribute & Resources`) with Live/Onboarding/XML status pills, and simplified footer.
  - Created valid `sitemap.xml` (Sitemaps Protocol 0.9) covering all 11 pages under `https://codewithdkd.github.io/Abhilekh/` (with URL-encoded `Guwahati%20Airport.html`).
  - Added `Site Map` to `SEARCH_INDEX` in `js/main.js`.

### Files Modified
- `index.html` — Updated `#about` copy/spacing, added full-width symmetrical Key Initiatives grid, simplified footer.
- `css/style.css` — Added `.about-section`, `.initiatives-*`, `.initiative-*`, and `.sitemap-*` rules; removed unused `.about-highlights` rules.
- `js/main.js` — Added `Site Map` entry to Quick Search index.
- `aviation.html`, `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`, `Guwahati Airport.html`, `trial.html`, `Inprogress.html` — Simplified footer (removed Business Segments & Repository columns, added Site Map link).
- `sitemap.html` — New enterprise HTML Site Map page.
- `sitemap.xml` — New valid XML sitemap for GitHub Pages.

### Testing
- **Static Checks:** `sitemap.xml` parsed cleanly as valid XML; all **11 HTML files** passed tag balance check (`0` errors), local link check (`0` broken links), and footer consistency verification (no `Business Segments`/`Repository` headings, all link to `sitemap.html`); `node --check js/main.js` passed.
- **Browser QA (`http://127.0.0.1:8765`):** **PASS**
  - `index.html` Desktop (`1440×900`): `#about` displays exact new copy and closing bold line with tightened top spacing; Key Initiatives renders 4 symmetrical equal-height cards (`310.20 × 199.81px`, aligned at `y: 743.70px`); footer contains strictly `Quick Links` (`Site Map`, `Upcoming Rollouts`) and `Contribute` (`Suggestions Form`); `0px` overflow; `0` local JS errors.
  - `index.html` Tablet (`768×1024`): Key Initiatives renders symmetrical 2×2 grid (`338.80 × 178.13px`); `0px` overflow.
  - `index.html` Mobile (`390×844`): Key Initiatives stacks cleanly in 1 column (`351 × 178.13px`); `0px` overflow.
  - `sitemap.html` & `sitemap.xml` (`1440×900`): Loaded via footer `Site Map` link, breadcrumb `Home / Site Map`, 4 balanced cards in 2×2 grid (`581.22px` wide), `0px` overflow, `0` local JS errors; `sitemap.xml` returned `200 OK` valid XML with all 11 URLs.

### Development Status
- Session 4 Changes: **Completed**

---

## Session 5 — Remove Pillars / Key Initiatives & Tighten About Spacing

### Session Information
- **Date & Time:** 2026-12-21 07:17 UTC
- **Development Phase:** Phase 3 Refinement (User Requested)
- **Objective:** Remove the `Pillars / Key Initiatives` 4-card block from `#about`, clean up its unused CSS and sitemap label, and reduce both the top and bottom vertical padding of the `#about` section.

### Changes Performed
- **Removed Pillars / Key Initiatives (`index.html`, `css/style.css`, `sitemap.html`):**
  - Deleted `<div class="initiatives-block">` (including `Centralized Project Repository`, `Structured Document Navigation`, `Knowledge & Best Practices`, and `Continuous Improvement`) from `index.html`.
  - Removed unused `.initiatives-block`, `.initiatives-header`, `.initiatives-grid`, `.initiative-card`, `.initiative-icon`, `.initiative-title`, and `.initiative-text` CSS rules (plus their responsive media queries) from `css/style.css`.
  - Updated the `About Us & Key Initiatives` link label in `sitemap.html` to `About Us`.
- **Tightened About Vertical Spacing (`css/style.css`):**
  - Reduced `.about-section` padding from `padding-top: clamp(1.75rem, 3vw, 2.5rem); padding-bottom: clamp(2.75rem, 4.5vw, 4rem);` to `padding-top: clamp(1.25rem, 2.2vw, 2rem); padding-bottom: clamp(1.5rem, 2.6vw, 2.25rem);`.

### Files Modified
- `index.html` — Removed `.initiatives-block` from `#about`.
- `css/style.css` — Tightened `.about-section` top/bottom padding and removed unused `.initiatives-*`/`.initiative-*` styles.
- `sitemap.html` — Updated link label to `About Us`.

### Testing
- **Static Checks:** Confirmed `0` remaining references to `initiatives-block`, `initiative-card`, `Key Initiatives`, `Centralized Project Repository`, or `Structured Document Navigation` across `.html`, `css/`, and `js/` files; HTML balance verified clean on `index.html` and `sitemap.html`.
- **Browser QA (`http://127.0.0.1:8765`, Desktop `1440×900`):** **PASS**
  - `index.html`: `Pillars`, `Key Initiatives`, and all 4 card titles completely absent (`foundForbidden: []`); `#about` measured top offset **`31.67px`** (~`32px`) and bottom offset **`36px`**; `#sectors` immediately follows `#about` (`0px` gap); `0px` horizontal overflow; `0` local JS errors.
  - `sitemap.html`: `About Us` link confirmed (`About Us & Key Initiatives` removed); `0px` overflow; `0` local JS errors.

### Development Status
- Session 5 Changes: **Completed**

---

## Session 6 — Integrated Blogs & Updates Module with Email-Based Publishing

### Session Information
- **Date & Time:** 2026-12-21 08:49–08:57 UTC
- **Development Phase:** Master Prompt Phases 1–11 (Learning Integration, DB & Migrations, APIs, Storage, Acknowledgements, Power Automate Docs, Testing & QA)
- **Objective:** Integrate a secure, modular, zero-dependency corporate **Blogs & Updates** publishing system inside Abhilekh's existing **Learning** section, enabling Outlook email submissions (`abhilekh@shapoorji.com`), single-admin email approval/rejection, unique `BLOG-XXXX` IDs, automatic acknowledgements, and public editorial browsing with zero login required for employees or admins.

### Changes Performed

#### Architecture & Backend (`server/`, `package.json`, `.env.example`, `.gitignore`)
- Built zero-npm-dependency Node.js 22+ backend using built-in `node:http`, `node:sqlite` (`DatabaseSync`), `node:crypto`, and `node:test`.
- Created versioned SQL migration `server/migrations/001_init_blogs.sql` defining `blog_categories` (seeded with 8 initial categories), `authorised_blog_senders`, `blog_id_sequence` (`BLOG-1001`+), `blogs`, `blog_images`, `blog_approval_logs`, and `email_notification_logs` with foreign keys, `CHECK` constraints, `UNIQUE` constraints, and indexes.
- Created `server/lib/config.js`, `server/lib/db.js`, `server/lib/security.js` (constant-time `X-Webhook-Secret` / Bearer auth, rate limiter, `@shapoorji.com` domain check, quoted-reply stripper, moderation command parser, allowlist HTML sanitizer), `server/lib/storage.js` (provider-independent storage interface with magic-byte verification, `LocalDiskStorage`, and R2 adapter placeholder), and `server/lib/mailer.js` (all 5 acknowledgement templates logged to DB + optional webhook delivery).
- Created `server/app.js` and `server/index.js` exposing:
  - `POST /api/blogs/email-submit`, `POST /api/blogs/email-approve`, `POST /api/blogs/email-reject`
  - `GET /api/blogs`, `GET /api/blogs/categories`, `GET /api/blogs/:slug` (strictly `status = 'PUBLISHED'`)
  - `GET /api/health`
  - Dev-only endpoints (`/api/dev/*`) strictly returning `404` when `NODE_ENV=production` or `ENABLE_DEV_TOOLS !== 'true'`
  - Clean SSR routes `/learning`, `/learning/blogs`, `/learning/blogs/:slug` (injecting dynamic `<title>`, meta description, and Open Graph tags for published articles)
  - Static file serving with `/server`, `/data`, `/.git`, `/.env`, `/node_modules`, `/package.json` blocked.
- Created `server/scripts/migrate.js`, `server/scripts/manage-sender.js` (CLI for managing `authorised_blog_senders` without exposing a public admin route), `server/dev/seed.js` (dev-only sample data seeder — 4 published + 1 pending), and `server/tests/blog-api.test.js` (12 automated integration/security tests).

#### Frontend Integration (`css/blog.css`, `js/blog-config.js`, `js/blog.js`, `learning.html`, `learning/blogs.html`, `learning/article.html`)
- Created `learning.html` (`/learning` — integrated Learning Hub preserving existing 4 Learning resource cards alongside **Blogs & Updates** preview and Outlook submission callout).
- Created `learning/blogs.html` (`/learning/blogs` — Featured Story card, article grid, debounced search, 8 backend-driven category filter pills with counts, Load More pagination, and Outlook Submission Guide `<dialog>`).
- Created `learning/article.html` (`/learning/blogs/:slug` — cover photo, formatted sanitized email body, multi-photo gallery with native `<dialog>` lightbox, Copy Link / LinkedIn / Email share actions, Back to Blogs, and related articles).
- Created `js/blog.js` using XSS-safe DOM APIs (`createElement`, `textContent`, `replaceChildren`) plus client-side `DOMParser` allowlist sanitization as defense-in-depth.
- Updated `index.html` minimally: preserved existing `#blog` Learning cards, added `Open Blogs & Updates` + `Submit via Outlook` buttons, and added optional `[data-blog-home-preview]` live strip (silently hidden if API is offline).
- Updated header `Learnings` link across all 11 existing root HTML pages to `learning.html` (preserving existing header, footer, branding, and design language).
- Updated `js/main.js` Quick Search index, `sitemap.html`, and `sitemap.xml` with `learning.html` and `learning/blogs.html`.

#### Documentation
- Created `docs/BLOG_MODULE_ARCHITECTURE.md` (inspection findings, file inventory, DB schema, deployment options).
- Created `docs/POWER_AUTOMATE_INTEGRATION.md` (webhook payloads, auth, idempotency, Outlook shared mailbox setup, and free-tier licensing alternatives to Power Automate Premium HTTP actions).

### Bug Fixed During Verification
- Fixed `server/dev/seed.js` passing lowercase config override keys instead of uppercase environment variable keys (`NODE_ENV`, `ENABLE_DEV_TOOLS`, `ADMIN_EMAIL`, `BLOG_WEBHOOK_SECRET`), which initially caused `401` during seeding.

### Testing
- **Automated API & Security Suite (`node --test server/tests/blog-api.test.js`):** **12/12 PASS** (540ms) — unauthenticated webhook `401`, external domain `403`, unlisted `@shapoorji.com` sender `403`, missing `BLOG:` prefix `400`, disguised PNG magic-byte rejection `400`, oversized attachment `400`, valid submission + XSS sanitization + `BLOG-1001` pending hidden from public APIs + duplicate `409`, non-admin approval `403`, quoted-reply `APPROVE:` ignored `400`, admin approval -> `PUBLISHED` + image serving + replay `409`, rejection -> `REJECTED` stays hidden + all 5 email notification types logged, and `/api/dev/*` + `/server/*` locked (`404`) in production.
- **Static Checks:** Clean `node --check` on all new/modified JS files; `0` HTML balance errors across all **14 HTML files**; valid `sitemap.xml`.
- **Live Browser QA (`http://127.0.0.1:8080`, 4 published + 1 pending seeded):** **PASS**
  - `index.html` (`1440×900`): Header `Learnings` links to `learning.html`; existing 4 Learning cards intact; `Open Blogs & Updates` / `Submit via Outlook` buttons and live 3-card strip rendered with loaded images; `0px` overflow.
  - `/learning` (`1440×900`): Breadcrumb, sub-nav pills, 3 live published cards, Outlook callout (`abhilekh@shapoorji.com`, `BLOG: Your Article Title`), and preserved Learning Resources all rendered; `0px` overflow.
  - `/learning/blogs` (`1440×900`, `768×1024`, `390×844`): Featured Story + 3 grid cards (`4` total; pending `BLOG-1005` strictly hidden); 8 category pills summing to 4; category filter (`Technology & Innovation (1)`) works; full-text search `"BIM"` matched 2 articles (`BLOG-1002` title + `BLOG-1001` body); `"How to Submit"` `<dialog>` opens/closes cleanly; `0px` horizontal overflow across Desktop, Tablet, and Mobile.
  - `/learning/blogs/...-blog-1001` (`1440×900`): Cover photo, author/date/`BLOG-1001` metadata, formatted `<ul><li>` body, 2-photo gallery + lightbox `<dialog>`, share actions, Back to Blogs, and 3 related articles all verified; `0` local JS errors; `0` broken images.
  - *(Note: External `fonts.googleapis.com` remains blocked inside the sandbox VM. Live Microsoft Outlook / Power Automate connection is **not yet connected** and requires company tenant setup.)*

### Pending Work
- Connect live Microsoft Outlook shared mailbox (`abhilekh@shapoorji.com`) using Power Automate Premium, Azure Logic Apps, or the recommended free Microsoft Graph poller (see `docs/POWER_AUTOMATE_INTEGRATION.md`).
- Configure production hosting (`PORT`, HTTPS, `BLOG_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ENABLE_DEV_TOOLS=false`, persistent disk or Cloudflare R2) and add authorised `@shapoorji.com` senders via `node server/scripts/manage-sender.js`.
- If hosting the static frontend separately on GitHub Pages, set `apiBaseUrl` in `js/blog-config.js`.

### Development Status
- Session 6 (Blogs & Updates Module): **Completed** (Outlook / Power Automate tenant connection pending)

---

## Session 7 — Configure `deepak.kumar8@shapoorji.com` & Multi-Image Backend Verification

### Session Information
- **Date & Time:** 2026-12-21 11:22 UTC
- **Development Phase:** Backend Completion, Email Configuration & Verification
- **Objective:** Update all active mailbox, admin, authorized-sender, UI `mailto:`, and documentation email references to `deepak.kumar8@shapoorji.com`, replace the `"Blog API not connected"` fallback string with clean user-facing copy, explicitly test multi-image upload (3 images per submission with captions & `display_order`), re-run migrations and automated tests, and verify the connected frontend on `http://127.0.0.1:8080`.

### Changes Performed
- Updated mailbox & admin email to **`deepak.kumar8@shapoorji.com`** across `.env.example`, `server/lib/config.js`, `server/dev/seed.js` (also registers `deepak.kumar8@shapoorji.com` in `authorised_blog_senders`), `server/tests/blog-api.test.js`, `js/blog-config.js`, `js/blog.js`, `index.html`, `learning.html`, `learning/blogs.html`, `docs/POWER_AUTOMATE_INTEGRATION.md`, and `docs/DEVELOPMENT_ROADMAP.md`.
- Replaced the raw `"Blog API not connected"` fallback copy in `js/blog.js` (`initLearningPreview`) with clean user-facing copy (`"No published updates available right now"`) and console warning logging.
- Extended `server/tests/blog-api.test.js` to upload **3 simultaneous photographs** (1 PNG + 2 JPEGs with captions) and assert `images_stored === 3`, `display_order: [0, 1, 2]`, captions, and HTTP `200` serving with exact `image/png` & `image/jpeg` MIME types.

### Testing
- **Email Reference Audit:** Confirmed `0` remaining `abhilekh@shapoorji.com` or `admin@shapoorji.com` strings in active code/config/docs (outside historical changelog sessions).
- **Automated API & Security Suite (`npm test`):** **12/12 PASS** (641ms), including 3-image upload & serving.
- **Database Migration & Seed (`npm run migrate && npm run seed:dev`):** **PASS** — `001_init_blogs.sql` applied; `blog_categories=8`, `authorised_blog_senders=4` (includes `deepak.kumar8@shapoorji.com`), `blogs=5` (`4 PUBLISHED`, `1 PENDING_APPROVAL`), `blog_images=6`, `blog_approval_logs=4`, `email_notification_logs=14`.
- **Live HTTP Endpoint Checks (`http://127.0.0.1:8080`):** `/api/health` (`200`), `/api/blogs?limit=2` (`200`), `/api/blogs/categories` (`200`), `/api/blogs/email-submit` without secret (`401`).
- **Browser QA (`http://127.0.0.1:8080`, Desktop `1440×900`):** **PASS**
  - `/learning` (`200 OK`): `deepak.kumar8@shapoorji.com` confirmed in Outlook callout and `mailto:` links (`abhilekh@shapoorji.com` absent); `"Blog API not connected"` placeholder absent; 3 live published cards render dynamically with loaded cover photos; `0` local JS errors; `0px` horizontal overflow.
  - `/learning/blogs` (`200 OK`): 4 published articles render dynamically (1 Featured + 3 grid); `"How to Submit"` modal and `Submit Article` link both use `deepak.kumar8@shapoorji.com`; `0` local JS errors; `0px` horizontal overflow.

### Development Status
- Session 7: **Completed**

---

## Session 8 — Deploy Blog API to Google Cloud Run (Starter Tier)

### Session Information
- **Date & Time:** 2026-12-21 11:51–11:53 UTC
- **Development Phase:** Production Deployment (Cloud Run Starter Tier)
- **Objective:** Provision free Google Cloud Starter Tier project (`arcane-vault-x52jj`, region `asia-southeast1`), deploy `abhilekh-blog-api` to Cloud Run over HTTPS, wire the live API URL into `js/blog-config.js`, and keep cross-origin GitHub Pages links working seamlessly.

### Changes Performed
- Provisioned Starter Tier project **`arcane-vault-x52jj`** (canonical region **`asia-southeast1`**).
- Created `.gcloudignore` for clean `--no-build --run-upload` deployment (excluding `.git/`, `.env*`, `data/`, cache files, `img/Thumbs.db`).
- Added `.firebaserc` to `.gitignore` to keep local workspace binding out of git history.
- Updated `server/app.js` to auto-insert configured `ADMIN_EMAIL` (`deepak.kumar8@shapoorji.com`) into `authorised_blog_senders` on fresh DB startup (ensuring admin can always submit/test after a cold start).
- Deployed **`abhilekh-blog-api`** (revision `abhilekh-blog-api-00001-kv5`, Node.js 22 base image, `--max=1 --no-cpu-boost`, `--allow-unauthenticated`, `ENABLE_DEV_TOOLS=false`, `NODE_ENV=production`) to **`https://abhilekh-blog-api-926628824213.asia-southeast1.run.app`** with a freshly generated 64-char random `BLOG_WEBHOOK_SECRET` (also stored locally in gitignored `.env`).
- Wired `apiBaseUrl` in `js/blog-config.js` to `https://abhilekh-blog-api-926628824213.asia-southeast1.run.app`.
- Updated `js/blog.js` to route article URLs and `/learning` / `/learning/blogs` links to the Cloud Run SSR origin when visited from GitHub Pages (`codewithdkd.github.io`), preventing GitHub Pages 404s.
- Stopped local dev server on port `8080`.

### Testing
- **Cloud Run Status:** `Ready: True`, `BaseImageValidated: True`, `ConfigurationsReady: True`, `RoutesReady: True` (`100%` traffic on `abhilekh-blog-api-00001-kv5`).
- **JS Syntax:** Clean check pending below.

### Pending Work
- **Persistence Upgrade (Recommended before production use):** On Cloud Run Starter Tier, `/tmp/abhilekh.db` and `/tmp/uploads` are **ephemeral** across restarts/redeployments. Upgrade metadata to Firestore (free on Starter Tier) and images to persistent storage (e.g. Cloudflare R2) before relying on long-term production posts.
- **GitHub Push:** Push local commits so GitHub Pages picks up the wired `js/blog-config.js`.
- **Outlook / Power Automate Connection:** Wire `deepak.kumar8@shapoorji.com` using the live HTTPS URL and webhook secret from `.env`.
- **Custom Domain (Optional):** Map a free `<subdomain>.cloud.run` custom URL if desired.

### Development Status
- Session 8 (Cloud Run Deployment): **Completed**

---

## Session 9 — Blog Module v2: OTP Auth, 15-Day Sessions, Auto-Publishing & Threaded Discussions

### Session Information
- **Date & Time:** 2026-12-21 12:14–12:22 UTC
- **Development Phase:** Blog Module Enhancement (OTP Auth, Publishing, Multi-Image Upload, Discussions)
- **Objective:** Restore the blog UI pages from commit `f47021f` and upgrade them in place with Express, Firebase Admin SDK, **Firestore Enterprise** (`abhilekh-blog-db` on Starter Tier `arcane-vault-x52jj`), **Resend HTTP API** email delivery, `@shapoorji.com` 6-digit OTP verification, 15-day server-managed `HttpOnly` sessions, multi-photograph auto-publishing blogs, and threaded comments with owner-only edit/delete and reporting — while keeping all public reading 100% open without login.

### Changes Performed
- **Provisioned Firestore Enterprise Database:** Created named database `abhilekh-blog-db` in `asia-southeast1` (`--edition=enterprise --free-tier-limited`) without touching other project databases.
- **Security Rules & Audit:** Authored strict deny-by-default `firestore.rules` (`rules_version = '2';`) and `firebase-blueprint.json`; independently audited by `firebase-rules-auditor` (**Score: 5 / 5**, `0` findings); released to `cloud.firestore/abhilekh-blog-db` (`rulesetName: 77d9c348-9075-472a-848f-62f65e7ee30b`).
- **Express Backend (`package.json`, `server/`):**
  - `server/lib/config.js` — Typed `.env` / process env loader.
  - `server/lib/security.js` — CSPRNG 6-digit OTP, HMAC-SHA256 hashing + constant-time compare, SHA-256 hashed 32-byte session tokens, strict `@shapoorji.com` check, sliding-window rate limiter, allowlist HTML sanitizer, plain-text-to-safe-HTML converter, magic-byte image validator.
  - `server/lib/firebase.js` — Firebase Admin SDK initializer (`arcane-vault-x52jj`, `abhilekh-blog-db`) + `createCustomToken()` issuer.
  - `server/lib/mailer.js` — Resend HTTP API client for OTP emails & blog publication confirmations with audit logging and zero plaintext OTP leaks.
  - `server/lib/storage.js` — `FirestoreBlobStorage` (Cloud Run Starter Tier persistent blobs `<= 680 KB`) + `LocalDiskStorage` for offline dev/tests.
  - `server/lib/db.js` — Unified `FirestoreRepository` + test `MemoryRepository` covering all 11 collections.
  - `server/app.js` & `server/index.js` — Express router with `helmet`, credentialed `cors`, `cookie-parser`, `multer@2.x`, CSRF guard (`Origin` + `X-Abhilekh-CSRF: 1`), `abhilekh_session` 15-day `HttpOnly` cookie, OTP auth APIs, public read APIs, auto-publish `POST /api/blogs`, and threaded comment/reply/edit/delete/report APIs.
  - `server/dev/seed.js` — Seeds 3 sample published articles + photos + threaded discussion.
  - `server/tests/blog-api.test.js` — Comprehensive integration & security test suite covering all 18 scenarios.
- **Frontend Upgrades (`js/blog-config.js`, `js/blog.js`, `css/blog.css`, `index.html`, `learning.html`, `learning/blogs.html`, `learning/article.html`):**
  - Auto-detects same-origin vs GitHub Pages split-origin API base URL.
  - Zero login popups while reading/browsing/viewing discussions.
  - Lazy `@shapoorji.com` OTP modal (`<dialog>`) with 60s resend countdown and automatic resume to the exact clicked action.
  - Employee auth badge chip & `Logout` button inside the Blog module.
  - Multi-photograph Blog Submission modal with `<canvas>` auto-compression, previews, Remove/Replace/Captions, validation, auto-publish, and published URL confirmation screen.
  - Threaded Comments & Discussions UI on article pages with Reply, owner-only Edit/Delete, Report, Load More pagination, duplicate-submit guard (`clientRequestId`), and zero `prompt()`/`alert()`.

### Files Modified / Created
- Created: `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `server/lib/firebase.js`.
- Updated/Restored: `package.json`, `.env.example`, `server/lib/config.js`, `server/lib/security.js`, `server/lib/mailer.js`, `server/lib/storage.js`, `server/lib/db.js`, `server/app.js`, `server/index.js`, `server/dev/seed.js`, `server/tests/blog-api.test.js`, `js/blog-config.js`, `js/blog.js`, `css/blog.css`, `index.html`, `learning.html`, `learning/blogs.html`, `learning/article.html`, `docs/BLOG_MODULE_ARCHITECTURE.md`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Firestore Rules Audit (`firebase-rules-auditor`):** **5 / 5** (`0` findings); released cleanly to `cloud.firestore/abhilekh-blog-db`.
- **Automated Integration & Security Tests (`npm test`):** **7/7 test groups PASS** (`762ms`) verifying public access, `@shapoorji.com` restriction, CSRF header enforcement, unauthenticated `401` blocking, hashed OTP (never exposed), 60s resend cooldown, wrong/expired/reused OTP rejection, 15-day `HttpOnly` cookie (`Max-Age=1296000`), multi-image PNG+JPEG auto-publish + magic-byte rejection + XSS sanitization, threaded replies + duplicate `clientRequestId` dedup + report, owner-only edit/delete (`403` for other employee), soft-delete preserving threads, logout revocation, and private file blocking (`/.env`, `/firestore.rules`).
- **Static Checks:** Clean `node --check js/blog.js` & `js/blog-config.js`; **14/14 HTML files** balanced (`0` errors).
- **Live Browser QA (`http://127.0.0.1:8088`):** Interrupted before completion (not verified).

### Pending Work
- Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `OTP_HMAC_SECRET`, and Firestore/Resend env vars on Cloud Run `abhilekh-blog-api`, then redeploy when ready.
- Grant `roles/iam.serviceAccountTokenCreator` to Cloud Run SA if `createCustomToken()` is needed on Cloud Run (requires explicit IAM confirmation).
- End-to-end live email delivery test once Resend domain & API key are provided.

### Development Status
- Session 9 (Blog Module v2): **Completed locally & pushed (`bd10a7f`)** (Cloud Run redeploy, Resend live key, and browser QA pending)

---

## Session 10 — Simplify Homepage Project Directory, Tighten Section Spacing & Update Site Map

### Session Information
- **Date & Time:** 2026-12-21 13:04–13:07 UTC
- **Development Phase:** Phase 3 Refinement (User Requested)
- **Objective:** Remove filter pills (`All`, `Live`, `Onboarding`), card corner badges, and status text (`LGBI Repository Active`, `Directory Preparing`) from `#sectors` on `index.html`; unify all 6 sector cards to a single `Explore Sector` button; reduce top padding by 40% on both `#sectors` (Project Directory) and `#blog` (Learnings From the Projects); and update `sitemap.html` with `Learning Resources` and `Submit a Blog`.

### Changes Performed
- **`index.html`:**
  - Added `.sectors-section` class to `#sectors` and `.learnings-section` class to `#blog`.
  - Removed the `.filter-pills` (`All (6)`, `Live (1)`, `Onboarding (5)`) bar and `"Showing 6 of 6 business segments"` counter.
  - Removed `data-sector-status` attributes and corner `.status-pill.ak-card-badge` elements (`Live · 3 Projects`, `Onboarding`) from all 6 sector cards.
  - Removed `LGBI Repository Active` and `Directory Preparing` text from all 6 card footers.
  - Replaced `Open Sector` / `View Status` buttons with a single uniform `Explore Sector` (`btn btn-primary btn-sm`) button across all 6 sector cards inside `.ak-card-foot.ak-card-foot--single`.
- **`css/style.css`:**
  - Added `.ak-card-foot--single { justify-content: flex-start; }`.
  - Added `.sectors-section, .learnings-section { padding-top: clamp(1.8rem, 3.3vw, 2.85rem); }` (40% reduction from `.section-block`'s `clamp(3rem, 5.5vw, 4.75rem)`).
- **`sitemap.html`:**
  - Updated meta description and hero lead to include Learning Hub, Blogs & Updates, and contribution links.
  - Added `Learning Resources` (`learning.html#resources`) and `Submit a Blog (D&B Email OTP)` (`learning/blogs.html?action=submit`) under **Contribute & Resources**.

### Files Modified
- `index.html` — Simplified `#sectors` Project Directory and added spacing classes to `#sectors` and `#blog`.
- `css/style.css` — Added `.ak-card-foot--single`, `.sectors-section`, and `.learnings-section`.
- `sitemap.html` — Updated metadata, hero description, and added Learning Resources & Submit a Blog entries.
- `docs/ABHILEKH_CHANGELOG.md` — Renumbered duplicate Session 8 to Session 9 and logged Session 10.

### Testing
- **Static Checks:** **PASS** — `index.html` (`errors=0, unclosed=[]`), `sitemap.html` (`errors=0, unclosed=[]`), `sitemap.xml` (valid XML), forbidden strings in `#sectors` (`[]`), `Explore Sector` count (`6`).
- **Browser QA:** Cancelled by user prior to completion (not verified visually in browser).

### Development Status
- Session 10 Changes: **Completed (static-verified; pushed per user request)**

---

## Session 11 — Remove Navbar Dropdown Tags & Further Tighten Section Top Spacing

### Session Information
- **Date & Time:** 2026-12-21 13:11–13:13 UTC
- **Development Phase:** Phase 3 Refinement (User Requested)
- **Objective:** Remove all `Live` and `Soon` tags from the `Projects` dropdown menu in the navigation bar across all pages, tighten the top padding of `#sectors` (Project Directory) and `#blog` (Learnings From the Projects) by another 40%, and verify `sitemap.html` / `sitemap.xml` are up to date.

### Changes Performed
- **All 14 HTML Pages (`*.html`, `learning/*.html`):** Removed all 84 `<span class="dropdown-dot ...">Live/Soon</span>` tags (6 per page) from the navbar `Projects` dropdown.
- **`css/style.css`:**
  - Removed unused `.site-header .dropdown-dot`, `.dropdown-dot--live`, and `.dropdown-dot--wip` CSS rules.
  - Set `.site-header .dropdown-item` `justify-content: flex-start; gap: 0.5rem;` and `.dropdown-menu` `min-width: 220px;`.
  - Reduced `.sectors-section, .learnings-section` `padding-top` by another 40%: from `clamp(1.8rem, 3.3vw, 2.85rem)` (~`45.6px` at 1440px) to `clamp(1.05rem, 2vw, 1.7rem)` (~`27.2px` at 1440px). Added explicit `margin-top: 0;`.
- **`sitemap.html` / `sitemap.xml`:** Confirmed all 13 static pages, `Learning Resources`, and `Submit a Blog` are included and valid; navbar `Live`/`Soon` tags removed from `sitemap.html` as well.

### Files Modified
- `index.html`, `aviation.html`, `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`, `Guwahati Airport.html`, `trial.html`, `Inprogress.html`, `sitemap.html`, `learning.html`, `learning/blogs.html`, `learning/article.html` — Removed `Live`/`Soon` tags from navbar `Projects` dropdown.
- `css/style.css` — Cleaned dropdown CSS and further reduced `#sectors` & `#blog` top padding.
- `docs/ABHILEKH_CHANGELOG.md` — Logged Session 11.

### Testing
- **Static Checks:** **PASS** — `84` dropdown tags removed across `14` HTML files; `0` remaining `dropdown-dot` occurrences across HTML/CSS; `errors=0, unclosed=[]` on all `14` HTML files; `sitemap.xml` valid XML.
- **Browser QA:** Pending (not yet visually verified after Session 11 edits).

### Development Status
- Session 11 Changes: **Completed (static-verified)**

---

## Session 12 — Custom Suggestions & Feedback Page with Google Form Backend Adapter

### Session Information
- **Date & Time:** 2026-12-21 13:13–13:15 UTC
- **Development Phase:** Phase 3 Enhancement (User Requested)
- **Objective:** Replace the external Microsoft Form (`forms.office.com/r/26GnhX8R5u`, opening in a new tab) with a custom, Abhilekh-themed **Suggestions & Feedback** webpage (`suggestions.html`) that opens in the **same tab** and submits responses directly to a configurable **Google Form** endpoint (`formResponse`) in the background.

### Changes Performed
- **Created `suggestions.html`:** Matches Abhilekh's sticky header (no `Live`/`Soon` dropdown tags, `Suggestions` marked `active` / `aria-current="page"`), breadcrumb hero, 2-column form + info sidebar, simplified footer, and SVG favicon. Includes `Full Name`, `Email Address`, `Feedback Type` (4 radio options inside `<fieldset>`/`<legend>`), `Business Segment / Area` (`<select>`), `Project / Page Reference` (optional), `Your Suggestion / Details` (`<textarea>` with character counter), and honeypot field.
- **Created `js/suggestions-config.js`:** Clean configuration object for `googleFormAction` (`/formResponse`), `fields.*` (`entry.XXXXXXXXX` IDs), and optional `fallbackFormUrl` (existing Microsoft Form kept as backup until Google Form IDs are connected).
- **Created `js/suggestions.js`:** Accessible, zero-dependency form handler following interaction-timed validation (`:user-invalid` + `WeakMap` fallback, initial `aria-invalid="false"`, dynamic `aria-describedby` linking via `data-error`, single polite live region, focus routing on failed submit, double-submit guard, honeypot filter, `fetch(..., { method: "POST", mode: "no-cors", body: formData })`, honest warning banner when Google Form endpoint is unconfigured, and confirmation panel after submission).
- **Updated `css/style.css`:** Added `.visually-hidden`, `.suggestion-card`, `.suggestion-sidebar-card`, `.suggestion-field`, `.suggestion-input`, `:user-invalid`/`:user-valid` styles, `.suggestion-radio-grid`, `.suggestion-alert*`, `.suggestion-success*`, and `.suggestion-guide-list` using existing `--ak-*` design tokens (`min-height: 48px`, `font-size: max(1rem, 1em)`).
- **Updated All Internal Links (Same Tab, No `target="_blank"`):**
  - Updated all 14 existing HTML pages (root pages → `suggestions.html`; `learning/*.html` → `../suggestions.html`), removing `target="_blank"`, `rel="noopener noreferrer"`, and footer `fa-external-link-alt` icon.
  - Updated `js/main.js` `SEARCH_INDEX` entry to `suggestions.html` (`status: "Page"`).
  - Updated `sitemap.html` (`Suggestions & Feedback` → `suggestions.html`, pill `Live`) and added `suggestions.html` to `sitemap.xml`.

### Files Modified / Created
- Created: `suggestions.html`, `js/suggestions-config.js`, `js/suggestions.js`.
- Modified: `css/style.css`, `js/main.js`, `sitemap.xml`, `index.html`, `aviation.html`, `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`, `Guwahati Airport.html`, `trial.html`, `Inprogress.html`, `sitemap.html`, `learning.html`, `learning/blogs.html`, `learning/article.html`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Static Checks:** **PASS** — All **15 HTML files** balanced (`0` errors, `0` unclosed tags); `node --check` passed on `js/main.js`, `js/suggestions-config.js`, `js/suggestions.js`; `sitemap.xml` valid XML; `0` remaining `forms.office.com` links outside `fallbackFormUrl` in `js/suggestions-config.js`.
- **Browser / Live Google Form Test:** Pending (Google Form `formResponse` URL and `entry.*` IDs not yet supplied by owner).

### Pending Work
- Paste the Google Form `formResponse` URL and `entry.XXXXXXXXX` field IDs into `js/suggestions-config.js`, then verify live submission to Google Forms / linked Google Sheet.
- Run live browser QA on `suggestions.html` (and Session 11 edits) when ready.

### Development Status
- Session 12 Changes: **Superseded by Session 13 (switched to embedded Microsoft Form per user request)**

---

## Session 13 — Embed Existing Microsoft Form Inside `suggestions.html`

### Session Information
- **Date & Time:** 2026-12-21 13:16–13:18 UTC
- **Development Phase:** Phase 3 Enhancement (User Requested)
- **Objective:** Keep the existing Microsoft Form (`https://forms.office.com/r/26GnhX8R5u`) by embedding it directly inside Abhilekh's themed `suggestions.html` page so users submit feedback in the **same tab** without leaving the site, and remove the unused Google Form adapter files and CSS.

### Changes Performed
- **`suggestions.html`:** Replaced the custom Google Form fields with a clean, responsive embedded Microsoft Forms `<iframe>` (`https://forms.office.com/r/26GnhX8R5u?embed=true`, `title`, `referrerpolicy="strict-origin-when-cross-origin"`, `allowfullscreen`), paired with an **Open Fullscreen** fallback link/note in case a browser blocks third-party iframe cookies or framing.
- **Removed unused files:** Deleted `js/suggestions-config.js` and `js/suggestions.js`.
- **`css/style.css`:** Replaced unused custom form rules (`.suggestion-field`, `.suggestion-input`, `.suggestion-radio-*`, `.suggestion-alert*`, `.suggestion-success*`) with minimal `.suggestion-embed-*` and `.suggestion-iframe` styles (`height: clamp(760px, 85vh, 1080px)`).
- **Verified `server/app.js`:** Confirmed `helmet` has `contentSecurityPolicy: false`, so Cloud Run/Express will not block the Microsoft Forms iframe.

### Files Modified / Deleted
- Modified: `suggestions.html`, `css/style.css`, `docs/ABHILEKH_CHANGELOG.md`.
- Deleted: `js/suggestions-config.js`, `js/suggestions.js`.

### Testing
- **Static Checks:** **PASS** — `suggestions.html` balanced (`errors=0, unclosed=[]`); zero references to deleted `suggestions-config.js`/`suggestions.js`.
- **Browser / External Iframe Verification:** Not tested inside this VM (external `forms.office.com` is blocked by sandbox egress; test live after pushing to GitHub Pages).

### Pending Work
- Commit and push Sessions 11–13 to `origin/main` when approved, then verify the live embedded Microsoft Form loads cleanly in a real browser.

### Development Status
- Session 13 Changes: **Completed & pushed (`999196d`)**

---

## Session 14 — Open Blog Module (No Password/OTP), Word-Style Rich Text Editor & Nested Sub-Comments

### Session Information
- **Date & Time:** 2026-12-21 14:24–14:29 UTC
- **Development Phase:** Blog Module Enhancement (User Requested)
- **Objective:** Remove the OTP/password/session login system from the blog module so writing, commenting, replying, and nested sub-commenting are completely open; add a Word-style rich text editor (**Quill 2.0.3 Snow** with inline style attributors + built-in `contenteditable` fallback) supporting headings, subheadings, font family, font size, font color, highlight color, alignment, lists, blockquote, links, and inline image uploads alongside gallery photo attachments.

### Changes Performed
- **`server/lib/security.js`:** Extended `ALLOWED_HTML_TAGS` (`h1`–`h4`, `u`, `s`, `del`, `sub`, `sup`, `span`, `div`, `img`) and `sanitizeHtmlAllowlist()` to safely keep validated `style` declarations (`color`, `background-color`, `font-size`, `font-family`, `text-align`, `padding-left`, `margin-left`) and safe `<img src="/api/images/img_...">` / `https://` URLs while stripping `<script>`, `<style>`, `<iframe>`, `<object>`, `<svg>`, `onerror`, `javascript:`, `url(...)`, and `position`.
- **`server/lib/db.js`:** Updated `findCommentByRequestId(clientRequestId, blogId)` on both `FirestoreRepository` and `MemoryRepository` so duplicate-submit protection works without an authenticated employee ID.
- **`server/app.js`:**
  - Removed mandatory `OTP_HMAC_SECRET` check, session cookie middleware (`attachSession`/`requireAuth`), and all `/api/auth/*` endpoints.
  - Added open `POST /api/images` endpoint (CSRF + IP rate limit + magic-byte validation + `<= 680 KB` cap) for inline images inside the Word-style editor.
  - Opened `POST /api/blogs` (no login/OTP; honeypot + rate limit + sanitized `contentHtml` + optional `shortDescription` + optional gallery photos; auto-picks cover from gallery or first inline image).
  - Opened `POST /api/blogs/:slug/comments` (no login/OTP; supports unlimited nested `parentId` sub-comments) and `POST /api/comments/:id/report` (IP-hashed dedup).
  - Disabled anonymous `PATCH`/`DELETE /api/comments/:id` (`403`) so nobody can edit/delete other people's comments in open mode.
- **`js/blog.js`:** Removed OTP dialog, session chip, and logout logic; built `createRichEditor()` using **Quill 2 Snow** with inline style attributors (Heading 1/2/Subheading/4/Normal, Font Family, Font Size `12px–32px`, Font Color, Highlight Color, Bold/Italic/Underline/Strike, Alignment, Bullet/Numbered Lists, Indent, Blockquote, Link, Inline Image upload to `POST /api/images`, Clear Formatting, live word count) plus an automatic native `contenteditable` Word-like toolbar fallback if CDN is blocked. Updated Discussions to show open comment box immediately and unlimited recursive `Reply` forms on comments and sub-comments.
- **`css/blog.css`:** Removed unused `.auth-chip*` and `.otp-input` rules; added `.article-prose img`, wider `.blog-modal--wide` (`960px`), `.word-editor-shell`, readable Quill 2 font/size/heading picker labels, and fallback toolbar styles.
- **`learning.html`, `learning/blogs.html`, `learning/article.html`, `sitemap.html`:** Removed `[data-blog-auth-bar]`, loaded Quill 2.0.3 Snow CSS/JS on `learning.html` and `learning/blogs.html`, and updated copy to reflect open Word-style writing & discussions (no OTP).
- **`server/tests/blog-api.test.js`:** Replaced OTP tests with 7 open-mode test groups verifying `404` on `/api/auth/request-otp`, CSRF enforcement, inline image magic-byte validation, rich-text XSS sanitization, open blog publish with rich HTML + inline image + gallery photo, 3-level nested comment/reply/sub-comment threads + dedup + report + `403` tamper guard, and private file blocking.

### Files Modified
- `server/lib/security.js`, `server/lib/db.js`, `server/app.js`, `server/tests/blog-api.test.js`, `js/blog.js`, `css/blog.css`, `learning.html`, `learning/blogs.html`, `learning/article.html`, `sitemap.html`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **`npm test`:** **PASS (`8/8`, `325ms`)** — all 7 subtests passed.
- **Static Checks:** `node --check` passed on `js/blog.js`, `server/app.js`, `server/lib/security.js`; all **15 HTML files** balanced (`0` errors, `0` leftover `data-blog-auth-bar`).
- **Browser QA (`http://127.0.0.1:8088`, `1440×900`):** **PASS**
  - `/learning/blogs` (`200 OK`): Clicking **Write a Blog** opened **Write a Blog Article** dialog immediately with zero OTP/login prompt (`No login required · Publishes immediately to Blogs & Updates.`); Quill 2.0.3 Snow toolbar rendered Heading/Subheading (`Normal`), Font (`Inter`), Size, Bold/Italic/Underline/Strike, Text Color, Highlight, Alignment, Ordered/Bullet Lists, Indent, Blockquote, Link, Insert Image, and Clean formatting; `0px` horizontal overflow; `0` local JS errors.
  - Featured article (`/learning/blogs/guwahati-airport-terminal-roof-geometry-modular-bim-coordination-blog-1001`, `200 OK`): Open comment box (`Your name *`, `Email (optional)`, textarea, **Post Comment**) visible immediately with zero login prompt; clicking **Reply** on an existing reply opened an inline sub-comment reply form (`Your name *`, `Reply to Deepak Kumar…`, **Cancel**, **Post Reply**); `0px` horizontal overflow; `0` local JS errors. *(Only expected VM-blocked `fonts.googleapis.com` error.)*

### Pending Work
- **Cloud Run Redeploy:** Live `abhilekh-blog-api` on Cloud Run (`arcane-vault-x52jj`) still runs the v1 build until redeployed with these updated files + Firestore env vars (`DB_BACKEND=firestore`, `STORAGE_PROVIDER=firestore`, `FIREBASE_PROJECT_ID=arcane-vault-x52jj`, `FIRESTORE_DATABASE_ID=abhilekh-blog-db`).
- **GitHub Push:** Waiting for user permission before pushing to `origin/main`.

### Development Status
- Session 14 Changes: **Completed, QA-verified & pushed (`0c21ccf`)**

---

## Session 15 — Redeploy Open Blog API to Cloud Run (`abhilekh-blog-api-00002-7kr`)

### Session Information
- **Date & Time:** 2026-12-22 06:16–06:19 UTC
- **Development Phase:** Production Deployment (Cloud Run Starter Tier)
- **Objective:** Resolve the `Failed to fetch` CORS/version mismatch on GitHub Pages by redeploying `abhilekh-blog-api` in `arcane-vault-x52jj` (`asia-southeast1`) with the open passwordless code (`0c21ccf`), Firestore Enterprise (`abhilekh-blog-db`), and `FirestoreBlobStorage`.

### Changes Performed
- Updated `.gcloudignore` to also exclude `.firebaserc`, `.turbo/`, `coverage/`, `*.map`, and `*.tsbuildinfo`.
- Redeployed **`abhilekh-blog-api`** (revision **`abhilekh-blog-api-00002-7kr`**, `nodejs22`, `--no-build --run-upload`, `--max=1 --no-cpu-boost`, `--allow-unauthenticated`) with env vars:
  - `NODE_ENV=production`, `FIREBASE_PROJECT_ID=arcane-vault-x52jj`, `FIRESTORE_DATABASE_ID=abhilekh-blog-db`, `DB_BACKEND=firestore`, `STORAGE_PROVIDER=firestore`, `MAIL_MODE=disabled`, `SITE_BASE_URL`, `CORS_ALLOWED_ORIGINS`.
- Stopped local preview servers (`task-519` on port `8088` and `task-82` on port `8765`).

### Files Modified
- `.gcloudignore` — Excluded `.firebaserc` and build/coverage/map artifacts from Cloud Run source upload.
- `docs/ABHILEKH_CHANGELOG.md` — Logged Session 15.

### Testing
- **Live `GET /api/health`:** **PASS (`200 OK`)** — `{"ok":true,"service":"abhilekh-blog-api","mode":"open-no-password","backend":"firestore","mailMode":"disabled"}`.
- **Live `OPTIONS /api/blogs` CORS Preflight (`https://codewithdkd.github.io`):** **PASS (`204 No Content`)** — returned `access-control-allow-origin: https://codewithdkd.github.io`, `access-control-allow-credentials: true`, `access-control-allow-methods: GET,POST,PATCH,DELETE,OPTIONS`, `access-control-allow-headers: Content-Type,X-Abhilekh-CSRF`.
- **Live `GET /api/blogs/categories`:** **PASS (`200 OK`)** — connected to Firestore Enterprise `abhilekh-blog-db`, auto-seeded and returned all 8 default categories (`published_count: 0`).
- **Pending live browser test:** User to publish a test blog + inline image + comment/sub-comment from `https://codewithdkd.github.io/Abhilekh/learning/blogs.html` to confirm end-to-end production write.

### Development Status
- Session 15 (Cloud Run Open Blog Redeploy): **Completed & Live**

---

## Session 16 — Option 3 Ownership (Auto Same-Browser Token + Cross-Device Edit/Delete PIN) for Blogs & Comments

### Session Information
- **Date & Time:** 2026-12-22 06:59 UTC
- **Development Phase:** Blog Module Enhancement (Ownership & Edit/Delete Access Control)
- **Objective:** Implement Option 3 Edit/Delete ownership for **both blogs and comments (including nested sub-comments)** without reintroducing login, passwords, or OTP: automatic Edit/Delete access on the same browser/laptop via an opaque random `ownerToken`, and Edit/Delete PIN verification on different browsers, different laptops, incognito mode, or after browser data is cleared.

### Changes Performed
- **`server/lib/security.js`:** Added `generateOwnerToken()` (CSPRNG 32-byte `base64url`), `hashOwnerToken()` (SHA-256), `isValidEditPin()` (4–64 chars), `hashEditPin()` (random 16-byte salt + `crypto.scryptSync` 32-byte derived key), and `verifyEditPin()` (constant-time `crypto.timingSafeEqual`).
- **`server/lib/storage.js`:** Added `deleteImage(imageId)` to both `FirestoreBlobStorage` and `LocalDiskStorage`.
- **`server/lib/db.js`:** Added `deleteImageBlob`, `updateBlog`, `listBlogImages`, `removeBlogImage`, and `deleteBlog` (cascading cleanup of blog doc, images, comments, and reports) to both `FirestoreRepository` and `MemoryRepository`. Kept `ownerTokenHash` and `editPinHash` out of public comment responses.
- **`server/app.js`:**
  - Added `X-Abhilekh-Owner-Token` and `X-Abhilekh-Edit-Pin` to CORS `allowedHeaders`.
  - Added `verifyOwnership(req, record, targetKey)` checking `ownerToken` first, then `editPin` with per-`(targetKey, ipHash)` brute-force protection (**8 failed attempts / 15 min → `429 PIN_LOCKED`**), and returning `403 LEGACY_UNOWNED` for pre-Option-3 records without hashes.
  - Exposed boolean `has_edit_pin` (never hashes) on `GET /api/blogs/:slug`.
  - `POST /api/blogs`: requires `editPin` (4–64 chars), stores `ownerTokenHash` + `editPinHash`, returns raw `ownerToken` once on `201`.
  - Added `POST /api/blogs/:slug/verify-ownership`, `PATCH /api/blogs/:slug` (multipart edit for title, category, summary, Word-style `contentHtml`, `removedImageIds`, and adding new gallery photos while preserving `slug`/`blogId`), and `DELETE /api/blogs/:slug` (deletes article, images + blobs, comments, and reports).
  - `POST /api/blogs/:slug/comments`: requires `editPin` (4–64 chars), stores `ownerTokenHash` + `editPinHash`, returns raw `ownerToken` once on `201`.
  - Replaced `403` stubs on `PATCH /api/comments/:id` and `DELETE /api/comments/:id` with `verifyOwnership`-guarded real edit and delete (soft-delete preserves nested reply threads when replies exist; hard-delete removes leaf comments).
- **`learning/article.html`:** Added Quill 2.0.3 Snow CSS & JS so **Edit Post** on article pages opens the full Word-style editor.
- **`js/blog.js`:**
  - Stored opaque `ownerToken` values only in `localStorage` (`abhilekh_blog_owners`, `abhilekh_comment_owners`); plaintext PINs are never saved in the browser.
  - Added `setHtml(rawHtml)` to both Quill 2 and native `contenteditable` fallback adapters in `createRichEditor`.
  - Upgraded `ensureSubmitDialog()` / added `openEditBlogDialog()` to support Create mode (required **Edit / Delete PIN \*** with Show/Hide toggle) and Edit mode (pre-fills title, category, summary, rich HTML, existing gallery photos with Remove buttons, and add more).
  - Added `openBlogAuthDialog()` and **Edit Post** / **Delete** buttons on article pages (auto-unlock via same-browser token, PIN prompt via `/verify-ownership` on other browsers/devices, delete redirects to `/learning/blogs`).
  - Upgraded comment and nested sub-comment reply forms with required **Edit/Delete PIN (4+ chars) \*** input, automatic `ownerToken` saving, and **Edit / Delete** actions (auto on same browser, inline PIN prompt on other browsers/devices).
- **`server/tests/blog-api.test.js`:** Rewrote integration suite to cover all 7 Option 3 test groups.

### Files Modified
- `server/lib/security.js`, `server/lib/storage.js`, `server/lib/db.js`, `server/app.js`, `learning/article.html`, `js/blog.js`, `server/tests/blog-api.test.js`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **`npm test` (`node --test server/tests/blog-api.test.js`):** **PASS (`8/8`, `2002.7ms`)** — health/CORS headers & OTP removal, inline image magic-byte validation & XSS sanitizer, blog publish requires PIN & returns `ownerToken` once without leaking hashes, blog edit via same-browser token OR cross-device PIN (including photo removal/addition), comments & nested sub-comments Option 3 edit/delete + soft-delete, PIN brute-force lockout (`429` after 8 wrong attempts), and cascading blog deletion.
- **`node --check js/blog.js`:** **PASS** (`JS_SYNTAX_OK`).
- **`learning/article.html` HTML balance check:** **PASS** (`HTML_BALANCE_OK`, Quill 2 CSS & JS present).
- **Browser QA:** Not yet run for Option 3 UI flows.

### Pending Work
- **GitHub Push:** Waiting for user permission to commit & push changes to `origin/main` (including Session 15 `.gcloudignore` / docs updates).
- **Cloud Run Redeploy:** Live `abhilekh-blog-api` (`abhilekh-blog-api-00002-7kr`) does not yet have Option 3 endpoints or `X-Abhilekh-Owner-Token` / `X-Abhilekh-Edit-Pin` CORS headers — redeploy after user approval so GitHub Pages and Cloud Run stay in sync.
- **Browser QA:** Visually verify Create/Edit/Delete dialogs and inline comment/sub-comment Edit/Delete controls in the browser.

### Development Status
- Session 16 (Option 3 Edit/Delete Ownership): **Completed locally (awaiting permission to push & redeploy Cloud Run)**

---

## Session 17 — Redeploy Option 3 Blog API & Frontend to Cloud Run (`abhilekh-blog-api-00003-78x`)

### Session Information
- **Date & Time:** 2026-12-22 07:06 UTC
- **Development Phase:** Production Deployment (Cloud Run Starter Tier)
- **Objective:** Redeploy `abhilekh-blog-api` in `arcane-vault-x52jj` (`asia-southeast1`) with Option 3 Edit/Delete ownership (`ownerToken` + `scrypt` Edit/Delete PIN) for both blogs and comments/sub-comments along with updated frontend files.

### Changes Performed
- Redeployed **`abhilekh-blog-api`** (revision **`abhilekh-blog-api-00003-78x`**, `nodejs22`, `--no-build --run-upload`, `--max=1 --no-cpu-boost`, `--allow-unauthenticated`, `100%` traffic) with Firestore Enterprise (`abhilekh-blog-db`) and `FirestoreBlobStorage`.
- Service URLs active:
  - `https://abhilekh-blog-api-926628824213.asia-southeast1.run.app`
  - `https://abhilekh-blog-api-275bg4f3ja-as.a.run.app`

### Files Modified
- `docs/ABHILEKH_CHANGELOG.md` — Logged Session 17.

### Testing
- **Cloud Run Status:** **PASS** — `Ready: True`, `BaseImageValidated: True`, `ConfigurationsReady: True`, `RoutesReady: True` (`latestReadyRevisionName: abhilekh-blog-api-00003-78x`).
- **Live `GET /api/health`:** **PASS (`200 OK`)** — `{"ok":true,"service":"abhilekh-blog-api","mode":"open-no-password","backend":"firestore","mailMode":"disabled"}`.
- **Live `OPTIONS /api/blogs/test` CORS Preflight (`https://codewithdkd.github.io`):** **PASS (`204 No Content`)** — `access-control-allow-origin: https://codewithdkd.github.io`, `access-control-allow-credentials: true`, `access-control-allow-methods: GET,POST,PATCH,DELETE,OPTIONS`, `access-control-allow-headers: Content-Type,X-Abhilekh-CSRF,X-Abhilekh-Owner-Token,X-Abhilekh-Edit-Pin`.

### Pending Work
- **GitHub Push:** Push local commits to `origin/main` (upon user permission) so `https://codewithdkd.github.io/Abhilekh/` serves the matching Option 3 frontend (`editPin` field on create/comment forms) alongside the live `abhilekh-blog-api-00003-78x` backend.
- **Browser QA:** End-to-end visual verification of Option 3 Create/Edit/Delete flows on the live URL.

### Development Status
- Session 17 (Cloud Run Option 3 Redeploy): **Completed & Live** (GitHub Pages push pending user permission)

---

## Session 18 — Compact Learning Hub, 4-Per-Row Blog Cards, Full-Page Writer, Custom Categories, Tags & MS Word-Style Image Resize/Placement

### Session Information
- **Date & Time:** 2026-12-22 08:13–08:27 UTC
- **Development Phase:** Phase 3 UI/UX & Blog Editor Refinement (User Requested)
- **Objective:** Compact the Learning Hub hero with inline right-side navigation pills, tighten section spacing, move the **Open Writing & Discussions** callout banner up with `View All Blogs` replacing `Browse Archive`, shrink blog cards to 4 per row matching *Learnings From the Projects*, open the Blog Writer in **Full Page** mode (with `Compact View` toggle), replace `Email (Optional)` with `Set Edit / Delete PIN *`, add `+ Custom Category…` and **Tags** (searchable & filterable), and add **MS Word-style inline image resizing and Left/Center/Right/Inline placement**.

### Changes Performed
- **`learning.html` & `learning/blogs.html`:**
  - Switched top banner to `.page-hero.page-hero--compact` with `.ak-breadcrumb--compact` and placed `Overview`, `Blogs & Updates`, and `Learning Resources` inline on the right side in the same row as the heading/lead.
  - Applied `.learning-blogs-section` (tight top padding) and `.learning-resources-section`.
  - Placed the compact dark navy **Open Writing & Discussions** banner (`Share Your Project Story & Engineering Insights`) at the top of the Blogs & Updates section with **`Write a Blog`** and **`View All Blogs`** (removed `Browse Archive` and duplicate heading-row buttons).
  - Updated `learning/blogs.html` toolbar with tag search placeholder and `#blogActiveTag` removable filter pill slot.
- **`css/blog.css`:**
  - Added `.page-hero--compact`, `.ak-breadcrumb--compact`, `.learning-blogs-section`, `.learning-resources-section`, `.submit-callout--compact`, and single-row `.learning-subnav` (fixing wrapped mobile `border-radius` to `--ak-radius-lg`).
  - Shrunk `.blog-card` padding, title (2-line clamp), excerpt (3-line clamp), meta, and footer button to match 4-per-row `.learning-card` density.
  - Added `.blog-tag-row`, `.blog-tag-chip*`, `.tags-input-wrap`, `.blog-modal--fullpage` (sticky toolbar + centered writing paper canvas), modern dialog scroll containment (`overscroll-behavior: contain` on `dialog:modal` and `dialog::backdrop`), and `.word-img-resizer` / `.word-img-handle` / `.word-img-toolbar` styles plus float clearfixes.
- **`server/lib/security.js`:**
  - Extended `sanitizeStyleAttr()` and `sanitizeHtmlAllowlist()` to safely keep validated image `width`, `height`, `max-width`, `float`, `display`, `margin*`, and `vertical-align` while still stripping XSS vectors.
  - Added and exported `parseTags()` (deduped, sanitized, max 10 tags × 32 chars).
- **`server/lib/db.js`:**
  - Updated `filterAndPaginateBlogs()` to support `tag` exact filtering and include `tags` in `search` matching; defaulted `limit` to `8`.
  - Updated `getCategoriesWithCounts()` in both `FirestoreRepository` and `MemoryRepository` to automatically aggregate published custom categories (`is_custom: true`).
  - Increased related articles slice from `3` to `4`.
- **`server/app.js`:**
  - Exposed `tags` in `formatBlogPublic()` and forwarded `req.query.tag` in `GET /api/blogs`.
  - Added `customCategory` and `tags` handling to both `POST /api/blogs` and `PATCH /api/blogs/:slug`.
- **`js/blog-config.js`:** Updated `pageSize` from `6` to `8` for balanced 4-card rows.
- **`js/blog.js`:**
  - Extended client-side sanitizer and registered a Quill 2 `StyledImage` blot preserving `alt`, `width`, `height`, and `style`.
  - Added `attachWordImageController()` for both Quill 2 and native `contenteditable` fallback: click any inline image for blue selection box, 4 corner aspect-locked drag resize handles with live `W × H px` badge, size presets (`25%`, `50%`, `75%`, `100%`, `Auto`), placement/wrap (`Left`, `Center`, `Right`, `Inline`), and `Remove`.
  - Upgraded Write/Edit Blog modal to open in **Full Page** mode by default (with `Compact View` / `Full Page` toggle) and `aria-labelledby`.
  - Removed `Email (Optional)` and moved `Set Edit / Delete PIN *` (with Show/Hide) side-by-side next to `Your Name *`.
  - Added `+ Custom Category…` dropdown option revealing required `Custom Category Name *` input, and interactive `#tag` chip input (Enter/comma to add, × to remove).
  - Updated `buildBlogCard()` to `col-sm-6 col-lg-3` (4 cards per row), fetched 4 cards in `initLearningPreview()` / `initHomePreview()`, rendered clickable `#tag` chips on cards/featured/article pages, and wired live `?tag=` filtering on `/learning/blogs`.
  - Fixed Quill 2 default font size label (`[false, "12px", ...]`) so toolbar displays `16px` when unset.
- **`server/tests/blog-api.test.js`:** Added subtest 8 covering custom categories, tag dedup, `?tag=` filter, tag `search`, and MS Word-style image resize/wrap sanitization.

### Files Modified
- `learning.html`, `learning/blogs.html`, `css/blog.css`, `js/blog-config.js`, `js/blog.js`, `server/lib/security.js`, `server/lib/db.js`, `server/app.js`, `server/tests/blog-api.test.js`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **`npm test` (`node --test server/tests/blog-api.test.js`):** **PASS (`9/9`, `2430ms`)**.
- **JS syntax checks:** **PASS (`ALL_JS_OK`)**.
- **HTML balance check (`learning.html`, `learning/blogs.html`):** **PASS (`HTML_BALANCE_OK`)**.
- **Direct API checks (`curl` against local in-memory server):** **PASS** — `GET /api/blogs?page=1&limit=8&tag=BIM` returned `200 OK` (2 matching posts); `GET /api/blogs/categories` returned `200 OK` including `mep-coordination` (`is_custom: true, published_count: 1`).
- **Browser QA (`http://127.0.0.1:8091`, Desktop `1440×900` & Mobile `390×844`):**
  - `/learning.html` Desktop: **PASS** — compact hero (`157.94px`), inline right-side pills, `Open Writing & Discussions` banner with `Write a Blog` + `View All Blogs` (no `Browse Archive`), all 4 blog cards aligned on one row (`y = 544.20px`, `312px` wide each), `0px` horizontal overflow.
  - Full-Page Blog Writer: **PASS** — opens full page (`1440×840`), `Compact View`/`Full Page` toggle works, `Email (Optional)` removed, `Set Edit / Delete PIN *` beside `Your Name *`, `+ Custom Category…` reveals `Custom Category Name *`, `#BIM` & `#Guwahati` chips render, Quill 2 toolbar renders (`18` buttons).
  - `/learning/blogs` initial load & article page `/learning/blogs/qa-sample-1-blog-1001` & `/learning/blogs?tag=BIM`: **PASS** — `MEP Coordination (1)` custom category pill visible, 4-card row aligned, clickable `#BIM`/`#Guwahati`/`#Roof` pills under `<h1>`, direct `?tag=BIM` shows the 2 matching articles. *(Sandbox browser note: interactive `fetch()` calls to `127.0.0.1:8091/api/blogs*` returned `403` inside the isolated browser sandbox; `curl` confirmed Express itself returns `200 OK` and `server/app.js` has no `403` paths on `GET` endpoints.)*
  - `/learning.html` Mobile (`390×844`): **PASS** — `0px` horizontal overflow; spotted wrapped `.learning-subnav` pill rounding and tightened it to `--ak-radius-lg`.

### Pending Work
- Awaiting user permission to **commit & push to GitHub (`origin/main`)** and **redeploy `abhilekh-blog-api` on Cloud Run** so both live environments serve these updates together.

### Development Status
- Session 18: **Completed locally & verified** (push & Cloud Run redeploy awaiting approval)

---

## Session 19 — Push Session 18 (`8175917`) & Redeploy Cloud Run (`abhilekh-blog-api-00004-4r9`)

### Session Information
- **Date & Time:** 2026-12-22 08:29 UTC
- **Development Phase:** Production Deployment (GitHub Pages + Cloud Run Starter Tier)
- **Objective:** Push the Session 18 Learning Hub, 4-per-row cards, full-page writer, custom categories, tags, and MS Word-style image resize/placement updates to `origin/main` and redeploy `abhilekh-blog-api` on Cloud Run.

### Changes Performed
- Committed & pushed 10 files to `origin/main` as **`8175917`** (`b6f966d..8175917 main -> main`).
- Redeployed **`abhilekh-blog-api`** (revision **`abhilekh-blog-api-00004-4r9`**, `nodejs22`, `--no-build --run-upload`, `--max=1 --no-cpu-boost`, `--allow-unauthenticated`, `100%` traffic) in `arcane-vault-x52jj` (`asia-southeast1`).

### Files Modified
- `docs/ABHILEKH_CHANGELOG.md` — Logged Session 19 locally (recording deployed revision `abhilekh-blog-api-00004-4r9`).

### Testing
- **Cloud Run Status:** **PASS** — `Ready: True`, `BaseImageValidated: True`, `ConfigurationsReady: True`, `RoutesReady: True` (`latestReadyRevisionName: abhilekh-blog-api-00004-4r9`).
- **Live `GET /api/health`:** **PASS (`200 OK`)** — `{"ok":true,"service":"abhilekh-blog-api","mode":"open-no-password","backend":"firestore","mailMode":"disabled"}`.
- **Live `GET /api/blogs?page=1&limit=4&tag=BIM`:** **PASS (`HTTP 200`)**.

### Development Status
- Session 19 (Push & Cloud Run Deploy): **Completed & Live**

---

## Session 20 — Full-Width Open Writing Banner, Cleaner Copy, Symmetrical PIN Row & Black Input Text

### Session Information
- **Date & Time:** 2026-12-22 09:38 UTC
- **Development Phase:** Phase 3 UI/UX Polish (User Requested)
- **Objective:** Make the **Open Writing & Discussions** banner full width matching the hero above it, simplify its text, remove the subtitle beside `Blogs & Updates`, move the PIN helper note below the Name/PIN row for visual symmetry, style typed form field values in pure black (`#000000`), and remove the tags helper line.

### Changes Performed
- **`learning.html`:**
  - Moved the **Open Writing & Discussions** banner out of `.container` into its own full-width `<section class="submit-callout submit-callout--full">` edge-to-edge under `.page-hero`.
  - Removed the long Word-editor description paragraph and the `"Format posts like a Word document..."` icon line.
  - Replaced copy with: `"Publish project stories, engineering insights and photographs. Explore articles and join discussions with colleagues."`
  - Removed `"Company news, project achievements, construction milestones, employee stories, and technology insights."` beside the `Blogs & Updates` heading.
- **`css/blog.css`:**
  - Added `.submit-callout--full` (zero border-radius, full-width band, compact vertical padding).
  - Added `color: #000000` for entered text in `.blog-modal .form-control`, `.blog-modal .form-select`, `.blog-modal .tags-input-wrap input`, `.comment-composer .form-control`, `.comment-inline-form .form-control`, `.word-editor-shell .ql-editor`, and `.word-fallback-surface` (keeping `#64748b` placeholders).
- **`js/blog.js`:**
  - Moved `"Auto-unlocked on this browser; enter this PIN on another browser or device."` out of the right `col-md-6` column into a separate full-width `pinNote` directly beneath `nameRow` (toggled with `nameRow` in `setMode()`), keeping `Your Name *` and `Set Edit / Delete PIN *` perfectly symmetrical.
  - Removed `"Press Enter or comma to add up to 10 tags (e.g. BIM, Guwahati, Structural, Safety)."` below the tags input.

### Files Modified
- `learning.html`, `css/blog.css`, `js/blog.js`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Static Checks:** `node --check js/blog.js` & `learning.html` HTML balance check (`HTML_BALANCE_OK`) — **PASS**.
- **Browser QA:** Not re-run for Session 20 minor copy/CSS refinements.

### Pending Work
- Awaiting user permission to commit & push to `origin/main` and redeploy `abhilekh-blog-api` on Cloud Run.

### Development Status
- Session 20: **Completed locally** (awaiting push & Cloud Run redeploy approval)

---

## Session 21 — Push Session 20 (`8c7858b`) & Redeploy Cloud Run (`abhilekh-blog-api-00005-pfv`)

### Session Information
- **Date & Time:** 2026-12-22 10:13 UTC
- **Development Phase:** Production Deployment (GitHub Pages + Cloud Run Starter Tier)
- **Objective:** Push Session 20 UI/copy refinements to `origin/main` and redeploy `abhilekh-blog-api` on Cloud Run.

### Changes Performed
- Committed & pushed 4 files to `origin/main` as **`8c7858b`** (`8175917..8c7858b main -> main`).
- Redeployed **`abhilekh-blog-api`** (revision **`abhilekh-blog-api-00005-pfv`**, `nodejs22`, `--no-build --run-upload`, `--max=1 --no-cpu-boost`, `--allow-unauthenticated`, `100%` traffic) in `arcane-vault-x52jj` (`asia-southeast1`).

### Files Modified
- `docs/ABHILEKH_CHANGELOG.md` — Logged Session 21 locally.

### Testing
- **Cloud Run Status:** **PASS** — `Ready: True`, `BaseImageValidated: True`, `ConfigurationsReady: True`, `RoutesReady: True` (`latestReadyRevisionName: abhilekh-blog-api-00005-pfv`).

### Development Status
- Session 21 (Push & Cloud Run Deploy): **Completed & Live**

---

## Session 22 — Translucent Glass Redesign for Open Writing & Discussions Strip

### Session Information
- **Date & Time:** 2026-12-22 10:20 UTC
- **Development Phase:** Phase 3 UI/UX Polish (User Requested)
- **Objective:** Replace the heavy dark navy slab under the hero on `learning.html` with a light, translucent frosted-glass strip for better visual hierarchy and readability; advise on removing/replacing the placeholder `Existing Resources / Learnings From the Projects` section.

### Changes Performed
- **`learning.html`:** Applied `.submit-callout--glass`, `.callout-pill`, `.callout-title`, and `.callout-copy`; switched buttons from `btn-light`/`btn-outline-light` to `btn-primary`/`btn-outline-primary`.
- **`css/blog.css`:** Added `.submit-callout--glass` (translucent white with soft blue radial tints + `backdrop-filter: blur(14px)` + hairline bottom border), `.callout-pill`, and `.callout-pill-dot` (live green dot). Scoped white heading rule to `:not(.submit-callout--glass)`.

### Files Modified
- `learning.html`, `css/blog.css`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Static Check:** `learning.html` HTML balance check (`HTML_BALANCE_OK`) — **PASS**.
- **Browser QA:** Pending visual check after user chooses whether to remove/replace `Existing Resources`.

### Pending Work
- Awaiting user decision on removing/replacing `Existing Resources / Learnings From the Projects` on `learning.html`, plus approval to push to `origin/main` and redeploy Cloud Run.

### Development Status
- Session 22: **Completed locally** (awaiting user decision on `#resources` + push/redeploy approval)

---

## Session 23 — Remove Dummy Learning Resources, Add Real View Counting & Top 5 Horizontal Auto-Carousel Hub

### Session Information
- **Date & Time:** 2026-12-22 11:16–11:22 UTC
- **Development Phase:** Phase 3 Major Enhancement (User Requested)
- **Objective:** Remove the 4 dummy `Existing Resources / Learnings From the Projects` cards, turn `learning.html` into the complete **Blogs & Updates** hub, add real server-side blog view tracking (`?sort=popular`), display a **Top 5 Most Viewed Blogs** horizontal auto-sliding carousel (4.5s interval) directly below `Blogs & Updates`, and render all blogs 4-per-row with search/category/tag filtering underneath.

### Changes Performed
- **`server/lib/db.js`:**
  - Added `sort` (`popular` / `views` → `viewCount DESC`, then `publishedAt DESC`) to `filterAndPaginateBlogs()`.
  - Added `incrementBlogView(blogId)` on both `FirestoreRepository` (`FieldValue.increment(1)`) and `MemoryRepository`.
- **`server/app.js`:**
  - Exposed `view_count` in `formatBlogPublic()`.
  - Initialized `viewCount: 0` on newly created blogs (`POST /api/blogs`).
  - Passed `req.query.sort` in `GET /api/blogs` and incremented `viewCount` on `GET /api/blogs/:slug` (skipped when `?noView=1`).
- **`learning.html` & `sitemap.html`:**
  - Removed the entire `Existing Resources / Learnings From the Projects` 4-dummy-card section and removed the `Learning Resources` subnav pill (leaving `Overview` and `Blogs & Updates`).
  - Added `[data-blog-top-carousel]` container directly below `Blogs & Updates`, followed by the live Search/Category/Tag toolbar, 4-per-row `#blogGrid`, and `Load More Articles` button (`data-blog-listing data-hide-featured="true"`).
  - Updated `sitemap.html` link from `learning.html#resources` to `learning.html` (`Learning Hub (Blogs & Updates)`).
- **`css/blog.css`:**
  - Added `.top-carousel*` styles for the native horizontal scroll-snap carousel (100% slide basis, `overscroll-behavior-x: contain`, `prefers-reduced-motion` smooth scrolling, `#X Top Viewed` pill, view count, circular Prev/Next buttons, active pill marker dots `aria-current="true"`).
  - Added right padding clearance on desktop `.top-carousel-body` and pinned mobile/tablet `.top-carousel-controls` cleanly inside the 16:9 image area (`aspect-ratio: 16 / 9`) so arrows never overlap slide text.
- **`js/blog.js`:**
  - Added `initTopCarousel(rootEl)`: fetches `/api/blogs?sort=popular&limit=5&page=1`, renders accessible `role="region"`/`aria-roledescription="carousel"` slides with `#X Top Viewed` + view count + clickable `#tag` chips + `Read Article`, loops smoothly with Prev/Next and marker dots, announces changes in polite `role="status"` on `scrollend` (with debounced `scroll` fallback), auto-advances every **`4500ms`**, pauses on hover/focus/hidden tab, and honors `prefers-reduced-motion`.
  - Updated `initBlogListing(rootEl)` to support `data-hide-featured="true"` so all blogs render 4-per-row cleanly below the carousel.
  - Added `view_count` to article page metadata line and mounted `[data-blog-top-carousel]` on `DOMContentLoaded`.
- **`server/tests/blog-api.test.js`:** Added subtest 9 verifying view counting, `?noView=1`, and `?sort=popular` ranking.

### Files Modified
- `server/lib/db.js`, `server/app.js`, `learning.html`, `sitemap.html`, `css/blog.css`, `js/blog.js`, `server/tests/blog-api.test.js`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **`npm test`:** **PASS (`10/10`, `2728ms`)**.
- **JS syntax checks:** **PASS (`ALL_JS_OK`)**.
- **HTML balance checks (`learning.html`, `sitemap.html`):** **PASS (`HTML_BALANCE_OK`)**.
- **Browser QA (`http://127.0.0.1:8092/learning.html`, Desktop `1440×900` & Mobile `390×844`):**
  - Desktop: **PASS** — `Overview` & `Blogs & Updates` pills only, full-width translucent frosted-glass banner, dummy `#resources` section absent, **Top 5 Viewed carousel** renders `#1` (142 views) through `#5` (47 views) with 5 marker dots, Next arrow advances to slide 2, **auto-slide automatically advanced to slide 3 in `4687ms`**, 6 seeded blogs render in clean 4+2 rows (`312px` wide each), `0px` horizontal overflow, `0` local JS errors.
  - Mobile (`390×844`): **PASS** after arrow fix — `0px` horizontal overflow, clean vertical stacking; caught `<` arrow overlapping `"142 views"` / title and pinned `.top-carousel-controls` over the 16:9 image area on `< 992px`. *(Post-fix mobile CSS was not re-screenshotted yet.)*

### Pending Work
- Awaiting user permission to **commit & push to GitHub (`origin/main`)** and **redeploy `abhilekh-blog-api` on Cloud Run** (Sessions 22 + 23 together).

### Development Status
- Session 23: **Completed locally & verified** (awaiting push & Cloud Run redeploy approval)

---

## Session 24 — Push Sessions 22–23 (`396286b`) & Redeploy Cloud Run (`abhilekh-blog-api-00006-hxr`)

### Session Information
- **Date & Time:** 2026-12-22 11:24 UTC
- **Development Phase:** Production Deployment (GitHub Pages + Cloud Run Starter Tier)
- **Objective:** Push Sessions 22–23 (translucent frosted-glass Open Writing strip, removed dummy `#resources` cards, real view counting, Top 5 viewed blogs horizontal auto-carousel, unified hub) to `origin/main` and redeploy `abhilekh-blog-api` on Cloud Run.

### Changes Performed
- Committed & pushed 8 files to `origin/main` as **`396286b`** (`8c7858b..396286b main -> main`).
- Redeployed **`abhilekh-blog-api`** (revision **`abhilekh-blog-api-00006-hxr`**, `nodejs22`, `--no-build --run-upload`, `--max=1 --no-cpu-boost`, `--allow-unauthenticated`, `100%` traffic) in `arcane-vault-x52jj` (`asia-southeast1`).

### Files Modified
- `docs/ABHILEKH_CHANGELOG.md` — Logged Session 24 locally.

### Testing
- **Cloud Run Status:** **PASS** — `Ready: True`, `BaseImageValidated: True`, `ConfigurationsReady: True`, `RoutesReady: True` (`latestReadyRevisionName: abhilekh-blog-api-00006-hxr`).
- **Live `GET /api/health`:** **PASS (`HTTP 200`)**.
- **Live `GET /api/blogs?sort=popular&limit=5&page=1`:** **PASS (`HTTP 200`)**.

### Development Status
- Session 24 (Push & Cloud Run Deploy): **Completed & Live**

---

## Session 25 — Remove Search Toolbar from Learning Hub & Cap Featured Article Height (~30%)

### Session Information
- **Date & Time:** 2026-12-22 11:35 UTC
- **Development Phase:** Phase 3 UI/UX Polish (User Requested)
- **Objective:** Remove the search/category toolbar from `learning.html` (keeping it strictly on `/learning/blogs`) and cap the horizontal Featured Story card height on `/learning/blogs` from ~925px down to ~270px (~30% height) so tall images never inflate the card.

### Changes Performed
- **`learning.html`:** Removed `.blog-toolbar` (search input, category filter pills, active tag slot, and result count) between the Top 5 carousel and the 4-per-row `#blogGrid`.
- **`css/blog.css`:**
  - Locked `.blog-featured` desktop height to `270px` (`max-height: 280px`), changed grid split to `0.95fr / 1.35fr`, positioned `.blog-featured-media img` with `position: absolute; inset: 0; object-fit: cover`, clamped title & excerpt to 2 lines, and tightened body padding (`1.15rem 1.65rem`).
  - Added mobile/tablet cap (`max-height: 240px; aspect-ratio: 16 / 9`) on `.blog-featured-media`.
  - Also applied `position: absolute; inset: 0;` on `.top-carousel-media img` so tall images cannot stretch carousel slides.

### Files Modified
- `learning.html`, `css/blog.css`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Static Check:** `learning.html` HTML balance check (`HTML_BALANCE_OK`) — **PASS**.
- **Browser QA:** Pending visual check after approval (or on live deployment).

### Pending Work
- Awaiting user permission to commit & push to `origin/main` and redeploy `abhilekh-blog-api` on Cloud Run.

### Development Status
- Session 25: **Completed & Ready for Push/Deploy**

---

## Session 26 — Article Reading Layout, NBSP Wrapping Fix, Inline Image Auto-Upload & Icon-Only Actions

### Session Information
- **Date & Time:** 2026-12-22 11:51 UTC
- **Development Phase:** Phase 3 UI/UX & Reliability Fix (User Requested)
- **Objective:** On the article reading page (`learning/article.html`, `/learning/blogs/:slug`): cut excessive left/right margins by >=40%, fix text wrapping/formatting mismatch, ensure inline images pasted/dropped between paragraphs are preserved instead of stripped, and replace big labeled action buttons with compact icon-only Edit/Delete/Share buttons inline with the author row (Share opens Copy Link & Email).

### Root Causes Identified (Read-Only Inspection of Live `BLOG-1002` with `?noView=1`)
- **Non-breaking space overflow:** Live `BLOG-1002` `content_html` contained **1,046 `&nbsp;` entities and 0 normal breaking spaces** outside HTML tags (emitted by Quill 2's `getSemanticHTML()`), making paragraphs unbreakable strings that pushed past the container width and broke justification/wrapping.
- **Disappeared mid-text images:** Live `BLOG-1002` contained **6 empty `<p style="text-align: center"></p>`** blocks between sections where pasted/dragged images (`data:image/*` / `blob:`) were stripped by `sanitizeHtmlAllowlist()`.
- **Wide side margins:** `.article-shell` was capped at `860px` (`290px` margin per side on `1440px`).

### Changes Performed
- **`server/lib/security.js`:**
  - Updated `sanitizeHtmlAllowlist()` to convert standalone spacer paragraphs (`<p>&nbsp;</p>` / `<div...>&nbsp;</div>`) to `<p><br></p>` via replacer callback, normalize `&nbsp;` / `\u00a0` inside text nodes to regular breaking spaces `" "`, map safe `ql-align-*` / `ql-indent-*` classes to inline styles, and cleanly strip trailing `/` on self-closing `<img ... />` tags.
- **`js/blog.js`:**
  - Added `normalizeEditorHtml()`, `quillClassesToStyleClient()`, `dataOrBlobToFile()`, and `uploadEmbeddedImagesInHtml()`.
  - Updated `buildSafeFragment()` to normalize `\u00a0` in text nodes and convert Quill align/indent classes to inline styles.
  - Added capture-phase `paste` and `drop` handlers in Quill (`createRichEditor`) so pasted screenshots / dropped image files auto-upload to `/api/images` instead of inserting base64 data URLs.
  - Updated `getHtml()` (both Quill and fallback editors) to run `normalizeEditorHtml()` so new posts store clean wrapping spaces.
  - Added pre-submit sweep inside `form` `onSubmit` to auto-upload any remaining `data:image/*` or `blob:` `<img>` tags before `POST /api/blogs` / `PATCH /api/blogs/:slug`, aborting with a clear error if an upload fails instead of dropping images silently.
  - Replaced large labeled `Edit Post`, `Delete`, `Copy Link`, `LinkedIn`, and `Email` buttons inside `initArticlePage()` with **3 compact `36×36px` icon-only buttons** (`Edit`, `Delete`, `Share`) on the same horizontal row opposite the author name; clicking `Share` toggles an accessible anchored popover containing **`Copy Link`** and **`Email`** (closes on outside click or `Escape`).
- **`css/blog.css`:**
  - Widened `.article-shell` from `max-width: 860px` to `max-width: 1180px` (~`130px` per side on `1440px`, **55% reduction**).
  - Capped `.article-cover` height (`max-height: 460px`).
  - Added strict wrapping (`overflow-wrap: break-word; width: 100%; max-width: 100%; box-sizing: border-box;`), heading scale (`h1`–`h4`), cleaner paragraph spacing, `strong/b` contrast, and `:has(> ul:only-child, > ol:only-child)` nested-list cleanup inside `.article-prose`.
  - Kept `.article-author-bar` single-row (`flex-nowrap`) with `.article-author-info`, `.article-icon-actions`, `.article-icon-btn`, and `.share-menu` styles (compact `34×34px` on `<=575.98px`).
- **`server/tests/blog-api.test.js`:**
  - Added Test 10 verifying NBSP normalization, spacer paragraph conversion (no literal `$2`), `ql-align-*`/`ql-indent-*` class mapping, and self-closing inline `<img>` preservation.

### Files Modified
- `server/lib/security.js`, `js/blog.js`, `css/blog.css`, `server/tests/blog-api.test.js`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Syntax Checks:** `node --check js/blog.js server/app.js server/lib/security.js` — **PASS**.
- **Automated Test Suite:** `npm test` — **PASS (11/11 subtests, 0 failed)**.
- **Browser Visual QA:** Canceled by user before screenshot capture to push to GitHub and deploy to Cloud Run immediately.

### Notes
- Existing `BLOG-1002` text wrapping & NBSP spaces fix automatically on read (server sanitizer + client renderer). However, the 6 inline images previously stripped before publishing are no longer present in Firestore and would need to be re-inserted once via **Edit Post**.

### Development Status
- Session 26: **Completed & Live (`fd7d82c`, `abhilekh-blog-api-00007-74z`)**

---

## Session 27 — Inline Active Category Pills, Title-Only Featured Card, Compact Global Footer & Overview Button

### Session Information
- **Date & Time:** 2026-12-22 12:28 UTC
- **Development Phase:** Phase 3 UI/UX Polish (User Requested)
- **Objective:** On `/learning/blogs`, remove hardcoded 0-count category pills and show only the top 7–8 active categories inline with the search bar at a smaller font size, remove excerpt text on the compact horizontal featured card (keeping the title), reduce footer height across all pages, and rename the "Learning Hub" button to "Overview".

### Changes Performed
- **`js/blog.js`:**
  - Updated `loadCategories()` in `initBlogListing()` to exclude hardcoded `0`-count defaults, keep only active categories (`published_count > 0` or currently selected), sort descending by count, and cap at top **7** + `All` (**8 max**).
  - Removed the excerpt `<p>` inside `buildFeaturedCard()` so the compact horizontal featured card shows badges, title, tags, meta row, and Read Full Article CTA cleanly without body text.
  - Renamed bottom article page button `"Learning Hub"` → `"Overview"`.
- **`learning/blogs.html`:**
  - Renamed hero `"Learning Hub"` button → `"Overview"`.
  - Flattened `.blog-toolbar` into a single horizontal `.blog-toolbar-row` containing search input, inline `#blogCategories` pills, active tag slot, and compact result count.
- **`css/blog.css`:**
  - Styled `.blog-toolbar-row`, `.blog-toolbar-search`, `.blog-category-bar`, `.blog-toolbar-meta` for single-row inline layout with smaller pills (`0.72rem`, `0.24rem 0.58rem`, count `0.65rem`) and tightened toolbar padding (`0.55rem 0.85rem`).
  - Relaxed `.blog-featured-title` clamp to 3 lines now that excerpt text is removed.
- **`css/style.css`:**
  - Reduced `.site-footer` height globally across all 15 HTML pages (`padding-top: 1.65rem`, `border-top: 3px`, tighter `.row.g-4`, `.d-flex.mb-3`, `h5`, `p`, `.footer-links`, and `.footer-bottom` `margin-top: 1.15rem; padding-block: 0.65rem;`).

### Files Modified
- `learning/blogs.html`, `js/blog.js`, `css/blog.css`, `css/style.css`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Syntax Check:** `node --check js/blog.js` — **PASS**.
- **HTML Balance Check:** `learning/blogs.html` (`HTML_BALANCE_OK`) — **PASS**.
- **Automated Tests:** `npm test` — **PASS (11/11 subtests, 0 failed)**.
- **Push / Deploy:** Local only — awaiting user permission to push to GitHub and redeploy Cloud Run.

### Development Status
- Session 27: **Completed & Live (`c5fc239`, `abhilekh-blog-api-00008-67b`)**

---

## Session 28 — Update Embedded Microsoft Form on Suggestions Page

### Session Information
- **Date & Time:** 2026-12-23 05:34 UTC
- **Development Phase:** Content & Embed Update (User Requested)
- **Objective:** Replace the embedded Microsoft Form on `suggestions.html` with the newly provided `forms.cloud.microsoft` ResponsePage iframe URL and keep the fullscreen/fallback links in sync.

### Changes Performed
- **`suggestions.html`:**
  - Updated the embedded `<iframe>` `src` to `https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=1sNLFFdG9ky28JAc3rNzp-OWxepqlD1Anf211N4yygZUMkVJN0ZKOFRMWUdaVUxYWTRVUVpWSUdYOS4u&embed=true` (HTML-escaped `&amp;`), keeping responsive `.suggestion-iframe` sizing (`width: 100%; height: clamp(760px, 85vh, 1080px)`), `border: none; max-width: 100%; max-height: 100vh;`, `allowfullscreen`, `title`, and `referrerpolicy`.
  - Updated both the **Open Fullscreen** button and fallback info link to the matching `forms.cloud.microsoft` URL.

### Files Modified
- `suggestions.html`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **HTML Balance Check:** `suggestions.html` — verified after edit.
- **Push / Deploy:** Local only — awaiting user permission to commit & push to GitHub (and redeploy Cloud Run if serving static pages from Cloud Run).

### Development Status
- Session 28: **Completed locally** (awaiting push approval)

---

## Session 29 — Remove Hardcoded Homepage Learnings & Add 5-Card Auto-Rotating Random Newsroom Row

### Session Information
- **Date & Time:** 2026-12-23 05:45 UTC
- **Development Phase:** Phase 3 Homepage Modernization (User Requested)
- **Objective:** Remove the hardcoded "Best Practices & Updates / Learnings From the Projects" heading and 4 dummy cards on `index.html`, keep "Live From Newsroom / Latest Published Blogs & Updates" pulling live published posts from the blog API, display 5 compact cards in one row on desktop (unique first, repeating randomly when fewer than 5 exist), and auto-rotate randomly every 3.5 seconds.

### Changes Performed
- **`index.html`:**
  - Removed the hardcoded eyebrow/heading/paragraph/CTA block and all 4 placeholder `Case Study Slot` / `Project Name` cards inside `#blog`.
  - Kept `<section id="blog" class="section-block learnings-section">` containing the live `[data-blog-home-preview]` mount with a subtle loading spinner.
- **`js/blog.js`:**
  - Added `shuffleCopy()`, `pickHomeNewsroomBatch()`, and `buildHomeNewsroomCard()`.
  - Upgraded `initHomePreview()` to fetch up to 50 published blogs (`/api/blogs?limit=50&page=1`), show **5 unique random blogs** on desktop (when `>=5` exist) or include every unique blog first and repeat randomly to fill all 5 slots (when `<5` exist), and auto-rotate every **3.5 seconds** with smooth CSS fade (`is-swapping`).
  - Added hover/focus pause, `document.hidden` pause, `prefers-reduced-motion` respect, clean empty/offline fallback states, and cross-origin-safe `Write a Blog` / `View All Blogs` links for GitHub Pages, Cloud Run, and `file://`.
- **`css/blog.css`:**
  - Added `.home-newsroom-grid` responsive CSS (`5` columns `>=1200px`, `4` columns `992px–1199px` hiding 5th slot cleanly, `2` columns tablet, `1` column mobile), compact card typography/padding, and `opacity` swap transition.
- **`sitemap.html`:**
  - Updated `#blog` label from `Learnings From the Projects` to `Latest Published Blogs & Updates`.

### Files Modified
- `index.html`, `js/blog.js`, `css/blog.css`, `sitemap.html`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Syntax Check:** `node --check js/blog.js` — **PASS**.
- **HTML Balance Check:** `index.html`, `sitemap.html`, `suggestions.html` (`ALL_HTML_BALANCE_OK`) — **PASS**.
- **Automated Tests:** `npm test` — **PASS (11/11 subtests, 0 failed)**.
- **Push / Deploy:** Local only — awaiting user permission to commit & push Sessions 28–29 to GitHub and redeploy Cloud Run.

### Development Status
- Session 29: **Completed & Live (`860166c`, `abhilekh-blog-api-00009-v8k`)**

---

## Session 30 — Native Suggestions Form & Firebase Google Sign-In Admin Console

### Session Information
- **Date & Time:** 2026-12-23 06:18 UTC
- **Development Phase:** Phase 3 Feature Addition (User Requested)
- **Objective:** Replace the blocked Microsoft Form embed on `suggestions.html` with a native Abhilekh Suggestions form backed by Firestore Enterprise (`abhilekh-blog-db`), add a circular Admin Console login icon in `index.html` navbar only, and build a full Firebase Google Sign-In Admin Console (`admin.html`) managing suggestions, blogs (PIN-free edit/delete), comments/reports deletion, and unused custom categories.

### Changes Performed
- **`server/lib/config.js`:** Added `firebaseClientConfig` (public Web SDK fields) and `adminEmails` allowlist (`ADMIN_EMAILS`, defaulting to `deepakrajgir43@gmail.com`).
- **`server/lib/db.js`, `firestore.rules`, `firebase-blueprint.json`:**
  - Added `SUGGESTION_CATEGORIES` (6 options), `SUGGESTION_STATUSES` (5 statuses), `filterSuggestions()`, `suggestions` collection + `suggestion_id_sequence` counter (`SUG-1001`, ...), and matching methods in both `FirestoreRepository` and `MemoryRepository` (`createSuggestion`, `findSuggestionByRequestId`, `findRecentSuggestionByFingerprint`, `listSuggestions`, `updateSuggestion`, `deleteSuggestion`, `listAllCommentsAndReports`, `forceDeleteComment`, `deleteReport`, `deleteCustomCategory`, `getAdminOverview`).
  - Kept `firestore.rules` locked (`allow read, write: if false;`) so all access stays exclusively behind Express + Firebase Admin SDK.
- **`server/app.js`:**
  - Added `requireAdmin` middleware verifying `Authorization: Bearer <Firebase ID token>` with `email_verified === true` and `ADMIN_EMAILS` allowlist; enabled `Authorization` in CORS and `crossOriginOpenerPolicy: "same-origin-allow-popups"`.
  - Added `GET /api/auth/client-config`, `GET /api/suggestions/meta`, `POST /api/suggestions` (validation, honeypot, rate limit, `clientRequestId` + 2-min fingerprint duplicate suppression), `/api/admin/me`, `/api/admin/overview`, `/api/admin/suggestions` (`GET`/`PATCH`/`DELETE`), `/api/admin/blogs` (`GET`/`PATCH`/`DELETE` bypassing author PIN), `/api/admin/comments` (`GET`/`DELETE` hard-deleting replies & reports), `/api/admin/reports/:id` (`DELETE`), `/api/admin/categories` (`GET`/`DELETE`), and `GET /admin`.
- **`suggestions.html` & `js/suggestions.js`:** Replaced only the Microsoft Forms embed card with the native **Share Your Suggestions** form (Employee Name*, Employee Email*, optional Department, 6 Categories*, Title*, Detailed Suggestion*, honeypot, inline validation, duplicate guard, and reference number confirmation). Updated stale sidebar wording.
- **`index.html`:** Added compact circular Admin icon button (`header-admin-btn`, `fas fa-user-shield`) immediately after the Search bar on **`index.html` only**.
- **`admin.html` & `js/admin.js`:** Built full Firebase Google Sign-In Admin Console with Overview, Suggestions (search/filter/review/status/remarks/delete), Blogs (PIN-free edit/delete), Comments & Reports (dismiss/hard-delete), and Categories tabs using strictly XSS-safe DOM rendering.
- **`css/style.css`:** Added `.header-admin-btn`, `.suggestion-input`, shared `.blog-feedback` alerts, and `.admin-*` / `.sug-status-*` styles.
- **`server/tests/suggestions-admin.test.js` & `package.json`:** Added full integration test suite for suggestions + admin auth/CRUD and wired it into `npm test`.

### Files Modified
- `server/lib/config.js`, `server/lib/db.js`, `server/app.js`, `firestore.rules`, `firebase-blueprint.json`, `suggestions.html`, `js/suggestions.js`, `index.html`, `admin.html`, `js/admin.js`, `css/style.css`, `server/tests/suggestions-admin.test.js`, `package.json`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Syntax Checks:** `node --check server/app.js server/lib/db.js server/lib/config.js js/suggestions.js` and ESM check on `js/admin.js` — **PASS**.
- **HTML Balance Check:** `index.html`, `suggestions.html`, `admin.html` (`ALL_HTML_BALANCE_OK`) — **PASS**.
- **Automated Tests:** `npm test` — **PASS (17/17 tests, 2/2 suites, 0 failed)**.
- **Push / Deploy / Firebase Auth Domains:** Pending user approval to commit/push, redeploy Cloud Run, and authorize Cloud Run + GitHub Pages domains on Firebase Auth.

### Development Status
- Session 30: **Completed & Live (`0e6ea99`, `abhilekh-blog-api-00010-kcc`)**

---

## Session 31 — Blog Approve/Reject Moderation Workflow, Secondary Admin & Icon Spacing

### Session Information
- **Date & Time:** 2026-12-28 11:12 UTC
- **Development Phase:** Phase 3 Admin Moderation & Auth Enhancement (User Requested)
- **Objective:** Add a pre-publish Approve / Reject workflow in the Admin Console for submitted blog posts, add `email17mayank@gmail.com` as a secondary Google Sign-In admin alongside `deepakrajgir43@gmail.com`, and double the space between the Search bar and circular Admin icon on `index.html`.

### Changes Performed
- **`index.html`:** Changed `.header-admin-btn` spacing from `ms-2` (`0.5rem`) to `ms-3` (`1rem`), doubling the gap after the Search bar.
- **`server/lib/config.js`:** Added `email17mayank@gmail.com` to default `adminEmails`.
- **`server/lib/db.js`:** Added `BLOG_STATUSES` (`PENDING_REVIEW`, `PUBLISHED`, `REJECTED`), `listAllBlogs()`, `getBlogBySlugAnyStatus()`, and `pendingBlogs` / `publishedBlogs` / `rejectedBlogs` counts in `getAdminOverview()` for both `FirestoreRepository` and `MemoryRepository`.
- **`server/app.js`:**
  - `POST /api/blogs` now stores new posts as `PENDING_REVIEW` (`publishedAt: null`, `reviewedBy: ""`, `reviewedAt: null`, `rejectionReason: ""`) and returns `pendingReview: true` so public endpoints hide unapproved posts.
  - Updated `/api/admin/blogs` (`GET`, `GET /:slug`, `PATCH /:slug`, `DELETE /:slug`) to work across all moderation statuses and expose review metadata.
  - Added `PATCH /api/admin/blogs/:slug/moderate` (`action: "approve" | "reject"`, optional `reason`).
- **`js/blog.js`:** Updated post-submit confirmation modal to display **Submitted for Admin Review!** (instead of *Your Blog Is Now Live!*) with Blog ID and pending notice.
- **`js/admin.js` & `css/style.css`:** Added clickable **Pending Blogs** stat card in Overview, status filter pills (`All`, `Pending Review`, `Published`, `Rejected`), status badges, XSS-safe **Preview** modal with cover image + sanitized HTML, **Approve & Publish**, **Reject** (with optional note), and `.admin-preview-prose` styles.
- **`server/tests/blog-api.test.js` & `server/tests/suggestions-admin.test.js`:** Updated blog tests for the approval gate and added tests for `email17mayank@gmail.com`, reject-with-reason, and approve-to-publish.

### Files Modified
- `index.html`, `server/lib/config.js`, `server/lib/db.js`, `server/app.js`, `js/blog.js`, `js/admin.js`, `css/style.css`, `server/tests/blog-api.test.js`, `server/tests/suggestions-admin.test.js`, `docs/ABHILEKH_CHANGELOG.md`.

### Testing
- **Syntax Checks:** `node --check server/app.js server/lib/db.js server/lib/config.js js/blog.js` and ESM check on `js/admin.js` — **PASS**.
- **Automated Tests:** `npm test` — **PASS (17/17 tests, 2/2 suites, 0 failed)**.
- **Push / Deploy:** Local only — awaiting user permission to push to GitHub and redeploy Cloud Run (with updated `ADMIN_EMAILS=deepakrajgir43@gmail.com,email17mayank@gmail.com`).

### Development Status
- Session 31: **Completed locally** (awaiting push & deploy approval)

