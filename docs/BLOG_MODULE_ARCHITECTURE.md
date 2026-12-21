# Abhilekh — Blogs & Updates Module Architecture & Inspection Report

## 1. Existing Project Inspection (Pre-Implementation)

- **Repository:** `codewithdkd/Abhilekh` (GitHub Pages URL: `https://codewithdkd.github.io/Abhilekh/`)
- **Current Frontend Stack:** Zero-build static HTML5, CSS3 (Bootstrap 5 + `css/style.css` design system), SCSS tokens (`scss/_tokens.scss`, `scss/bootstrap.scss`), and modular Vanilla JS (`js/main.js`, `js/directory.js`).
- **Existing Backend / Database / Storage:** **None** prior to this module. (Document directory on `Guwahati Airport.html` reads directly from Google Sheets API v4.)
- **Existing Learning Section Location:** `<section id="blog">` inside `index.html` (lines 313–406), displaying 4 `learning-card` items.
- **Existing Header Navigation Location:** `<header class="site-header">` duplicated across all 11 HTML pages (`index.html`, `aviation.html`, `commercial.html`, `healthcare.html`, `institutional.html`, `Residential.html`, `sports.html`, `Guwahati Airport.html`, `trial.html`, `Inprogress.html`, `sitemap.html`), each containing the `Learnings` link pointing previously to `#blog` / `index.html#blog`.

---

## 2. Files Added

| File | Responsibility |
|---|---|
| `package.json` | Zero-dependency npm scripts (`start`, `dev`, `migrate`, `seed:dev`, `test`, `manage:sender`) |
| `.env.example` | Environment variable template (mailbox, admin email, webhook secret, storage, CORS, rate limits) |
| `.gitignore` | Protects `.env`, `data/`, SQLite DB files, and local uploads |
| `css/blog.css` | Editorial CSS module reusing `--ak-*` tokens (featured card, grid, category pills, article prose, gallery lightbox, share bar, submit guide dialog) |
| `js/blog-config.js` | Single config file (`apiBaseUrl`, `sharedMailbox`, `pageSize`) for same-origin or remote GitHub Pages API |
| `js/blog.js` | XSS-safe frontend controller (`DOMParser` allowlist sanitizer, `createElement`/`replaceChildren`, debounced search, category filters, pagination, lightbox, copy/share) |
| `learning.html` | Integrated Learning Hub (`/learning`) combining **Blogs & Updates**, Outlook submission callout, and preserved existing Learning resources |
| `learning/blogs.html` | Full editorial **Blogs & Updates** listing (`/learning/blogs`) |
| `learning/article.html` | Individual article reader (`/learning/blogs/:slug`) with dynamic Open Graph meta tags, gallery, share controls & related posts |
| `server/migrations/001_init_blogs.sql` | SQLite migration creating `blog_categories`, `authorised_blog_senders`, `blog_id_sequence`, `blogs`, `blog_images`, `blog_approval_logs`, `email_notification_logs`, constraints, indexes & 8 default categories |
| `server/lib/config.js` | Built-in `.env` parser and typed config loader |
| `server/lib/db.js` | Node 22 `node:sqlite` (`DatabaseSync`) wrapper, migration runner, transaction helper, atomic `BLOG-XXXX` sequence |
| `server/lib/security.js` | Constant-time webhook auth, sliding-window rate limiter, domain & email checks, quoted-reply stripper, moderation command parser, allowlist HTML sanitizer, slug & excerpt generators |
| `server/lib/storage.js` | Provider-independent image storage interface, magic-byte signature validation, `LocalDiskStorage`, and R2 adapter placeholder |
| `server/lib/mailer.js` | All 5 acknowledgement email templates with DB audit logging and optional webhook dispatch |
| `server/app.js` | Modular HTTP server & API router (webhooks, public APIs, dev-only guard, clean routes, SEO meta injection, static file server with private path blocking) |
| `server/index.js` | Server entrypoint |
| `server/scripts/migrate.js` | Standalone migration CLI |
| `server/scripts/manage-sender.js` | Safe admin CLI to list/add/deactivate `authorised_blog_senders` |
| `server/dev/seed.js` | Dev-only seed script (refuses to run in production) |
| `server/tests/blog-api.test.js` | 12 automated integration & security tests via `node:test` |
| `docs/POWER_AUTOMATE_INTEGRATION.md` | Shared mailbox & Power Automate webhook contract (including free-tier licensing alternatives) |

