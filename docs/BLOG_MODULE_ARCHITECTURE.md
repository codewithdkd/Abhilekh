# Abhilekh Blog Module v2 — Architecture & Deployment Guide

**Status:** Implemented & verified (`arcane-vault-x52jj` / Firestore Enterprise `abhilekh-blog-db`)  
**Stack Choice:** Preserved existing Abhilekh HTML/Bootstrap/CSS/Vanilla JS frontend + **Node.js + Express** backend + **Firebase Admin SDK** + **Firestore Enterprise** (`abhilekh-blog-db`, Starter Tier `--free-tier-limited`) + **Resend HTTP API** email delivery.

---

## 1. Architecture Summary

- **Public Reading (Zero Authentication):** `index.html`, `/learning`, `/learning/blogs`, `/learning/blogs/:slug`, `/api/blogs`, `/api/blogs/categories`, `/api/blogs/:slug`, `/api/blogs/:slug/comments`, and `/api/images/:imageId` work completely anonymously with zero login popups.
- **Lazy Company Email OTP Authentication:** Triggered **only** when clicking **Submit a Blog**, **Add Comment**, **Reply**, **Edit**, **Delete**, or **Report**.
  - Accepts only valid `@shapoorji.com` addresses (enforced client & backend).
  - Generates CSPRNG 6-digit OTP (`crypto.randomInt`), stores **HMAC-SHA256 hash** only (`otp_verifications`), 5-minute expiry, max 5 attempts, 60-second resend cooldown, single-use invalidation, sliding-window IP & email rate limits.
  - Sends OTP email via **Resend HTTP API** (`POST https://api.resend.com/emails`).
  - Mints a **Firebase Custom Token** via Firebase Admin SDK (`createCustomToken`) on verification.
- **15-Day Server-Managed Session Persistence:**
  - Creates a 32-byte CSPRNG opaque token, stores only its SHA-256 hash in `employee_sessions` with `expiresAt = +15 days`.
  - Sets `abhilekh_session` cookie (`HttpOnly`, `Secure` in prod, `SameSite=None` cross-origin / `Lax` same-origin, `Max-Age=1296000`). **Zero tokens stored in `localStorage`.**
  - `POST /api/auth/logout` revokes the session document and clears the cookie.
- **CSRF Protection:** All mutating `/api/*` endpoints enforce both `Origin` allowlist check and required `X-Abhilekh-CSRF: 1` header.
- **Auto-Publishing Multi-Image Blog Submission:**
  - Client-side `<canvas>` compression keeps images crisp and `<= 680 KB` before upload; backend validates **binary magic bytes** (`JPEG`/`PNG`/`WebP`/`GIF`), max 10 photos per post.
  - Images persist inside dedicated `blog_image_blobs/{imageId}` documents in Firestore Enterprise (works seamlessly across Cloud Run restarts without Cloud Storage billing).
  - Articles publish automatically (`status: "PUBLISHED"`) with atomic `BLOG-XXXX` ID, unique slug, sanitized allowlist HTML, and non-blocking Resend confirmation email.
- **Threaded Comments & Discussions:**
  - Public paginated top-level comments with nested replies.
  - Authenticated posting, replying, duplicate-request dedup (`clientRequestId`), idempotent reporting (`comment_reports`), and strict **owner-only** editing (`PATCH`) & deleting (`DELETE` — soft-delete if replies exist so thread stays intact).
- **Firestore Security Rules (`firestore.rules`):**
  - Strictly denies all direct browser/client SDK access (`allow read, write: if false;`) because all access routes exclusively through the trusted Express + Firebase Admin SDK backend.
  - Audited independently by `firebase-rules-auditor` (**Score: 5 / 5**, `0` findings) and released to `cloud.firestore/abhilekh-blog-db`.

---

## 2. Database Collections (`abhilekh-blog-db`)

See [firebase-blueprint.json](file:///home/antigravity/codewithdkd/Abhilekh/firebase-blueprint.json) for full schemas:
- `employees`
- `otp_verifications`
- `employee_sessions`
- `blog_categories`
- `blogs`
- `blog_images`
- `blog_image_blobs`
- `comments`
- `comment_reports`
- `email_notification_logs`
- `counters` (`blog_id_sequence`)

---

## 3. Required Environment Variables (Cloud Run Production)

Set these on `abhilekh-blog-api` (via Cloud Run env vars / Secrets — never commit `.env`):

| Variable | Value / Description |
|---|---|
| `NODE_ENV` | `production` |
| `FIREBASE_PROJECT_ID` | `arcane-vault-x52jj` |
| `FIRESTORE_DATABASE_ID` | `abhilekh-blog-db` |
| `DB_BACKEND` | `firestore` |
| `STORAGE_PROVIDER` | `firestore` |
| `ALLOWED_EMAIL_DOMAIN` | `shapoorji.com` |
| `OTP_HMAC_SECRET` | **Strong 64-char random hex** (`openssl rand -hex 32`) |
| `OTP_EXPIRY_SECONDS` | `300` (5 min) |
| `OTP_MAX_ATTEMPTS` | `5` |
| `OTP_RESEND_COOLDOWN_SECONDS` | `60` |
| `SESSION_TTL_DAYS` | `15` |
| `COOKIE_SAMESITE` | `none` (when GitHub Pages ↔ Cloud Run cross-origin) or `lax` (same-origin) |
| `COOKIE_SECURE` | `true` |
| `MAIL_MODE` | `resend` |
| `RESEND_API_KEY` | Your Resend API key (`re_...`) |
| `RESEND_FROM_EMAIL` | Verified sender in Resend, e.g. `"Abhilekh D&B <noreply@yourdomain.com>"` |
| `SITE_BASE_URL` | `https://abhilekh-blog-api-926628824213.asia-southeast1.run.app` |
| `CORS_ALLOWED_ORIGINS` | `https://codewithdkd.github.io,https://abhilekh-blog-api-926628824213.asia-southeast1.run.app,https://abhilekh-blog-api-275bg4f3ja-as.a.run.app` |

---

## 4. Resend & Firebase Configuration Steps

1. **Resend Setup:** Create an account at https://resend.com, verify a sending domain (or use your company DNS TXT/DKIM records), generate a sending API key, and configure `RESEND_API_KEY` + `RESEND_FROM_EMAIL`. *(Note: Resend's sandbox sender `onboarding@resend.dev` can only deliver to your own Resend account email until a domain is verified.)*
2. **Firebase / Cloud Run IAM:** Because `abhilekh-blog-api` runs on Cloud Run in project `arcane-vault-x52jj`, Application Default Credentials (ADC) allow `firebase-admin` to read/write `abhilekh-blog-db`. For `createCustomToken()`, ensure the Cloud Run runtime service account (`926628824213-compute@developer.gserviceaccount.com`) has the **Service Account Token Creator** role (`roles/iam.serviceAccountTokenCreator`) on itself (confirm IAM change before applying).
3. **Seed Initial Articles (Optional):** Run `node server/dev/seed.js` with production ADC/env once if you want the 3 sample published articles & sample thread inside `abhilekh-blog-db`.
