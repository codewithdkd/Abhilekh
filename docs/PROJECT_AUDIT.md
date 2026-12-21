# Abhilekh — Complete Codebase & UX Audit Report

**Project:** Abhilekh — Centralized Engineering Knowledge & Document Repository (Design & Build, Shapoorji Pallonji Private Limited)  
**Repository:** `codewithdkd/Abhilekh` (`main` branch, 25 commits)  
**Audit Date:** 2026-12-21  
**Auditor Role:** Senior Frontend Developer, UI/UX Designer, Software Architect & QA Engineer  

---

## 1. Executive Summary

Abhilekh is a lightweight, zero-build static web platform built on HTML5, CSS3, Bootstrap 5.0.0 (customized from a third-party template), jQuery 3.6.4, and vanilla JavaScript. Its flagship functional workflow connects directly to a Google Sheets backend (`Sheet1` and `Sheet3`) to browse engineering documents for the **Guwahati Airport (LGBI)** project.

While the core concept and copy are strong, the audit identified **critical security exposures** (hardcoded API key, unescaped `innerHTML` DOM XSS sinks), **broken brand theming** (a partial manual edit left 31 neon-green `#00d084` rules inside `css/bootstrap.min.css` alongside 3 corporate-blue `#0072b7` edits, while `scss/bootstrap.scss` still defines `#00D084`), **structural HTML defects** (unclosed navbar `<div>` tags, stray `</i>` tags, duplicate Bootstrap CDN loads), **navigation inconsistencies** (most links point to `Inprogress.html`, case-mismatch `residential.html` vs `Residential.html`, aviation page links to `trial.html` instead of `Guwahati Airport.html`), and **heavy unoptimized media** (16 MB in `img/`, led by a 5.36 MB PNG hero slide).

All existing functionality, project content, and Google Sheets data bindings can be preserved while transforming Abhilekh into a cohesive, accessible, fast, enterprise-grade knowledge platform without introducing any frontend framework or build-chain complexity.

---

## 2. Existing Architecture & Folder Structure

```text
Abhilekh/
├── index.html                  # Homepage (522 lines) — hero carousel, about, 6 sectors, 4 blogs, team, footer
├── aviation.html               # Aviation sector listing (187 lines) — 3 project cards
├── Guwahati Airport.html       # Project overview + Sheet1 document browser (288 lines)
├── trial.html                  # Experimental Sheet3 recursive folder-tree browser (388 lines)
├── commercial.html             # Sector placeholder page (190 lines) — commented-out aviation clone
├── healthcare.html             # Sector placeholder page (190 lines) — commented-out aviation clone
├── institutional.html          # Sector placeholder page (190 lines) — commented-out aviation clone
├── Residential.html            # Sector placeholder page (190 lines) — uppercase filename
├── sports.html                 # Sector placeholder page (190 lines) — commented-out aviation clone
├── Inprogress.html             # Generic work-in-progress page (109 lines)
├── READ-ME.txt                 # Single-line repo description
├── .gitattributes              # Git line-ending configuration
├── css/
│   ├── bootstrap.min.css       # 216 KB, UNMINIFIED (12,530 lines) with UTF-8 BOM & partial #0072b7 patch
│   └── style.css               # 16 KB (804 lines) — template stylesheet with unused rules
├── scss/
│   ├── bootstrap.scss          # 32 lines — out of sync ($primary: #00D084)
│   └── bootstrap/              # Full vendored Bootstrap 5.0.0 SCSS source (492 KB)
├── js/
│   └── main.js                 # 137 lines — spinner, WOW init, sticky nav, 3 Owl Carousels, counter, back-to-top
├── lib/                        # Vendored third-party libraries (352 KB total)
│   ├── animate/                # animate.css + animate.min.css (48 KB)
│   ├── counterup/              # counterup.min.js (8 KB) — UNUSED on all pages
│   ├── easing/                 # easing.js + easing.min.js (12 KB)
│   ├── lightbox/               # lightbox.min.css/js + images (56 KB) — UNUSED on all pages
│   ├── owlcarousel/            # owl.carousel JS/CSS/themes/LICENSE (176 KB) — only used on index.html
│   ├── waypoints/              # waypoints.min.js + links.php (20 KB) — UNUSED; contains stray PHP file
│   └── wow/                    # wow.js + wow.min.js (32 KB) — legacy 2016 scroll-reveal library
└── img/                        # 31 files totaling ~16 MB (includes 607 KB Thumbs.db & unused duplicates)
```

