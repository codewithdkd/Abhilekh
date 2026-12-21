"use strict";

const crypto = require("node:crypto");

const ALLOWED_HTML_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote", "h2", "h3", "h4", "a", "hr"
]);

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function isValidEmailFormat(email) {
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) && email.length <= 254;
}

function isAllowedCompanyEmail(email, allowedDomain = "shapoorji.com") {
  const norm = normalizeEmail(email);
  if (!isValidEmailFormat(norm)) return false;
  const domain = String(allowedDomain || "shapoorji.com").toLowerCase().replace(/^@/, "");
  return norm.endsWith(`@${domain}`) && norm.split("@").length === 2;
}

function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(email, otp, secret) {
  return crypto
    .createHmac("sha256", String(secret))
    .update(`${normalizeEmail(email)}:${String(otp).trim()}`)
    .digest("hex");
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function generateId(prefix = "id") {
  return `${prefix}_${crypto.randomBytes(10).toString("hex")}`;
}

function employeeUidFromEmail(email) {
  const digest = crypto.createHash("sha256").update(normalizeEmail(email)).digest("hex").slice(0, 24);
  return `spcl_${digest}`;
}

function slugify(input, fallback = "article") {
  const s = String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return s || fallback;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripHtmlTags(raw) {
  return String(raw || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Convert plain-text / lightweight markdown-style article content into safe allowlisted HTML.
 * Supports paragraph breaks, bullet lines ("- " / "* "), numbered lines ("1. "), and "## " headings.
 */
function plainTextToSafeHtml(rawText) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  const blocks = normalized.split(/\n{2,}/);
  const htmlParts = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;

    if (lines.every((l) => /^[-*]\s+/.test(l))) {
      const items = lines.map((l) => `<li>${formatInlineSafe(l.replace(/^[-*]\s+/, ""))}</li>`).join("");
      htmlParts.push(`<ul>${items}</ul>`);
      continue;
    }

    if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
      const items = lines.map((l) => `<li>${formatInlineSafe(l.replace(/^\d+[.)]\s+/, ""))}</li>`).join("");
      htmlParts.push(`<ol>${items}</ol>`);
      continue;
    }

    if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
      const heading = lines[0].replace(/^#{1,3}\s+/, "");
      htmlParts.push(`<h3>${formatInlineSafe(heading)}</h3>`);
      continue;
    }

    if (lines.length === 1 && /^>\s+/.test(lines[0])) {
      htmlParts.push(`<blockquote>${formatInlineSafe(lines[0].replace(/^>\s+/, ""))}</blockquote>`);
      continue;
    }

    htmlParts.push(`<p>${lines.map(formatInlineSafe).join("<br>")}</p>`);
  }

  return htmlParts.join("\n");
}

function formatInlineSafe(text) {
  let out = escapeHtml(text);
  // Allow safe **bold** and *italic* formatting without raw HTML injection
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

/**
 * Strict allowlist sanitizer for any stored HTML (defense-in-depth).
 */
function sanitizeHtmlAllowlist(rawHtml) {
  let cleaned = String(rawHtml || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  cleaned = cleaned.replace(/<\/?([a-z0-9]+)(\s[^>]*)?>/gi, (match, tagName, attrs = "") => {
    const tag = String(tagName).toLowerCase();
    const isClose = match.startsWith("</");
    if (!ALLOWED_HTML_TAGS.has(tag)) return "";
    if (isClose) return `</${tag}>`;
    if (tag === "br" || tag === "hr") return `<${tag}>`;
    if (tag === "a") {
      const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rawHref = hrefMatch ? (hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || "").trim() : "";
      if (/^(https?:|mailto:)/i.test(rawHref)) {
        const safeHref = escapeHtml(rawHref);
        const rel = rawHref.toLowerCase().startsWith("mailto:") ? "" : ' target="_blank" rel="noopener noreferrer"';
        return `<a href="${safeHref}"${rel}>`;
      }
      return "<a>";
    }
    return `<${tag}>`;
  });

  return cleaned.trim();
}

function makeExcerpt(text, maxLen = 190) {
  const plain = stripHtmlTags(text);
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).replace(/\s+\S*$/, "")}…`;
}

/**
 * Validate uploaded image binary magic bytes so disguised executables/HTML cannot pass.
 */
function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png" };
  }
  // GIF: GIF87a / GIF89a
  if (
    buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) && buffer[5] === 0x61
  ) {
    return { mimeType: "image/gif", ext: "gif" };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", ext: "webp" };
  }
  return null;
}

class SlidingWindowRateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  check(key, limit, windowMs) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const hits = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (hits.length >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
      this.buckets.set(key, hits);
      return { allowed: false, retryAfterSeconds };
    }
    hits.push(now);
    this.buckets.set(key, hits);
    // Occasional prune
    if (this.buckets.size > 2000) {
      for (const [k, list] of this.buckets.entries()) {
        if (!list.length || list[list.length - 1] <= cutoff) this.buckets.delete(k);
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

module.exports = {
  normalizeEmail,
  isValidEmailFormat,
  isAllowedCompanyEmail,
  generateOtpCode,
  hashOtp,
  constantTimeHexEqual,
  generateSessionToken,
  hashSessionToken,
  generateId,
  employeeUidFromEmail,
  slugify,
  escapeHtml,
  stripHtmlTags,
  plainTextToSafeHtml,
  sanitizeHtmlAllowlist,
  makeExcerpt,
  detectImageType,
  SlidingWindowRateLimiter
};
