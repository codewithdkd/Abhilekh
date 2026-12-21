"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ALLOWED_IMAGE_TYPES = {
  "image/jpeg": { ext: ".jpg", check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: ".png", check: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/webp": {
    ext: ".webp",
    check: (b) =>
      b.length >= 12 &&
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP"
  },
  "image/gif": {
    ext: ".gif",
    check: (b) => b.length >= 6 && (b.toString("ascii", 0, 6) === "GIF87a" || b.toString("ascii", 0, 6) === "GIF89a")
  }
};

function sanitizeFilename(name, fallbackExt) {
  const base = path
    .basename(String(name || "image"))
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
  if (!path.extname(base)) return `${base}${fallbackExt}`;
  return base;
}

function decodeAndValidateImage(attachment, maxSizeBytes) {
  if (!attachment || typeof attachment !== "object") {
    throw new Error("Invalid attachment payload.");
  }

  const rawContent = String(attachment.content_base64 || attachment.contentBytes || "").trim();
  if (!rawContent) {
    throw new Error(`Attachment "${attachment.filename || "unknown"}" is empty.`);
  }

  const base64Clean = rawContent.replace(/^data:[^;]+;base64,/i, "");
  let buffer;
  try {
    buffer = Buffer.from(base64Clean, "base64");
  } catch {
    throw new Error(`Attachment "${attachment.filename || "unknown"}" is not valid base64.`);
  }

  if (!buffer.length) {
    throw new Error(`Attachment "${attachment.filename || "unknown"}" decoded to 0 bytes.`);
  }
  if (buffer.length > maxSizeBytes) {
    const mb = (maxSizeBytes / (1024 * 1024)).toFixed(1);
    throw new Error(`Attachment "${attachment.filename || "unknown"}" exceeds the ${mb} MB size limit.`);
  }

  const claimedMime = String(attachment.mime_type || attachment.contentType || "").toLowerCase().split(";")[0].trim();
  const normalizedMime = claimedMime === "image/jpg" ? "image/jpeg" : claimedMime;
  const spec = ALLOWED_IMAGE_TYPES[normalizedMime];
  if (!spec) {
    throw new Error(
      `Unsupported file type "${claimedMime || "unknown"}" for "${attachment.filename || "unknown"}". Allowed: JPEG, PNG, WebP, GIF.`
    );
  }

  if (!spec.check(buffer)) {
    throw new Error(
      `File signature mismatch for "${attachment.filename || "unknown"}". File content does not match declared ${normalizedMime}.`
    );
  }

  const safeName = sanitizeFilename(attachment.filename || attachment.name || `photo${spec.ext}`, spec.ext);
  return {
    buffer,
    mimeType: normalizedMime,
    ext: spec.ext,
    filename: safeName,
    size: buffer.length,
    caption: String(attachment.caption || "").trim().slice(0, 240),
    altText: String(attachment.alt_text || attachment.caption || safeName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "))
      .trim()
      .slice(0, 180)
  };
}

class LocalDiskStorage {
  constructor(uploadDir, publicBaseUrl) {
    this.uploadDir = uploadDir;
    this.publicBaseUrl = publicBaseUrl.replace(/\/+$/, "");
    fs.mkdirSync(this.uploadDir, { recursive: true });
  }

  async saveImage({ blogId, file }) {
    const folder = path.join(this.uploadDir, blogId.replace(/[^A-Za-z0-9-]/g, ""));
    fs.mkdirSync(folder, { recursive: true });

    const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${file.ext}`;
    const fullPath = path.join(folder, uniqueName);
    const storageKey = `${blogId}/${uniqueName}`;

    // Verify resolved path stays inside uploadDir
    if (!path.resolve(fullPath).startsWith(path.resolve(this.uploadDir) + path.sep)) {
      throw new Error("Invalid storage path.");
    }

    fs.writeFileSync(fullPath, file.buffer);
    const publicUrl = `${this.publicBaseUrl}/${blogId}/${uniqueName}`;
    return {
      storageKey,
      imageUrl: publicUrl,
      thumbnailUrl: publicUrl
    };
  }

  async deleteImage(storageKey) {
    const fullPath = path.resolve(this.uploadDir, storageKey);
    if (!fullPath.startsWith(path.resolve(this.uploadDir) + path.sep)) return;
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  }

  resolveLocalFile(relativePath) {
    const safeRel = String(relativePath || "").replace(/^\/+/, "");
    const resolved = path.resolve(this.uploadDir, safeRel);
    if (!resolved.startsWith(path.resolve(this.uploadDir) + path.sep)) return null;
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
    return resolved;
  }
}

/**
 * Provider-independent factory. Set STORAGE_PROVIDER=r2 with R2_* env vars
 * once a Cloudflare R2 bucket is provisioned (free tier: 10 GB, zero egress).
 */
function createStorage(config) {
  if (config.storageProvider === "r2") {
    throw new Error(
      "Cloudflare R2 adapter requires AWS SigV4 signing credentials & endpoint setup. Use STORAGE_PROVIDER=local or extend createStorage() with @aws-sdk/client-s3 per docs/POWER_AUTOMATE_INTEGRATION.md."
    );
  }
  return new LocalDiskStorage(config.uploadDir, config.publicUploadBaseUrl);
}

module.exports = {
  ALLOWED_IMAGE_TYPES,
  decodeAndValidateImage,
  LocalDiskStorage,
  createStorage
};