### How Projects & Documents Are Currently Organized
1. **Top level:** Business segments (Commercial, Healthcare & Hospitality, Aviation, Institutional, Residential, Sports Facilities) are listed on `index.html`.
2. **Sector level:** Only `aviation.html` has live project cards (Guwahati Airport, Veer Savarkar International Airport, Leh Airport). The other five sector pages exist in the repo with commented-out copies of the Aviation markup and a raw `img/pending.png` image, yet `index.html`, `aviation.html`, `Guwahati Airport.html`, and `trial.html` all route those five sectors to `Inprogress.html` instead of the sector pages.
3. **Project & Document level:** Only Guwahati Airport has a live document directory, backed by Google Sheets API v4:
   - `Guwahati Airport.html` reads `Sheet1` (`[documentType, description, fileName, fileLink]`) using a 2-level dropdown + Submit button.
   - `trial.html` (which `aviation.html` currently links to) reads `Sheet3`, splitting `>`-delimited folder paths into dynamic cascading dropdowns.
   - Neither page provides keyword search, sorting, loading feedback, empty-state messaging, or error recovery.

---

## 3. Current Technology Stack

| Layer | Technology | Version / Source | Notes |
|---|---|---|---|
| Markup | HTML5 | Static `.html` files | Zero templating or build step |
| Styling | Bootstrap CSS | v5.0.0 local + v5.0.2 CDN (on 2 pages) | Double-loaded on `Guwahati Airport.html` and `trial.html` |
| Preprocessor | SCSS source | Bootstrap 5.0.0 vendored | Not actively compiled; out of sync with `css/bootstrap.min.css` |
| Custom CSS | `css/style.css` | 804 lines | Contains unused `.topbar`, `.feature`, `.offer-section`, `.team-icon` rules |
| Icons & Fonts | Font Awesome 5.15.4, Bootstrap Icons 1.4.1, Google Fonts (`Inter`, `Roboto`) | External CDNs | No SRI hashes on CDN assets |
| Scripting | jQuery 3.6.4, Bootstrap Bundle 5.0.0, Owl Carousel, WOW.js, Waypoints, CounterUp, Lightbox, Easing, Axios (CDN) | Mixed local + CDN | Heavy duplication; several libraries unused |
| Data Backend | Google Sheets API v4 | Client-side `fetch()` / `axios.get()` | Hardcoded `SHEET_ID` and `API_KEY` in client JS |
| Feedback | Microsoft Forms | External link | `https://forms.office.com/r/26GnhX8R5u` |

---

## 4. Existing Functionalities Inventory

| Feature | Current Location | Status | Notes to Preserve |
|---|---|---|---|
| Hero image carousel (5 slides) | `index.html` | Working | Preserve all 5 images & tagline |
| About Abhilekh narrative | `index.html` | Working | Preserve SPCL Design & Build narrative |
| Business Segments grid (6 sectors) | `index.html` | Partially wired | 5 of 6 link to `Inprogress.html` instead of sector pages |
| Learnings / Blog carousel (4 cards) | `index.html` | Placeholder content | Reversed prev/next arrows in `js/main.js` |
| Team cards + group photo | `index.html` | Placeholder names | Preserve 4-card layout + `img/Team.jpg` |
| Suggestions / Query form link | All navbars | Working | Leading space in `href` on 7 pages |
| Aviation sector listing (3 airports) | `aviation.html` | Working | Guwahati card points to `trial.html` instead of `Guwahati Airport.html` |
| Sheet1 2-level document browser | `Guwahati Airport.html` | Working | Yellow inline UI, no search, XSS sink, unguarded Submit |
| Sheet3 recursive folder-tree browser | `trial.html` | Working (buggy) | Stacked `click` listener leak on `collapseButton`, XSS sink |
| Sector onboarding placeholders | 5 sector `.html` files | Incomplete | Raw `pending.png`, placeholder `"Button"` CTA, `"Any Query"` label |
| Generic WIP page | `Inprogress.html` | Working | Missing navbar links & footer |

---

## 5. UI/UX & Accessibility Problems

1. **Severe Color & Brand Inconsistency:**
   - `scss/bootstrap.scss` defines `$primary: #00D084` (template neon green).
   - `css/bootstrap.min.css` was manually edited in only 3 spots to SP Corporate Blue (`#0072b7`), leaving **31 occurrences** of `#00d084` (`bg-primary`, `.btn-primary` border/hover/focus, links, form focus rings, etc.).
   - `css/style.css:521` still overlays `rgba(0, 208, 132, 0.1)` neon green on blog images.
