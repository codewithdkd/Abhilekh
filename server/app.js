"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const multer = require("multer");

const { loadConfig } = require("./lib/config");
const { FirestoreRepository, MemoryRepository } = require("./lib/db");
const { initFirebaseAdmin } = require("./lib/firebase");
const { ResendMailer } = require("./lib/mailer");
const { createStorage } = require("./lib/storage");
const {
  normalizeEmail,
  isValidEmailFormat,
  slugify,
  escapeHtml,
  stripHtmlTags,
  plainTextToSafeHtml,
  sanitizeHtmlAllowlist,
  makeExcerpt,
  detectImageType,
  SlidingWindowRateLimiter
} = require("./lib/security");

function formatBlogPublic(b) {
  return {
    blog_id: b.blogId,
    slug: b.slug,
    title: b.title,
    category: b.category,
    category_slug: b.categorySlug,
    excerpt: b.excerpt,
    author_name: b.authorName,
    cover_image_url: b.coverImageUrl || null,
    status: b.status,
    published_at: b.publishedAt,
    created_at: b.createdAt
  };
}

function hashIpForKey(ip) {
  return crypto.createHash("sha256").update(String(ip || "unknown")).digest("hex").slice(0, 16);
}

function createApp(options = {}) {
  const config = options.config || loadConfig();

  let db = options.db || null;
  if (!db) {
    if (config.dbBackend === "memory") {
      db = new MemoryRepository();
    } else {
      const fb = initFirebaseAdmin(config);
      db = new FirestoreRepository(fb.firestore);
    }
  }

  const storage = options.storage || createStorage(config, db);
  const mailer = options.mailer || new ResendMailer(config, db);
  const limiter = new SlidingWindowRateLimiter();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Security headers (allows Bootstrap, FA, Fonts, Quill CDNs & embedded MS Form)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false
    })
  );

  // CORS strictly for allowlisted origins
  const allowedOriginSet = new Set(config.corsAllowedOrigins.map((o) => o.replace(/\/+$/, "")));
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) return cb(null, true);
        const clean = origin.replace(/\/+$/, "");
        if (allowedOriginSet.has(clean)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-Abhilekh-CSRF"]
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "512kb" }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      files: config.maxImagesPerPost,
      fileSize: config.maxImageBytes
    }
  });

  function getClientIp(req) {
    return req.ip || req.socket?.remoteAddress || "unknown";
  }

  function requireCsrf(req, res, next) {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();

    const origin = req.get("origin");
    if (origin) {
      const clean = origin.replace(/\/+$/, "");
      const selfOrigin = `${req.protocol}://${req.get("host")}`.replace(/\/+$/, "");
      if (clean !== selfOrigin && !allowedOriginSet.has(clean)) {
        return res.status(403).json({ error: "Cross-origin request blocked." });
      }
    }

    if (req.get("x-abhilekh-csrf") !== "1") {
      return res.status(403).json({ error: "Missing CSRF protection header." });
    }
    return next();
  }

  // =========================================================================
  // Health Check
  // =========================================================================
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "abhilekh-blog-api",
      mode: "open-no-password",
      backend: config.dbBackend,
      mailMode: config.mailMode
    });
  });

  // =========================================================================
  // Public Blog Read APIs (Open — no password / login required)
  // =========================================================================
  app.get("/api/blogs/categories", async (_req, res) => {
    try {
      const categories = await db.getCategoriesWithCounts();
      return res.json({ categories });
    } catch (err) {
      console.error("[Categories Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to load blog categories." });
    }
  });

  app.get("/api/blogs", async (req, res) => {
    try {
      const result = await db.listBlogs({
        category: req.query.category,
        search: req.query.search,
        page: req.query.page,
        limit: req.query.limit
      });
      return res.json({
        items: result.items.map(formatBlogPublic),
        featured: result.featured ? formatBlogPublic(result.featured) : null,
        pagination: result.pagination
      });
    } catch (err) {
      console.error("[List Blogs Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to load published blogs." });
    }
  });

  app.get("/api/blogs/:slug", async (req, res) => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase();
      if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
        return res.status(400).json({ error: "Invalid article slug." });
      }
      const blog = await db.getBlogBySlug(slug);
      if (!blog) return res.status(404).json({ error: "Article not found." });

      return res.json({
        article: {
          ...formatBlogPublic(blog),
          content_html: sanitizeHtmlAllowlist(blog.contentHtml),
          content: blog.content,
          images: (blog.images || []).map((img) => ({
            image_id: img.imageId,
            image_url: img.imageUrl,
            image_filename: img.fileName,
            image_caption: img.caption || "",
            alt_text: img.altText || blog.title,
            mime_type: img.mimeType,
            display_order: img.displayOrder || 0
          })),
          related: (blog.related || []).map(formatBlogPublic)
        }
      });
    } catch (err) {
      console.error("[Get Blog Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to load article." });
    }
  });

  app.get("/api/images/:imageId", async (req, res) => {
    try {
      const imageId = String(req.params.imageId || "").trim();
      if (!/^img_[a-f0-9]{20}$/.test(imageId)) {
        return res.status(404).json({ error: "Image not found." });
      }
      const img = await storage.getImage(imageId);
      if (!img) return res.status(404).json({ error: "Image not found." });

      res.setHeader("Content-Type", img.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.send(img.buffer);
    } catch (err) {
      console.error("[Image Serve Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to serve image." });
    }
  });

  // =========================================================================
  // Inline Editor Image Upload (Open, rate-limited, magic-byte validated)
  // =========================================================================
  app.post(
    "/api/images",
    requireCsrf,
    (req, res, next) => {
      upload.single("image")(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            error: `Image must be ${Math.round(config.maxImageBytes / 1024)} KB or smaller after compression.`
          });
        }
        return res.status(400).json({ error: err.message || "Invalid upload." });
      });
    },
    async (req, res) => {
      try {
        const ipKey = hashIpForKey(getClientIp(req));
        const rate = limiter.check(`img_up:${ipKey}`, 40, 15 * 60 * 1000);
        if (!rate.allowed) {
          return res.status(429).json({
            error: "Too many image uploads. Please wait a moment and try again.",
            retryAfterSeconds: rate.retryAfterSeconds
          });
        }

        const file = req.file;
        if (!file || !file.buffer) {
          return res.status(400).json({ error: "Please select an image file to upload." });
        }
        const detected = detectImageType(file.buffer);
        if (!detected) {
          return res.status(400).json({
            error: "Unsupported image format. Please use JPEG, PNG, WebP, or GIF."
          });
        }

        const stored = await storage.saveImage({
          blogId: "INLINE",
          buffer: file.buffer,
          mimeType: detected.mimeType,
          ext: detected.ext
        });

        return res.status(201).json({
          ok: true,
          imageId: stored.imageId,
          imageUrl: stored.imageUrl
        });
      } catch (err) {
        console.error("[Inline Image Upload Error]", err?.message || err);
        return res.status(500).json({ error: "Failed to upload image." });
      }
    }
  );

  // =========================================================================
  // Open Blog Publishing (No password / OTP / login required)
  // =========================================================================
  app.post(
    "/api/blogs",
    requireCsrf,
    (req, res, next) => {
      upload.array("images", config.maxImagesPerPost)(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError) {
          if (err.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({
              error: `Each photograph must be ${Math.round(config.maxImageBytes / 1024)} KB or smaller after compression.`
            });
          }
          if (err.code === "LIMIT_FILE_COUNT") {
            return res.status(400).json({
              error: `You can upload at most ${config.maxImagesPerPost} photographs per blog.`
            });
          }
          return res.status(400).json({ error: err.message });
        }
        return next(err);
      });
    },
    async (req, res) => {
      try {
        // Honeypot check for automated spam bots
        if (String(req.body?.website || "").trim()) {
          return res.status(400).json({ error: "Submission rejected." });
        }

        const ipKey = hashIpForKey(getClientIp(req));
        const rate = limiter.check(`blog_pub:${ipKey}`, 15, 60 * 60 * 1000);
        if (!rate.allowed) {
          return res.status(429).json({
            error: "Publishing rate limit reached. Please try again later.",
            retryAfterSeconds: rate.retryAfterSeconds
          });
        }

        const authorName = String(req.body?.authorName || req.body?.employeeName || "").trim();
        const rawEmail = normalizeEmail(req.body?.authorEmail || req.body?.email || "");
        const authorEmail = rawEmail && isValidEmailFormat(rawEmail) ? rawEmail : "";
        const title = String(req.body?.title || "").trim();
        const categoryInput = String(req.body?.category || "").trim();
        const shortDescription = String(req.body?.shortDescription || "").trim();
        const rawContentHtml = String(req.body?.contentHtml || "").trim();
        const rawContentText = String(req.body?.content || "").trim();
        const files = Array.isArray(req.files) ? req.files : [];

        if (authorName.length < 2 || authorName.length > 100) {
          return res.status(400).json({ error: "Author name must be between 2 and 100 characters." });
        }
        if (title.length < 5 || title.length > 160) {
          return res.status(400).json({ error: "Blog title must be between 5 and 160 characters." });
        }

        const safeHtml = rawContentHtml
          ? sanitizeHtmlAllowlist(rawContentHtml)
          : sanitizeHtmlAllowlist(plainTextToSafeHtml(rawContentText));

        const plainContent = stripHtmlTags(rawContentText || safeHtml);
        if (plainContent.length < 10 && !/<img\b/i.test(safeHtml)) {
          return res.status(400).json({ error: "Please write at least 10 characters in your article." });
        }
        if (safeHtml.length > 200000) {
          return res.status(400).json({ error: "Article content is too large." });
        }

        const excerptSource = shortDescription || plainContent || title;
        if (shortDescription && (shortDescription.length < 5 || shortDescription.length > 320)) {
          return res.status(400).json({ error: "Short description must be between 5 and 320 characters." });
        }

        const categories = await db.getCategories();
        const matchedCat =
          categories.find((c) => c.slug === categoryInput || c.name.toLowerCase() === categoryInput.toLowerCase()) ||
          categories[0];

        // Parse optional captions JSON array safely
        let captions = [];
        if (req.body?.captions) {
          try {
            const parsed = JSON.parse(String(req.body.captions));
            if (Array.isArray(parsed)) captions = parsed.map((c) => String(c || "").trim().slice(0, 200));
          } catch {
            captions = [];
          }
        }

        // Validate every uploaded gallery file's binary magic bytes before persisting anything
        const validatedFiles = [];
        for (const f of files) {
          const detected = detectImageType(f.buffer);
          if (!detected) {
            return res.status(400).json({
              error: `Unsupported or invalid image file "${String(f.originalname || "file")}". Only JPEG, PNG, WebP, and GIF images are allowed.`
            });
          }
          validatedFiles.push({
            buffer: f.buffer,
            mimeType: detected.mimeType,
            ext: detected.ext,
            originalName: String(f.originalname || `photo.${detected.ext}`).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120)
          });
        }

        const blogId = await db.nextBlogId();
        const slug = `${slugify(title)}-${blogId.toLowerCase()}`;
        const now = new Date().toISOString();

        // Persist attached gallery images
        const imageDocs = [];
        for (let i = 0; i < validatedFiles.length; i += 1) {
          const vf = validatedFiles[i];
          const stored = await storage.saveImage({
            blogId,
            buffer: vf.buffer,
            mimeType: vf.mimeType,
            ext: vf.ext
          });
          imageDocs.push({
            imageId: stored.imageId,
            blogId,
            imageUrl: stored.imageUrl,
            storageKey: stored.storageKey,
            fileName: vf.originalName,
            mimeType: vf.mimeType,
            fileSize: vf.buffer.length,
            caption: captions[i] || "",
            altText: captions[i] || `${title} — photo ${i + 1}`,
            displayOrder: i,
            createdAt: now
          });
        }

        // Use first gallery photo as cover, or fall back to first inline image inside article body
        const inlineImgMatch = safeHtml.match(/<img\b[^>]*\bsrc="([^"]+)"/i);
        const coverImageUrl = imageDocs[0]?.imageUrl || (inlineImgMatch ? inlineImgMatch[1] : null);

        const blogRecord = {
          blogId,
          slug,
          title,
          category: matchedCat.name,
          categorySlug: matchedCat.slug,
          excerpt: makeExcerpt(excerptSource, 240),
          content: plainContent,
          contentHtml: safeHtml,
          authorId: `open_${ipKey}`,
          authorEmail,
          authorName,
          coverImageUrl,
          status: "PUBLISHED",
          publishedAt: now,
          createdAt: now,
          updatedAt: now
        };

        await db.createBlog(blogRecord);
        if (imageDocs.length) await db.addBlogImages(imageDocs);

        const articleUrl = `${config.siteBaseUrl}/learning/blogs/${encodeURIComponent(slug)}`;

        // Optional confirmation email only when author supplied an email and Resend is active
        let confirmationEmailSent = false;
        if (authorEmail && config.mailMode === "resend") {
          const mailResult = await mailer.sendPublishConfirmation({
            to: authorEmail,
            employeeName: authorName,
            blogId,
            title,
            category: matchedCat.name,
            articleUrl
          });
          confirmationEmailSent = mailResult.ok;
        }

        return res.status(201).json({
          ok: true,
          article: {
            ...formatBlogPublic(blogRecord),
            url: `/learning/blogs/${encodeURIComponent(slug)}`,
            absoluteUrl: articleUrl,
            images_stored: imageDocs.length
          },
          confirmationEmailSent
        });
      } catch (err) {
        console.error("[Publish Blog Error]", err?.message || err);
        return res.status(500).json({ error: "Failed to publish blog article." });
      }
    }
  );

  // =========================================================================
  // Open Blog Comments & Unlimited Nested Sub-Comments (No Login Required)
  // =========================================================================
  app.get("/api/blogs/:slug/comments", async (req, res) => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase();
      const blog = await db.getBlogBySlug(slug);
      if (!blog) return res.status(404).json({ error: "Article not found." });

      const result = await db.listComments({
        blogId: blog.blogId,
        page: req.query.page,
        limit: req.query.limit
      });
      return res.json(result);
    } catch (err) {
      console.error("[List Comments Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to load comments." });
    }
  });

  app.post("/api/blogs/:slug/comments", requireCsrf, async (req, res) => {
    try {
      if (String(req.body?.website || "").trim()) {
        return res.status(400).json({ error: "Submission rejected." });
      }

      const ipKey = hashIpForKey(getClientIp(req));
      const rate = limiter.check(`comment_post:${ipKey}`, 30, 10 * 60 * 1000);
      if (!rate.allowed) {
        return res.status(429).json({
          error: "Too many comments posted. Please pause briefly and try again.",
          retryAfterSeconds: rate.retryAfterSeconds
        });
      }

      const slug = String(req.params.slug || "").trim().toLowerCase();
      const blog = await db.getBlogBySlug(slug);
      if (!blog) return res.status(404).json({ error: "Article not found." });

      const content = String(req.body?.content || "").trim();
      const parentId = req.body?.parentId ? String(req.body.parentId).trim() : null;
      const clientRequestId = req.body?.clientRequestId ? String(req.body.clientRequestId).trim().slice(0, 64) : null;
      const authorName = String(req.body?.authorName || req.body?.employeeName || "").trim().slice(0, 100);
      const rawEmail = normalizeEmail(req.body?.authorEmail || req.body?.email || "");
      const authorEmail = rawEmail && isValidEmailFormat(rawEmail) ? rawEmail : "";

      if (authorName.length < 2) {
        return res.status(400).json({ error: "Please enter your name (at least 2 characters)." });
      }
      if (content.length < 2 || content.length > 2000) {
        return res.status(400).json({ error: "Comment must be between 2 and 2,000 characters." });
      }

      // Duplicate submission protection
      if (clientRequestId) {
        const dup = await db.findCommentByRequestId(clientRequestId, blog.blogId);
        if (dup) {
          return res.status(200).json({
            ok: true,
            duplicate: true,
            comment: {
              id: dup.id,
              blog_id: dup.blogId,
              parent_id: dup.parentId || null,
              employee_id: dup.employeeId,
              employee_name: dup.employeeName,
              content: dup.content,
              is_deleted: false,
              created_at: dup.createdAt,
              updated_at: dup.updatedAt,
              replies: []
            }
          });
        }
      }

      if (parentId) {
        const parent = await db.getCommentById(parentId);
        if (!parent || parent.blogId !== blog.blogId) {
          return res.status(400).json({ error: "Parent comment not found for this article." });
        }
      }

      const created = await db.createComment({
        blogId: blog.blogId,
        parentId,
        employeeId: `open_${ipKey}`,
        employeeName: authorName,
        employeeEmail: authorEmail,
        content,
        clientRequestId
      });

      return res.status(201).json({
        ok: true,
        comment: {
          id: created.id,
          blog_id: created.blogId,
          parent_id: created.parentId || null,
          employee_id: created.employeeId,
          employee_name: created.employeeName,
          content: created.content,
          is_deleted: false,
          created_at: created.createdAt,
          updated_at: created.updatedAt,
          replies: []
        }
      });
    } catch (err) {
      console.error("[Create Comment Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to post comment." });
    }
  });

  // Protect comments against anonymous tampering when login is disabled
  app.patch("/api/comments/:id", requireCsrf, (_req, res) => {
    return res.status(403).json({
      error: "Editing comments is disabled when login is turned off."
    });
  });

  app.delete("/api/comments/:id", requireCsrf, (_req, res) => {
    return res.status(403).json({
      error: "Deleting comments is disabled when login is turned off."
    });
  });

  app.post("/api/comments/:id/report", requireCsrf, async (req, res) => {
    try {
      const ipKey = hashIpForKey(getClientIp(req));
      const rate = limiter.check(`comment_rpt:${ipKey}`, 20, 15 * 60 * 1000);
      if (!rate.allowed) {
        return res.status(429).json({
          error: "Too many reports submitted. Please try again later.",
          retryAfterSeconds: rate.retryAfterSeconds
        });
      }

      const commentId = String(req.params.id || "").trim();
      const reason = String(req.body?.reason || "Inappropriate content").trim().slice(0, 400);

      const existing = await db.getCommentById(commentId);
      if (!existing || existing.deleted) {
        return res.status(404).json({ error: "Comment not found." });
      }

      const report = await db.reportComment({
        commentId,
        blogId: existing.blogId,
        reporterEmployeeId: `open_${ipKey}`,
        reporterEmail: "",
        reason
      });

      return res.json({
        ok: true,
        duplicate: report.duplicate,
        message: report.duplicate
          ? "You have already reported this comment."
          : "Thank you. This comment has been flagged for review."
      });
    } catch (err) {
      console.error("[Report Comment Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to report comment." });
    }
  });

  // =========================================================================
  // Block private server/config files from static hosting
  // =========================================================================
  app.use((req, res, next) => {
    const p = req.path.toLowerCase();
    if (
      p.startsWith("/server") ||
      p.startsWith("/data") ||
      p.startsWith("/node_modules") ||
      p.startsWith("/.git") ||
      p.startsWith("/.env") ||
      p === "/package.json" ||
      p === "/package-lock.json" ||
      p === "/firestore.rules" ||
      p === "/firebase-applet-config.json" ||
      p === "/firebase-blueprint.json"
    ) {
      return res.status(404).send("Not Found");
    }
    return next();
  });

  // =========================================================================
  // Clean SSR / Blog Page Routes
  // =========================================================================
  app.get("/learning", (_req, res) => {
    res.sendFile(path.join(config.rootDir, "learning.html"));
  });

  app.get("/learning/blogs", (_req, res) => {
    res.sendFile(path.join(config.rootDir, "learning/blogs.html"));
  });

  app.get("/learning/blogs/:slug", async (req, res) => {
    const articleHtmlPath = path.join(config.rootDir, "learning/article.html");
    let html = fs.readFileSync(articleHtmlPath, "utf8");
    const slug = String(req.params.slug || "").trim().toLowerCase();
    try {
      const blog = await db.getBlogBySlug(slug);
      if (blog) {
        const ogTitle = escapeHtml(`${blog.title} — Blogs & Updates | Abhilekh`);
        const ogDesc = escapeHtml(blog.excerpt || "Published article on Abhilekh.");
        const ogUrl = escapeHtml(`${config.siteBaseUrl}/learning/blogs/${encodeURIComponent(blog.slug)}`);
        const ogImg = blog.coverImageUrl
          ? escapeHtml(
              blog.coverImageUrl.startsWith("http")
                ? blog.coverImageUrl
                : `${config.siteBaseUrl}${blog.coverImageUrl}`
            )
          : `${config.siteBaseUrl}/img/carousel-1.jpg`;

        html = html
          .replace(/<title>.*?<\/title>/, `<title>${ogTitle}</title>`)
          .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${ogTitle}">`)
          .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${ogDesc}">`)
          .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${ogImg}">`)
          .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${ogUrl}">`);
      }
    } catch {
      // Serve default shell cleanly; client JS handles loading/error state
    }
    res.type("html").send(html);
  });

  // Static website files
  app.use(express.static(config.rootDir));

  return { app, config, db, storage, mailer };
}

module.exports = { createApp };
