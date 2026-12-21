"use strict";

const crypto = require("node:crypto");

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function normalizeEmail(raw) {
  const value = String(raw || "").trim().toLowerCase();
  return EMAIL_RE.test(value) ? value : null;
}

function isAllowedDomain(email, allowedDomain) {
  const normalized = normalizeEmail(email);
  if (!normalized || !allowedDomain) return false;
  const domain = allowedDomain.toLowerCase().replace(/^@/, "");
  return normalized.endsWith(`@${domain}`);
}

/**
 * Constant-time webhook secret verification.
 * Accepts either `X-Webhook-Secret: <secret>` or `Authorization: Bearer <secret>`.
 */
function verifyWebhookSecret(req, expectedSecret) {
  if (!expectedSecret || expectedSecret.length < 16) return false;
  const headerSecret = req.headers["x-webhook-secret"];
  const authHeader = req.headers["authorization"];
  let provided = "";
  if (typeof headerSecret === "string") {
    provided = headerSecret.trim();
  } else if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    provided = authHeader.slice(7).trim();
  }
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Simple in-memory sliding-window rate limiter keyed by route group + client IP.
 */
function createRateLimiter({ windowMs = 60000, max = 60 } = {}) {
  const buckets = new Map();
  return function allow(key) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const list = (buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (list.length >= max) {
      buckets.set(key, list);
      return false;
    }
    list.push(now);
    buckets.set(key, list);
    return true;
  };
}

/**
 * Strips quoted reply history and forwarded message blocks from an email body
 * so commands inside old threads (e.g. "> APPROVE: BLOG-1001") are ignored.
 */
function stripQuotedReply(rawText) {
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^>/.test(trimmed)) break;
    if (/^On .+ wrote:$/i.test(trimmed)) break;
    if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(trimmed)) break;
    if (/^-{2,}\s*Forwarded message\s*-{2,}$/i.test(trimmed)) break;
    if (/^From:\s+.+/i.test(trimmed) && kept.length > 0) break;
    kept.push(line);
  }
  return kept.join("\n").trim();
}

/**
 * Extracts explicit command strictly from the non-quoted leading line(s)
 * of subject or body. Expected formats:
 *   APPROVE: BLOG-1001
 *   REJECT: BLOG-1001
 */
function parseModerationCommand(commandText, expectedAction) {
  const cleaned = stripQuotedReply(commandText);
  const firstLines = cleaned
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 3);

  const re = new RegExp(`^(?:(?:re|fw|fwd):\\s*)*(${expectedAction})\\s*:\\s*(BLOG-\\d{4,})$`, "i");
  for (const line of firstLines) {
    const m = line.match(re);
    if (m) {
      return { action: m[1].toUpperCase(), blogId: m[2].toUpperCase() };
    }
  }
  return null;
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripAllHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Converts plain text (preserving paragraphs & line breaks) to safe HTML.
 * All dynamic content is strictly HTML-escaped; safe http/https URLs auto-link.
 */
function plainTextToSafeHtml(rawText) {
  const normalized = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  const paragraphs = normalized.split(/\n{2,}/);
  return paragraphs
    .map((para) => {
      const escaped = escapeHtml(para).replace(/\n/g, "<br>");
      const linked = escaped.replace(
        /(https?:\/\/[^\s<"]+)/g,
        (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`
      );
      return `<p>${linked}</p>`;
    })
    .join("\n");
}

/**
 * Allowlist HTML sanitizer preserving common Outlook email formatting
 * while blocking scripts, styles, iframes, objects, inline events, and unsafe URLs.
 */
const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "blockquote", "h2", "h3", "h4", "a", "hr"
]);

function sanitizeArticleHtml(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const hasHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (!hasHtml) return plainTextToSafeHtml(raw);

  // Drop dangerous container tags and their entire contents
  let cleaned = raw
    .replace(/<(script|style|iframe|object|embed|svg|math|noscript)[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Allowlist remaining tags and strip all attributes except safe href on <a>
  cleaned = cleaned.replace(/<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi, (full, tagName, rawAttrs) => {
    const tag = tagName.toLowerCase();
    const isClosing = full.startsWith("</");

    // Map div -> p for clean semantic paragraphs
    const outTag = tag === "div" ? "p" : tag;
    if (!ALLOWED_TAGS.has(outTag)) return "";
    if (isClosing) return outTag === "br" || outTag === "hr" ? "" : `</${outTag}>`;
    if (outTag === "br" || outTag === "hr") return `<${outTag}>`;

    if (outTag === "a") {
      const hrefMatch = rawAttrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const hrefCandidate = (hrefMatch && (hrefMatch[1] || hrefMatch[2] || hrefMatch[3])) || "";
      try {
        const parsed = new URL(hrefCandidate.trim());
        if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") {
          const safeHref = escapeHtml(parsed.href);
          return parsed.protocol === "mailto:"
            ? `<a href="${safeHref}">`
            : `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">`;
        }
      } catch {
        // Invalid URL dropped
      }
      return "<a>";
    }

    return `<${outTag}>`;
  });

  return cleaned.trim() || plainTextToSafeHtml(stripAllHtml(raw));
}

function makeSlug(title, blogId) {
  const base = String(title || "article")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 68)
    .replace(/-+$/, "");
  const suffix = String(blogId || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
  return suffix ? `${base || "article"}-${suffix}` : base || "article";
}

function makeExcerpt(plainText, maxLen = 190) {
  const clean = String(plainText || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

module.exports = {
  normalizeEmail,
  isAllowedDomain,
  verifyWebhookSecret,
  createRateLimiter,
  stripQuotedReply,
  parseModerationCommand,
  escapeHtml,
  stripAllHtml,
  plainTextToSafeHtml,
  sanitizeArticleHtml,
  makeSlug,
  makeExcerpt
};