---

## 3. Files Modified (Minimal & Surgical)

- `index.html`: Added `css/blog.css`, `Open Blogs & Updates` / `Submit via Outlook` buttons inside existing `#blog`, `<div data-blog-home-preview>`, and `js/blog-config.js` + `js/blog.js`. Preserved all existing hero, About, Business Segments, and 4 Learning cards intact.
- All 11 existing root `.html` files: Updated header `Learnings` link to `learning.html` (preserving existing header/footer layout and branding).
- `js/main.js`: Added `Learning Hub` and `Blogs & Updates` to Quick Search index (`SEARCH_INDEX`).
- `sitemap.html` & `sitemap.xml`: Added `learning.html` and `learning/blogs.html`.

---

## 4. Database Architecture

All schema changes live in `server/migrations/001_init_blogs.sql` and are tracked in `schema_migrations`:
- **`blogs`**: Unique `blog_id` (`BLOG-1001`…), unique `slug`, sanitized `content_html`, plain `content`, `excerpt`, `status` (`PENDING_APPROVAL` | `PUBLISHED` | `REJECTED`), unique `submission_reference`, `submitted_at`, `published_at`.
- **`blog_images`**: Foreign key to `blogs(blog_id)` with `ON DELETE CASCADE`, `image_url`, `thumbnail_url`, `storage_key`, `mime_type`, `file_size`, `image_caption`, `alt_text`, `display_order`.
- **`blog_approval_logs`**: Foreign key to `blogs(blog_id)`, `action` (`APPROVED` | `REJECTED`), `admin_email`, `remarks`, unique `approval_reference`, `action_timestamp`.
- **`authorised_blog_senders`**: Unique case-insensitive `email`, `employee_name`, `is_active` (`0`/`1`), `created_at`.
- **`blog_categories`**: Manageable backend categories pre-seeded with the 8 initial corporate categories.
- **`email_notification_logs`**: Audit log of `SUBMISSION_ACK`, `ADMIN_APPROVAL_REQUEST`, `APPROVAL_ACK`, `REJECTION_ACK`, and `ERROR_ACK`.
- **`blog_id_sequence`**: Single-row atomic counter starting at `1001`.

---

## 5. Deployment Considerations

1. **Full-Stack Single Host (Recommended Zero-Cost Option):** Deploy the repo on a Node 22+ host (company intranet VM, Render, Fly.io, Railway, or Google Cloud Run with persistent volume/SQLite or migrated Postgres) running `npm start`. Both static pages (`/`, `/learning`, `/learning/blogs`, `/learning/blogs/:slug`) and `/api/*` run from one origin.
2. **Split Static + API Deployment:** Keep GitHub Pages (`https://codewithdkd.github.io/Abhilekh/`) serving static pages and host `server/` on a Node 22+ backend. Update `apiBaseUrl` in `js/blog-config.js` and `CORS_ALLOWED_ORIGINS` in `.env`. *(Note: On GitHub Pages without URL rewriting, use `/learning/blogs.html` and `/learning/article.html?slug=...`, whereas Node server serves clean `/learning/blogs/:slug` with dynamic Open Graph HTML meta tags.)*
3. **Image Storage Scaling:** `LocalDiskStorage` works out of the box with a persistent disk. When moving beyond single-instance storage, switch `STORAGE_PROVIDER=r2` and implement SigV4 upload in `server/lib/storage.js` targeting Cloudflare R2 (10 GB free, zero egress).
4. **Security Checklist Before Go-Live:**
   - Set `NODE_ENV=production` and `ENABLE_DEV_TOOLS=false`.
   - Set a strong 64-char random `BLOG_WEBHOOK_SECRET`.
   - Configure exact `ADMIN_EMAIL` and `SHARED_MAILBOX_EMAIL`.
   - Populate `authorised_blog_senders` using `node server/scripts/manage-sender.js add <email> "<Name>"`.
   - Serve behind HTTPS / TLS reverse proxy.