2. **WCAG Contrast Failures (Verified Programmatically):**
   - White text on legacy `#00D084`: **2.03:1** (fails AA & AAA).
   - `#00D084` text on white/light backgrounds: **2.03:1 / 1.91:1** (fails AA).
   - `#787878` body text on footer `#17303B`: **3.12:1** (fails AA normal text 4.5:1).
   - `#787878` body text on white: **4.42:1** (just below 4.5:1 AA threshold).
   - `#0072b7` primary on `#17303B` footer: **2.69:1** (fails AA for links/hover).
   - `#FFFFFF` on `#0072b7` (SP Corporate Blue): **5.13:1** (passes AA). Hover `#005B92`: **7.21:1** (passes AAA).
3. **Outdated / Unpolished Document Browsing UX:**
   - `Guwahati Airport.html` uses a bright yellow `#faf87b` container, `border-radius: 50px` on a `<table>`, no keyword search, no count, no loading/error/empty states, and no way to switch to folder hierarchy mode without going to `trial.html`.
   - `trial.html` uses fixed `min-width: 200px; max-width: 200px` grid items that overflow or leave dead space.
4. **Inconsistent Navigation & Missing Footer:**
   - Every sub-page marks `Home` as `.active` regardless of current page, and none use `aria-current="page"`.
   - Sector pages display `"ABHILEKH"` (without `-βeta`), `"Any Query"` instead of `"Suggestions"`, an empty brand `href=""`, and a dead `"Button"` CTA (`href="#"`).
   - Only `index.html` includes a footer, and its second column is completely empty.
   - `Inprogress.html` drops the navigation menu altogether.
5. **Motion & Image Accessibility:**
   - `@keyframes image-zoom` animates `height` (`100%` -> `115%`) and flickers `opacity` down to `0.50`, causing layout jitter and readability drops.
   - Multiple `<img>` tags use generic `alt="Image"` or empty `alt=""` on informative photos.
   - `#spinner` uses Bootstrap 4's deprecated `sr-only` class instead of Bootstrap 5's `visually-hidden`.
   - No `prefers-reduced-motion` handling.
   - Reversed arrows in `.blog-carousel` (`fa-angle-right` on prev, `fa-angle-left` on next) and `.header-carousel` (`prev` pushed to the right of `next` with `margin-left: 90px`).
6. **Hardcoded Inline Styles & Visual Conflicts:**
   - `index.html:203` sets `style="height: 300px;"` while `css/style.css:798` sets `.first-image { max-height: 200px; }` — conflicting rules crop the image unexpectedly.
   - `commercial.html`–`sports.html` lack a space between attributes (`alt="Under Construction"style="..."`).

---

## 6. Code Quality & Maintenance Problems

1. **Malformed HTML Across All Pages:**
   - Unclosed `<div class="navbar-nav ...">` and `<div class="collapse navbar-collapse">` in `index.html`, `aviation.html`, `Guwahati Airport.html`, and `trial.html` (closing tags accidentally commented out).
   - Stray closing `</i>` inside brand heading: `<!-- <i class="fa-solid fa-folder me-3"> --></i>ABHILEKH -βeta` on every page.
   - Duplicate closing `</i>` in `index.html` footer (lines 468–469).
   - Extra orphaned `</div>` tags after carousel/header in multiple pages.
   - Unclosed `<div class="container-fluid service">` and `<div class="container">` in `aviation.html`.
   - Leading whitespace before `<!DOCTYPE html>` in `Guwahati Airport.html` and `trial.html`.
