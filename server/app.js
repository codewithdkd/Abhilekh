"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { openDatabase, withTransaction, allocateBlogId } = require("./lib/db");
const {
  normalizeEmail,
  isAllowedDomain,
  verifyWebhookSecret,
  createRateLimiter,
  parseModerationCommand,
  escapeHtml,
  stripAllHtml,
  sanitizeArticleHtml,
  makeSlug,
  makeExcerpt
} = require("./lib/security");
const { decodeAndValidateImage, createStorage } = require("./lib/storage");
const { createMailer } = require("./lib/mailer");

const STATIC_MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf"
};

const BLOCKED_PREFIXES = ["/server", "/data", "/.git", "/.env", "/node_modules", "/package.json"];

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 35 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error("Request payload exceeds maximum allowed size."), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Invalid JSON request body."), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function applyCors(req, res, config) {
  const origin = req.headers.origin;
  if (!origin) return;
  if (config.corsAllowedOrigins.includes("*") || config.corsAllowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Webhook-Secret");
  }
}

function createApp(config) {
  const db = openDatabase(config.databasePath);
  const storage = createStorage(config);
  const mailer = createMailer(db, config);

  // Ensure the designated administrator is always authorised to submit on a fresh DB
  if (config.adminEmail) {
    db.prepare(
      `INSERT OR IGNORE INTO authorised_blog_senders (email, employee_name, is_active)
       VALUES (?, ?, 1)`
    ).run(config.adminEmail, "Administrator");
  }

  const allowPublic = createRateLimiter({ windowMs: config.rateLimitWindowMs, max: config.rateLimitPublicMax });
  const allowWebhook = createRateLimiter({ windowMs: config.rateLimitWindowMs, max: config.rateLimitWebhookMax });

  function resolveCategory(rawCategory) {
    const candidate = String(rawCategory || "").trim();
    if (candidate) {
      const row = db
        .prepare("SELECT name FROM blog_categories WHERE is_active = 1 AND (LOWER(name) = LOWER(?) OR LOWER(slug) = LOWER(?))")
        .get(candidate, candidate);
      if (row) return row.name;
    }
    return "Announcements";
  }

  function serveStaticFile(res, filePath, contentTypeOverride) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = contentTypeOverride || STATIC_MIME[ext] || "application/octet-stream";
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600"
    });
    res.end(data);
  }

  function injectArticleSeoMeta(html, article) {
    const title = `${article.title} — Blogs & Updates | Abhilekh`;
    const desc = article.excerpt || "Published article on Abhilekh Design & Build knowledge repository.";
    const url = `${config.siteBaseUrl}/learning/blogs/${encodeURIComponent(article.slug)}`;
    const ogImage = article.cover_image_url
      ? article.cover_image_url.startsWith("http")
        ? article.cover_image_url
        : `${config.siteBaseUrl}${article.cover_image_url.startsWith("/") ? "" : "/"}${article.cover_image_url}`
      : `${config.siteBaseUrl}/img/carousel-1.jpg`;

    return html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*">/i,
        `<meta name="description" content="${escapeHtml(desc)}">`
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*">/i,
        `<meta property="og:title" content="${escapeHtml(title)}">`
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*">/i,
        `<meta property="og:description" content="${escapeHtml(desc)}">`
      )
      .replace(
        /<meta\s+property="og:image"\s+content="[^"]*">/i,
        `<meta property="og:image" content="${escapeHtml(ogImage)}">`
      )
      .replace(
        /<meta\s+property="og:url"\s+content="[^"]*">/i,
        `<meta property="og:url" content="${escapeHtml(url)}">`
      );
  }

  async function handleEmailSubmit(req, res) {
    if (!verifyWebhookSecret(req, config.webhookSecret)) {
      return sendJson(res, 401, { success: false, error: "Unauthorized webhook request." });
    }
    if (!allowWebhook(`submit:${getClientIp(req)}`)) {
      return sendJson(res, 429, { success: false, error: "Too many submission requests. Please retry later." });
    }

    const body = await readJsonBody(req);
    const rawSender = body.sender_email || "";
    const senderEmail = normalizeEmail(rawSender);
    const subject = String(body.subject || "").trim();

    if (!senderEmail) {
      return sendJson(res, 400, { success: false, error: "A valid sender_email is required." });
    }

    if (!isAllowedDomain(senderEmail, config.allowedEmailDomain)) {
      const reason = `Only company email addresses ending in @${config.allowedEmailDomain} are accepted.`;
      await mailer.sendErrorAck({ to: senderEmail, subject, reason });
      return sendJson(res, 403, { success: false, error: reason });
    }

    const authorizedSender = db
      .prepare("SELECT email, employee_name FROM authorised_blog_senders WHERE email = ? AND is_active = 1")
      .get(senderEmail);

    if (!authorizedSender) {
      const reason = "Your email address is not on the authorised Abhilekh blog senders list. Please contact the administrator.";
      await mailer.sendErrorAck({ to: senderEmail, subject, reason });
      return sendJson(res, 403, { success: false, error: reason });
    }

    const prefixMatch = subject.match(/^BLOG\s*:\s*(.+)$/i);
    if (!prefixMatch || !prefixMatch[1].trim()) {
      const reason = 'Email subject must start with "BLOG: " followed by the article title.';
      await mailer.sendErrorAck({ to: senderEmail, subject, reason });
      return sendJson(res, 400, { success: false, error: reason });
    }
    const title = prefixMatch[1].trim().slice(0, 180);

    const rawContent = String(body.content || "").trim();
    const contentHtml = sanitizeArticleHtml(rawContent);
    const contentPlain = stripAllHtml(contentHtml);
    if (contentPlain.length < 10) {
      const reason = "Email body must contain the article content (at least 10 characters).";
      await mailer.sendErrorAck({ to: senderEmail, subject, reason });
      return sendJson(res, 400, { success: false, error: reason });
    }

    const submissionReference = body.submission_reference
      ? String(body.submission_reference).trim().slice(0, 180)
      : null;

    if (submissionReference) {
      const existing = db
        .prepare("SELECT blog_id, status FROM blogs WHERE submission_reference = ?")
        .get(submissionReference);
      if (existing) {
        return sendJson(res, 409, {
          success: false,
          error: "Duplicate submission detected.",
          blog_id: existing.blog_id,
          status: existing.status
        });
      }
    }

    const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
    if (rawAttachments.length > config.maxImagesPerBlog) {
      const reason = `Too many attachments (${rawAttachments.length}). Maximum allowed is ${config.maxImagesPerBlog}.`;
      await mailer.sendErrorAck({ to: senderEmail, subject, reason });
      return sendJson(res, 400, { success: false, error: reason });
    }

    let validatedImages = [];
    try {
      validatedImages = rawAttachments.map((att) => decodeAndValidateImage(att, config.maxImageSizeBytes));
    } catch (err) {
      await mailer.sendErrorAck({ to: senderEmail, subject, reason: err.message });
      return sendJson(res, 400, { success: false, error: err.message });
    }

    const authorName =
      String(body.author_name || "").trim().slice(0, 120) ||
      authorizedSender.employee_name ||
      senderEmail.split("@")[0].replace(/[._-]+/g, " ");
    const category = resolveCategory(body.category);
    const excerpt = makeExcerpt(contentPlain);
    const submittedAt = new Date().toISOString();

    // Allocate Blog ID and store files before DB commit; clean up on rollback
    let blogId = null;
    const savedFiles = [];
    try {
      blogId = withTransaction(db, () => allocateBlogId(db));
      const slug = makeSlug(title, blogId);

      for (let i = 0; i < validatedImages.length; i += 1) {
        const file = validatedImages[i];
        const saved = await storage.saveImage({ blogId, file });
        savedFiles.push({ file, saved, order: i });
      }

      const coverImageUrl = savedFiles.length ? savedFiles[0].saved.imageUrl : null;

      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO blogs
            (blog_id, title, slug, content, content_html, excerpt, author_name, author_email,
             category, cover_image_url, status, submission_reference, submitted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?, ?, ?, ?)`
        ).run(
          blogId,
          title,
          slug,
          contentPlain,
          contentHtml,
          excerpt,
          authorName,
          senderEmail,
          category,
          coverImageUrl,
          submissionReference,
          submittedAt,
          submittedAt,
          submittedAt
        );

        const insertImg = db.prepare(
          `INSERT INTO blog_images
            (blog_id, image_url, thumbnail_url, storage_key, image_filename, mime_type,
             file_size, image_caption, alt_text, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        for (const item of savedFiles) {
          insertImg.run(
            blogId,
            item.saved.imageUrl,
            item.saved.thumbnailUrl,
            item.saved.storageKey,
            item.file.filename,
            item.file.mimeType,
            item.file.size,
            item.file.caption,
            item.file.altText,
            item.order
          );
        }
      });
    } catch (err) {
      for (const item of savedFiles) {
        await storage.deleteImage(item.saved.storageKey).catch(() => {});
      }
      if (String(err.message).includes("UNIQUE constraint failed: blogs.submission_reference")) {
        return sendJson(res, 409, { success: false, error: "Duplicate submission reference." });
      }
      throw err;
    }

    await mailer.sendSubmissionAck({ to: senderEmail, blogId, title, submittedAt });
    await mailer.sendAdminApprovalRequest({
      blogId,
      title,
      authorName,
      authorEmail: senderEmail,
      excerpt,
      imageCount: savedFiles.length,
      submittedAt
    });

    return sendJson(res, 201, {
      success: true,
      blog_id: blogId,
      status: "PENDING_APPROVAL",
      images_stored: savedFiles.length,
      message: "Blog submitted successfully"
    });
  }

  async function handleModeration(req, res, expectedAction) {
    if (!verifyWebhookSecret(req, config.webhookSecret)) {
      return sendJson(res, 401, { success: false, error: "Unauthorized webhook request." });
    }
    if (!allowWebhook(`mod:${getClientIp(req)}`)) {
      return sendJson(res, 429, { success: false, error: "Too many moderation requests. Please retry later." });
    }

    const body = await readJsonBody(req);
    const adminEmail = normalizeEmail(body.admin_email);
    if (!config.adminEmail) {
      return sendJson(res, 500, { success: false, error: "ADMIN_EMAIL is not configured on the server." });
    }
    if (!adminEmail || adminEmail !== config.adminEmail) {
      return sendJson(res, 403, { success: false, error: "Sender is not the designated Abhilekh administrator." });
    }

    // Parse command strictly if raw command_text/email body is provided (ignoring quoted replies)
    let blogId = "";
    const commandWord = expectedAction === "APPROVED" ? "APPROVE" : "REJECT";
    if (body.command_text !== undefined) {
      const parsed = parseModerationCommand(body.command_text, commandWord);
      if (!parsed) {
        return sendJson(res, 400, {
          success: false,
          error: `No valid leading command "${commandWord}: BLOG-XXXX" found outside quoted reply history.`
        });
      }
      blogId = parsed.blogId;
    } else {
      const candidate = String(body.blog_id || "").trim().toUpperCase();
      if (!/^BLOG-\d{4,}$/.test(candidate)) {
        return sendJson(res, 400, { success: false, error: "A valid blog_id (e.g. BLOG-1001) is required." });
      }
      blogId = candidate;
    }

    const approvalReference = body.approval_reference
      ? String(body.approval_reference).trim().slice(0, 180)
      : null;

    if (approvalReference) {
      const replay = db
        .prepare("SELECT blog_id, action FROM blog_approval_logs WHERE approval_reference = ?")
        .get(approvalReference);
      if (replay) {
        return sendJson(res, 409, {
          success: false,
          error: "Duplicate approval/rejection reference detected (replay blocked).",
          blog_id: replay.blog_id,
          action: replay.action
        });
      }
    }

    const reason = String(body.rejection_reason || body.remarks || "").trim().slice(0, 500);
    const now = new Date().toISOString();
    const targetStatus = expectedAction === "APPROVED" ? "PUBLISHED" : "REJECTED";

    let blogRow = null;
    try {
      const result = withTransaction(db, () => {
        blogRow = db.prepare("SELECT * FROM blogs WHERE blog_id = ?").get(blogId);
        if (!blogRow) return { error: 404, message: `Blog ${blogId} not found.` };
        if (blogRow.status !== "PENDING_APPROVAL") {
          return {
            error: 409,
            message: `Blog ${blogId} already decided (current status: ${blogRow.status}).`
          };
        }

        const updated = db
          .prepare(
            `UPDATE blogs
             SET status = ?, published_at = ?, updated_at = ?
             WHERE blog_id = ? AND status = 'PENDING_APPROVAL'`
          )
          .run(targetStatus, targetStatus === "PUBLISHED" ? now : null, now, blogId);

        if (updated.changes !== 1) {
          return { error: 409, message: `Blog ${blogId} status changed concurrently.` };
        }

        db.prepare(
          `INSERT INTO blog_approval_logs (blog_id, action, admin_email, remarks, approval_reference, action_timestamp)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(blogId, expectedAction, adminEmail, reason, approvalReference, now);

        return { ok: true };
      });

      if (!result.ok) {
        return sendJson(res, result.error, { success: false, error: result.message });
      }
    } catch (err) {
      if (String(err.message).includes("UNIQUE constraint failed: blog_approval_logs.approval_reference")) {
        return sendJson(res, 409, { success: false, error: "Duplicate approval reference." });
      }
      throw err;
    }

    if (expectedAction === "APPROVED") {
      await mailer.sendApprovalAck({
        to: blogRow.author_email,
        blogId: blogRow.blog_id,
        title: blogRow.title,
        publishedAt: now,
        slug: blogRow.slug
      });
    } else {
      await mailer.sendRejectionAck({
        to: blogRow.author_email,
        blogId: blogRow.blog_id,
        title: blogRow.title,
        reason
      });
    }

    return sendJson(res, 200, {
      success: true,
      blog_id: blogId,
      status: targetStatus,
      action: expectedAction,
      published_url: targetStatus === "PUBLISHED" ? `${config.siteBaseUrl}/learning/blogs/${blogRow.slug}` : null,
      message: targetStatus === "PUBLISHED" ? "Blog approved and published." : "Blog rejected."
    });
  }

  function handleListBlogs(url, res) {
    const search = (url.searchParams.get("search") || "").trim();
    const category = (url.searchParams.get("category") || "").trim();
    const page = Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "9", 10) || 9));
    const offset = (page - 1) * limit;

    const where = ["status = 'PUBLISHED'"];
    const params = [];

    if (category && category.toLowerCase() !== "all") {
      const catRow = db
        .prepare("SELECT name FROM blog_categories WHERE LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)")
        .get(category, category);
      where.push("LOWER(category) = LOWER(?)");
      params.push(catRow ? catRow.name : category);
    }

    if (search) {
      where.push("(title LIKE ? OR excerpt LIKE ? OR content LIKE ? OR author_name LIKE ? OR category LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    const whereSql = where.join(" AND ");
    const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM blogs WHERE ${whereSql}`).get(...params);
    const total = totalRow ? totalRow.cnt : 0;

    const items = db
      .prepare(
        `SELECT blog_id, title, slug, excerpt, author_name, category, cover_image_url, published_at, submitted_at
         FROM blogs
         WHERE ${whereSql}
         ORDER BY published_at DESC, id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    // Return latest published article as featured only on unfiltered page 1
    let featured = null;
    if (!search && (!category || category.toLowerCase() === "all") && page === 1 && items.length > 0) {
      featured = items[0];
    }

    return sendJson(res, 200, {
      success: true,
      featured,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + items.length < total
      }
    });
  }

  function handleListCategories(res) {
    const rows = db
      .prepare(
        `SELECT c.name, c.slug, c.description,
                COUNT(b.id) AS published_count
         FROM blog_categories c
         LEFT JOIN blogs b ON LOWER(b.category) = LOWER(c.name) AND b.status = 'PUBLISHED'
         WHERE c.is_active = 1
         GROUP BY c.id
         ORDER BY c.display_order ASC, c.name ASC`
      )
      .all();

    return sendJson(res, 200, { success: true, categories: rows });
  }

  function handleGetBlogBySlug(slug, res) {
    const article = db
      .prepare(
        `SELECT blog_id, title, slug, content, content_html, excerpt, author_name, category,
                cover_image_url, status, submitted_at, published_at
         FROM blogs
         WHERE slug = ? AND status = 'PUBLISHED'`
      )
      .get(slug);

    if (!article) {
      return sendJson(res, 404, { success: false, error: "Published article not found." });
    }

    const images = db
      .prepare(
        `SELECT image_url, thumbnail_url, image_filename, image_caption, alt_text, display_order
         FROM blog_images
         WHERE blog_id = ?
         ORDER BY display_order ASC, id ASC`
      )
      .all(article.blog_id);

    const related = db
      .prepare(
        `SELECT blog_id, title, slug, excerpt, author_name, category, cover_image_url, published_at
         FROM blogs
         WHERE status = 'PUBLISHED' AND blog_id != ?
         ORDER BY (CASE WHEN LOWER(category) = LOWER(?) THEN 0 ELSE 1 END), published_at DESC
         LIMIT 3`
      )
      .all(article.blog_id, article.category);

    return sendJson(res, 200, {
      success: true,
      article: { ...article, images, related }
    });
  }

  async function requestHandler(req, res) {
    try {
      applyCors(req, res, config);
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      const pathname = decodeURIComponent(url.pathname);

      // Health check
      if (req.method === "GET" && pathname === "/api/health") {
        return sendJson(res, 200, {
          success: true,
          service: "abhilekh-blog-api",
          dev_tools: config.enableDevTools
        });
      }

      // Webhook APIs (Power Automate -> Backend)
      if (req.method === "POST" && pathname === "/api/blogs/email-submit") {
        return await handleEmailSubmit(req, res);
      }
      if (req.method === "POST" && pathname === "/api/blogs/email-approve") {
        return await handleModeration(req, res, "APPROVED");
      }
      if (req.method === "POST" && pathname === "/api/blogs/email-reject") {
        return await handleModeration(req, res, "REJECTED");
      }

      // Public APIs
      if (pathname.startsWith("/api/blogs")) {
        if (!allowPublic(`pub:${getClientIp(req)}`)) {
          return sendJson(res, 429, { success: false, error: "Too many requests. Please slow down." });
        }
        if (req.method === "GET" && pathname === "/api/blogs") {
          return handleListBlogs(url, res);
        }
        if (req.method === "GET" && pathname === "/api/blogs/categories") {
          return handleListCategories(res);
        }
        const slugMatch = req.method === "GET" && pathname.match(/^\/api\/blogs\/([a-z0-9-]+)$/i);
        if (slugMatch) {
          return handleGetBlogBySlug(slugMatch[1], res);
        }
      }

      // Developer-only utilities (strictly disabled in production)
      if (pathname.startsWith("/api/dev/")) {
        if (!config.enableDevTools) {
          return sendJson(res, 404, { success: false, error: "Not found." });
        }
        if (req.method === "GET" && pathname === "/api/dev/blogs") {
          const rows = db
            .prepare("SELECT blog_id, title, slug, author_email, category, status, submitted_at, published_at FROM blogs ORDER BY id DESC")
            .all();
          return sendJson(res, 200, { success: true, items: rows });
        }
        if (req.method === "GET" && pathname === "/api/dev/notifications") {
          const rows = db.prepare("SELECT * FROM email_notification_logs ORDER BY id DESC LIMIT 100").all();
          return sendJson(res, 200, { success: true, notifications: rows });
        }
        if (req.method === "POST" && pathname === "/api/dev/senders") {
          const body = await readJsonBody(req);
          const email = normalizeEmail(body.email);
          if (!email) return sendJson(res, 400, { success: false, error: "Valid email required." });
          const name = String(body.employee_name || "").trim();
          const active = body.is_active === false || body.is_active === 0 ? 0 : 1;
          db.prepare(
            `INSERT INTO authorised_blog_senders (email, employee_name, is_active)
             VALUES (?, ?, ?)
             ON CONFLICT(email) DO UPDATE SET employee_name = excluded.employee_name, is_active = excluded.is_active`
          ).run(email, name, active);
          return sendJson(res, 200, { success: true, email, employee_name: name, is_active: active });
        }
        return sendJson(res, 404, { success: false, error: "Unknown dev endpoint." });
      }

      // Uploaded local images
      if (req.method === "GET" && pathname.startsWith(`${config.publicUploadBaseUrl}/`)) {
        if (typeof storage.resolveLocalFile !== "function") {
          return sendJson(res, 404, { success: false, error: "Not found." });
        }
        const rel = pathname.slice(config.publicUploadBaseUrl.length + 1);
        const full = storage.resolveLocalFile(rel);
        if (!full) return sendJson(res, 404, { success: false, error: "Image not found." });
        return serveStaticFile(res, full);
      }

      // Block private server/config files from static hosting
      if (BLOCKED_PREFIXES.some((p) => pathname.toLowerCase().startsWith(p))) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }

      // Clean routes for Learning & Blogs module
      if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        return serveStaticFile(res, path.join(config.rootDir, "index.html"));
      }
      if (req.method === "GET" && (pathname === "/learning" || pathname === "/learning/")) {
        return serveStaticFile(res, path.join(config.rootDir, "learning.html"));
      }
      if (req.method === "GET" && (pathname === "/learning/blogs" || pathname === "/learning/blogs/")) {
        return serveStaticFile(res, path.join(config.rootDir, "learning", "blogs.html"));
      }
      const articleRouteMatch = req.method === "GET" && pathname.match(/^\/learning\/blogs\/([a-z0-9-]+)$/i);
      if (articleRouteMatch) {
        const slug = articleRouteMatch[1];
        const templatePath = path.join(config.rootDir, "learning", "article.html");
        const rawHtml = fs.readFileSync(templatePath, "utf8");
        const article = db
          .prepare("SELECT title, slug, excerpt, cover_image_url FROM blogs WHERE slug = ? AND status = 'PUBLISHED'")
          .get(slug);
        const html = article ? injectArticleSeoMeta(rawHtml, article) : rawHtml;
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Cache-Control": "no-cache"
        });
        res.end(html);
        return;
      }

      // Standard static file serving for existing Abhilekh pages & assets
      if (req.method === "GET") {
        const safePath = path.resolve(config.rootDir, `.${pathname}`);
        if (
          safePath.startsWith(config.rootDir + path.sep) &&
          fs.existsSync(safePath) &&
          fs.statSync(safePath).isFile()
        ) {
          return serveStaticFile(res, safePath);
        }
      }

      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
    } catch (err) {
      const code = err.statusCode || 500;
      if (code >= 500) {
        console.error("[Abhilekh Server Error]", err);
      }
      if (!res.headersSent) {
        sendJson(res, code, { success: false, error: code >= 500 ? "Internal server error." : err.message });
      }
    }
  }

  const server = http.createServer(requestHandler);
  return { server, db, storage, mailer, config };
}

module.exports = { createApp };
