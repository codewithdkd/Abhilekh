"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT_DIR = path.resolve(__dirname, "../..");

function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function parseList(raw, fallback = []) {
  if (!raw || typeof raw !== "string") return fallback;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function loadConfig(overrides = {}) {
  loadDotEnv();
  const env = { ...process.env, ...overrides };
  const nodeEnv = String(env.NODE_ENV || "development").toLowerCase();
  const isProd = nodeEnv === "production";

  let appletCfg = {};
  const appletPath = path.join(ROOT_DIR, "firebase-applet-config.json");
  if (fs.existsSync(appletPath)) {
    try {
      appletCfg = JSON.parse(fs.readFileSync(appletPath, "utf8"));
    } catch {
      appletCfg = {};
    }
  }

  // Ephemeral fallback ONLY outside production; production must supply OTP_HMAC_SECRET
  const otpSecret = env.OTP_HMAC_SECRET || (isProd ? "" : crypto.randomBytes(32).toString("hex"));

  const defaultOrigins = [
    "https://codewithdkd.github.io",
    "https://abhilekh-blog-api-926628824213.asia-southeast1.run.app",
    "https://abhilekh-blog-api-275bg4f3ja-as.a.run.app",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:8765",
    "http://127.0.0.1:8765"
  ];

  const dbBackend = String(env.DB_BACKEND || "firestore").toLowerCase();
  const storageProvider = String(
    env.STORAGE_PROVIDER || (dbBackend === "memory" ? "local" : "firestore")
  ).toLowerCase();

  return {
    rootDir: ROOT_DIR,
    nodeEnv,
    isProd,
    port: Number(env.PORT) || 8080,
    allowedEmailDomain: String(env.ALLOWED_EMAIL_DOMAIN || "shapoorji.com").toLowerCase().replace(/^@/, ""),
    siteBaseUrl: String(env.SITE_BASE_URL || "https://abhilekh-blog-api-926628824213.asia-southeast1.run.app").replace(/\/+$/, ""),
    corsAllowedOrigins: parseList(env.CORS_ALLOWED_ORIGINS, defaultOrigins),

    // Firebase / Firestore Enterprise
    firebaseProjectId: env.FIREBASE_PROJECT_ID || appletCfg.projectId || "arcane-vault-x52jj",
    firestoreDatabaseId: env.FIRESTORE_DATABASE_ID || appletCfg.firestoreDatabaseId || "abhilekh-blog-db",
    firebaseClientConfig: {
      apiKey: env.FIREBASE_API_KEY || appletCfg.apiKey || "",
      authDomain: env.FIREBASE_AUTH_DOMAIN || appletCfg.authDomain || "arcane-vault-x52jj.firebaseapp.com",
      projectId: env.FIREBASE_PROJECT_ID || appletCfg.projectId || "arcane-vault-x52jj",
      appId: env.FIREBASE_APP_ID || appletCfg.appId || ""
    },
    adminEmails: parseList(env.ADMIN_EMAILS, ["deepakrajgir43@gmail.com", "email17mayank@gmail.com"]).map((e) => e.toLowerCase()),
    dbBackend, // "firestore" | "memory" (memory strictly for tests/local offline dev)

    // OTP & 15-day Session Security
    otpSecret,
    otpExpirySeconds: Number(env.OTP_EXPIRY_SECONDS) || 300, // 5 minutes
    otpMaxAttempts: Number(env.OTP_MAX_ATTEMPTS) || 5,
    otpResendCooldownSeconds: Number(env.OTP_RESEND_COOLDOWN_SECONDS) || 60,
    sessionCookieName: env.SESSION_COOKIE_NAME || "abhilekh_session",
    sessionTtlDays: Number(env.SESSION_TTL_DAYS) || 15,
    sessionTtlMs: (Number(env.SESSION_TTL_DAYS) || 15) * 24 * 60 * 60 * 1000,
    cookieSameSite: env.COOKIE_SAMESITE || (isProd ? "none" : "lax"),
    cookieSecure: env.COOKIE_SECURE !== undefined ? env.COOKIE_SECURE === "true" : isProd,

    // Resend Email Delivery
    resendApiKey: env.RESEND_API_KEY || "",
    resendFromEmail: env.RESEND_FROM_EMAIL || "Abhilekh D&B <onboarding@resend.dev>",
    mailMode: String(env.MAIL_MODE || (env.RESEND_API_KEY ? "resend" : "disabled")).toLowerCase(), // "resend" | "test" | "disabled"

    // Image Uploads
    storageProvider, // "firestore" | "local"
    uploadDir: path.resolve(ROOT_DIR, env.UPLOAD_DIR || "data/uploads"),
    maxImagesPerPost: Number(env.MAX_IMAGES_PER_POST) || 10,
    // Keep individual images <= 680 KB so Firestore blob doc (base64) stays safely below 1 MiB limit
    maxImageBytes: Number(env.MAX_IMAGE_BYTES) || 680 * 1024,

    // Feature Flags
    enableDevTools: !isProd && env.ENABLE_DEV_TOOLS === "true"
  };
}

module.exports = { loadConfig };