2. **Broken / Case-Sensitive / Inconsistent Links:**
   - `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, and `sports.html` link to `residential.html` (lowercase), whereas the file on disk is `Residential.html` — causes **404 errors on Linux/GitHub Pages**.
   - `aviation.html` links the Guwahati Airport card to `trial.html` instead of `Guwahati Airport.html`.
   - Leading space inside `href=" https://forms.office.com/r/26GnhX8R5u"` on 7 pages.
   - `index.html` and `aviation.html` route 5 real sector pages to `Inprogress.html`.
3. **Duplicated Logic & Event Listener Bug:**
   - Document browser code is duplicated and diverged across `Guwahati Airport.html` (uses `fetch()`) and `trial.html` (uses `axios`).
   - In `trial.html:357`, `collapseButton.addEventListener('click', ...)` is attached **inside `displayFiles()`**, causing duplicate listeners to accumulate every time a folder is opened.
   - In `Guwahati Airport.html:247`, clicking `submitButton` before choosing dropdown options throws a runtime `TypeError` because the button is not initially `disabled`.
4. **Dead Code, Unused Files & Bloated Dependencies:**
   - **Unused images in `img/`:** `Aviation - Copy.jpg` (168.5 KB duplicate), `Thumbs.db` (607 KB Windows thumbnail cache), `about-2.jpg` (212.1 KB), `service-5.jpg` (10.0 KB), `service-6.jpg` (16.1 KB). *(Preserved for now pending user approval to delete.)*
   - **Unused JS/CSS libraries:** `lib/counterup`, `lib/waypoints` (includes stray `lib/waypoints/links.php`), `lib/lightbox`.
   - **Unused CSS selectors in `css/style.css`:** `.topbar`, `.feature`, `.offer-section`, `.team-icon`.
   - **Double-loaded Bootstrap CSS:** `Guwahati Airport.html` and `trial.html` load both Bootstrap 5.0.2 from jsDelivr CDN and local `css/bootstrap.min.css` (5.0.0).
   - **Unused Axios CDN:** Loaded on `Guwahati Airport.html` even though it uses native `fetch()`.
5. **Static Legacy Scan (`modern-web-guidance legacy-scan`, 38 guides / 52 rules):**
   - **16 findings detected** across 109 scanned files:
     - 4x `js/replace-children-innerhtml` (`innerHTML = ''` in `Guwahati Airport.html` and `trial.html`).
     - 2x `scroll-entry-exit-effects` (`new WOW().init()` in `js/main.js` and vendored `lib/wow/wow.min.js`).
     - 10x `secure-external-subresources` (external CDN `<link>` resources missing `integrity`, `crossorigin`, and `referrerpolicy`).

---

## 7. Performance Issues

| Issue | Impact | Measured Evidence |
|---|---|---|
| Oversized hero PNG (`img/carousel-2.png`) | Severe LCP & bandwidth penalty | **5.36 MB** (`2584x1596`) PNG |
| Oversized hero & team JPEGs | Slow page load on mobile/office networks | `carousel-5.jpg` **1.65 MB**, `Team.jpg` **1.28 MB** (`4032x3024`), `carousel-4.jpg` **877 KB**, `carousel-1.jpg` **756 KB**, `carousel-3.jpg` **727 KB** |
| Heavy PNG photos/illustrations | Unnecessary download size | `Airpng.png` **825 KB** (`728x438`), `pending.png` **687 KB**, `work-in-progress.png` **620 KB** |
| Unminified `css/bootstrap.min.css` | Inflated render-blocking CSS | 216 KB, 12,530 lines formatted with UTF-8 BOM |
| Double Bootstrap CSS + unused Axios/jQuery plugins | Extra HTTP requests & parse time | Every page loads 6+ local JS libs even when unused |
| Missing `loading="lazy"` & `fetchpriority` | Non-LCP images compete with hero | All 5 hero slides & below-the-fold images load eagerly |
| `height` keyframe animation in hero | Layout thrashing & repaints | `@keyframes image-zoom` animates `height` + `opacity` continuously |
| Fixed 700px hero height + extreme image aspect ratios | Excessive cropping / awkward mobile layout | `1440x490` images stretched into `700px` tall viewport |

---

## 8. Security Observations

| Severity | Finding | Location | Remediation |
|---|---|---|---|
| **Critical** | Hardcoded Google Sheets API key (`AIzaSy...DUtk`) committed publicly in client-side JS | `Guwahati Airport.html:178`, `trial.html:205` | Restrict key immediately in Google Cloud Console (HTTP referrer + Sheets API read-only scope); long-term, proxy via backend/Cloud Function or publish read-only CSV/Apps Script endpoint and rotate key. |
| **High** | DOM-based XSS via unsanitized `innerHTML` with spreadsheet values (`file.fileName`, `file.fileLink`, `folder`) and no URL protocol validation | `Guwahati Airport.html:254-257`, `trial.html:269,278,319,350-353` | Replace all `innerHTML` template strings with `document.createElement()`, `textContent`, and `replaceChildren()`. Restrict `fileLink` to `http:` / `https:` protocols only via `new URL()`. |
| **Medium** | Missing `rel="noopener noreferrer"` on `target="_blank"` document links | `Guwahati Airport.html:256`, `trial.html:352` | Add `rel="noopener noreferrer"` on all external/new-tab links. |
| **Medium** | External CDN scripts/stylesheets lack Subresource Integrity (`integrity`), `crossorigin`, and `referrerpolicy` | All HTML pages | Add `<meta name="referrer" content="strict-origin-when-cross-origin">` and pin/verify SRI hashes where supported (or self-host/minimize CDN dependencies). |
| **Low** | Stray server-side file `lib/waypoints/links.php` in static repo | `lib/waypoints/links.php` | Remove after user approval during cleanup phase. |

*(Note: The API key value is intentionally redacted in this report; existing sheet integration is preserved until a backend/key-rotation decision is made by the repository owner.)*

---

## 9. Recommended Improvements & Implementation Priorities

### P0 — Critical Fixes & Design System Foundation (Immediate)
1. Fix all malformed HTML (unclosed navbar `<div>`s, stray `</i>`, duplicate `</div>`s, leading whitespace before DOCTYPE).
2. Fix broken/inconsistent links (`residential.html` -> `Residential.html`, `trial.html` -> `Guwahati Airport.html`, route 5 sectors to their real pages, remove leading URL spaces, add `rel="noopener noreferrer"`).
3. Establish unified **Abhilekh Design System** (`scss/_tokens.scss`, updated `scss/bootstrap.scss`, CSS custom properties in `css/style.css`) standardized on SP Corporate Blue (`#0072B7`), Deep Slate (`#17303B` / `#0F172A`), accessible neutral grays (`#475569` on white = 7.58:1; `#CBD5E1` on `#17303B` = 9.9:1), and zero `#00d084` leaks.
4. Eliminate XSS sinks & stacked listener bug by replacing duplicated inline directory scripts with a single modular `js/directory.js` using safe DOM APIs, URL validation, `AbortSignal.timeout()`, search, filtering, breadcrumbs, and loading/error/empty states.

