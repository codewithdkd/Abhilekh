"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { generateId } = require("./security");

/**
 * Storage Provider: Firestore Enterprise blob docs (`blog_image_blobs/{imageId}`).
 * Works natively on Cloud Run Starter Tier (zero ephemeral disk loss, no Cloud Storage billing required).
 */
class FirestoreBlobStorage {
  constructor(db) {
    this.db = db;
  }

  async saveImage({ blogId, buffer, mimeType, ext }) {
    const imageId = generateId("img");
    const storageKey = `${blogId}/${imageId}.${ext}`;
    await this.db.saveImageBlob({
      imageId,
      blogId,
      storageKey,
      mimeType,
      sizeBytes: buffer.length,
      dataBase64: buffer.toString("base64")
    });
    return {
      imageId,
      storageKey,
      imageUrl: `/api/images/${imageId}`
    };
  }

  async getImage(imageId) {
    const blob = await this.db.getImageBlob(imageId);
    if (!blob) return null;
    return {
      mimeType: blob.mimeType,
      buffer: Buffer.from(blob.dataBase64, "base64"),
      sizeBytes: blob.sizeBytes
    };
  }

  async deleteImage(imageId) {
    if (typeof this.db.deleteImageBlob === "function") {
      await this.db.deleteImageBlob(imageId);
    }
  }
}

/**
 * Storage Provider: Local disk (`data/uploads`) for offline local development & automated tests.
 */
class LocalDiskStorage {
  constructor(uploadDir, db) {
    this.uploadDir = uploadDir;
    this.db = db;
    fs.mkdirSync(this.uploadDir, { recursive: true });
  }

  async saveImage({ blogId, buffer, mimeType, ext }) {
    const imageId = generateId("img");
    const safeFolder = String(blogId).replace(/[^a-zA-Z0-9_-]/g, "");
    const folder = path.join(this.uploadDir, safeFolder);
    fs.mkdirSync(folder, { recursive: true });
    const fileName = `${imageId}.${ext}`;
    const fullPath = path.join(folder, fileName);
    fs.writeFileSync(fullPath, buffer);
    const storageKey = `${safeFolder}/${fileName}`;
    await this.db.saveImageBlob({
      imageId,
      blogId,
      storageKey,
      mimeType,
      sizeBytes: buffer.length,
      dataBase64: null
    });
    return {
      imageId,
      storageKey,
      imageUrl: `/api/images/${imageId}`
    };
  }

  async getImage(imageId) {
    const meta = await this.db.getImageBlob(imageId);
    if (!meta || !meta.storageKey) return null;
    const resolved = path.resolve(this.uploadDir, meta.storageKey);
    if (!resolved.startsWith(this.uploadDir)) return null;
    if (!fs.existsSync(resolved)) return null;
    const buffer = fs.readFileSync(resolved);
    return {
      mimeType: meta.mimeType,
      buffer,
      sizeBytes: buffer.length
    };
  }

  async deleteImage(imageId) {
    const meta = await this.db.getImageBlob(imageId);
    if (meta && meta.storageKey) {
      const resolved = path.resolve(this.uploadDir, meta.storageKey);
      if (resolved.startsWith(this.uploadDir) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
    if (typeof this.db.deleteImageBlob === "function") {
      await this.db.deleteImageBlob(imageId);
    }
  }
}

function createStorage(config, db) {
  if (config.storageProvider === "local") {
    return new LocalDiskStorage(config.uploadDir, db);
  }
  return new FirestoreBlobStorage(db);
}

module.exports = { createStorage, FirestoreBlobStorage, LocalDiskStorage };
