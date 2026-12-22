"use strict";

const crypto = require("node:crypto");

const ALLOWED_HTML_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "del", "sub", "sup",
  "span", "div", "ul", "ol", "li", "blockquote",
  "h1", "h2", "h3", "h4", "a", "hr", "img"
]);

const SAFE_COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|[a-z]{3,20})$/i;
const SAFE_FONT_SIZE_RE = /^(\d{1,2}(?:\.\d+)?(px|rem|em|%)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/i;
const SAFE_FONT_FAMILY_RE = /^[a-z0-9 ,"'_-]{1,80}$/i;
const SAFE_TEXT_ALIGN_RE = /^(left|center|right|justify)$/i;
const SAFE_INDENT_RE = /^\d{1,3}(?:\.\d+)?(px|rem|em)$/i;
const SAFE_DIM_RE = /^(auto|\d{1,4}(?:\.\d+)?(px|%|rem|em))$/i;
const SAFE_FLOAT_RE = /^(left|right|none)$/i;
const SAFE_DISPLAY_RE = /^(block|inline|inline-block)$/i;
const SAFE_MARGIN_SINGLE_RE = /^(auto|0|\d{1,3}(?:\.\d+)?(px|rem|em|%))$/i;
const SAFE_MARGIN_MULTI_RE = /^(?:(?:auto|0|\d{1,3}(?:\.\d+)?(px|rem|em|%))(?:\s+|$)){1,4}$/i;
const SAFE_VERTICAL_ALIGN_RE = /^(baseline|top|middle|bottom|text-top|text-bottom)$/i;

function sanitizeStyleAttr(rawStyle) {
  const safeParts = [];
  for (const decl of String(rawStyle || "").split(";")) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!val || /url\s*\(|expression\s*\(|javascript:|import|\\/i.test(val)) continue;

    if ((prop === "color" || prop === "background-color") && SAFE_COLOR_RE.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === "font-size" && SAFE_FONT_SIZE_RE.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === "font-family" && SAFE_FONT_FAMILY_RE.test(val)) {
      safeParts.push(`${prop}: ${val}`);
    } else if (prop === "text-align" && SAFE_TEXT_ALIGN_RE.test(val)) {
      safeParts.push(`${prop}: ${val.toLowerCase()}`);
    } else if ((prop === "padding-left" || prop === "margin-left" || prop === "margin-right" || prop === "margin-top" || prop === "margin-bottom") && SAFE_MARGIN_SINGLE_RE.test(val)) {
      safeParts.push(`${prop}: ${val.toLowerCase()}`);
    } else if (prop === "margin" && SAFE_MARGIN_MULTI_RE.test(val)) {
      safeParts.push(`margin: ${val.toLowerCase().replace(/\s+/g, " ")}`);
    } else if ((prop === "width" || prop === "height" || prop === "max-width") && SAFE_DIM_RE.test(val)) {
      safeParts.push(`${prop}: ${val.toLowerCase()}`);
    } else if (prop === "float" && SAFE_FLOAT_RE.test(val)) {
      safeParts.push(`float: ${val.toLowerCase()}`);
    } else if (prop === "display" && SAFE_DISPLAY_RE.test(val)) {
      safeParts.push(`display: ${val.toLowerCase()}`);
    } else if (prop === "vertical-align" && SAFE_VERTICAL_ALIGN_RE.test(val)) {
      safeParts.push(`vertical-align: ${val.toLowerCase()}`);
    }
  }
  return safeParts.join("; ");
}

function parseTags(rawInput) {
  let list = [];
  if (Array.isArray(rawInput)) {
    list = rawInput;
  } else if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        list = Array.isArray(parsed) ? parsed : trimmed.split(",");
      } catch {
        list = trimmed.split(",");
      }
    } else {
      list = trimmed.split(",");
    }
  }

  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || "")
      .replace(/[#<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 10) break;
  }
  return out;
}

function getAttr(attrs, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = String(attrs || "").match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
}

function decodeBasicEntities(s) {
  return String(s || "")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&");
}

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

function generateOwnerToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashOwnerToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function isValidEditPin(pin) {
  const s = String(pin || "").trim();
  return s.length >= 4 && s.length <= 64;
}

function hashEditPin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(pin || "").trim(), salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