### P1 — High-Impact UX & Page Modernization (This Cycle)
5. Modernize `index.html`: enterprise header with active states & global quick-search dialog, refined hero with optimized LCP/lazy hints and smooth GPU-only zoom, factual repository overview stats, filterable sector directory with status badges, modernized Learnings & Team sections, and unified 4-column enterprise footer.
6. Modernize `aviation.html`: breadcrumb hero, KPI summary, live project search, refined cards with project specs extracted from existing copy, and unified footer.
7. Modernize `Guwahati Airport.html` (flagship): unified enterprise **Document Repository** combining Classic (`Sheet1`) and Folder Hierarchy (`Sheet3`) views in a tabbed interface with live search, filter pills, breadcrumb bar, file-type indicators, responsive table, and fallback messaging.
8. Modernize `trial.html` to reuse `js/directory.js` (`Sheet3` mode) cleanly without duplicate libraries.
9. Modernize all 5 sector pages (`commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`) and `Inprogress.html` into polished enterprise onboarding pages with consistent header, footer, sector context, planned document taxonomy, and contribution CTAs.

### P2 — Performance, Asset Optimization & Cleanup (Pending Approval / Next Cycle)
10. Convert/compress oversized images (`carousel-2.png` 5.36 MB -> WebP/JPEG < 250 KB, `Team.jpg` 1.28 MB -> < 250 KB, `carousel-5.jpg` -> < 250 KB, `Airpng.png` -> < 150 KB).
11. Remove unused files (`img/Thumbs.db`, `img/Aviation - Copy.jpg`, `img/about-2.jpg`, `img/service-5.jpg`, `img/service-6.jpg`, `lib/waypoints/links.php`) and unused vendor libs (`counterup`, `waypoints`, `lightbox`, `wow`).
12. Re-compile true minified `css/bootstrap.min.css` from updated `scss/bootstrap.scss` (or remove unused Bootstrap modules).
13. Normalize filenames (`Guwahati Airport.html` -> `guwahati-airport.html`, `Residential.html` -> `residential.html`) with redirects if bookmarks exist.

### P3 — Backend Security & Scalability (Future)
14. Move Google Sheets API key behind a restricted server/Apps Script proxy and rotate the exposed key.
15. Populate real project data for Commercial, Healthcare, Institutional, Residential, Sports, Leh Airport, and Veer Savarkar Airport, plus real Learnings articles and Team profiles.
