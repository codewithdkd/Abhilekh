"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..", "..");

function loadDotEnv(envFile = path.join(ROOT_DIR, ".env")) {
  if (!fs.existsSync(envFile)) return;
  const content = fs.readFileSync(envFile, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function getConfig(overrides = {}) {
  loadDotEnv();
  const env = { ...process.env, ...overrides };

  const nodeEnv = env.NODE_ENV || "development";
  const isProd = nodeEnv === "production";
  const enableDevTools = !isProd && String(env.ENABLE_DEV_TOOLS || "").toLowerCase() === "true";

  const port = Number.parseInt(env.PORT || "8080", 10);
  const maxImageSizeBytes = Number.parseInt(env.MAX_IMAGE_SIZE_BYTES || String(5 * 1024 * 1024), 10);
  const maxImagesPerBlog = Number.parseInt(env.MAX_IMAGES_PER_BLOG || "10", 10);

  return {
    rootDir: ROOT_DIR,
    nodeEnv,
    isProd,
    enableDevTools,
    host: env.HOST || "0.0.0.0",
    port: Number.isFinite(port) ? port : 8080,
    siteBaseUrl: String(env.SITE_BASE_URL || "https://codewithdkd.github.io/Abhilekh").replace(/\/+$/, ""),
    corsAllowedOrigins: String(env.CORS_ALLOWED_ORIGINS || "https://codewithdkd.github.io,http://127.0.0.1:8080,http://localhost:8080")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    databasePath: path.resolve(ROOT_DIR, env.DATABASE_PATH || "./data/abhilekh.db"),
    sharedMailboxEmail: String(env.SHARED_MAILBOX_EMAIL || "deepak.kumar8@shapoorji.com").trim().toLowerCase(),
    adminEmail: String(env.ADMIN_EMAIL || "").trim().toLowerCase(),
    allowedEmailDomain: String(env.ALLOWED_EMAIL_DOMAIN || "shapoorji.com").trim().toLowerCase().replace(/^@/, ""),
    webhookSecret: String(env.BLOG_WEBHOOK_SECRET || ""),
    storageProvider: String(env.STORAGE_PROVIDER || "local").trim().toLowerCase(),
    uploadDir: path.resolve(ROOT_DIR, env.UPLOAD_DIR || "./data/uploads"),
    publicUploadBaseUrl: String(env.PUBLIC_UPLOAD_BASE_URL || "/uploads").replace(/\/+$/, ""),
    maxImageSizeBytes: Number.isFinite(maxImageSizeBytes) ? maxImageSizeBytes : 5 * 1024 * 1024,
    maxImagesPerBlog: Number.isFinite(maxImagesPerBlog) ? maxImagesPerBlog : 10,
    r2: {
      accountId: env.R2_ACCOUNT_ID || "",
      bucketName: env.R2_BUCKET_NAME || "",
      publicBaseUrl: String(env.R2_PUBLIC_BASE_URL || "").replace(/\/+$/, ""),
      accessKeyId: env.R2_ACCESS_KEY_ID || "",
      secretAccessKey: env.R2_SECRET_ACCESS_KEY || ""
    },
    mailMode: String(env.MAIL_MODE || "log").trim().toLowerCase(),
    mailWebhookUrl: String(env.MAIL_WEBHOOK_URL || "").trim(),
    mailWebhookSecret: String(env.MAIL_WEBHOOK_SECRET || "").trim(),
    rateLimitWindowMs: Number.parseInt(env.RATE_LIMIT_WINDOW_MS || "60000", 10),
    rateLimitPublicMax: Number.parseInt(env.RATE_LIMIT_PUBLIC_MAX || "120", 10),
    rateLimitWebhookMax: Number.parseInt(env.RATE_LIMIT_WEBHOOK_MAX || "30", 10)
  };
}

module.exports = { getConfig, ROOT_DIR };