function verifyEditPin(pin, stored) {
  if (!pin || !stored || typeof stored !== "string") return false;
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(String(pin).trim(), salt, 32);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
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
 * Strict allowlist sanitizer for rich-text editor HTML (defense-in-depth).
 * Preserves safe Word-like formatting (headings, font family, size, color, highlight, alignment, inline images).
 */
function normalizeSafeHtmlText(segment) {
  return String(segment || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ");
}

function quillClassesToStyle(attrs) {
  const rawClass = decodeBasicEntities(getAttr(attrs, "class"));
  if (!rawClass) return "";
  const extra = [];
  for (const token of rawClass.split(/\s+/)) {
    const alignMatch = token.match(/^ql-align-(left|center|right|justify)$/i);
    if (alignMatch) {
      extra.push(`text-align: ${alignMatch[1].toLowerCase()}`);
      continue;
    }
    const indentMatch = token.match(/^ql-indent-([1-8])$/i);
    if (indentMatch) {
      extra.push(`padding-left: ${Number(indentMatch[1]) * 2}em`);
    }
  }
  return extra.join("; ");
}

function sanitizeHtmlAllowlist(rawHtml) {
  let cleaned = String(rawHtml || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Convert standalone spacer paragraphs (<p>&nbsp;</p>) to <p><br></p> before normalizing spaces
  cleaned = cleaned.replace(
    /<(p|div)(\s[^>]*)?>\s*(?:&nbsp;|\u00a0)\s*<\/\1>/gi,
    (_m, tag, attrs = "") => `<${tag}${attrs}><br></${tag}>`
  );

  // Replace non-breaking spaces in text nodes only so browsers can wrap lines properly
  cleaned = cleaned
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith("<") && part.endsWith(">") ? part : normalizeSafeHtmlText(part)))
    .join("");

  cleaned = cleaned.replace(/<\/?([a-z0-9]+)(\s[^>]*)?\/?>/gi, (match, tagName, attrs = "") => {
    const tag = String(tagName).toLowerCase();
    const isClose = match.startsWith("</");
    if (!ALLOWED_HTML_TAGS.has(tag)) return "";
    if (isClose) {
      if (tag === "br" || tag === "hr" || tag === "img") return "";
      return `</${tag}>`;
    }
    if (tag === "br" || tag === "hr") return `<${tag}>`;

    // Ignore trailing slash left inside attrs capture on self-closing tags
    const cleanAttrs = String(attrs || "").replace(/\/\s*$/, "");

    if (tag === "img") {
      const rawSrc = decodeBasicEntities(getAttr(cleanAttrs, "src"));
      const okInternal = /^\/api\/images\/img_[a-f0-9]{20}$/i.test(rawSrc);
      const okHttp = /^https?:\/\/[^\s"'<>]+$/i.test(rawSrc);
      if (!okInternal && !okHttp) return "";
      const alt = escapeHtml(decodeBasicEntities(getAttr(cleanAttrs, "alt")).slice(0, 200));
      const imgAttrs = [`src="${escapeHtml(rawSrc)}"`, `alt="${alt}"`, 'loading="lazy"'];
      const rawW = decodeBasicEntities(getAttr(cleanAttrs, "width"));
      if (/^\d{1,4}$/.test(rawW)) imgAttrs.push(`width="${rawW}"`);
      const rawH = decodeBasicEntities(getAttr(cleanAttrs, "height"));
      if (/^\d{1,4}$/.test(rawH)) imgAttrs.push(`height="${rawH}"`);
      const rawStyle = decodeBasicEntities(getAttr(cleanAttrs, "style"));
      if (rawStyle) {
        const safeStyle = sanitizeStyleAttr(rawStyle);
        if (safeStyle) imgAttrs.push(`style="${escapeHtml(safeStyle)}"`);
      }
      return `<img ${imgAttrs.join(" ")}>`;
    }

    const outAttrs = [];
    if (tag === "a") {
      const rawHref = decodeBasicEntities(getAttr(cleanAttrs, "href"));
      if (/^(https?:|mailto:)/i.test(rawHref)) {
        outAttrs.push(`href="${escapeHtml(rawHref)}"`);
        if (!rawHref.toLowerCase().startsWith("mailto:")) {
          outAttrs.push('target="_blank" rel="noopener noreferrer"');
        }
      }
    }

    const mergedStyle = [quillClassesToStyle(cleanAttrs), decodeBasicEntities(getAttr(cleanAttrs, "style"))]
      .filter(Boolean)
      .join("; ");
    if (mergedStyle) {
      const safeStyle = sanitizeStyleAttr(mergedStyle);
      if (safeStyle) outAttrs.push(`style="${escapeHtml(safeStyle)}"`);
    }

    return outAttrs.length ? `<${tag} ${outAttrs.join(" ")}>` : `<${tag}>`;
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
  generateOwnerToken,
  hashOwnerToken,
  isValidEditPin,
  hashEditPin,
  verifyEditPin,
  generateId,
  employeeUidFromEmail,
  slugify,
  escapeHtml,
  stripHtmlTags,
  plainTextToSafeHtml,
  sanitizeHtmlAllowlist,
  makeExcerpt,
  parseTags,
  detectImageType,
  SlidingWindowRateLimiter
};
