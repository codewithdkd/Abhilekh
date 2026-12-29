/**
 * Abhilekh — Blogs & Updates Frontend Module (Open / No-Password Edition)
 * Features:
 *  - Open reading, open blog publishing, open commenting, and unlimited nested sub-comments (zero OTP/login/password).
 *  - Word-like rich text editor (Quill 2 Snow with inline style attributors + built-in contenteditable fallback):
 *      Headings/Subheadings, Font Family, Font Size, Font Color, Highlight Color, Bold/Italic/Underline/Strike,
 *      Alignment, Bullet & Numbered Lists, Blockquote, Link, Inline Image Upload, Clear Formatting.
 *  - Multiple attached cover/gallery photographs with client-side canvas compression, previews, captions, replace/remove.
 *  - Strictly XSS-safe rendering via createElement/textContent/replaceChildren + allowlist DOMParser sanitizer.
 */
(function () {
  "use strict";

  const cfg = Object.assign(
    {
      apiBaseUrl: "",
      pageSize: 6,
      commentsPageSize: 10,
      maxImages: 10,
      maxImageBytes: 680 * 1024
    },
    window.ABHILEKH_BLOG_CONFIG || {}
  );
  const API_BASE = String(cfg.apiBaseUrl || "").replace(/\/+$/, "");
  const NAME_STORAGE_KEY = "abhilekh_blog_author_name";
  const BLOG_OWNERS_KEY = "abhilekh_blog_owners";
  const COMMENT_OWNERS_KEY = "abhilekh_comment_owners";

  function readTokenMap(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveOwnerToken(mapKey, id, token) {
    if (!id || !token) return;
    try {
      const map = readTokenMap(mapKey);
      map[id] = token;
      localStorage.setItem(mapKey, JSON.stringify(map));
    } catch {
      // Ignore storage errors (e.g. private mode quota)
    }
  }

  function getOwnerToken(mapKey, id) {
    if (!id) return "";
    return String(readTokenMap(mapKey)[id] || "");
  }

  function deleteOwnerToken(mapKey, id) {
    if (!id) return;
    try {
      const map = readTokenMap(mapKey);
      delete map[id];
      localStorage.setItem(mapKey, JSON.stringify(map));
    } catch {
      // Ignore storage errors
    }
  }

  const ALLOWED_TAGS = new Set([
    "P", "BR", "STRONG", "B", "EM", "I", "U", "S", "DEL", "SUB", "SUP",
    "SPAN", "DIV", "UL", "OL", "LI", "BLOCKQUOTE",
    "H1", "H2", "H3", "H4", "A", "HR", "IMG"
  ]);

  const SAFE_COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|[a-z]{3,20})$/i;
  const SAFE_FONT_SIZE_RE = /^(\d{1,2}(?:\.\d+)?(px|rem|em|%)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/i;
  const SAFE_FONT_FAMILY_RE = /^[a-z0-9 ,"'_-]{1,80}$/i;
  const SAFE_TEXT_ALIGN_RE = /^(left|center|right|justify)$/i;
  const SAFE_DIM_RE = /^(auto|\d{1,4}(?:\.\d+)?(px|%|rem|em))$/i;
  const SAFE_FLOAT_RE = /^(left|right|none)$/i;
  const SAFE_DISPLAY_RE = /^(block|inline|inline-block)$/i;
  const SAFE_MARGIN_SINGLE_RE = /^(auto|0|\d{1,3}(?:\.\d+)?(px|rem|em|%))$/i;
  const SAFE_MARGIN_MULTI_RE = /^(?:(?:auto|0|\d{1,3}(?:\.\d+)?(px|rem|em|%))(?:\s+|$)){1,4}$/i;
  const SAFE_VERTICAL_ALIGN_RE = /^(baseline|top|middle|bottom|text-top|text-bottom)$/i;

  const DEFAULT_CATEGORIES = [
    { slug: "company-news", name: "Company News" },
    { slug: "project-achievements", name: "Project Achievements" },
    { slug: "construction-milestones", name: "Construction Milestones" },
    { slug: "employee-stories", name: "Employee Stories" },
    { slug: "technology-innovation", name: "Technology & Innovation" },
    { slug: "design-engineering", name: "Design & Engineering" },
    { slug: "safety-quality", name: "Safety & Quality" },
    { slug: "sustainability", name: "Sustainability" }
  ];

  let cachedCategories = null;

  function getSavedName() {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }

  function saveDisplayName(name) {
    const clean = String(name || "").trim().slice(0, 100);
    if (!clean) return;
    try {
      localStorage.setItem(NAME_STORAGE_KEY, clean);
    } catch {
      // Ignore storage errors
    }
  }

  function resolveAssetUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith("/")) return `${API_BASE}${trimmed}`;
    return trimmed;
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });
    } catch {
      return String(iso);
    }
  }

  function formatDateTime(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return String(iso);
    }
  }

  function initials(name) {
    return String(name || "A")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || "")
      .join("")
      .toUpperCase();
  }

  function articleHref(slug, isRootPage) {
    const encoded = encodeURIComponent(slug);
    if (location.protocol === "file:") {
      return `${isRootPage ? "learning/" : ""}article.html?slug=${encoded}`;
    }
    if (API_BASE && !location.origin.startsWith(API_BASE)) {
      return `${API_BASE}/learning/blogs/${encoded}`;
    }
    return `/learning/blogs/${encoded}`;
  }

  function listingTagHref(tag) {
    const qs = `?tag=${encodeURIComponent(tag)}`;
    if (location.protocol === "file:") {
      const inLearning = /\/learning\//.test(location.pathname);
      return `${inLearning ? "blogs.html" : "learning/blogs.html"}${qs}`;
    }
    if (API_BASE && !location.origin.startsWith(API_BASE)) {
      return `${API_BASE}/learning/blogs${qs}`;
    }
    return `/learning/blogs${qs}`;
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(attrs)) {
      if (val == null || val === false) continue;
      if (key === "className") node.className = val;
      else if (key === "text") node.textContent = val;
      else if (key.startsWith("on") && typeof val === "function") node.addEventListener(key.slice(2).toLowerCase(), val);
      else node.setAttribute(key, val === true ? "" : String(val));
    }
    for (const child of children) {
      if (child != null) node.append(child);
    }
    return node;
  }

  function sanitizeStyleValue(rawStyle) {
    const out = [];
    for (const decl of String(rawStyle || "").split(";")) {
      const idx = decl.indexOf(":");
      if (idx === -1) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (!val || /url\s*\(|expression\s*\(|javascript:|import|\\/i.test(val)) continue;
      if ((prop === "color" || prop === "background-color") && SAFE_COLOR_RE.test(val)) {
        out.push(`${prop}: ${val}`);
      } else if (prop === "font-size" && SAFE_FONT_SIZE_RE.test(val)) {
        out.push(`${prop}: ${val}`);
      } else if (prop === "font-family" && SAFE_FONT_FAMILY_RE.test(val)) {
        out.push(`${prop}: ${val}`);
      } else if (prop === "text-align" && SAFE_TEXT_ALIGN_RE.test(val)) {
        out.push(`${prop}: ${val.toLowerCase()}`);
      } else if ((prop === "padding-left" || prop === "margin-left" || prop === "margin-right" || prop === "margin-top" || prop === "margin-bottom") && SAFE_MARGIN_SINGLE_RE.test(val)) {
        out.push(`${prop}: ${val.toLowerCase()}`);
      } else if (prop === "margin" && SAFE_MARGIN_MULTI_RE.test(val)) {
        out.push(`margin: ${val.toLowerCase().replace(/\s+/g, " ")}`);
      } else if ((prop === "width" || prop === "height" || prop === "max-width") && SAFE_DIM_RE.test(val)) {
        out.push(`${prop}: ${val.toLowerCase()}`);
      } else if (prop === "float" && SAFE_FLOAT_RE.test(val)) {
        out.push(`float: ${val.toLowerCase()}`);
      } else if (prop === "display" && SAFE_DISPLAY_RE.test(val)) {
        out.push(`display: ${val.toLowerCase()}`);
      } else if (prop === "vertical-align" && SAFE_VERTICAL_ALIGN_RE.test(val)) {
        out.push(`vertical-align: ${val.toLowerCase()}`);
      }
    }
    return out.join("; ");
  }

  function normalizeEditorHtml(rawHtml) {
    let out = String(rawHtml || "").replace(
      /<(p|div)(\s[^>]*)?>\s*(?:&nbsp;|\u00a0)\s*<\/\1>/gi,
      (_m, tag, attrs = "") => `<${tag}${attrs}><br></${tag}>`
    );
    out = out
      .split(/(<[^>]+>)/g)
      .map((part) => (part.startsWith("<") && part.endsWith(">") ? part : part.replace(/&nbsp;/gi, " ").replace(/\u00a0/g, " ")))
      .join("");
    return API_BASE ? out.split(`${API_BASE}/api/images/`).join("/api/images/") : out;
  }

  function quillClassesToStyleClient(rawClass) {
    if (!rawClass) return "";
    const extra = [];
    for (const token of String(rawClass).split(/\s+/)) {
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

  function buildSafeFragment(rawHtml) {
    const frag = document.createDocumentFragment();
    const doc = new DOMParser().parseFromString(String(rawHtml || ""), "text/html");

    function cloneNodeSafe(src) {
      if (src.nodeType === Node.TEXT_NODE) {
        return document.createTextNode((src.textContent || "").replace(/\u00a0/g, " "));
      }
      if (src.nodeType !== Node.ELEMENT_NODE) return null;
      if (!ALLOWED_TAGS.has(src.tagName)) {
        const sub = document.createDocumentFragment();
        for (const child of src.childNodes) {
          const safeChild = cloneNodeSafe(child);
          if (safeChild) sub.append(safeChild);
        }
        return sub;
      }

      if (src.tagName === "IMG") {
        const rawSrc = (src.getAttribute("src") || "").trim();
        const okInternal = /^\/api\/images\/img_[a-f0-9]{20}$/i.test(rawSrc);
        const okHttp = /^https?:\/\/[^\s"'<>]+$/i.test(rawSrc);
        if (!okInternal && !okHttp) return null;
        const img = document.createElement("img");
        img.setAttribute("src", resolveAssetUrl(rawSrc));
        img.setAttribute("alt", (src.getAttribute("alt") || "").slice(0, 200));
        img.setAttribute("loading", "lazy");
        const rawW = (src.getAttribute("width") || "").trim();
        if (/^\d{1,4}$/.test(rawW)) img.setAttribute("width", rawW);
        const rawH = (src.getAttribute("height") || "").trim();
        if (/^\d{1,4}$/.test(rawH)) img.setAttribute("height", rawH);
        const rawImgStyle = src.getAttribute("style");
        if (rawImgStyle) {
          const safeImgStyle = sanitizeStyleValue(rawImgStyle);
          if (safeImgStyle) img.setAttribute("style", safeImgStyle);
        }
        return img;
      }

      const out = document.createElement(src.tagName.toLowerCase());
      if (src.tagName === "A") {
        const href = src.getAttribute("href") || "";
        try {
          const parsed = new URL(href, location.origin);
          if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") {
            out.setAttribute("href", parsed.href);
            if (parsed.protocol !== "mailto:") {
              out.setAttribute("target", "_blank");
              out.setAttribute("rel", "noopener noreferrer");
            }
          }
        } catch {
          // Ignore invalid href
        }
      }

      const mergedStyle = [quillClassesToStyleClient(src.getAttribute("class")), src.getAttribute("style")]
        .filter(Boolean)
        .join("; ");
      if (mergedStyle) {
        const safeStyle = sanitizeStyleValue(mergedStyle);
        if (safeStyle) out.setAttribute("style", safeStyle);
      }

      for (const child of src.childNodes) {
        const safeChild = cloneNodeSafe(child);
        if (safeChild) out.append(safeChild);
      }
      return out;
    }

    for (const child of doc.body.childNodes) {
      const safe = cloneNodeSafe(child);
      if (safe) frag.append(safe);
    }
    return frag;
  }

  async function apiRequest(endpoint, opts = {}) {
    const method = (opts.method || "GET").toUpperCase();
    const headers = Object.assign({}, opts.headers || {});
    if (method !== "GET" && method !== "HEAD") {
      headers["X-Abhilekh-CSRF"] = "1";
    }
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const controller = new AbortController();
    const timeoutMs = opts.timeoutMs || 15000;
    let timerId = null;
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(timeoutMs)
        : (() => {
            timerId = window.setTimeout(() => controller.abort(), timeoutMs);
            return controller.signal;
          })();

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method,
        headers,
        body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
        credentials: "include",
        signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        err.retryAfterSeconds = data.retryAfterSeconds;
        throw err;
      }
      return data;
    } finally {
      if (timerId !== null) window.clearTimeout(timerId);
    }
  }

  const apiGet = (endpoint) => apiRequest(endpoint, { method: "GET", timeoutMs: 9000 });

  function makeClientRequestId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  // =========================================================================
  // Client-Side Image Compression & Standalone Upload (for inline editor imgs)
  // =========================================================================
  async function compressImageIfNeeded(file) {
    const validTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
    if (!validTypes.has(file.type)) {
      throw new Error(`"${file.name}" is not a supported image (use JPEG, PNG, WebP, or GIF).`);
    }
    if (file.size <= cfg.maxImageBytes) {
      return file;
    }
    if (file.type === "image/gif") {
      throw new Error(`GIF "${file.name}" exceeds ${Math.round(cfg.maxImageBytes / 1024)} KB.`);
    }

    const bitmap = await createImageBitmap(file);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    for (const quality of [0.82, 0.68, 0.54]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= cfg.maxImageBytes) {
        const baseName = file.name.replace(/\.[^.]+$/, "");
        return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
      }
    }
    throw new Error(`"${file.name}" is still too large after compression. Please pick a smaller photo.`);
  }

  async function uploadInlineImage(file) {
    const processed = await compressImageIfNeeded(file);
    const fd = new FormData();
    fd.append("image", processed, processed.name);
    const res = await apiRequest("/api/images", {
      method: "POST",
      body: fd,
      timeoutMs: 30000
    });
    return res.imageUrl;
  }

  async function dataOrBlobToFile(src, idx) {
    const resp = await fetch(src);
    if (!resp.ok) throw new Error(`Could not read embedded image ${idx + 1}.`);
    const blob = await resp.blob();
    const mime = /^image\/(jpeg|png|webp|gif)$/i.test(blob.type) ? blob.type : "image/png";
    const ext = mime.split("/")[1].replace("jpeg", "jpg");
    return new File([blob], `inline-image-${idx + 1}.${ext}`, { type: mime });
  }

  /**
   * Safety-net sweep before publishing/saving: upload any remaining pasted/dragged
   * data:image/* or blob: URLs inside editor HTML so inline images are never dropped.
   */
  async function uploadEmbeddedImagesInHtml(rawHtml, onProgress) {
    if (!/src\s*=\s*["']?(?:data:image\/|blob:)/i.test(String(rawHtml || ""))) {
      return rawHtml;
    }
    const doc = new DOMParser().parseFromString(String(rawHtml || ""), "text/html");
    const targets = [...doc.querySelectorAll("img")].filter((img) => {
      const s = (img.getAttribute("src") || "").trim();
      return /^data:image\//i.test(s) || /^blob:/i.test(s);
    });
    for (let i = 0; i < targets.length; i += 1) {
      const img = targets[i];
      const src = (img.getAttribute("src") || "").trim();
      if (typeof onProgress === "function") {
        onProgress(`Uploading inline image ${i + 1} of ${targets.length}…`);
      }
      const file = await dataOrBlobToFile(src, i);
      const imageUrl = await uploadInlineImage(file);
      img.setAttribute("src", imageUrl);
    }
    return doc.body.innerHTML;
  }

  function countWords(text) {
    const clean = String(text || "").trim();
    if (!clean) return 0;
    return clean.split(/\s+/).length;
  }

  // =========================================================================
  // MS Word-style Inline Image Resize & Placement Controller
  // =========================================================================
  function attachWordImageController(editorRoot, { onChange } = {}) {
    let activeImg = null;
    let overlay = null;
    let toolbar = null;
    let sizeBadge = null;
    let dragState = null;

    function clearPlacementStyles(img) {
      img.style.float = "";
      img.style.display = "";
      img.style.margin = "";
      img.style.marginLeft = "";
      img.style.marginRight = "";
      img.style.marginTop = "";
      img.style.marginBottom = "";
      img.style.verticalAlign = "";
    }

    function applyPlacement(mode) {
      if (!activeImg) return;
      clearPlacementStyles(activeImg);
      if (mode === "left") {
        activeImg.style.float = "left";
        activeImg.style.display = "block";
        activeImg.style.margin = "0.25rem 1.1rem 0.65rem 0";
      } else if (mode === "center") {
        activeImg.style.float = "none";
        activeImg.style.display = "block";
        activeImg.style.margin = "0.9rem auto";
      } else if (mode === "right") {
        activeImg.style.float = "right";
        activeImg.style.display = "block";
        activeImg.style.margin = "0.25rem 0 0.65rem 1.1rem";
      } else if (mode === "inline") {
        activeImg.style.float = "none";
        activeImg.style.display = "inline-block";
        activeImg.style.verticalAlign = "middle";
        activeImg.style.margin = "0.2rem 0.45rem";
      }
      if (typeof onChange === "function") onChange();
      positionOverlay();
    }

    function applySizePreset(preset) {
      if (!activeImg) return;
      if (preset === "auto") {
        activeImg.style.width = "";
        activeImg.style.height = "auto";
        activeImg.removeAttribute("width");
        activeImg.removeAttribute("height");
      } else {
        activeImg.style.width = preset;
        activeImg.style.height = "auto";
        activeImg.removeAttribute("width");
        activeImg.removeAttribute("height");
      }
      if (typeof onChange === "function") onChange();
      positionOverlay();
    }

    function removeActiveImage() {
      if (!activeImg) return;
      const target = activeImg;
      hide();
      target.remove();
      if (typeof onChange === "function") onChange();
    }

    function ensureUi() {
      if (overlay && toolbar) return;
      overlay = el("div", { className: "word-img-resizer d-none", "aria-hidden": "true" });
      sizeBadge = el("div", { className: "word-img-size-badge", text: "" });
      overlay.append(sizeBadge);

      ["nw", "ne", "sw", "se"].forEach((corner) => {
        const handle = el("div", { className: "word-img-handle", "data-corner": corner });
        handle.addEventListener("pointerdown", (e) => {
          if (!activeImg) return;
          e.preventDefault();
          e.stopPropagation();
          const rect = activeImg.getBoundingClientRect();
          dragState = {
            corner,
            startX: e.clientX,
            startY: e.clientY,
            startW: rect.width,
            startH: rect.height,
            ratio: rect.height > 0 ? rect.width / rect.height : 1
          };
          handle.setPointerCapture?.(e.pointerId);
          window.addEventListener("pointermove", onDragMove);
          window.addEventListener("pointerup", onDragEnd);
        });
        overlay.append(handle);
      });

      const mkTool = (label, title, onClick, danger = false) =>
        el("button", {
          type: "button",
          title,
          "data-danger": danger ? "true" : null,
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            onClick();
          }
        }, [label]);

      toolbar = el("div", { className: "word-img-toolbar d-none", role: "toolbar", "aria-label": "Image size and placement" }, [
        mkTool("25%", "Resize to 25% width", () => applySizePreset("25%")),
        mkTool("50%", "Resize to 50% width", () => applySizePreset("50%")),
        mkTool("75%", "Resize to 75% width", () => applySizePreset("75%")),
        mkTool("100%", "Resize to full width", () => applySizePreset("100%")),
        mkTool("Auto", "Reset to natural size", () => applySizePreset("auto")),
        el("span", { className: "word-img-sep", "aria-hidden": "true" }),
        mkTool("Left", "Float left with text wrap", () => applyPlacement("left")),
        mkTool("Center", "Center block", () => applyPlacement("center")),
        mkTool("Right", "Float right with text wrap", () => applyPlacement("right")),
        mkTool("Inline", "Place inline with text", () => applyPlacement("inline")),
        el("span", { className: "word-img-sep", "aria-hidden": "true" }),
        mkTool("Remove", "Remove image from article", removeActiveImage, true)
      ]);

      // Append inside closest dialog when present so it renders in top layer above ::backdrop
      const host = editorRoot.closest("dialog") || document.body;
      host.append(overlay, toolbar);
    }

    function onDragMove(e) {
      if (!dragState || !activeImg) return;
      const dx = e.clientX - dragState.startX;
      const sign = dragState.corner === "nw" || dragState.corner === "sw" ? -1 : 1;
      const maxParentW = Math.max(200, editorRoot.clientWidth - 24);
      const nextW = Math.round(Math.min(maxParentW, Math.max(60, dragState.startW + dx * sign)));
      const nextH = Math.round(nextW / (dragState.ratio || 1));
      activeImg.style.width = `${nextW}px`;
      activeImg.style.height = "auto";
      activeImg.setAttribute("width", String(nextW));
      activeImg.removeAttribute("height");
      if (sizeBadge) sizeBadge.textContent = `${nextW} × ${nextH} px`;
      positionOverlay();
    }

    function onDragEnd() {
      if (!dragState) return;
      dragState = null;
      window.removeEventListener("pointermove", onDragMove);
      window.removeEventListener("pointerup", onDragEnd);
      if (typeof onChange === "function") onChange();
    }

    function positionOverlay() {
      if (!activeImg || !activeImg.isConnected || !overlay || !toolbar) {
        hide();
        return;
      }
      const rect = activeImg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        hide();
        return;
      }
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.classList.remove("d-none");
      if (sizeBadge) sizeBadge.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;

      toolbar.classList.remove("d-none");
      const tbRect = toolbar.getBoundingClientRect();
      const top = rect.top > tbRect.height + 16 ? rect.top - tbRect.height - 8 : Math.min(window.innerHeight - tbRect.height - 8, rect.bottom + 28);
      const left = Math.max(8, Math.min(window.innerWidth - tbRect.width - 8, rect.left));
      toolbar.style.top = `${top}px`;
      toolbar.style.left = `${left}px`;
    }

    function hide() {
      activeImg = null;
      overlay?.classList.add("d-none");
      toolbar?.classList.add("d-none");
    }

    function select(img) {
      ensureUi();
      activeImg = img;
      positionOverlay();
    }

    const onClick = (e) => {
      if (e.target && e.target.tagName === "IMG" && editorRoot.contains(e.target)) {
        select(e.target);
        return;
      }
      if (toolbar?.contains(e.target) || overlay?.contains(e.target)) return;
      hide();
    };

    const onReposition = () => {
      if (activeImg) positionOverlay();
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape" && activeImg) {
        hide();
      }
    };

    editorRoot.addEventListener("click", onClick);
    document.addEventListener("scroll", onReposition, true);
    window.addEventListener("resize", onReposition);
    document.addEventListener("keydown", onKeyDown);

    return {
      select,
      hide,
      reposition: onReposition,
      destroy() {
        hide();
        editorRoot.removeEventListener("click", onClick);
        document.removeEventListener("scroll", onReposition, true);
        window.removeEventListener("resize", onReposition);
        document.removeEventListener("keydown", onKeyDown);
        overlay?.remove();
        toolbar?.remove();
      }
    };
  }

  // =========================================================================
  // Word-Like Rich Text Editor (Quill 2 Snow + Native ContentEditable Fallback)
  // =========================================================================
  function createRichEditor(container, { onStatus, onError }) {
    const inlineFileInput = el("input", {
      type: "file",
      className: "d-none",
      accept: "image/jpeg,image/png,image/webp,image/gif"
    });
    container.append(inlineFileInput);

    const statusText = el("span", { text: "Word-style editor ready · 0 words" });
    const statusHint = el("span", { text: "Click any inserted image to resize, wrap Left/Right, Center, or Remove" });
    const statusBar = el("div", { className: "word-editor-status" }, [statusText, statusHint]);

    let api = null;
    let imgCtrl = null;

    if (typeof window.Quill === "function") {
      // Register inline style attributors & Image blot preserving width/height/style/alt for MS Word-style resizing & placement
      try {
        const FontStyle = window.Quill.import("attributors/style/font");
        FontStyle.whitelist = ["Inter, sans-serif", "Arial, sans-serif", "Georgia, serif", '"Times New Roman", serif', '"Courier New", monospace'];
        window.Quill.register(FontStyle, true);

        const SizeStyle = window.Quill.import("attributors/style/size");
        SizeStyle.whitelist = ["12px", "14px", "16px", "18px", "22px", "26px", "32px"];
        window.Quill.register(SizeStyle, true);

        const AlignStyle = window.Quill.import("attributors/style/align");
        window.Quill.register(AlignStyle, true);

        const BaseImage = window.Quill.import("formats/image");
        if (BaseImage && !BaseImage._akExtended) {
          const IMAGE_FORMAT_ATTRS = ["alt", "height", "width", "style"];
          class StyledImage extends BaseImage {
            static formats(domNode) {
              return IMAGE_FORMAT_ATTRS.reduce((formats, attr) => {
                if (domNode.hasAttribute(attr)) formats[attr] = domNode.getAttribute(attr);
                return formats;
              }, {});
            }
            format(name, value) {
              if (IMAGE_FORMAT_ATTRS.includes(name)) {
                if (value) this.domNode.setAttribute(name, value);
                else this.domNode.removeAttribute(name);
              } else {
                super.format(name, value);
              }
            }
          }
          StyledImage._akExtended = true;
          window.Quill.register(StyledImage, true);
        }
      } catch {
        // Proceed with Quill defaults if import path differs
      }

      const editorHost = el("div");
      container.append(editorHost, statusBar);

      const quill = new window.Quill(editorHost, {
        theme: "snow",
        placeholder: "Write your blog post here… Use the toolbar for Headings, Subheadings, Fonts, Sizes, Colors, Lists, and resizable Inline Images.",
        modules: {
          toolbar: {
            container: [
              [{ header: [1, 2, 3, 4, false] }],
              [{ font: ["Inter, sans-serif", "Arial, sans-serif", "Georgia, serif", '"Times New Roman", serif', '"Courier New", monospace'] }],
              [{ size: [false, "12px", "14px", "16px", "18px", "22px", "26px", "32px"] }],
              ["bold", "italic", "underline", "strike"],
              [{ color: [] }, { background: [] }],
              [{ align: [] }],
              [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
              ["blockquote", "link", "image"],
              ["clean"]
            ],
            handlers: {
              image() {
                inlineFileInput.value = "";
                inlineFileInput.click();
              }
            }
          }
        }
      });

      const updateCount = () => {
        const w = countWords(quill.getText());
        statusText.textContent = `Word-style editor · ${w} word${w === 1 ? "" : "s"}`;
      };
      quill.on("text-change", updateCount);
      imgCtrl = attachWordImageController(quill.root, { onChange: updateCount });

      const insertUploadedFile = async (file) => {
        onError("");
        onStatus("Uploading inline image…");
        try {
          const imageUrl = await uploadInlineImage(file);
          const range = quill.getSelection(true) || { index: quill.getLength() };
          quill.insertEmbed(range.index, "image", resolveAssetUrl(imageUrl), "user");
          quill.setSelection(range.index + 1, 0);
          onStatus("Inline image inserted — click it to resize or place Left / Center / Right.");
        } catch (err) {
          onError(err.message || "Could not upload inline image.");
        }
      };

      inlineFileInput.addEventListener("change", async () => {
        const file = inlineFileInput.files?.[0];
        if (!file) return;
        await insertUploadedFile(file);
      });

      // Auto-upload pasted screenshots / copied image files instead of inserting base64 data URLs
      quill.root.addEventListener("paste", async (e) => {
        const items = [...(e.clipboardData?.items || [])];
        const imgFiles = items
          .filter((it) => it.kind === "file" && /^image\/(jpeg|png|webp|gif)$/i.test(it.type))
          .map((it) => it.getAsFile())
          .filter(Boolean);
        if (!imgFiles.length) return;
        e.preventDefault();
        e.stopPropagation();
        for (const f of imgFiles) await insertUploadedFile(f);
      }, true);

      quill.root.addEventListener("drop", async (e) => {
        const imgFiles = [...(e.dataTransfer?.files || [])].filter((f) => /^image\/(jpeg|png|webp|gif)$/i.test(f.type));
        if (!imgFiles.length) return;
        e.preventDefault();
        e.stopPropagation();
        for (const f of imgFiles) await insertUploadedFile(f);
      }, true);

      // Normalize resolved API_BASE & Quill 2 NBSP entities so stored HTML wraps cleanly and stays portable
      api = {
        getHtml() {
          const html = quill.getSemanticHTML ? quill.getSemanticHTML() : quill.root.innerHTML;
          return normalizeEditorHtml(html);
        },
        setHtml(rawHtml) {
          imgCtrl?.hide();
          quill.setText("");
          const frag = buildSafeFragment(rawHtml || "");
          const wrap = document.createElement("div");
          wrap.append(frag);
          if (quill.clipboard && typeof quill.clipboard.dangerouslyPasteHTML === "function") {
            quill.clipboard.dangerouslyPasteHTML(wrap.innerHTML);
          } else {
            quill.root.replaceChildren(...wrap.childNodes);
          }
          updateCount();
        },
        getText() {
          return quill.getText().trim();
        },
        clear() {
          imgCtrl?.hide();
          quill.setText("");
          updateCount();
        },
        focus() {
          quill.focus();
        },
        hideImageTools() {
          imgCtrl?.hide();
        }
      };
    } else {
      // Built-in Word-like contenteditable fallback when Quill CDN is unavailable/blocked
      const surface = el("div", {
        className: "word-fallback-surface",
        contenteditable: "true",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Article content editor",
        "data-placeholder": "Write your blog post here… Use the toolbar above for Headings, Subheadings, Font, Size, Color, Lists, and resizable Images."
      });

      const exec = (cmd, val = null) => {
        surface.focus();
        try {
          document.execCommand(cmd, false, val);
        } catch {
          // Ignore unsupported command
        }
        updateCount();
      };

      const headingSelect = el("select", { "aria-label": "Text style" }, [
        el("option", { value: "P", text: "Normal" }),
        el("option", { value: "H1", text: "Heading 1" }),
        el("option", { value: "H2", text: "Heading 2" }),
        el("option", { value: "H3", text: "Subheading" }),
        el("option", { value: "H4", text: "Heading 4" })
      ]);
      headingSelect.addEventListener("change", () => exec("formatBlock", headingSelect.value));

      const fontSelect = el("select", { "aria-label": "Font family" }, [
        el("option", { value: "Inter, sans-serif", text: "Inter" }),
        el("option", { value: "Arial, sans-serif", text: "Arial" }),
        el("option", { value: "Georgia, serif", text: "Georgia" }),
        el("option", { value: '"Times New Roman", serif', text: "Times New Roman" }),
        el("option", { value: '"Courier New", monospace', text: "Courier New" })
      ]);
      fontSelect.addEventListener("change", () => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed) {
          const span = document.createElement("span");
          span.style.fontFamily = fontSelect.value;
          span.append(sel.getRangeAt(0).extractContents());
          sel.getRangeAt(0).insertNode(span);
        }
      });

      const sizeSelect = el("select", { "aria-label": "Font size" }, [
        el("option", { value: "", text: "Size" }),
        el("option", { value: "12px", text: "12px" }),
        el("option", { value: "14px", text: "14px" }),
        el("option", { value: "16px", text: "16px" }),
        el("option", { value: "18px", text: "18px" }),
        el("option", { value: "22px", text: "22px" }),
        el("option", { value: "26px", text: "26px" }),
        el("option", { value: "32px", text: "32px" })
      ]);
      sizeSelect.addEventListener("change", () => {
        if (!sizeSelect.value) return;
        const sel = window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed) {
          const span = document.createElement("span");
          span.style.fontSize = sizeSelect.value;
          span.append(sel.getRangeAt(0).extractContents());
          sel.getRangeAt(0).insertNode(span);
        }
        sizeSelect.value = "";
      });

      const textColorInput = el("input", { type: "color", value: "#0f172a", "aria-label": "Font color" });
      textColorInput.addEventListener("input", () => exec("foreColor", textColorInput.value));

      const bgColorInput = el("input", { type: "color", value: "#fef08a", "aria-label": "Highlight color" });
      bgColorInput.addEventListener("input", () => exec("hiliteColor", bgColorInput.value));

      const mkBtn = (label, title, onClick) =>
        el("button", { type: "button", title, "aria-label": title, onClick }, [label]);

      const toolbar = el("div", { className: "word-fallback-toolbar", role: "toolbar", "aria-label": "Formatting toolbar" }, [
        headingSelect,
        fontSelect,
        sizeSelect,
        mkBtn(el("strong", { text: "B" }), "Bold", () => exec("bold")),
        mkBtn(el("em", { text: "I" }), "Italic", () => exec("italic")),
        mkBtn(el("u", { text: "U" }), "Underline", () => exec("underline")),
        mkBtn(el("s", { text: "S" }), "Strikethrough", () => exec("strikeThrough")),
        el("label", { className: "word-fallback-color", title: "Font color" }, ["A", textColorInput]),
        el("label", { className: "word-fallback-color", title: "Highlight color" }, ["Bg", bgColorInput]),
        mkBtn("≡L", "Align left", () => exec("justifyLeft")),
        mkBtn("≡C", "Align center", () => exec("justifyCenter")),
        mkBtn("≡R", "Align right", () => exec("justifyRight")),
        mkBtn("• List", "Bullet list", () => exec("insertUnorderedList")),
        mkBtn("1. List", "Numbered list", () => exec("insertOrderedList")),
        mkBtn("❝", "Blockquote", () => exec("formatBlock", "BLOCKQUOTE")),
        mkBtn("Link", "Insert link", () => {
          const url = window.prompt("Enter link URL (https://...):");
          if (url && /^https?:\/\//i.test(url.trim())) exec("createLink", url.trim());
        }),
        mkBtn("Image", "Insert inline image", () => {
          inlineFileInput.value = "";
          inlineFileInput.click();
        }),
        mkBtn("Clear", "Clear formatting", () => exec("removeFormat"))
      ]);

      const updateCount = () => {
        const w = countWords(surface.textContent || "");
        statusText.textContent = `Word-style editor · ${w} word${w === 1 ? "" : "s"}`;
      };
      surface.addEventListener("input", updateCount);
      imgCtrl = attachWordImageController(surface, { onChange: updateCount });

      inlineFileInput.addEventListener("change", async () => {
        const file = inlineFileInput.files?.[0];
        if (!file) return;
        onError("");
        onStatus("Uploading inline image…");
        try {
          const imageUrl = await uploadInlineImage(file);
          surface.focus();
          const img = document.createElement("img");
          img.src = resolveAssetUrl(imageUrl);
          img.alt = file.name.replace(/\.[^.]+$/, "");
          const sel = window.getSelection();
          if (sel && sel.rangeCount && surface.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0);
            range.insertNode(img);
            range.collapse(false);
          } else {
            surface.append(img);
          }
          updateCount();
          onStatus("Inline image inserted — click it to resize or place Left / Center / Right.");
        } catch (err) {
          onError(err.message || "Could not upload inline image.");
        }
      });

      container.append(toolbar, surface, statusBar);

      api = {
        getHtml() {
          return normalizeEditorHtml(surface.innerHTML || "");
        },
        setHtml(rawHtml) {
          imgCtrl?.hide();
          surface.replaceChildren(buildSafeFragment(rawHtml || ""));
          updateCount();
        },
        getText() {
          return (surface.textContent || "").trim();
        },
        clear() {
          imgCtrl?.hide();
          surface.replaceChildren();
          updateCount();
        },
        focus() {
          surface.focus();
        },
        hideImageTools() {
          imgCtrl?.hide();
        }
      };
    }

    return api;
  }

  // =========================================================================
  // Open Blog Writing & Publishing Modal (No Password / OTP)
  // =========================================================================
  let submitDialogState = null;

  async function loadCategoryOptions() {
    if (cachedCategories) return cachedCategories;
    try {
      const data = await apiGet("/api/blogs/categories");
      cachedCategories = Array.isArray(data.categories) && data.categories.length ? data.categories : DEFAULT_CATEGORIES;
    } catch {
      cachedCategories = DEFAULT_CATEGORIES;
    }
    return cachedCategories;
  }

  function populateCategorySelect(selectEl, cats) {
    selectEl.replaceChildren(
      ...cats.map((c) => el("option", { value: c.slug, text: c.name })),
      el("option", { value: "__custom__", text: "+ Custom Category…" })
    );
  }

  function ensureSubmitDialog() {
    if (submitDialogState) return submitDialogState;

    const dialog = el("dialog", {
      id: "blogSubmitDialog",
      className: "blog-modal blog-modal--fullpage",
      "aria-labelledby": "blogSubmitDialogTitle"
    });

    let isFullPage = true;
    const modalTitleEl = el("h1", { id: "blogSubmitDialogTitle", className: "h5 mb-0", text: "Write a Blog Article" });
    const fullPageLabel = el("span", { text: " Compact View" });
    const fullPageIcon = el("i", { className: "fas fa-compress-alt", "aria-hidden": "true" });
    const fullPageBtn = el("button", {
      type: "button",
      className: "btn btn-sm btn-soft",
      "aria-pressed": "true",
      onClick: () => {
        isFullPage = !isFullPage;
        dialog.classList.toggle("blog-modal--fullpage", isFullPage);
        dialog.classList.toggle("blog-modal--wide", !isFullPage);
        fullPageBtn.setAttribute("aria-pressed", String(isFullPage));
        fullPageIcon.className = isFullPage ? "fas fa-compress-alt" : "fas fa-expand-alt";
        fullPageLabel.textContent = isFullPage ? " Compact View" : " Full Page";
        editor.hideImageTools?.();
      }
    }, [fullPageIcon, fullPageLabel]);

    const closeBtn = el("button", {
      type: "button",
      className: "btn btn-sm btn-outline-secondary",
      text: "Close",
      onClick: () => dialog.close()
    });

    const head = el("div", { className: "blog-modal-head" }, [
      el("div", { className: "d-flex align-items-center gap-2" }, [
        el("i", { className: "fas fa-file-alt text-primary", "aria-hidden": "true" }),
        modalTitleEl
      ]),
      el("div", { className: "d-flex align-items-center gap-2" }, [fullPageBtn, closeBtn])
    ]);

    const body = el("div", { className: "blog-modal-body" });
    const formWrap = el("div", { className: "blog-editor-form-wrap" });
    const feedback = el("div", { className: "mb-3 d-none", role: "alert" });
    const successPane = el("div", { className: "d-none text-center py-4" });

    // Edit context: null when creating, { slug, blogId, ownerToken, editPin } when editing
    let editContext = null;
    let existingGallery = [];
    let removedImageIds = [];
    let selectedTags = [];

    const nameInput = el("input", {
      type: "text",
      id: "blogAuthorName",
      className: "form-control",
      required: true,
      minlength: "2",
      maxlength: "100",
      placeholder: "Your full name"
    });
    const pinInput = el("input", {
      type: "password",
      id: "blogEditPin",
      className: "form-control",
      minlength: "4",
      maxlength: "64",
      autocomplete: "new-password",
      placeholder: "Set 4+ char PIN (for cross-device Edit/Delete)"
    });
    const togglePinBtn = el("button", {
      type: "button",
      className: "btn btn-outline-secondary",
      "aria-pressed": "false",
      "aria-label": "Show PIN",
      text: "Show",
      onClick: () => {
        const show = pinInput.type === "password";
        pinInput.type = show ? "text" : "password";
        togglePinBtn.setAttribute("aria-pressed", String(show));
        togglePinBtn.textContent = show ? "Hide" : "Show";
      }
    });

    const nameRow = el("div", { className: "row g-3" }, [
      el("div", { className: "col-md-6" }, [
        el("label", { className: "form-label small fw-semibold", for: "blogAuthorName", text: "Your Name *" }),
        nameInput
      ]),
      el("div", { className: "col-md-6" }, [
        el("label", { className: "form-label small fw-semibold", for: "blogEditPin", text: "Set Edit / Delete PIN *" }),
        el("div", { className: "input-group" }, [pinInput, togglePinBtn])
      ])
    ]);
    const pinNote = el("div", {
      className: "form-text mt-0",
      text: "Auto-unlocked on this browser; enter this PIN on another browser or device."
    });

    const titleInput = el("input", {
      type: "text",
      id: "blogTitleInput",
      className: "form-control",
      required: true,
      minlength: "5",
      maxlength: "160",
      placeholder: "Enter blog headline"
    });
    const catSelect = el("select", { id: "blogCategorySelect", className: "form-select", required: true });
    const customCatInput = el("input", {
      type: "text",
      id: "blogCustomCategory",
      className: "form-control",
      maxlength: "60",
      placeholder: "Enter custom category name (e.g. Case Studies)"
    });
    const customCatWrap = el("div", { className: "d-none" }, [
      el("label", { className: "form-label small fw-semibold", for: "blogCustomCategory", text: "Custom Category Name *" }),
      customCatInput
    ]);
    const syncCustomCat = () => {
      const isCustom = catSelect.value === "__custom__";
      customCatWrap.classList.toggle("d-none", !isCustom);
      customCatInput.required = isCustom;
      if (isCustom) customCatInput.focus();
    };
    catSelect.addEventListener("change", syncCustomCat);

    // Interactive Tags chip input
    const tagChipList = el("span", { className: "d-inline-flex flex-wrap gap-1" });
    const tagTextInput = el("input", {
      type: "text",
      id: "blogTagsInput",
      placeholder: "Type a tag and press Enter or comma (e.g. BIM, Guwahati, Safety)",
      maxlength: "36"
    });
    const tagsWrap = el("div", { className: "tags-input-wrap" }, [tagChipList, tagTextInput]);

    function renderTagChips() {
      tagChipList.replaceChildren(
        ...selectedTags.map((t, idx) =>
          el("span", { className: "blog-tag-chip blog-tag-chip--active" }, [
            `#${t}`,
            el("button", {
              type: "button",
              className: "blog-tag-chip-remove",
              "aria-label": `Remove tag ${t}`,
              text: "×",
              onClick: () => {
                selectedTags.splice(idx, 1);
                renderTagChips();
              }
            })
          ])
        )
      );
    }

    function addTagsFromText(raw) {
      const parts = String(raw || "").split(",");
      for (const p of parts) {
        const clean = p.replace(/[#<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 32);
        if (!clean) continue;
        if (selectedTags.length >= 10) break;
        if (!selectedTags.some((x) => x.toLowerCase() === clean.toLowerCase())) {
          selectedTags.push(clean);
        }
      }
      renderTagChips();
    }

    tagTextInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        addTagsFromText(tagTextInput.value);
        tagTextInput.value = "";
      } else if (e.key === "Backspace" && !tagTextInput.value && selectedTags.length) {
        selectedTags.pop();
        renderTagChips();
      }
    });
    tagTextInput.addEventListener("blur", () => {
      if (tagTextInput.value.trim()) {
        addTagsFromText(tagTextInput.value);
        tagTextInput.value = "";
      }
    });

    const descInput = el("textarea", {
      id: "blogShortDesc",
      className: "form-control",
      rows: "2",
      maxlength: "320",
      placeholder: "Optional 1–2 sentence summary for blog cards (auto-generated if left blank)"
    });
    const trapInput = el("input", {
      type: "text",
      name: "website",
      tabindex: "-1",
      autocomplete: "off"
    });

    function setFeedback(msg, kind = "error") {
      if (!msg) {
        feedback.className = "mb-3 d-none";
        feedback.textContent = "";
        return;
      }
      feedback.className = `blog-feedback blog-feedback--${kind} mb-3`;
      feedback.textContent = msg;
    }

    const editorShell = el("div", { className: "word-editor-shell" });
    const editor = createRichEditor(editorShell, {
      onStatus: (msg) => setFeedback(msg, "info"),
      onError: (msg) => setFeedback(msg, "error")
    });

    const existingGalleryWrap = el("div", { className: "d-none mb-2" });
    const existingGalleryGrid = el("div", { className: "upload-preview-grid mt-1" });
    existingGalleryWrap.append(
      el("div", { className: "small fw-semibold text-muted mb-1", text: "Current gallery photos (click trash to remove)" }),
      existingGalleryGrid
    );

    const fileInput = el("input", {
      type: "file",
      id: "blogImagesInput",
      className: "d-none",
      multiple: true,
      accept: "image/jpeg,image/png,image/webp,image/gif"
    });
    const replaceInput = el("input", {
      type: "file",
      className: "d-none",
      accept: "image/jpeg,image/png,image/webp,image/gif"
    });
    let replaceIndex = -1;
    let selectedPhotos = [];

    const previewGrid = el("div", { className: "upload-preview-grid" });
    const dropzone = el(
      "div",
      {
        className: "upload-dropzone",
        role: "button",
        tabindex: "0",
        onClick: () => fileInput.click(),
        onKeydown: (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInput.click();
          }
        },
        onDragover: (e) => {
          e.preventDefault();
          dropzone.classList.add("is-dragover");
        },
        onDragleave: () => dropzone.classList.remove("is-dragover"),
        onDrop: async (e) => {
          e.preventDefault();
          dropzone.classList.remove("is-dragover");
          if (e.dataTransfer?.files?.length) await addFiles(e.dataTransfer.files);
        }
      },
      [
        el("i", { className: "fas fa-images fa-lg text-primary mb-2", "aria-hidden": "true" }),
        el("div", { className: "fw-semibold text-dark small", text: "Attach cover & gallery photographs (optional)" }),
        el("div", { className: "small text-muted", text: `Click or drag JPEG, PNG, WebP, or GIF · Up to ${cfg.maxImages} photos` })
      ]
    );

    const publishLabel = el("span", { text: " Publish Blog" });
    const publishBtn = el("button", { type: "submit", className: "btn btn-primary" }, [
      el("i", { className: "fas fa-paper-plane", "aria-hidden": "true" }),
      publishLabel
    ]);
    const footerHint = el("span", { className: "small text-muted", text: "Same-browser auto Edit/Delete + cross-device PIN." });

    function renderExistingGallery() {
      const kept = existingGallery.filter((img) => !removedImageIds.includes(img.image_id));
      existingGalleryWrap.classList.toggle("d-none", !editContext || kept.length === 0);
      existingGalleryGrid.replaceChildren(
        ...kept.map((img) =>
          el("div", { className: "upload-preview-card" }, [
            el("img", { src: resolveAssetUrl(img.image_url), alt: img.alt_text || img.image_filename || "Photo" }),
            el("div", { className: "upload-preview-meta" }, [
              el("div", { className: "d-flex align-items-center justify-content-between gap-1" }, [
                el("span", { className: "small text-truncate", text: img.image_caption || img.image_filename || "Saved photo" }),
                el("button", {
                  type: "button",
                  className: "btn btn-outline-danger btn-sm py-0 px-2",
                  "aria-label": "Remove saved photo",
                  onClick: () => {
                    removedImageIds.push(img.image_id);
                    renderExistingGallery();
                  }
                }, [el("i", { className: "fas fa-trash-alt fa-xs", "aria-hidden": "true" })])
              ])
            ])
          ])
        )
      );
    }

    function renderPreviews() {
      const cards = selectedPhotos.map((item, idx) => {
        const capInput = el("input", {
          type: "text",
          className: "form-control form-control-sm",
          placeholder: idx === 0 && !editContext ? "Cover caption (optional)" : "Caption (optional)",
          value: item.caption,
          maxlength: "200",
          onInput: (e) => { item.caption = e.target.value; }
        });

        return el("div", { className: "upload-preview-card" }, [
          el("img", { src: item.previewUrl, alt: item.file.name }),
          el("div", { className: "upload-preview-meta" }, [
            el("div", { className: "small fw-semibold text-truncate", text: idx === 0 && !editContext ? `Cover · ${item.file.name}` : item.file.name }),
            capInput,
            el("div", { className: "d-flex gap-1" }, [
              el("button", {
                type: "button",
                className: "btn btn-soft btn-sm flex-fill py-1",
                text: "Replace",
                onClick: () => {
                  replaceIndex = idx;
                  replaceInput.value = "";
                  replaceInput.click();
                }
              }),
              el("button", {
                type: "button",
                className: "btn btn-outline-danger btn-sm py-1 px-2",
                "aria-label": `Remove ${item.file.name}`,
                onClick: () => {
                  URL.revokeObjectURL(item.previewUrl);
                  selectedPhotos.splice(idx, 1);
                  renderPreviews();
                }
              }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" })])
            ])
          ])
        ]);
      });
      previewGrid.replaceChildren(...cards);
    }

    async function addFiles(fileList) {
      setFeedback("");
      const existingCount = existingGallery.filter((img) => !removedImageIds.includes(img.image_id)).length;
      for (const f of Array.from(fileList)) {
        if (existingCount + selectedPhotos.length >= cfg.maxImages) {
          setFeedback(`Maximum ${cfg.maxImages} photographs allowed per article.`);
          break;
        }
        try {
          const processed = await compressImageIfNeeded(f);
          selectedPhotos.push({
            file: processed,
            previewUrl: URL.createObjectURL(processed),
            caption: ""
          });
        } catch (err) {
          setFeedback(err.message || "Could not process selected image.");
        }
      }
      renderPreviews();
    }

    fileInput.addEventListener("change", async () => {
      if (fileInput.files?.length) await addFiles(fileInput.files);
      fileInput.value = "";
    });

    replaceInput.addEventListener("change", async () => {
      const f = replaceInput.files?.[0];
      if (!f || replaceIndex < 0 || !selectedPhotos[replaceIndex]) return;
      try {
        const processed = await compressImageIfNeeded(f);
        URL.revokeObjectURL(selectedPhotos[replaceIndex].previewUrl);
        selectedPhotos[replaceIndex].file = processed;
        selectedPhotos[replaceIndex].previewUrl = URL.createObjectURL(processed);
        renderPreviews();
      } catch (err) {
        setFeedback(err.message || "Could not replace image.");
      } finally {
        replaceIndex = -1;
      }
    });

    const form = el(
      "form",
      {
        className: "d-grid gap-3",
        onSubmit: async (e) => {
          e.preventDefault();
          editor.hideImageTools?.();
          if (tagTextInput.value.trim()) {
            addTagsFromText(tagTextInput.value);
            tagTextInput.value = "";
          }

          const title = titleInput.value.trim();
          const html = editor.getHtml();
          const plainText = editor.getText();
          const isCustomCat = catSelect.value === "__custom__";
          const customCat = customCatInput.value.trim();

          if (!editContext) {
            const authorName = nameInput.value.trim();
            const editPin = pinInput.value.trim();
            if (authorName.length < 2) {
              setFeedback("Please enter your name (at least 2 characters).");
              nameInput.focus();
              return;
            }
            if (editPin.length < 4 || editPin.length > 64) {
              setFeedback("Please set an Edit/Delete PIN (4 to 64 characters).");
              pinInput.focus();
              return;
            }
          }
          if (title.length < 5) {
            setFeedback("Please enter a blog title (at least 5 characters).");
            titleInput.focus();
            return;
          }
          if (isCustomCat && customCat.length < 2) {
            setFeedback("Please enter a custom category name (at least 2 characters).");
            customCatInput.focus();
            return;
          }
          if (plainText.length < 10 && !/<img\b/i.test(html)) {
            setFeedback("Please write at least 10 characters in your article.");
            editor.focus();
            return;
          }

          publishBtn.disabled = true;
          const isEditing = Boolean(editContext);
          setFeedback(isEditing ? "Saving changes…" : "Publishing your article…", "info");

          let finalHtml = html;
          try {
            finalHtml = await uploadEmbeddedImagesInHtml(html, (msg) => setFeedback(msg, "info"));
            finalHtml = normalizeEditorHtml(finalHtml);
          } catch (uploadErr) {
            setFeedback(uploadErr.message || "One or more inline images failed to upload. Please re-insert them via the Image button.");
            publishBtn.disabled = false;
            return;
          }

          const fd = new FormData();
          fd.append("title", title);
          fd.append("category", catSelect.value);
          if (isCustomCat) fd.append("customCategory", customCat);
          fd.append("tags", JSON.stringify(selectedTags));
          fd.append("shortDescription", descInput.value.trim());
          fd.append("contentHtml", finalHtml);
          fd.append("content", plainText);
          fd.append("captions", JSON.stringify(selectedPhotos.map((p) => p.caption)));
          selectedPhotos.forEach((p) => fd.append("images", p.file, p.file.name));

          try {
            if (isEditing) {
              fd.append("removedImageIds", JSON.stringify(removedImageIds));
              const headers = {};
              if (editContext.ownerToken) headers["X-Abhilekh-Owner-Token"] = editContext.ownerToken;
              if (editContext.editPin) headers["X-Abhilekh-Edit-Pin"] = editContext.editPin;

              await apiRequest(`/api/blogs/${encodeURIComponent(editContext.slug)}`, {
                method: "PATCH",
                headers,
                body: fd,
                timeoutMs: 45000
              });
              cachedCategories = null;
              dialog.close();
              location.reload();
              return;
            }

            const authorName = nameInput.value.trim();
            fd.append("authorName", authorName);
            fd.append("editPin", pinInput.value.trim());
            fd.append("website", trapInput.value);

            const res = await apiRequest("/api/blogs", {
              method: "POST",
              body: fd,
              timeoutMs: 45000
            });
            cachedCategories = null;
            saveDisplayName(authorName);
            if (res.ownerToken && res.article?.blog_id) {
              saveOwnerToken(BLOG_OWNERS_KEY, res.article.blog_id, res.ownerToken);
            }

            const publishedUrl = articleHref(res.article.slug, false);
            const absoluteDisplay = res.article.absoluteUrl || new URL(publishedUrl, location.origin).href;

            selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
            selectedPhotos = [];
            selectedTags = [];
            renderPreviews();
            renderTagChips();
            titleInput.value = "";
            customCatInput.value = "";
            descInput.value = "";
            pinInput.value = "";
            editor.clear();

            const copyBtn = el("button", {
              type: "button",
              className: "btn btn-soft btn-sm",
              text: "Copy URL",
              onClick: async () => {
                try {
                  await navigator.clipboard.writeText(absoluteDisplay);
                  copyBtn.textContent = "Copied!";
                } catch {
                  copyBtn.textContent = "Copy manually";
                }
              }
            });

            form.classList.add("d-none");
            setFeedback("");
            const isPending = Boolean(res.pendingReview || res.article?.status === "PENDING_REVIEW");
            successPane.replaceChildren(
              el("div", {
                className: "dir-state-icon mb-3",
                style: isPending
                  ? "background: var(--ak-info-bg); color: var(--ak-info-text);"
                  : "background: var(--ak-live-bg); color: var(--ak-live-text);"
              }, [
                el("i", { className: `fas ${isPending ? "fa-hourglass-half" : "fa-check"}`, "aria-hidden": "true" })
              ]),
              el("h3", { className: "h5 mb-2", text: isPending ? "Submitted for Admin Review!" : "Your Blog Is Now Live!" }),
              el("p", {
                className: "small text-muted mb-3",
                text: isPending
                  ? `Article ${res.article.blog_id} has been received and is awaiting admin approval. It will appear publicly on Blogs & Updates once approved. Keep your PIN safe for any future edits.`
                  : `Article ${res.article.blog_id} is published. Edit/Delete is unlocked automatically on this browser — keep your PIN to edit or delete from another device.`
              }),
              isPending ? null : el("div", { className: "p-2 bg-light border rounded small font-monospace mb-3 text-break", text: absoluteDisplay }),
              el("div", { className: "d-flex flex-wrap justify-content-center gap-2" }, [
                isPending
                  ? null
                  : el("a", { href: publishedUrl, className: "btn btn-primary btn-sm" }, [
                      el("i", { className: "fas fa-external-link-alt", "aria-hidden": "true" }),
                      " View Published Article"
                    ]),
                isPending ? null : copyBtn,
                el("button", {
                  type: "button",
                  className: `btn ${isPending ? "btn-primary" : "btn-outline-secondary"} btn-sm`,
                  text: "Done",
                  onClick: () => {
                    dialog.close();
                    location.reload();
                  }
                })
              ].filter(Boolean))
            );
            successPane.classList.remove("d-none");
          } catch (err) {
            setFeedback(err.message || (isEditing ? "Unable to save changes." : "Unable to publish article."));
          } finally {
            publishBtn.disabled = false;
          }
        }
      },
      [
        el("div", { className: "visually-hidden", "aria-hidden": "true" }, [trapInput]),
        nameRow,
        pinNote,
        el("div", { className: "row g-3" }, [
          el("div", { className: "col-md-8" }, [
            el("label", { className: "form-label small fw-semibold", for: "blogTitleInput", text: "Blog Title *" }),
            titleInput
          ]),
          el("div", { className: "col-md-4" }, [
            el("label", { className: "form-label small fw-semibold", for: "blogCategorySelect", text: "Category *" }),
            catSelect
          ])
        ]),
        customCatWrap,
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", for: "blogTagsInput", text: "Tags (Optional — used for Search & Filter)" }),
          tagsWrap
        ]),
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", for: "blogShortDesc", text: "Short Summary (Optional)" }),
          descInput
        ]),
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", text: "Article Content * (Word-style editor — Heading, Font, Size, Color & Resizable Inline Images)" }),
          editorShell
        ]),
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", text: "Attached Photographs Gallery (Optional)" }),
          existingGalleryWrap,
          fileInput,
          replaceInput,
          dropzone,
          previewGrid
        ]),
        el("div", { className: "d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top" }, [
          footerHint,
          el("div", { className: "d-flex gap-2" }, [
            el("button", { type: "button", className: "btn btn-outline-secondary", text: "Cancel", onClick: () => dialog.close() }),
            publishBtn
          ])
        ])
      ]
    );

    dialog.addEventListener("close", () => editor.hideImageTools?.());
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog && !isFullPage) dialog.close();
    });

    formWrap.append(feedback, form, successPane);
    body.append(formWrap);
    dialog.append(head, body);
    document.body.append(dialog);

    submitDialogState = {
      dialog,
      form,
      successPane,
      modalTitleEl,
      nameRow,
      nameInput,
      pinInput,
      titleInput,
      catSelect,
      customCatInput,
      syncCustomCat,
      descInput,
      editor,
      publishLabel,
      footerHint,
      setFeedback,
      setMode(ctx, article) {
        editContext = ctx || null;
        selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
        selectedPhotos = [];
        removedImageIds = [];
        tagTextInput.value = "";
        renderPreviews();

        // Always start in comfortable full-page writer mode
        isFullPage = true;
        dialog.classList.add("blog-modal--fullpage");
        dialog.classList.remove("blog-modal--wide");
        fullPageBtn.setAttribute("aria-pressed", "true");
        fullPageIcon.className = "fas fa-compress-alt";
        fullPageLabel.textContent = " Compact View";

        if (editContext && article) {
          modalTitleEl.textContent = "Edit Blog Article";
          publishLabel.textContent = " Save Changes";
          footerHint.textContent = `Editing ${article.blog_id} · URL stays unchanged.`;
          nameRow.classList.add("d-none");
          pinNote.classList.add("d-none");
          nameInput.required = false;
          pinInput.required = false;
          titleInput.value = article.title || "";
          const hasCatOption = [...catSelect.options].some((o) => o.value === article.category_slug);
          if (hasCatOption) {
            catSelect.value = article.category_slug;
            customCatInput.value = "";
          } else if (article.category) {
            catSelect.value = "__custom__";
            customCatInput.value = article.category;
          }
          syncCustomCat();
          selectedTags = Array.isArray(article.tags) ? article.tags.slice(0, 10) : [];
          renderTagChips();
          descInput.value = article.excerpt || "";
          editor.setHtml(article.content_html || "");
          existingGallery = Array.isArray(article.images) ? article.images.slice() : [];
          renderExistingGallery();
        } else {
          modalTitleEl.textContent = "Write a Blog Article";
          publishLabel.textContent = " Publish Blog";
          footerHint.textContent = "Same-browser auto Edit/Delete + cross-device PIN.";
          nameRow.classList.remove("d-none");
          pinNote.classList.remove("d-none");
          nameInput.required = true;
          pinInput.required = true;
          if (!nameInput.value) nameInput.value = getSavedName();
          pinInput.value = "";
          pinInput.type = "password";
          togglePinBtn.setAttribute("aria-pressed", "false");
          togglePinBtn.textContent = "Show";
          titleInput.value = "";
          customCatInput.value = "";
          syncCustomCat();
          selectedTags = [];
          renderTagChips();
          descInput.value = "";
          editor.clear();
          existingGallery = [];
          renderExistingGallery();
        }
      }
    };
    return submitDialogState;
  }

  async function openSubmitDialog() {
    const state = ensureSubmitDialog();
    const cats = await loadCategoryOptions();
    populateCategorySelect(state.catSelect, cats);
    state.setMode(null, null);
    state.setFeedback("");
    state.successPane.classList.add("d-none");
    state.form.classList.remove("d-none");
    if (typeof state.dialog.showModal === "function") state.dialog.showModal();
    else state.dialog.setAttribute("open", "");
    state.nameInput.focus();
  }

  async function openEditBlogDialog(article, authProof) {
    const state = ensureSubmitDialog();
    const cats = await loadCategoryOptions();
    populateCategorySelect(state.catSelect, cats);
    state.setMode(
      {
        slug: article.slug,
        blogId: article.blog_id,
        ownerToken: authProof.ownerToken || "",
        editPin: authProof.editPin || ""
      },
      article
    );
    state.setFeedback("");
    state.successPane.classList.add("d-none");
    state.form.classList.remove("d-none");
    if (typeof state.dialog.showModal === "function") state.dialog.showModal();
    else state.dialog.setAttribute("open", "");
    state.titleInput.focus();
  }

  function initSubmitTriggers() {
    document.querySelectorAll("[data-open-blog-submit]").forEach((btn) => {
      btn.addEventListener("click", () => openSubmitDialog());
    });
    if (new URLSearchParams(location.search).get("action") === "submit") {
      openSubmitDialog();
    }
  }

  // =========================================================================
  // Shared Card Builders
  // =========================================================================
  function makeCardMedia(coverUrl, title, cls = "blog-card-media") {
    const resolved = resolveAssetUrl(coverUrl);
    if (resolved) {
      return el("div", { className: cls }, [el("img", { src: resolved, loading: "lazy", alt: title || "Blog cover image" })]);
    }
    return el("div", { className: cls }, [
      el("div", { className: "blog-card-placeholder" }, [el("i", { className: "fas fa-newspaper", "aria-hidden": "true" })])
    ]);
  }

  function makeTagRow(tags, onTagClick, limit = 3) {
    const list = Array.isArray(tags) ? tags.slice(0, limit) : [];
    if (!list.length) return null;
    return el("div", { className: "blog-tag-row", "aria-label": "Tags" }, list.map((tag) => {
      if (typeof onTagClick === "function") {
        return el("button", {
          type: "button",
          className: "blog-tag-chip",
          text: `#${tag}`,
          onClick: () => onTagClick(tag)
        });
      }
      return el("a", {
        href: listingTagHref(tag),
        className: "blog-tag-chip",
        text: `#${tag}`
      });
    }));
  }

  function buildBlogCard(item, isRootPage = false, onTagClick = null) {
    const href = articleHref(item.slug, isRootPage);
    return el("div", { className: "col-sm-6 col-lg-3" }, [
      el("article", { className: "blog-card" }, [
        el("a", { href, className: "text-decoration-none" }, [makeCardMedia(item.cover_image_url, item.title)]),
        el("div", { className: "blog-card-body" }, [
          el("span", { className: "blog-cat-badge", text: item.category || "Updates" }),
          el("h3", { className: "blog-card-title" }, [el("a", { href, text: item.title })]),
          el("p", { className: "blog-card-excerpt", text: item.excerpt || "" }),
          makeTagRow(item.tags, onTagClick, 3),
          el("div", { className: "blog-meta-row mb-2" }, [
            el("span", {}, [el("i", { className: "fas fa-user me-1", "aria-hidden": "true" }), item.author_name || "Abhilekh Team"]),
            el("span", {}, [el("i", { className: "far fa-calendar-alt me-1", "aria-hidden": "true" }), formatDate(item.published_at)])
          ]),
          el("div", { className: "blog-card-foot" }, [
            el("a", { href, className: "btn btn-soft btn-sm" }, ["Read More ", el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })])
          ])
        ].filter(Boolean))
      ])
    ]);
  }

  function buildFeaturedCard(item, isRootPage = false, onTagClick = null) {
    const href = articleHref(item.slug, isRootPage);
    return el("article", { className: "blog-featured mb-4" }, [
      el("a", { href, className: "text-decoration-none d-block" }, [makeCardMedia(item.cover_image_url, item.title, "blog-featured-media h-100")]),
      el("div", { className: "blog-featured-body" }, [
        el("div", { className: "d-flex flex-wrap align-items-center gap-2 mb-2" }, [
          el("span", { className: "status-pill status-pill--live", text: "Featured Story" }),
          el("span", { className: "blog-cat-badge mb-0", text: item.category || "Updates" })
        ]),
        el("h2", { className: "blog-featured-title" }, [el("a", { href, text: item.title })]),
        makeTagRow(item.tags, onTagClick, 6),
        el("div", { className: "blog-meta-row mb-3" }, [
          el("span", {}, [el("i", { className: "fas fa-user me-1 text-primary", "aria-hidden": "true" }), item.author_name || "Abhilekh Team"]),
          el("span", {}, [el("i", { className: "far fa-calendar-alt me-1 text-primary", "aria-hidden": "true" }), formatDate(item.published_at)])
        ]),
        el("div", {}, [el("a", { href, className: "btn btn-primary btn-sm px-3 py-2" }, ["Read Full Article ", el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })])])
      ].filter(Boolean))
    ]);
  }

  function renderOfflineState(container, title, body) {
    container.replaceChildren(
      el("div", { className: "dir-state bg-white border rounded-3" }, [
        el("div", { className: "dir-state-icon" }, [el("i", { className: "fas fa-newspaper", "aria-hidden": "true" })]),
        el("h3", { className: "h6 mb-1", text: title }),
        el("p", { className: "small text-muted mx-auto mb-0", style: "max-width: 540px;", text: body })
      ])
    );
  }

  // =========================================================================
  // Learning Hub & Homepage Previews (4 cards per row)
  // =========================================================================
  async function initLearningPreview(rootEl) {
    try {
      const data = await apiGet("/api/blogs?limit=4&page=1");
      if (!data.items || !data.items.length) {
        renderOfflineState(
          rootEl,
          "No published blogs yet",
          "Be the first contributor to write a project update or engineering insight."
        );
        return;
      }
      rootEl.replaceChildren(el("div", { className: "row g-3" }, data.items.map((item) => buildBlogCard(item, true))));
    } catch {
      renderOfflineState(
        rootEl,
        "No published updates available right now",
        "Please check back shortly or click Write a Blog to share a project update."
      );
    }
  }

  function shuffleCopy(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickHomeNewsroomBatch(pool, slotCount, prevKey = "") {
    if (!pool.length) return [];
    const buildOnce = () => {
      if (pool.length >= slotCount) {
        return shuffleCopy(pool).slice(0, slotCount);
      }
      // Fewer than slotCount unique blogs: show every unique blog first, then repeat randomly to fill row
      const out = shuffleCopy(pool);
      while (out.length < slotCount) {
        const refill = shuffleCopy(pool);
        for (const item of refill) {
          if (out.length >= slotCount) break;
          out.push(item);
        }
      }
      return out;
    };

    let picked = buildOnce();
    if (pool.length > 1 && prevKey) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const key = picked.map((b) => b.blog_id || b.slug).join("|");
        if (key !== prevKey) break;
        picked = buildOnce();
      }
    }
    return picked;
  }

  function buildHomeNewsroomCard(item) {
    const href = articleHref(item.slug, true);
    return el("article", { className: "blog-card" }, [
      el("a", { href, className: "text-decoration-none" }, [makeCardMedia(item.cover_image_url, item.title)]),
      el("div", { className: "blog-card-body" }, [
        el("span", { className: "blog-cat-badge", text: item.category || "Updates" }),
        el("h3", { className: "blog-card-title" }, [el("a", { href, text: item.title })]),
        el("p", { className: "blog-card-excerpt", text: item.excerpt || "" }),
        el("div", { className: "blog-meta-row mb-2" }, [
          el("span", {}, [el("i", { className: "fas fa-user me-1", "aria-hidden": "true" }), item.author_name || "Abhilekh Team"]),
          el("span", {}, [el("i", { className: "far fa-calendar-alt me-1", "aria-hidden": "true" }), formatDate(item.published_at)])
        ]),
        el("div", { className: "blog-card-foot" }, [
          el("a", { href, className: "btn btn-soft btn-sm" }, ["Read More ", el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })])
        ])
      ])
    ]);
  }

  async function initHomePreview(rootEl) {
    const SLOT_COUNT = 5;
    const ROTATE_MS = 3500;
    const listingUrl =
      location.protocol === "file:"
        ? "learning/blogs.html"
        : API_BASE && !location.origin.startsWith(API_BASE)
          ? `${API_BASE}/learning/blogs`
          : "/learning/blogs";
    const submitUrl = `${listingUrl}?action=submit`;
    const headerRow = el("div", { className: "d-flex flex-wrap align-items-end justify-content-between gap-2 mb-3" }, [
      el("div", {}, [
        el("span", { className: "section-eyebrow mb-1", text: "Live From Newsroom" }),
        el("h2", { className: "h3 mb-0", text: "Latest Published Blogs & Updates" })
      ]),
      el("div", { className: "d-flex flex-wrap align-items-center gap-2" }, [
        el("a", { href: submitUrl, className: "btn btn-primary btn-sm" }, [
          el("i", { className: "fas fa-pen-nib", "aria-hidden": "true" }),
          " Write a Blog"
        ]),
        el("a", { href: listingUrl, className: "btn btn-soft btn-sm" }, [
          "View All Blogs ",
          el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })
        ])
      ])
    ]);

    try {
      const data = await apiGet("/api/blogs?limit=50&page=1");
      const pool = Array.isArray(data.items) ? data.items : [];
      if (!pool.length) {
        rootEl.replaceChildren(
          headerRow,
          el("div", { className: "dir-state bg-white border rounded-3 py-4" }, [
            el("p", { className: "small text-muted mb-0", text: "No published blogs yet. Be the first to share a project story or insight." })
          ])
        );
        return;
      }

      const gridEl = el("div", { className: "home-newsroom-grid", "aria-live": "off" });
      let currentKey = "";
      let paused = false;
      let timerId = null;

      const renderBatch = (animate) => {
        const batch = pickHomeNewsroomBatch(pool, SLOT_COUNT, currentKey);
        currentKey = batch.map((b) => b.blog_id || b.slug).join("|");
        if (!animate) {
          gridEl.replaceChildren(...batch.map(buildHomeNewsroomCard));
          return;
        }
        gridEl.classList.add("is-swapping");
        window.setTimeout(() => {
          gridEl.replaceChildren(...batch.map(buildHomeNewsroomCard));
          gridEl.classList.remove("is-swapping");
        }, 210);
      };

      renderBatch(false);
      rootEl.replaceChildren(headerRow, gridEl);

      const prefersReduced =
        typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // Rotate cards randomly every 3.5s whenever more than 1 unique blog exists
      if (!prefersReduced && pool.length > 1) {
        const stop = () => {
          if (timerId) {
            window.clearInterval(timerId);
            timerId = null;
          }
        };
        const start = () => {
          stop();
          timerId = window.setInterval(() => {
            if (!paused && !document.hidden) renderBatch(true);
          }, ROTATE_MS);
        };

        gridEl.addEventListener("mouseenter", () => { paused = true; });
        gridEl.addEventListener("mouseleave", () => { paused = false; });
        gridEl.addEventListener("focusin", () => { paused = true; });
        gridEl.addEventListener("focusout", () => { paused = false; });
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) stop();
          else start();
        });
        start();
      }
    } catch {
      rootEl.replaceChildren(
        headerRow,
        el("div", { className: "dir-state bg-white border rounded-3 py-4" }, [
          el("p", { className: "small text-muted mb-0", text: "Unable to load published blogs right now. Open Blogs & Updates to browse the archive." })
        ])
      );
    }
  }

  // =========================================================================
  // Full Blog Listing Page (/learning/blogs)
  // =========================================================================
  // Top 5 Most Viewed Blogs — Accessible Horizontal Auto-Sliding Carousel
  // =========================================================================
  async function initTopCarousel(rootEl) {
    try {
      const data = await apiGet("/api/blogs?sort=popular&limit=5&page=1");
      const items = Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        rootEl.replaceChildren();
        return;
      }

      const prefersReduced =
        typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const total = items.length;
      let currentIdx = 0;
      let settledIdx = 0;
      let timerId = null;
      let paused = false;

      const statusEl = el("p", { className: "visually-hidden", role: "status", "aria-live": "polite", text: "" });
      const track = el("div", {
        className: "top-carousel-track",
        tabindex: "0",
        role: "group",
        "aria-label": "Top viewed blog slides"
      });

      const slides = items.map((item, idx) => {
        const href = articleHref(item.slug, true);
        const views = Number(item.view_count || 0);
        return el("article", {
          className: "top-carousel-slide",
          role: "group",
          "aria-roledescription": "slide",
          "aria-label": `${idx + 1} of ${total}`
        }, [
          el("a", { href, className: "text-decoration-none d-block" }, [
            makeCardMedia(item.cover_image_url, item.title, "top-carousel-media h-100")
          ]),
          el("div", { className: "top-carousel-body" }, [
            el("div", { className: "d-flex flex-wrap align-items-center gap-2 mb-2" }, [
              el("span", { className: "top-rank-badge" }, [
                el("i", { className: "fas fa-fire fa-xs", "aria-hidden": "true" }),
                `#${idx + 1} Top Viewed`
              ]),
              el("span", { className: "blog-cat-badge mb-0", text: item.category || "Updates" }),
              el("span", { className: "top-views-badge" }, [
                el("i", { className: "far fa-eye", "aria-hidden": "true" }),
                `${views} view${views === 1 ? "" : "s"}`
              ])
            ]),
            el("h3", { className: "top-carousel-title" }, [el("a", { href, text: item.title })]),
            el("p", { className: "top-carousel-excerpt", text: item.excerpt || "" }),
            makeTagRow(item.tags, null, 4),
            el("div", { className: "d-flex flex-wrap align-items-center justify-content-between gap-2 mt-auto pt-2" }, [
              el("div", { className: "blog-meta-row" }, [
                el("span", {}, [el("i", { className: "fas fa-user me-1 text-primary", "aria-hidden": "true" }), item.author_name || "Abhilekh Team"]),
                el("span", {}, [el("i", { className: "far fa-calendar-alt me-1 text-primary", "aria-hidden": "true" }), formatDate(item.published_at)])
              ]),
              el("a", { href, className: "btn btn-primary btn-sm px-3" }, [
                "Read Article ",
                el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })
              ])
            ])
          ].filter(Boolean))
        ]);
      });

      track.append(...slides);

      const markersNav = el("nav", { className: "top-carousel-markers", "aria-label": "Choose a top blog slide" });
      const markerBtns = items.map((item, idx) =>
        el("button", {
          type: "button",
          className: "top-carousel-marker",
          "aria-label": `Go to slide ${idx + 1}: ${item.title}`,
          "aria-current": idx === 0 ? "true" : "false",
          onClick: () => goTo(idx, true)
        })
      );
      if (total > 1) markersNav.append(...markerBtns);

      function updateMarkers(idx) {
        markerBtns.forEach((btn, i) => btn.setAttribute("aria-current", i === idx ? "true" : "false"));
      }

      function nearestSlideIndex() {
        const w = track.clientWidth || 1;
        return Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / w)));
      }

      function goTo(idx, announce = false) {
        const target = ((idx % total) + total) % total;
        currentIdx = target;
        updateMarkers(target);
        const w = track.clientWidth || 0;
        track.scrollTo({
          left: target * w,
          behavior: prefersReduced ? "auto" : "smooth"
        });
        if (announce && target !== settledIdx) {
          settledIdx = target;
          statusEl.textContent = `Slide ${target + 1} of ${total}: ${items[target].title}`;
        }
      }

      const prevBtn = el("button", {
        type: "button",
        className: "top-carousel-btn",
        "aria-label": "Previous top blog slide",
        onClick: () => goTo(currentIdx - 1, true)
      }, [el("i", { className: "fas fa-chevron-left", "aria-hidden": "true" })]);

      const nextBtn = el("button", {
        type: "button",
        className: "top-carousel-btn",
        "aria-label": "Next top blog slide",
        onClick: () => goTo(currentIdx + 1, true)
      }, [el("i", { className: "fas fa-chevron-right", "aria-hidden": "true" })]);

      const controls = total > 1
        ? el("div", { className: "top-carousel-controls" }, [prevBtn, nextBtn])
        : null;

      let rafPending = false;
      track.addEventListener("scroll", () => {
        if (rafPending) return;
        rafPending = true;
        window.requestAnimationFrame(() => {
          rafPending = false;
          const idx = nearestSlideIndex();
          if (idx !== currentIdx) {
            currentIdx = idx;
            updateMarkers(idx);
          }
        });
      }, { passive: true });

      const onSettle = () => {
        const idx = nearestSlideIndex();
        currentIdx = idx;
        updateMarkers(idx);
        if (idx !== settledIdx) {
          settledIdx = idx;
          statusEl.textContent = `Slide ${idx + 1} of ${total}: ${items[idx].title}`;
        }
      };

      if ("onscrollend" in window) {
        track.addEventListener("scrollend", onSettle);
      } else {
        let debounce = null;
        track.addEventListener("scroll", () => {
          window.clearTimeout(debounce);
          debounce = window.setTimeout(onSettle, 160);
        }, { passive: true });
      }

      const stopTimer = () => {
        if (timerId !== null) {
          window.clearInterval(timerId);
          timerId = null;
        }
      };

      const startTimer = () => {
        stopTimer();
        if (total <= 1 || prefersReduced || paused || document.hidden) return;
        timerId = window.setInterval(() => goTo(currentIdx + 1, false), 4500);
      };

      const wrap = el("section", {
        className: "top-carousel-wrap",
        "aria-roledescription": "carousel",
        "aria-label": "Top 5 viewed blogs"
      }, [
        el("div", { className: "top-carousel" }, [controls, track].filter(Boolean)),
        statusEl,
        total > 1 ? markersNav : null
      ].filter(Boolean));

      wrap.addEventListener("mouseenter", () => { paused = true; stopTimer(); });
      wrap.addEventListener("mouseleave", () => { paused = false; startTimer(); });
      wrap.addEventListener("focusin", () => { paused = true; stopTimer(); });
      wrap.addEventListener("focusout", (e) => {
        if (!wrap.contains(e.relatedTarget)) {
          paused = false;
          startTimer();
        }
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) stopTimer();
        else startTimer();
      });

      rootEl.replaceChildren(wrap);
      startTimer();
    } catch {
      rootEl.replaceChildren();
    }
  }

  function initBlogListing(rootEl) {
    const hideFeatured = rootEl?.dataset?.hideFeatured === "true";
    const featuredEl = document.getElementById("blogFeatured");
    const gridEl = document.getElementById("blogGrid");
    const catsEl = document.getElementById("blogCategories");
    const activeTagEl = document.getElementById("blogActiveTag");
    const searchInput = document.getElementById("blogSearchInput");
    const countEl = document.getElementById("blogResultCount");
    const loadMoreBtn = document.getElementById("blogLoadMore");

    const params = new URLSearchParams(location.search);
    const state = {
      category: params.get("category") || "all",
      tag: params.get("tag") || "",
      search: params.get("search") || "",
      page: 1,
      items: [],
      loading: false
    };
    if (searchInput && state.search) searchInput.value = state.search;

    function renderActiveTag() {
      if (!activeTagEl) return;
      if (!state.tag) {
        activeTagEl.className = "d-none";
        activeTagEl.replaceChildren();
        return;
      }
      activeTagEl.className = "d-inline-flex align-items-center";
      activeTagEl.replaceChildren(
        el("span", { className: "blog-tag-chip blog-tag-chip--active" }, [
          `Tag: #${state.tag}`,
          el("button", {
            type: "button",
            className: "blog-tag-chip-remove",
            "aria-label": `Clear tag filter ${state.tag}`,
            text: "×",
            onClick: () => selectTag("")
          })
        ])
      );
    }

    function selectTag(tag) {
      state.tag = String(tag || "").trim();
      state.page = 1;
      state.items = [];
      renderActiveTag();
      fetchBlogs(false);
    }

    async function loadCategories() {
      if (!catsEl) return;
      try {
        const data = await apiGet("/api/blogs/categories");
        cachedCategories = data.categories || DEFAULT_CATEGORIES;
        // Show only active categories (exclude hardcoded 0-count defaults), sorted by popularity, top 7 + "All" = 8 max
        const topActive = cachedCategories
          .filter((c) => Number(c.published_count || 0) > 0 || c.slug === state.category)
          .sort((a, b) => Number(b.published_count || 0) - Number(a.published_count || 0))
          .slice(0, 7);

        if (!topActive.length) {
          catsEl.replaceChildren();
          return;
        }
        catsEl.replaceChildren(
          el("button", { type: "button", className: "blog-cat-pill", "aria-pressed": String(state.category === "all"), onClick: () => selectCategory("all") }, ["All"]),
          ...topActive.map((c) =>
            el("button", { type: "button", className: "blog-cat-pill", "aria-pressed": String(state.category === c.slug), onClick: () => selectCategory(c.slug) }, [
              c.name,
              el("span", { className: "blog-cat-count", text: `(${c.published_count})` })
            ])
          )
        );
      } catch {
        catsEl.replaceChildren();
      }
    }

    function selectCategory(slug) {
      state.category = slug;
      state.page = 1;
      state.items = [];
      loadCategories();
      fetchBlogs(false);
    }

    async function fetchBlogs(append) {
      if (state.loading) return;
      state.loading = true;
      if (loadMoreBtn) loadMoreBtn.disabled = true;
      if (!append) {
        gridEl.replaceChildren(
          el("div", { className: "col-12 dir-state" }, [
            el("div", { className: "spinner-border text-primary spinner-border-sm", role: "status" }, [el("span", { className: "visually-hidden", text: "Loading blogs..." })])
          ])
        );
      }

      const qs = new URLSearchParams({ page: String(state.page), limit: String(cfg.pageSize) });
      if (state.category && state.category !== "all") qs.set("category", state.category);
      if (state.tag) qs.set("tag", state.tag);
      if (state.search.trim()) qs.set("search", state.search.trim());

      try {
        const data = await apiGet(`/api/blogs?${qs.toString()}`);
        state.items = append ? state.items.concat(data.items || []) : data.items || [];

        const showFeatured = !hideFeatured && !state.search.trim() && !state.tag && state.category === "all" && data.featured && state.items.length > 0;
        if (featuredEl) {
          featuredEl.replaceChildren(...(showFeatured ? [buildFeaturedCard(data.featured, false, selectTag)] : []));
        }

        const gridItems = showFeatured ? state.items.slice(1) : state.items;
        if (!state.items.length) {
          gridEl.replaceChildren(
            el("div", { className: "col-12" }, [
              el("div", { className: "dir-state bg-white border rounded-3" }, [
                el("div", { className: "dir-state-icon" }, [el("i", { className: "fas fa-search", "aria-hidden": "true" })]),
                el("h3", { className: "h6 mb-1", text: "No published articles found" }),
                el("p", { className: "small text-muted mb-3", text: "Try clearing your search, tag filter, or choosing another category." }),
                el("button", {
                  type: "button",
                  className: "btn btn-soft btn-sm",
                  text: "Reset Filters",
                  onClick: () => {
                    state.search = "";
                    state.tag = "";
                    if (searchInput) searchInput.value = "";
                    renderActiveTag();
                    selectCategory("all");
                  }
                })
              ])
            ])
          );
        } else {
          gridEl.replaceChildren(...gridItems.map((item) => buildBlogCard(item, false, selectTag)));
        }

        if (countEl) {
          const total = data.pagination?.total ?? state.items.length;
          countEl.textContent = `${total} published article${total === 1 ? "" : "s"}`;
        }
        if (loadMoreBtn) loadMoreBtn.classList.toggle("d-none", !data.pagination?.hasMore);
      } catch {
        if (featuredEl) featuredEl.replaceChildren();
        gridEl.replaceChildren(
          el("div", { className: "col-12" }, [
            el("div", { className: "dir-state dir-state--error bg-white border rounded-3" }, [
              el("div", { className: "dir-state-icon" }, [el("i", { className: "fas fa-plug", "aria-hidden": "true" })]),
              el("h3", { className: "h6 mb-1", text: "Unable to load published blogs" }),
              el("p", { className: "small text-muted mx-auto mb-3", style: "max-width: 520px;", text: "The Blog API service is currently unreachable. Please try again shortly." }),
              el("button", { type: "button", className: "btn btn-primary btn-sm", text: "Try Again", onClick: () => fetchBlogs(false) })
            ])
          ])
        );
        if (loadMoreBtn) loadMoreBtn.classList.add("d-none");
      } finally {
        state.loading = false;
        if (loadMoreBtn) loadMoreBtn.disabled = false;
      }
    }

    if (searchInput) {
      let debounce = null;
      searchInput.addEventListener("input", () => {
        window.clearTimeout(debounce);
        debounce = window.setTimeout(() => {
          state.search = searchInput.value;
          state.page = 1;
          state.items = [];
          fetchBlogs(false);
        }, 250);
      });
    }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", () => {
        state.page += 1;
        fetchBlogs(true);
      });
    }

    renderActiveTag();
    loadCategories();
    fetchBlogs(false);
  }

  // =========================================================================
  // Open Threaded Comments & Unlimited Sub-Comments (No Password / Login)
  // =========================================================================
  function mountCommentsSection(container, slug) {
    const state = {
      page: 1,
      items: [],
      totalTop: 0,
      totalComments: 0,
      hasMore: false,
      activeReplyFor: null,
      activeEditFor: null,
      activeDeleteFor: null,
      activeReportFor: null,
      composerOpen: true
    };

    const headingCount = el("span", { className: "text-muted fw-normal", text: "" });
    const composerHost = el("div");
    const listHost = el("div", { className: "d-grid gap-3", "aria-live": "polite" });
    const loadMoreBtn = el("button", {
      type: "button",
      className: "btn btn-outline-primary btn-sm d-none mt-3",
      text: "Load More Comments",
      onClick: () => {
        state.page += 1;
        loadComments(true);
      }
    });

    const section = el("section", { className: "comments-section", id: "discussions" }, [
      el("div", { className: "d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3" }, [
        el("h2", { className: "h4 mb-0" }, [
          el("i", { className: "far fa-comments text-primary me-2", "aria-hidden": "true" }),
          "Discussions ",
          headingCount
        ]),
        el("button", {
          type: "button",
          className: "btn btn-primary btn-sm",
          onClick: () => {
            state.composerOpen = true;
            renderComposer();
            composerHost.querySelector("textarea")?.focus();
          }
        }, [el("i", { className: "fas fa-plus", "aria-hidden": "true" }), " Add Comment"])
      ]),
      composerHost,
      listHost,
      el("div", { className: "text-center" }, [loadMoreBtn])
    ]);

    container.replaceChildren(section);

    function renderComposer() {
      if (!state.composerOpen) {
        composerHost.replaceChildren();
        return;
      }

      const nameInput = el("input", {
        type: "text",
        className: "form-control form-control-sm",
        placeholder: "Your name *",
        value: getSavedName(),
        required: true,
        minlength: "2",
        maxlength: "100"
      });
      const pinInput = el("input", {
        type: "password",
        className: "form-control form-control-sm",
        placeholder: "Edit/Delete PIN (4+ chars) *",
        title: "Automatic Edit/Delete on this browser; use this PIN on another browser or device.",
        required: true,
        minlength: "4",
        maxlength: "64",
        autocomplete: "new-password"
      });
      const emailInput = el("input", {
        type: "email",
        className: "form-control form-control-sm",
        placeholder: "Email (optional)",
        maxlength: "160"
      });
      const textArea = el("textarea", {
        className: "form-control",
        rows: "3",
        placeholder: "Write a comment, question, or insight…",
        required: true,
        minlength: "2",
        maxlength: "2000"
      });
      const trap = el("input", { type: "text", name: "website", tabindex: "-1", autocomplete: "off" });
      const msgEl = el("div", { className: "d-none mt-2", role: "alert" });
      const submitBtn = el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Post Comment" });
      let reqId = makeClientRequestId();

      const form = el(
        "form",
        {
          className: "comment-composer",
          onSubmit: async (e) => {
            e.preventDefault();
            const authorName = nameInput.value.trim();
            const editPin = pinInput.value.trim();
            const content = textArea.value.trim();
            if (authorName.length < 2) {
              msgEl.className = "blog-feedback blog-feedback--error mt-2";
              msgEl.textContent = "Please enter your name (at least 2 characters).";
              nameInput.focus();
              return;
            }
            if (editPin.length < 4) {
              msgEl.className = "blog-feedback blog-feedback--error mt-2";
              msgEl.textContent = "Please enter an Edit/Delete PIN (at least 4 characters).";
              pinInput.focus();
              return;
            }
            if (content.length < 2) {
              msgEl.className = "blog-feedback blog-feedback--error mt-2";
              msgEl.textContent = "Please write at least 2 characters.";
              textArea.focus();
              return;
            }
            submitBtn.disabled = true;
            msgEl.className = "d-none";
            try {
              const res = await apiRequest(`/api/blogs/${encodeURIComponent(slug)}/comments`, {
                method: "POST",
                json: {
                  authorName,
                  authorEmail: emailInput.value.trim(),
                  editPin,
                  content,
                  website: trap.value,
                  clientRequestId: reqId
                }
              });
              if (res.ownerToken && res.comment?.id) {
                saveOwnerToken(COMMENT_OWNERS_KEY, res.comment.id, res.ownerToken);
              }
              saveDisplayName(authorName);
              textArea.value = "";
              pinInput.value = "";
              reqId = makeClientRequestId();
              state.page = 1;
              await loadComments(false);
            } catch (err) {
              msgEl.className = "blog-feedback blog-feedback--error mt-2";
              msgEl.textContent = err.message || "Unable to post comment.";
            } finally {
              submitBtn.disabled = false;
            }
          }
        },
        [
          el("div", { className: "visually-hidden", "aria-hidden": "true" }, [trap]),
          el("div", { className: "row g-2 mb-2" }, [
            el("div", { className: "col-sm-4" }, [nameInput]),
            el("div", { className: "col-sm-4" }, [pinInput]),
            el("div", { className: "col-sm-4" }, [emailInput])
          ]),
          textArea,
          msgEl,
          el("div", { className: "d-flex flex-wrap align-items-center justify-content-between gap-2 mt-2" }, [
            el("span", { className: "small text-muted", text: "Auto Edit/Delete on this browser; use your PIN on other devices." }),
            submitBtn
          ])
        ]
      );
      composerHost.replaceChildren(form);
    }

    function renderCommentNode(comment) {
      const savedToken = getOwnerToken(COMMENT_OWNERS_KEY, comment.id);
      const edited = comment.updated_at && comment.created_at && comment.updated_at !== comment.created_at && !comment.is_deleted;
      const actions = [];
      if (!comment.is_deleted) {
        actions.push(
          el("button", {
            type: "button",
            className: "comment-action-btn",
            onClick: () => {
              state.activeReplyFor = state.activeReplyFor === comment.id ? null : comment.id;
              state.activeEditFor = null;
              state.activeDeleteFor = null;
              state.activeReportFor = null;
              renderComments();
            }
          }, [el("i", { className: "fas fa-reply", "aria-hidden": "true" }), " Reply"]),
          el("button", {
            type: "button",
            className: "comment-action-btn",
            title: savedToken ? "Edit automatically (same browser)" : "Edit using your PIN",
            onClick: () => {
              state.activeEditFor = state.activeEditFor === comment.id ? null : comment.id;
              state.activeReplyFor = null;
              state.activeDeleteFor = null;
              state.activeReportFor = null;
              renderComments();
            }
          }, [el("i", { className: "fas fa-edit", "aria-hidden": "true" }), " Edit"]),
          el("button", {
            type: "button",
            className: "comment-action-btn comment-action-btn--danger",
            title: savedToken ? "Delete automatically (same browser)" : "Delete using your PIN",
            onClick: () => {
              state.activeDeleteFor = state.activeDeleteFor === comment.id ? null : comment.id;
              state.activeReplyFor = null;
              state.activeEditFor = null;
              state.activeReportFor = null;
              renderComments();
            }
          }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" }), " Delete"]),
          el("button", {
            type: "button",
            className: "comment-action-btn",
            onClick: () => {
              state.activeReportFor = state.activeReportFor === comment.id ? null : comment.id;
              state.activeReplyFor = null;
              state.activeEditFor = null;
              state.activeDeleteFor = null;
              renderComments();
            }
          }, [el("i", { className: "far fa-flag", "aria-hidden": "true" }), " Report"])
        );
      }

      const children = [
        el("div", { className: "comment-head" }, [
          el("div", { className: "d-flex align-items-center gap-2" }, [
            el("span", { className: "comment-avatar", text: initials(comment.employee_name), "aria-hidden": "true" }),
            el("div", {}, [
              el("div", { className: "fw-bold text-dark small", text: comment.employee_name }),
              el("div", {
                className: "text-muted",
                style: "font-size: 0.76rem;",
                text: `${formatDateTime(comment.created_at)}${edited ? " · edited" : ""}`
              })
            ])
          ])
        ]),
        el("div", { className: `comment-body${comment.is_deleted ? " fst-italic text-muted" : ""}`, text: comment.content }),
        actions.length ? el("div", { className: "comment-actions" }, actions) : null
      ];

      // Inline Edit Form (auto on same browser; asks for PIN on other browsers/devices)
      if (state.activeEditFor === comment.id) {
        const ta = el("textarea", { className: "form-control form-control-sm", rows: "3", maxlength: "2000", required: true });
        ta.value = comment.content;
        const pinInput = el("input", {
          type: "password",
          className: "form-control form-control-sm mb-2",
          placeholder: "Enter Edit/Delete PIN used for this comment *",
          required: true,
          autocomplete: "current-password"
        });
        const msg = el("div", { className: "d-none mt-2", role: "alert" });
        const saveBtn = el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Save Changes" });

        children.push(
          el("form", {
            className: "comment-inline-form",
            onSubmit: async (e) => {
              e.preventDefault();
              saveBtn.disabled = true;
              msg.className = "d-none";
              const headers = {};
              if (savedToken) headers["X-Abhilekh-Owner-Token"] = savedToken;
              if (!savedToken) headers["X-Abhilekh-Edit-Pin"] = pinInput.value.trim();

              try {
                await apiRequest(`/api/comments/${encodeURIComponent(comment.id)}`, {
                  method: "PATCH",
                  headers,
                  json: { content: ta.value.trim() }
                });
                state.activeEditFor = null;
                state.page = 1;
                await loadComments(false);
              } catch (err) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = err.message || "Unable to update comment.";
              } finally {
                saveBtn.disabled = false;
              }
            }
          }, [
            el("div", { className: "small fw-semibold mb-1", text: savedToken ? "Edit Comment" : "Edit Comment (PIN required on this device)" }),
            !savedToken ? pinInput : null,
            ta,
            msg,
            el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
              el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: () => { state.activeEditFor = null; renderComments(); } }),
              saveBtn
            ])
          ].filter(Boolean))
        );
      }

      // Inline Delete Confirmation (auto on same browser; asks for PIN on other browsers/devices)
      if (state.activeDeleteFor === comment.id) {
        const pinInput = el("input", {
          type: "password",
          className: "form-control form-control-sm mb-2",
          placeholder: "Enter Edit/Delete PIN used for this comment *",
          required: true,
          autocomplete: "current-password"
        });
        const msg = el("div", { className: "d-none mt-2", role: "alert" });
        const delBtn = el("button", { type: "submit", className: "btn btn-danger btn-sm", text: "Confirm Delete" });

        children.push(
          el("form", {
            className: "comment-inline-form",
            onSubmit: async (e) => {
              e.preventDefault();
              delBtn.disabled = true;
              msg.className = "d-none";
              const headers = {};
              if (savedToken) headers["X-Abhilekh-Owner-Token"] = savedToken;
              if (!savedToken) headers["X-Abhilekh-Edit-Pin"] = pinInput.value.trim();

              try {
                await apiRequest(`/api/comments/${encodeURIComponent(comment.id)}`, {
                  method: "DELETE",
                  headers
                });
                deleteOwnerToken(COMMENT_OWNERS_KEY, comment.id);
                state.activeDeleteFor = null;
                state.page = 1;
                await loadComments(false);
              } catch (err) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = err.message || "Unable to delete comment.";
              } finally {
                delBtn.disabled = false;
              }
            }
          }, [
            el("div", { className: "small fw-semibold text-danger mb-2", text: savedToken ? "Delete this comment?" : "Enter Edit/Delete PIN to delete this comment:" }),
            !savedToken ? pinInput : null,
            msg,
            el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
              el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: () => { state.activeDeleteFor = null; renderComments(); } }),
              delBtn
            ])
          ].filter(Boolean))
        );
      }

      // Inline Reply / Sub-comment Form (works on comments AND nested replies!)
      if (state.activeReplyFor === comment.id) {
        const nameInput = el("input", {
          type: "text",
          className: "form-control form-control-sm",
          placeholder: "Your name *",
          value: getSavedName(),
          required: true,
          minlength: "2",
          maxlength: "100"
        });
        const pinInput = el("input", {
          type: "password",
          className: "form-control form-control-sm",
          placeholder: "Edit/Delete PIN (4+ chars) *",
          required: true,
          minlength: "4",
          maxlength: "64",
          autocomplete: "new-password"
        });
        const ta = el("textarea", {
          className: "form-control form-control-sm",
          rows: "2",
          placeholder: `Reply to ${comment.employee_name}…`,
          maxlength: "2000",
          required: true
        });
        const msg = el("div", { className: "d-none mt-2", role: "alert" });
        const replyBtn = el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Post Reply" });
        const reqId = makeClientRequestId();

        children.push(
          el("form", {
            className: "comment-inline-form",
            onSubmit: async (e) => {
              e.preventDefault();
              const authorName = nameInput.value.trim();
              const editPin = pinInput.value.trim();
              const content = ta.value.trim();
              if (authorName.length < 2 || editPin.length < 4 || content.length < 2) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = "Please enter your name, a 4+ char Edit/Delete PIN, and reply text.";
                return;
              }
              replyBtn.disabled = true;
              try {
                const res = await apiRequest(`/api/blogs/${encodeURIComponent(slug)}/comments`, {
                  method: "POST",
                  json: {
                    authorName,
                    editPin,
                    content,
                    parentId: comment.id,
                    clientRequestId: reqId
                  }
                });
                if (res.ownerToken && res.comment?.id) {
                  saveOwnerToken(COMMENT_OWNERS_KEY, res.comment.id, res.ownerToken);
                }
                saveDisplayName(authorName);
                state.activeReplyFor = null;
                state.page = 1;
                await loadComments(false);
              } catch (err) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = err.message || "Unable to post reply.";
              } finally {
                replyBtn.disabled = false;
              }
            }
          }, [
            el("div", { className: "row g-2 mb-2" }, [
              el("div", { className: "col-sm-6" }, [nameInput]),
              el("div", { className: "col-sm-6" }, [pinInput])
            ]),
            ta,
            msg,
            el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
              el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: () => { state.activeReplyFor = null; renderComments(); } }),
              replyBtn
            ])
          ])
        );
      }

      // Inline Report Form
      if (state.activeReportFor === comment.id) {
        const reasonInput = el("input", { type: "text", className: "form-control form-control-sm", placeholder: "Briefly describe why you are reporting this comment", maxlength: "400", required: true });
        const msg = el("div", { className: "d-none mt-2", role: "alert" });
        children.push(
          el("form", {
            className: "comment-inline-form",
            onSubmit: async (e) => {
              e.preventDefault();
              try {
                const res = await apiRequest(`/api/comments/${encodeURIComponent(comment.id)}/report`, {
                  method: "POST",
                  json: { reason: reasonInput.value.trim() }
                });
                msg.className = "blog-feedback blog-feedback--success mt-2";
                msg.textContent = res.message || "Comment reported.";
                window.setTimeout(() => {
                  state.activeReportFor = null;
                  renderComments();
                }, 1400);
              } catch (err) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = err.message || "Unable to submit report.";
              }
            }
          }, [
            el("label", { className: "small fw-semibold mb-1", text: "Report Comment" }),
            reasonInput,
            msg,
            el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
              el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: () => { state.activeReportFor = null; renderComments(); } }),
              el("button", { type: "submit", className: "btn btn-outline-danger btn-sm", text: "Submit Report" })
            ])
          ])
        );
      }

      // Recursively render unlimited nested sub-comments
      if (Array.isArray(comment.replies) && comment.replies.length > 0) {
        children.push(el("div", { className: "comment-replies" }, comment.replies.map(renderCommentNode)));
      }

      return el("div", { className: `comment-card${comment.is_deleted ? " comment-card--deleted" : ""}` }, children.filter(Boolean));
    }

    function renderComments() {
      headingCount.textContent = state.totalComments > 0 ? `(${state.totalComments})` : "";
      if (!state.items.length) {
        listHost.replaceChildren(
          el("div", { className: "p-4 text-center bg-light border rounded-3 text-muted small" }, [
            "No comments yet. Be the first to share a thought or ask a question!"
          ])
        );
      } else {
        listHost.replaceChildren(...state.items.map(renderCommentNode));
      }
      loadMoreBtn.classList.toggle("d-none", !state.hasMore);
    }

    async function loadComments(append) {
      try {
        const data = await apiGet(`/api/blogs/${encodeURIComponent(slug)}/comments?page=${state.page}&limit=${cfg.commentsPageSize}`);
        state.items = append ? state.items.concat(data.items || []) : data.items || [];
        state.totalTop = data.pagination?.total || 0;
        state.totalComments = data.pagination?.totalComments || 0;
        state.hasMore = Boolean(data.pagination?.hasMore);
        renderComments();
      } catch {
        listHost.replaceChildren(
          el("div", { className: "small text-muted p-3 bg-light border rounded-3", text: "Unable to load discussions right now." })
        );
      }
    }

    renderComposer();
    loadComments(false);
  }

  // Native PIN / Delete Confirmation Dialog for Blog Posts (Option 3)
  function openBlogAuthDialog({ title, description, confirmLabel, danger = false, requirePin, onConfirm }) {
    const dialog = el("dialog", { className: "blog-modal", "aria-label": title });
    const pinInput = el("input", {
      type: "password",
      className: "form-control",
      placeholder: "Enter the Edit/Delete PIN set when publishing",
      required: requirePin,
      autocomplete: "current-password"
    });
    const feedback = el("div", { className: "d-none mb-3", role: "alert" });
    const submitBtn = el("button", {
      type: "submit",
      className: `btn ${danger ? "btn-danger" : "btn-primary"}`,
      text: confirmLabel
    });

    const close = () => {
      dialog.close();
      dialog.remove();
    };

    const form = el("form", {
      className: "d-grid gap-3",
      onSubmit: async (e) => {
        e.preventDefault();
        submitBtn.disabled = true;
        feedback.className = "d-none";
        try {
          await onConfirm(requirePin ? pinInput.value.trim() : "");
          close();
        } catch (err) {
          feedback.className = "blog-feedback blog-feedback--error mb-1";
          feedback.textContent = err.message || "Verification failed.";
        } finally {
          submitBtn.disabled = false;
        }
      }
    }, [
      el("p", { className: "small text-body mb-0", text: description }),
      requirePin
        ? el("div", {}, [
            el("label", { className: "form-label small fw-semibold", text: "Edit / Delete PIN" }),
            pinInput
          ])
        : null,
      feedback,
      el("div", { className: "d-flex justify-content-end gap-2 pt-2 border-top" }, [
        el("button", { type: "button", className: "btn btn-outline-secondary", text: "Cancel", onClick: close }),
        submitBtn
      ])
    ].filter(Boolean));

    dialog.append(
      el("div", { className: "blog-modal-head" }, [
        el("h2", { className: "h5 mb-0", text: title }),
        el("button", { type: "button", className: "btn btn-sm btn-outline-secondary", text: "Close", onClick: close })
      ]),
      el("div", { className: "blog-modal-body" }, [form])
    );
    dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });
    document.body.append(dialog);
    dialog.showModal();
    if (requirePin) pinInput.focus();
  }

  // =========================================================================
  // Individual Blog Article Page (/learning/blogs/:slug)
  // =========================================================================
  async function initArticlePage(rootEl) {
    let slug = new URLSearchParams(location.search).get("slug") || "";
    if (!slug) {
      const m = location.pathname.match(/\/learning\/blogs\/([a-z0-9-]+)$/i);
      if (m) slug = m[1];
    }

    if (!slug) {
      renderOfflineState(rootEl, "Article not specified", "Select a published blog from the Blogs & Updates listing.");
      return;
    }

    try {
      const data = await apiGet(`/api/blogs/${encodeURIComponent(slug)}`);
      const article = data.article;

      document.title = `${article.title} — Blogs & Updates | Abhilekh`;
      const descMeta = document.querySelector('meta[name="description"]');
      if (descMeta && article.excerpt) descMeta.setAttribute("content", article.excerpt);

      const crumbTitle = document.getElementById("articleBreadcrumbTitle");
      if (crumbTitle) crumbTitle.textContent = article.title;

      const shareUrl = location.href;
      const shareText = `${article.title} — Abhilekh`;

      const savedBlogToken = getOwnerToken(BLOG_OWNERS_KEY, article.blog_id);
      const editPostBtn = el("button", {
        type: "button",
        className: "article-icon-btn",
        "aria-label": "Edit post",
        title: savedBlogToken ? "Edit post" : "Edit post (PIN required)",
        onClick: () => {
          if (savedBlogToken) {
            openEditBlogDialog(article, { ownerToken: savedBlogToken });
            return;
          }
          openBlogAuthDialog({
            title: "Verify Post PIN to Edit",
            description: "You're viewing this post from another browser or device. Enter the Edit/Delete PIN set when publishing to unlock editing.",
            confirmLabel: "Unlock Editor",
            requirePin: true,
            onConfirm: async (pin) => {
              await apiRequest(`/api/blogs/${encodeURIComponent(article.slug)}/verify-ownership`, {
                method: "POST",
                headers: { "X-Abhilekh-Edit-Pin": pin }
              });
              openEditBlogDialog(article, { editPin: pin });
            }
          });
        }
      }, [el("i", { className: "fas fa-pen", "aria-hidden": "true" })]);

      const deletePostBtn = el("button", {
        type: "button",
        className: "article-icon-btn article-icon-btn--danger",
        "aria-label": "Delete post",
        title: savedBlogToken ? "Delete post" : "Delete post (PIN required)",
        onClick: () => {
          openBlogAuthDialog({
            title: "Delete Blog Article",
            description: savedBlogToken
              ? `Permanently delete "${article.title}" along with its gallery photos and comments? This cannot be undone.`
              : `Enter the Edit/Delete PIN set when publishing to permanently delete "${article.title}".`,
            confirmLabel: "Delete Permanently",
            danger: true,
            requirePin: !savedBlogToken,
            onConfirm: async (pin) => {
              const headers = {};
              if (savedBlogToken) headers["X-Abhilekh-Owner-Token"] = savedBlogToken;
              else headers["X-Abhilekh-Edit-Pin"] = pin;
              await apiRequest(`/api/blogs/${encodeURIComponent(article.slug)}`, {
                method: "DELETE",
                headers
              });
              deleteOwnerToken(BLOG_OWNERS_KEY, article.blog_id);
              const backHref = API_BASE && !location.origin.startsWith(API_BASE) ? `${API_BASE}/learning/blogs` : "/learning/blogs";
              location.href = backHref;
            }
          });
        }
      }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" })]);

      // Anchored Share Menu (Copy Link & Email)
      const shareCopyLabel = el("span", { text: "Copy Link" });
      const shareCopyIcon = el("i", { className: "fas fa-link", "aria-hidden": "true" });
      const closeShareMenu = () => {
        shareMenu.classList.add("d-none");
        shareBtn.setAttribute("aria-expanded", "false");
      };

      const shareCopyItem = el("button", {
        type: "button",
        className: "share-menu-item",
        role: "menuitem",
        onClick: async () => {
          try {
            await navigator.clipboard.writeText(shareUrl);
            shareCopyIcon.className = "fas fa-check text-success";
            shareCopyLabel.textContent = "Link Copied!";
          } catch {
            shareCopyLabel.textContent = "Copy manually";
          }
          window.setTimeout(() => {
            shareCopyIcon.className = "fas fa-link";
            shareCopyLabel.textContent = "Copy Link";
            closeShareMenu();
          }, 1100);
        }
      }, [shareCopyIcon, shareCopyLabel]);

      const shareEmailItem = el("a", {
        href: `mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareUrl)}`,
        className: "share-menu-item",
        role: "menuitem",
        onClick: () => closeShareMenu()
      }, [el("i", { className: "fas fa-envelope", "aria-hidden": "true" }), el("span", { text: "Email" })]);

      const shareMenu = el("div", { className: "share-menu d-none", role: "menu", "aria-label": "Share options" }, [
        shareCopyItem,
        shareEmailItem
      ]);

      const shareBtn = el("button", {
        type: "button",
        className: "article-icon-btn",
        "aria-label": "Share article",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        title: "Share article",
        onClick: (e) => {
          e.stopPropagation();
          const willOpen = shareMenu.classList.contains("d-none");
          shareMenu.classList.toggle("d-none", !willOpen);
          shareBtn.setAttribute("aria-expanded", String(willOpen));
        }
      }, [el("i", { className: "fas fa-share-alt", "aria-hidden": "true" })]);

      const shareWrap = el("div", { className: "share-menu-wrap" }, [shareBtn, shareMenu]);
      document.addEventListener("click", (e) => {
        if (!shareWrap.contains(e.target)) closeShareMenu();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !shareMenu.classList.contains("d-none")) {
          closeShareMenu();
          shareBtn.focus();
        }
      });

      const header = el("header", { className: "article-header" }, [
        el("span", { className: "blog-cat-badge", text: article.category || "Updates" }),
        el("h1", { className: "article-title", text: article.title }),
        makeTagRow(article.tags, null, 10),
        el("div", { className: "article-author-bar" }, [
          el("div", { className: "article-author-info" }, [
            el("span", { className: "article-author-avatar", text: initials(article.author_name), "aria-hidden": "true" }),
            el("div", { className: "article-author-text" }, [
              el("div", { className: "fw-bold text-dark text-truncate", text: article.author_name || "Abhilekh Team" }),
              el("div", { className: "small text-muted text-truncate", text: `Published ${formatDate(article.published_at)} · ${article.blog_id} · ${Number(article.view_count || 0)} view${Number(article.view_count || 0) === 1 ? "" : "s"}` })
            ])
          ]),
          el("div", { className: "article-icon-actions", "aria-label": "Article actions" }, [
            editPostBtn,
            deletePostBtn,
            shareWrap
          ])
        ])
      ]);

      const cover = article.cover_image_url
        ? el("div", { className: "article-cover" }, [el("img", { src: resolveAssetUrl(article.cover_image_url), fetchpriority: "high", alt: article.title })])
        : null;

      const prose = el("div", { className: "article-prose" });
      prose.append(buildSafeFragment(article.content_html));

      const sections = [header, cover, prose].filter(Boolean);

      if (Array.isArray(article.images) && article.images.length > 0) {
        const lightbox = el("dialog", { className: "lightbox-dialog", "aria-label": "Image preview" });
        const lbImg = el("img", { alt: "" });
        const lbCaption = el("span", { className: "small text-white-50" });
        const lbClose = el("button", { type: "button", className: "btn btn-sm btn-outline-light", text: "Close", onClick: () => lightbox.close() });
        lightbox.append(lbImg, el("div", { className: "lightbox-foot" }, [lbCaption, lbClose]));
        lightbox.addEventListener("click", (e) => { if (e.target === lightbox) lightbox.close(); });

        const galleryTiles = article.images.map((img) => {
          const url = resolveAssetUrl(img.image_url);
          return el(
            "button",
            {
              type: "button",
              className: "gallery-tile",
              onClick: () => {
                lbImg.src = url;
                lbImg.alt = img.alt_text || article.title;
                lbCaption.textContent = img.image_caption || img.image_filename || "";
                lightbox.showModal();
              }
            },
            [
              el("img", { src: url, loading: "lazy", alt: img.alt_text || article.title }),
              img.image_caption || img.image_filename
                ? el("div", { className: "gallery-tile-caption", text: img.image_caption || img.image_filename })
                : null
            ].filter(Boolean)
          );
        });

        sections.push(
          el("section", { className: "mt-5 pt-4 border-top" }, [
            el("h2", { className: "h4 mb-3" }, [
              el("i", { className: "fas fa-images text-primary me-2", "aria-hidden": "true" }),
              `Project Photographs (${article.images.length})`
            ]),
            el("div", { className: "article-gallery" }, galleryTiles),
            lightbox
          ])
        );
      }

      const commentsMount = el("div");
      sections.push(commentsMount);

      sections.push(
        el("div", { className: "mt-5 pt-4 border-top d-flex flex-wrap justify-content-between gap-2" }, [
          el("a", { href: "/learning/blogs", className: "btn btn-soft" }, [el("i", { className: "fas fa-arrow-left", "aria-hidden": "true" }), " Back to Blogs & Updates"]),
          el("a", { href: "/learning", className: "btn btn-outline-primary" }, "Overview")
        ])
      );

      rootEl.replaceChildren(el("article", { className: "article-shell" }, sections));
      mountCommentsSection(commentsMount, article.slug);

      const relatedEl = document.getElementById("articleRelated");
      if (relatedEl && Array.isArray(article.related) && article.related.length > 0) {
        relatedEl.replaceChildren(
          el("section", { className: "section-block section-block--surface" }, [
            el("div", { className: "container" }, [
              el("span", { className: "section-eyebrow", text: "Continue Reading" }),
              el("h2", { className: "h3 mb-4", text: "Related Articles" }),
              el("div", { className: "row g-4" }, article.related.map((r) => buildBlogCard(r, false)))
            ])
          ])
        );
      }
    } catch (err) {
      const msg =
        err && err.status === 404
          ? "This article either does not exist or could not be found."
          : "Unable to connect to the Abhilekh Blog API right now.";
      renderOfflineState(rootEl, "Article unavailable", msg);
    }
  }

  function rewriteCrossOriginLinks() {
    if (!API_BASE || location.protocol === "file:" || location.origin.startsWith(API_BASE)) return;
    document.querySelectorAll('a[href="/learning/blogs"], a[href="/learning"]').forEach((a) => {
      a.setAttribute("href", `${API_BASE}${a.getAttribute("href")}`);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    rewriteCrossOriginLinks();
    initSubmitTriggers();

    const homePreview = document.querySelector("[data-blog-home-preview]");
    if (homePreview) initHomePreview(homePreview);
    const topCarousel = document.querySelector("[data-blog-top-carousel]");
    if (topCarousel) initTopCarousel(topCarousel);
    const learningPreview = document.querySelector("[data-blog-learning-preview]");
    if (learningPreview) initLearningPreview(learningPreview);
    const listing = document.querySelector("[data-blog-listing]");
    if (listing) initBlogListing(listing);
    const article = document.querySelector("[data-blog-article]");
    if (article) initArticlePage(article);
  });
})();
