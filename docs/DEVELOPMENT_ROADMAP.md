# Abhilekh — Development Roadmap

Last Updated: 2026-12-21  
Stack Strategy: Keep lightweight zero-build HTML5 + SCSS/CSS Custom Properties + modular Vanilla JS (preserve existing GitHub Pages compatibility; no framework migration).

---

## Roadmap Overview

| Phase | Milestone | Priority | Status | Notes |
|---|---|---|---|---|
| Phase 1 | Complete codebase, security, UX, asset & link audit | P0 | Completed | Documented in `docs/PROJECT_AUDIT.md` |
| Phase 2 | Design System & SCSS tokens (SP Blue `#0072B7` + Slate palette) | P0 | Completed | Created `scss/_tokens.scss`, synced `scss/bootstrap.scss`, modernized `css/style.css` |
| Phase 3a | Unified safe Document Browser (`js/directory.js`) | P0 | Completed | Replaced duplicated XSS-prone inline scripts; added search, sort, breadcrumbs, error/retry UI |
| Phase 3b | Core JS modernization (`js/main.js`) + Global Quick Search | P1 | Completed | Native zero-dependency hero slider, `<dialog>` Quick Search (`Ctrl+K`), filters, zero jQuery |
| Phase 3c | Homepage (`index.html`) modernization | P1 | Completed | Native hero, stats strip, about highlights, filterable sectors, 4-col learnings grid, team, footer |
| Phase 3d | Sector & Project listing modernization (`aviation.html` + 5 sectors + `Inprogress.html`) | P1 | Completed | Fixed links (`Residential.html`, `Guwahati Airport.html`), removed dead buttons, onboarding cards |
| Phase 3e | Flagship Document Repository (`Guwahati Airport.html` + `trial.html`) | P0 | Completed | Unified Sheet1/Sheet3 tabs, live search, breadcrumbs, compact Reset button, loading/error/empty states |
| Phase 4 | Code quality, HTML validation, accessibility & security hardening | P0 | Completed | 0 HTML errors, 0 broken links, WCAG contrast, `aria-current="page"`, SVG favicon, `rel="noopener noreferrer"` |
| Phase 5 | Browser QA, responsive testing (Desktop / Tablet / Mobile) & verification | P0 | Completed | Verified in live browser (`1440×900`, `768×1024`, `390×844`); live Sheets row fetch blocked by VM network |
| Phase 6 | Asset optimization & unused file cleanup *(requires user approval for deletions/renames)* | P2 | Pending | Compress 5.36 MB `carousel-2.png`, `Team.jpg`, `carousel-5.jpg`; remove `Thumbs.db`, duplicates, `links.php`, unused libs |
| Phase 7 | API key restriction/rotation & backend proxy migration | P0 (Security) | Blocked (Owner Action) | Requires Google Cloud Console access by repo owner |
| Phase 8 | Real content population for 5 pending sectors, 2 airports, Blogs & Team | P2 | Pending | Awaiting source project files & Google Sheet tabs |
| Phase 9 | Blogs & Updates module (Open / no-password, Word-style editor, inline + gallery images, nested sub-comments, Firestore Enterprise) | P0 | Completed | Live on Cloud Run (`abhilekh-blog-api-00002-7kr`, `https://abhilekh-blog-api-926628824213.asia-southeast1.run.app`); `abhilekh-blog-db` connected & auto-seeded; `8/8` tests pass |
| Phase 10 | Optional `.cloud.run` custom domain / future Cloud Storage for multi-MB files | P2 | Optional | Free Starter Tier Firestore blob storage handles images `<= 680 KB` persistently with zero extra setup |

---

## Files Flagged for User Approval Before Deletion / Rename

To avoid breaking bookmarks or deleting files without approval, these items are **preserved for now** and listed here for sign-off:

- `img/Thumbs.db` (607 KB Windows Explorer cache — safe to delete)
- `img/Aviation - Copy.jpg` (168.5 KB duplicate of `img/Aviation.jpg` — safe to delete)
- `img/about-2.jpg` (212.1 KB unreferenced — safe to delete)
- `img/Person.png` & `img/Team.jpg` (1.5 MB combined — unreferenced after removing Our Team section)
- `img/service-5.jpg` & `img/service-6.jpg` (26 KB combined, unreferenced — safe to delete)
- `lib/waypoints/links.php` (stray PHP file in static site — safe to delete)
- `lib/counterup/`, `lib/lightbox/`, `lib/waypoints/` (unused JS/CSS libs — safe to remove once confirmed)
- Filename normalization: `Residential.html` -> `residential.html`, `Guwahati Airport.html` -> `guwahati-airport.html` (avoid renaming until bookmark impact is approved)
- Hardcoded Google Sheets API key rotation & HTTP referrer restriction in Google Cloud Console

---

## Prioritized Execution Plan (Current Cycle)

1. **Foundation:** Design tokens (`scss/_tokens.scss`, updated `scss/bootstrap.scss`), consolidated `css/style.css` (overrides all 31 leaked `#00d084` styles with `#0072B7`, removes broken `height` hero animation, adds enterprise cards/tables/filters/footer/modals/animations).
2. **Core Modules:** `js/directory.js` (safe DOM rendering, live search, Sheet1 + Sheet3 unified browser, URL validation, error/retry UI) and modernized `js/main.js` (guarded plugin calls, quick-search dialog, scroll progress/reveal, back-to-top, sticky header).
3. **Pages (preserving all existing copy & links):**
   - `index.html`
   - `aviation.html`
   - `Guwahati Airport.html`
   - `trial.html`
   - `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`
   - `Inprogress.html`
4. **Verification:** Serve locally, inspect every page in browser at desktop (1440px), tablet (768px), and mobile (390px), verify links, interactive search/filters/tabs/dropdowns, console cleanliness, and zero horizontal overflow.
5. **Documentation:** Update `docs/ABHILEKH_CHANGELOG.md` and `docs/DEVELOPMENT_ROADMAP.md` with exact verified results.
