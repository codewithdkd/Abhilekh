"use strict";

const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const multer = require("multer");

const { loadConfig } = require("./lib/config");
const { FirestoreRepository, MemoryRepository } = require("./lib/db");
const { initFirebaseAdmin, createEmployeeCustomToken } = require("./lib/firebase");
const { ResendMailer } = require("./lib/mailer");
const { createStorage } = require("./lib/storage");
const {
  normalizeEmail,
  isAllowedCompanyEmail,
  generateOtpCode,
  hashOtp,
  constantTimeHexEqual,
  generateSessionToken,
  hashSessionToken,
  slugify,
  escapeHtml,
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

function createApp(options = {}) {
  const config = options.config || loadConfig();
  if (config.isProd && !config.otpSecret) {
    throw new Error("OTP_HMAC_SECRET must be set in production.");
  }

  let db = options.db || null;
  let firebaseAuth = options.firebaseAuth || null;

  if (!db) {
    if (config.dbBackend === "memory") {
      db = new MemoryRepository();
    } else {
      const fb = initFirebaseAdmin(config);
      db = new FirestoreRepository(fb.firestore);
      firebaseAuth = fb.auth;
    }
  }

  const storage = options.storage || createStorage(config, db);
  const mailer = options.mailer || new ResendMailer(config, db);
  const limiter = new SlidingWindowRateLimiter();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Security headers (allows site's existing Bootstrap/FA/Fonts CDNs & inline SVG favicon)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false
    })
  );

  // CORS with credentials strictly for allowlisted origins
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
  app.use(express.json({ limit: "256kb" }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      files: config.maxImagesPerPost,
      fileSize: config.maxImageBytes
    }
  });

  function cookieOptions(maxAgeMs = config.sessionTtlMs) {
    const opts = {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: config.cookieSameSite,
      path: "/",
      maxAge: maxAgeMs
    };
    return opts;
  }

  function clearSessionCookie(res) {
    res.clearCookie(config.sessionCookieName, {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: config.cookieSameSite,
      path: "/"
    });
  }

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

  async function attachSession(req, _res, next) {
    try {
      const rawToken = req.cookies?.[config.sessionCookieName];
      if (!rawToken || typeof rawToken !== "string" || rawToken.length < 20) {
        req.session = null;
        return next();
      }
      const tokenHash = hashSessionToken(rawToken);
      const session = await db.getActiveSession(tokenHash);
      req.session = session ? { ...session, tokenHash } : null;
      return next();
    } catch (err) {
      return next(err);
    }
  }

  function requireAuth(req, res, next) {
    if (!req.session) {
      return res.status(401).json({
        error: "Company email verification is required to perform this action.",
        code: "AUTH_REQUIRED"
      });
    }
    return next();
  }

  app.use("/api", attachSession);

  // =========================================================================
  // Health Check
  // =========================================================================
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "abhilekh-blog-api",
      backend: config.dbBackend,
      mailMode: config.mailMode
    });
  });

  // =========================================================================
  // OTP Authentication & 15-Day Server-Managed Sessions
  // =========================================================================
  app.post("/api/auth/request-otp", requireCsrf, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      if (!isAllowedCompanyEmail(email, config.allowedEmailDomain)) {
        return res.status(400).json({
          error: `Only valid @${config.allowedEmailDomain} company email addresses are permitted.`
        });
      }

      const ip = getClientIp(req);
      const ipLimit = limiter.check(`otp_req_ip:${ip}`, 15, 15 * 60 * 1000);
      if (!ipLimit.allowed) {
        return res.status(429).json({
          error: "Too many OTP requests from this network. Please wait before trying again.",
          retryAfterSeconds: ipLimit.retryAfterSeconds
        });
      }

      const emailLimit = limiter.check(`otp_req_email:${email}`, 6, 15 * 60 * 1000);
      if (!emailLimit.allowed) {
        return res.status(429).json({
          error: "Too many verification codes requested for this email. Please wait before retrying.",
          retryAfterSeconds: emailLimit.retryAfterSeconds
        });
      }

      const existing = await db.getOtpChallenge(email);
      if (existing && existing.lastSentAt) {
        const elapsedMs = Date.now() - new Date(existing.lastSentAt).getTime();
        const cooldownMs = config.otpResendCooldownSeconds * 1000;
        if (elapsedMs < cooldownMs) {
          const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000));
          return res.status(429).json({
            error: `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
            retryAfterSeconds
          });
        }
      }

      const otp = generateOtpCode();
      const otpHash = hashOtp(email, otp, config.otpSecret);
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + config.otpExpirySeconds * 1000).toISOString();

      await db.saveOtpChallenge({
        email,
        otpHash,
        expiresAt,
        lastSentAt: nowIso
      });

      const sendResult = await mailer.sendOtpEmail({
        to: email,
        otp,
        expiryMinutes: Math.round(config.otpExpirySeconds / 60)
      });

      if (!sendResult.ok) {
        return res.status(503).json({
          error:
            config.mailMode === "disabled"
              ? "Email delivery is not configured yet on the server (set RESEND_API_KEY and MAIL_MODE=resend)."
              : "Failed to deliver verification email. Please try again shortly."
        });
      }

      // Strictly NEVER return OTP code in response
      return res.json({
        ok: true,
        message: `A 6-digit verification code has been sent to ${email}.`,
        expiresInSeconds: config.otpExpirySeconds,
        cooldownSeconds: config.otpResendCooldownSeconds
      });
    } catch (err) {
      console.error("[OTP Request Error]", err?.message || err);
      return res.status(500).json({ error: "Unable to process verification request." });
    }
  });

  app.post("/api/auth/verify-otp", requireCsrf, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const otp = String(req.body?.otp || "").trim();

      if (!isAllowedCompanyEmail(email, config.allowedEmailDomain)) {
        return res.status(400).json({ error: `Only @${config.allowedEmailDomain} emails are allowed.` });
      }
      if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ error: "Please enter a valid 6-digit numeric OTP." });
      }

      const ip = getClientIp(req);
      const ipLimit = limiter.check(`otp_ver_ip:${ip}`, 25, 15 * 60 * 1000);
      if (!ipLimit.allowed) {
        return res.status(429).json({
          error: "Too many verification attempts. Please try again later.",
          retryAfterSeconds: ipLimit.retryAfterSeconds
        });
      }

      const challenge = await db.getOtpChallenge(email);
      if (!challenge) {
        return res.status(400).json({ error: "No active verification code found. Please request a new OTP." });
      }
      if (challenge.usedAt) {
        return res.status(400).json({ error: "This verification code has already been used. Please request a new OTP." });
      }
      if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
        return res.status(400).json({ error: "This verification code has expired. Please request a new OTP." });
      }
      if (Number(challenge.attempts || 0) >= config.otpMaxAttempts) {
        return res.status(429).json({
          error: "Maximum incorrect attempts reached. Please request a new OTP."
        });
      }

      const candidateHash = hashOtp(email, otp, config.otpSecret);
      if (!constantTimeHexEqual(challenge.otpHash, candidateHash)) {
        await db.incrementOtpAttempts(email);
        const remaining = Math.max(0, config.otpMaxAttempts - (Number(challenge.attempts || 0) + 1));
        return res.status(400).json({
          error:
            remaining > 0
              ? `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Maximum incorrect attempts reached. Please request a new OTP."
        });
      }

      // Single-use invalidation
      await db.markOtpUsed(email);

      const employee = await db.upsertEmployee({ email });

      // Mint Firebase Custom Token when Firebase Admin Auth is available
      let firebaseCustomToken = null;
      if (firebaseAuth) {
        try {
          firebaseCustomToken = await createEmployeeCustomToken(firebaseAuth, employee, config.allowedEmailDomain);
        } catch (err) {
          console.warn("[Firebase Custom Token Warning]", err?.message || err);
        }
      }

      // Create server-managed 15-day session cookie (NOT localStorage, NOT 14-day Firebase cookie)
      const rawSessionToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawSessionToken);
      const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString();

      await db.createSession({
        tokenHash,
        employeeId: employee.id,
        email: employee.email,
        employeeName: employee.name || "",
        firebaseUid: employee.firebaseUid,
        expiresAt,
        userAgent: String(req.get("user-agent") || "").slice(0, 240)
      });

      res.cookie(config.sessionCookieName, rawSessionToken, cookieOptions());

      return res.json({
        ok: true,
        authenticated: true,
        employee: {
          id: employee.id,
          email: employee.email,
          name: employee.name || "",
          expiresAt
        },
        // Optional Firebase Custom Token proof (session persistence itself is strictly the HttpOnly cookie)
        firebaseCustomToken
      });
    } catch (err) {
      console.error("[OTP Verify Error]", err?.message || err);
      return res.status(500).json({ error: "Unable to verify code right now." });
    }
  });

  app.get("/api/auth/me", (req, res) => {
    if (!req.session) {
      return res.json({ authenticated: false, employee: null });
    }
    return res.json({
      authenticated: true,
      employee: {
        id: req.session.employeeId,
        email: req.session.email,
        name: req.session.employeeName || "",
        expiresAt: req.session.expiresAt
      }
    });
  });

  app.post("/api/auth/logout", requireCsrf, async (req, res) => {
    try {
      if (req.session?.tokenHash) {
        await db.revokeSession(req.session.tokenHash);
      }
      clearSessionCookie(res);
      return res.json({ ok: true, authenticated: false });
    } catch (err) {
      console.error("[Logout Error]", err?.message || err);
      clearSessionCookie(res);
      return res.status(500).json({ error: "Unable to complete logout." });
    }
  });

  // =========================================================================
  // Public Blog Read APIs (NO AUTHENTICATION REQUIRED)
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
  // Employee Blog Submission & Auto-Publishing (Auth + CSRF Required)
  // =========================================================================
  app.post(
    "/api/blogs",
    requireCsrf,
    requireAuth,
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
        const rate = limiter.check(`blog_pub:${req.session.employeeId}`, 10, 60 * 60 * 1000);
        if (!rate.allowed) {
          return res.status(429).json({
            error: "Publishing rate limit reached. Please try again later.",
            retryAfterSeconds: rate.retryAfterSeconds
          });
        }

        const employeeName = String(req.body?.employeeName || "").trim();
        const title = String(req.body?.title || "").trim();
        const categoryInput = String(req.body?.category || "").trim();
        const shortDescription = String(req.body?.shortDescription || "").trim();
        const content = String(req.body?.content || "").trim();
        const files = Array.isArray(req.files) ? req.files : [];

        if (employeeName.length < 2 || employeeName.length > 100) {
          return res.status(400).json({ error: "Employee name must be between 2 and 100 characters." });
        }
        if (title.length < 5 || title.length > 160) {
          return res.status(400).json({ error: "Blog title must be between 5 and 160 characters." });
        }
        if (shortDescription.length < 15 || shortDescription.length > 320) {
          return res.status(400).json({ error: "Short description must be between 15 and 320 characters." });
        }
        if (content.length < 40 || content.length > 40000) {
          return res.status(400).json({ error: "Full article content must be between 40 and 40,000 characters." });
        }
        if (files.length === 0) {
          return res.status(400).json({ error: "Please upload at least one photograph for your blog article." });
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

        // Validate every uploaded file's binary magic bytes before persisting anything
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

        // Persist images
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

        const safeHtml = sanitizeHtmlAllowlist(plainTextToSafeHtml(content));
        const blogRecord = {
          blogId,
          slug,
          title,
          category: matchedCat.name,
          categorySlug: matchedCat.slug,
          excerpt: makeExcerpt(shortDescription, 240),
          content,
          contentHtml: safeHtml,
          authorId: req.session.employeeId,
          authorEmail: req.session.email,
          authorName: employeeName,
          coverImageUrl: imageDocs[0]?.imageUrl || null,
          status: "PUBLISHED", // Auto-published immediately — no admin approval required
          publishedAt: now,
          createdAt: now,
          updatedAt: now
        };

        await db.createBlog(blogRecord);
        await db.addBlogImages(imageDocs);

        // Remember employee's latest display name on profile & session
        await db.updateEmployeeName(req.session.employeeId, employeeName);
        await db.updateSessionEmployeeName(req.session.tokenHash, employeeName);

        const articleUrl = `${config.siteBaseUrl}/learning/blogs/${encodeURIComponent(slug)}`;

        // Confirmation email (non-blocking failure: article remains published)
        const mailResult = await mailer.sendPublishConfirmation({
          to: req.session.email,
          employeeName,
          blogId,
          title,
          category: matchedCat.name,
          articleUrl
        });

        return res.status(201).json({
          ok: true,
          article: {
            ...formatBlogPublic(blogRecord),
            url: `/learning/blogs/${encodeURIComponent(slug)}`,
            absoluteUrl: articleUrl,
            images_stored: imageDocs.length
          },
          confirmationEmailSent: mailResult.ok
        });
      } catch (err) {
        console.error("[Publish Blog Error]", err?.message || err);
        return res.status(500).json({ error: "Failed to publish blog article." });
      }
    }
  );

  // =========================================================================
  // Blog Comments & Threaded Discussions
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

  app.post("/api/blogs/:slug/comments", requireCsrf, requireAuth, async (req, res) => {
    try {
      const rate = limiter.check(`comment_post:${req.session.employeeId}`, 20, 10 * 60 * 1000);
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
      const suppliedName = String(req.body?.employeeName || "").trim();

      if (content.length < 2 || content.length > 2000) {
        return res.status(400).json({ error: "Comment must be between 2 and 2,000 characters." });
      }

      // Duplicate submission protection
      if (clientRequestId) {
        const dup = await db.findCommentByRequestId(clientRequestId, req.session.employeeId);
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

      const displayName =
        (suppliedName && suppliedName.slice(0, 100)) ||
        req.session.employeeName ||
        req.session.email.split("@")[0];

      if (suppliedName && suppliedName !== req.session.employeeName) {
        await db.updateEmployeeName(req.session.employeeId, displayName);
        await db.updateSessionEmployeeName(req.session.tokenHash, displayName);
      }

      const created = await db.createComment({
        blogId: blog.blogId,
        parentId,
        employeeId: req.session.employeeId,
        employeeName: displayName,
        employeeEmail: req.session.email,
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

  app.patch("/api/comments/:id", requireCsrf, requireAuth, async (req, res) => {
    try {
      const commentId = String(req.params.id || "").trim();
      const content = String(req.body?.content || "").trim();
      if (content.length < 2 || content.length > 2000) {
        return res.status(400).json({ error: "Comment must be between 2 and 2,000 characters." });
      }

      const existing = await db.getCommentById(commentId);
      if (!existing || existing.deleted) {
        return res.status(404).json({ error: "Comment not found." });
      }
      if (existing.employeeId !== req.session.employeeId) {
        return res.status(403).json({ error: "You can only edit your own comments." });
      }

      const updated = await db.updateComment(commentId, { content });
      return res.json({
        ok: true,
        comment: {
          id: updated.id,
          content: updated.content,
          updated_at: updated.updatedAt
        }
      });
    } catch (err) {
      console.error("[Edit Comment Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to update comment." });
    }
  });

  app.delete("/api/comments/:id", requireCsrf, requireAuth, async (req, res) => {
    try {
      const commentId = String(req.params.id || "").trim();
      const existing = await db.getCommentById(commentId);
      if (!existing || existing.deleted) {
        return res.status(404).json({ error: "Comment not found." });
      }
      if (existing.employeeId !== req.session.employeeId) {
        return res.status(403).json({ error: "You can only delete your own comments." });
      }

      const result = await db.deleteComment(commentId);
      return res.json({ ok: true, mode: result.mode });
    } catch (err) {
      console.error("[Delete Comment Error]", err?.message || err);
      return res.status(500).json({ error: "Failed to delete comment." });
    }
  });

  app.post("/api/comments/:id/report", requireCsrf, requireAuth, async (req, res) => {
    try {
      const commentId = String(req.params.id || "").trim();
      const reason = String(req.body?.reason || "Inappropriate content").trim().slice(0, 400);

      const existing = await db.getCommentById(commentId);
      if (!existing || existing.deleted) {
        return res.status(404).json({ error: "Comment not found." });
      }

      const report = await db.reportComment({
        commentId,
        blogId: existing.blogId,
        reporterEmployeeId: req.session.employeeId,
        reporterEmail: req.session.email,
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
