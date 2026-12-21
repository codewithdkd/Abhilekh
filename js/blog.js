/**
 * Abhilekh — Blogs & Updates Frontend Module (v2)
 * Features:
 *  - 100% public reading: browse, search, filter, read articles, view galleries & discussions WITHOUT login.
 *  - Lazy company-email (@shapoorji.com) OTP auth modal triggered ONLY on contribute actions:
 *      Submit a Blog, Add Comment, Reply, Edit, Delete, Report.
 *  - Auto-resumes the exact pending action after OTP verification.
 *  - 15-day server-managed HttpOnly session cookie (never localStorage), visible auth chip & Logout button.
 *  - Multi-photograph blog submission with client-side canvas compression, previews, captions, remove/replace, and auto-publish.
 *  - Threaded comments & replies with owner-only edit/delete, reporting, pagination, and duplicate-submit protection.
 *  - Strictly XSS-safe rendering via createElement/textContent/replaceChildren + allowlist DOMParser sanitizer.
 */
(function () {
  "use strict";

  const cfg = Object.assign(
    {
      apiBaseUrl: "",
      allowedDomain: "shapoorji.com",
      pageSize: 6,
      commentsPageSize: 10,
      maxImages: 10,
      maxImageBytes: 680 * 1024
    },
    window.ABHILEKH_BLOG_CONFIG || {}
  );
  const API_BASE = String(cfg.apiBaseUrl || "").replace(/\/+$/, "");

  const ALLOWED_TAGS = new Set([
    "P", "BR", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI", "BLOCKQUOTE", "H2", "H3", "H4", "A", "HR"
  ]);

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

  // Shared client session state (hydrated via HttpOnly cookie check /api/auth/me — NEVER localStorage)
  const authState = {
    checked: false,
    authenticated: false,
    employee: null
  };
  let authListeners = [];
  let cachedCategories = null;

  function onAuthChange(fn) {
    authListeners.push(fn);
  }

  function notifyAuthChange() {
    authListeners.forEach((fn) => fn(authState));
    renderAuthBars();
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

  function buildSafeFragment(rawHtml) {
    const frag = document.createDocumentFragment();
    const doc = new DOMParser().parseFromString(String(rawHtml || ""), "text/html");

    function cloneNodeSafe(src) {
      if (src.nodeType === Node.TEXT_NODE) return document.createTextNode(src.textContent || "");
      if (src.nodeType !== Node.ELEMENT_NODE) return null;
      if (!ALLOWED_TAGS.has(src.tagName)) {
        const sub = document.createDocumentFragment();
        for (const child of src.childNodes) {
          const safeChild = cloneNodeSafe(child);
          if (safeChild) sub.append(safeChild);
        }
        return sub;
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
        err.code = data.code;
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
  // Auth Session Management (Cookie-backed, 15 days; ZERO localStorage tokens)
  // =========================================================================
  async function refreshSession() {
    try {
      const data = await apiGet("/api/auth/me");
      authState.authenticated = Boolean(data.authenticated && data.employee);
      authState.employee = data.employee || null;
    } catch {
      authState.authenticated = false;
      authState.employee = null;
    } finally {
      authState.checked = true;
      notifyAuthChange();
    }
    return authState;
  }

  async function logoutSession() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear local UI state even if network blips
    }
    authState.authenticated = false;
    authState.employee = null;
    notifyAuthChange();
  }

  function renderAuthBars() {
    document.querySelectorAll("[data-blog-auth-bar]").forEach((bar) => {
      if (!authState.authenticated || !authState.employee) {
        bar.replaceChildren();
        return;
      }
      const display = authState.employee.name || authState.employee.email;
      const chip = el("div", { className: "auth-chip", title: `Verified as ${authState.employee.email}` }, [
        el("i", { className: "fas fa-check-circle", "aria-hidden": "true" }),
        el("span", { className: "auth-chip-label", text: display }),
        el("button", {
          type: "button",
          className: "auth-chip-logout",
          text: "Logout",
          onClick: () => logoutSession()
        })
      ]);
      bar.replaceChildren(chip);
    });
  }

  // =========================================================================
  // Company Email OTP Verification Modal (Lazy — ONLY triggered on contribute)
  // =========================================================================
  let otpDialog = null;
  let otpPendingAction = null;
  let otpCooldownTimer = null;

  function ensureOtpDialog() {
    if (otpDialog) return otpDialog;

    const dialog = el("dialog", {
      id: "blogOtpDialog",
      className: "blog-modal",
      "aria-label": "Company email OTP verification"
    });

    const titleEl = el("h2", { className: "h5 mb-0", text: "Verify Company Email" });
    const closeBtn = el("button", {
      type: "button",
      className: "btn btn-sm btn-outline-secondary",
      text: "Close",
      "aria-label": "Close verification dialog",
      onClick: () => {
        otpPendingAction = null;
        dialog.close();
      }
    });

    const head = el("div", { className: "blog-modal-head" }, [
      el("div", { className: "d-flex align-items-center gap-2" }, [
        el("i", { className: "fas fa-shield-alt text-primary", "aria-hidden": "true" }),
        titleEl
      ]),
      closeBtn
    ]);

    const body = el("div", { className: "blog-modal-body" });
    const feedback = el("div", { className: "mb-3 d-none", role: "alert" });

    // Step 1: Email entry
    const emailInput = el("input", {
      type: "email",
      id: "otpEmailInput",
      className: "form-control",
      placeholder: `your.name@${cfg.allowedDomain}`,
      autocomplete: "email",
      required: true
    });
    const sendBtn = el("button", {
      type: "submit",
      className: "btn btn-primary w-100",
      text: "Send Verification Code"
    });
    const step1 = el(
      "form",
      {
        className: "d-grid gap-3",
        onSubmit: async (e) => {
          e.preventDefault();
          await handleSendOtp();
        }
      },
      [
        el("p", {
          className: "small text-body mb-0",
          text: `Public browsing needs no login. To contribute blogs or join discussions, verify your @${cfg.allowedDomain} email with a 6-digit OTP. Your session lasts 15 days.`
        }),
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", for: "otpEmailInput", text: "Company Email Address" }),
          emailInput
        ]),
        sendBtn
      ]
    );

    // Step 2: OTP entry
    const otpInput = el("input", {
      type: "text",
      id: "otpCodeInput",
      className: "form-control otp-input",
      inputmode: "numeric",
      autocomplete: "one-time-code",
      maxlength: "6",
      placeholder: "••••••",
      required: true
    });
    const verifyBtn = el("button", {
      type: "submit",
      className: "btn btn-primary w-100",
      text: "Verify & Continue"
    });
    const resendBtn = el("button", {
      type: "button",
      className: "btn btn-soft btn-sm",
      disabled: true,
      text: "Resend Code",
      onClick: async () => {
        await handleSendOtp();
      }
    });
    const changeEmailBtn = el("button", {
      type: "button",
      className: "btn btn-link btn-sm text-decoration-none p-0",
      text: "Change email",
      onClick: () => {
        step2.classList.add("d-none");
        step1.classList.remove("d-none");
        setFeedback("");
        emailInput.focus();
      }
    });
    const sentToLabel = el("p", { className: "small text-body mb-0" });

    const step2 = el(
      "form",
      {
        className: "d-grid gap-3 d-none",
        onSubmit: async (e) => {
          e.preventDefault();
          await handleVerifyOtp();
        }
      },
      [
        sentToLabel,
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", for: "otpCodeInput", text: "6-Digit Verification Code" }),
          otpInput
        ]),
        verifyBtn,
        el("div", { className: "d-flex align-items-center justify-content-between" }, [changeEmailBtn, resendBtn])
      ]
    );

    function setFeedback(msg, kind = "error") {
      if (!msg) {
        feedback.className = "mb-3 d-none";
        feedback.textContent = "";
        return;
      }
      feedback.className = `blog-feedback blog-feedback--${kind} mb-3`;
      feedback.textContent = msg;
    }

    function startCooldown(seconds = 60) {
      window.clearInterval(otpCooldownTimer);
      let left = Number(seconds) || 60;
      resendBtn.disabled = true;
      resendBtn.textContent = `Resend in ${left}s`;
      otpCooldownTimer = window.setInterval(() => {
        left -= 1;
        if (left <= 0) {
          window.clearInterval(otpCooldownTimer);
          resendBtn.disabled = false;
          resendBtn.textContent = "Resend Code";
        } else {
          resendBtn.textContent = `Resend in ${left}s`;
        }
      }, 1000);
    }

    async function handleSendOtp() {
      const email = emailInput.value.trim().toLowerCase();
      if (!email.endsWith(`@${cfg.allowedDomain}`)) {
        setFeedback(`Please enter a valid @${cfg.allowedDomain} company email address.`);
        return;
      }
      sendBtn.disabled = true;
      resendBtn.disabled = true;
      setFeedback("Sending verification code…", "info");
      try {
        const res = await apiRequest("/api/auth/request-otp", {
          method: "POST",
          json: { email }
        });
        sentToLabel.replaceChildren(
          "We sent a 6-digit code to ",
          el("strong", { text: email }),
          ". It expires in 5 minutes."
        );
        step1.classList.add("d-none");
        step2.classList.remove("d-none");
        otpInput.value = "";
        setFeedback(res.message || "Verification code sent.", "success");
        startCooldown(res.cooldownSeconds || 60);
        otpInput.focus();
      } catch (err) {
        setFeedback(err.message || "Unable to send OTP.");
        if (err.retryAfterSeconds) startCooldown(err.retryAfterSeconds);
      } finally {
        sendBtn.disabled = false;
      }
    }

    async function handleVerifyOtp() {
      const email = emailInput.value.trim().toLowerCase();
      const otp = otpInput.value.replace(/\D/g, "").slice(0, 6);
      if (otp.length !== 6) {
        setFeedback("Enter the 6-digit numeric verification code from your email.");
        return;
      }
      verifyBtn.disabled = true;
      setFeedback("Verifying code…", "info");
      try {
        const data = await apiRequest("/api/auth/verify-otp", {
          method: "POST",
          json: { email, otp }
        });
        authState.authenticated = true;
        authState.employee = data.employee;
        authState.checked = true;
        notifyAuthChange();
        window.clearInterval(otpCooldownTimer);

        const pending = otpPendingAction;
        otpPendingAction = null;
        dialog.close();
        if (typeof pending === "function") {
          pending(data.employee);
        }
      } catch (err) {
        setFeedback(err.message || "Verification failed.");
      } finally {
        verifyBtn.disabled = false;
      }
    }

    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) {
        otpPendingAction = null;
        dialog.close();
      }
    });

    body.append(feedback, step1, step2);
    dialog.append(head, body);
    document.body.append(dialog);
    otpDialog = { dialog, emailInput, step1, step2, setFeedback };
    return otpDialog;
  }

  async function requireVerifiedEmployee(onVerified) {
    if (!authState.checked) {
      await refreshSession();
    }
    if (authState.authenticated && authState.employee) {
      onVerified(authState.employee);
      return;
    }
    const modal = ensureOtpDialog();
    otpPendingAction = onVerified;
    modal.step2.classList.add("d-none");
    modal.step1.classList.remove("d-none");
    modal.setFeedback("");
    if (typeof modal.dialog.showModal === "function") modal.dialog.showModal();
    else modal.dialog.setAttribute("open", "");
    modal.emailInput.focus();
  }

  // =========================================================================
  // Client-Side Image Compression (keeps images crisp & <= 600 KB for Firestore)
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

  // =========================================================================
  // Blog Submission & Auto-Publish Modal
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

  function ensureSubmitDialog() {
    if (submitDialogState) return submitDialogState;

    const dialog = el("dialog", {
      id: "blogSubmitDialog",
      className: "blog-modal blog-modal--wide",
      "aria-label": "Submit a blog article"
    });

    const closeBtn = el("button", {
      type: "button",
      className: "btn btn-sm btn-outline-secondary",
      text: "Close",
      onClick: () => dialog.close()
    });

    const head = el("div", { className: "blog-modal-head" }, [
      el("div", { className: "d-flex align-items-center gap-2" }, [
        el("i", { className: "fas fa-pen-nib text-primary", "aria-hidden": "true" }),
        el("h2", { className: "h5 mb-0", text: "Publish a Blog Article" })
      ]),
      closeBtn
    ]);

    const body = el("div", { className: "blog-modal-body" });
    const feedback = el("div", { className: "mb-3 d-none", role: "alert" });
    const successPane = el("div", { className: "d-none text-center py-3" });

    const nameInput = el("input", { type: "text", id: "blogAuthorName", className: "form-control", required: true, maxlength: "100", placeholder: "Your full name" });
    const emailReadonly = el("input", { type: "email", id: "blogAuthorEmail", className: "form-control bg-light", readOnly: true, disabled: true });
    const titleInput = el("input", { type: "text", id: "blogTitleInput", className: "form-control", required: true, minlength: "5", maxlength: "160", placeholder: "Clear headline for your project story or update" });
    const catSelect = el("select", { id: "blogCategorySelect", className: "form-select", required: true });
    const descInput = el("textarea", { id: "blogShortDesc", className: "form-control", rows: "2", required: true, minlength: "15", maxlength: "320", placeholder: "Concise 1–2 sentence summary shown on blog cards" });
    const contentInput = el("textarea", { id: "blogContentInput", className: "form-control", rows: "7", required: true, minlength: "40", maxlength: "40000", placeholder: "Write your full article here. Use blank lines for paragraphs, '- ' for bullet points, '## ' for subheadings, and **bold** for emphasis." });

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
    let selectedPhotos = []; // { file, previewUrl, caption }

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
        el("i", { className: "fas fa-cloud-upload-alt fa-2x text-primary mb-2", "aria-hidden": "true" }),
        el("div", { className: "fw-semibold text-dark small", text: "Click or drag photographs here to upload" }),
        el("div", { className: "small text-muted", text: `JPEG, PNG, WebP, or GIF · Up to ${cfg.maxImages} photos (auto-optimized before upload)` })
      ]
    );

    const publishBtn = el("button", { type: "submit", className: "btn btn-primary" }, [
      el("i", { className: "fas fa-rocket", "aria-hidden": "true" }),
      " Publish Immediately"
    ]);

    function setFeedback(msg, kind = "error") {
      if (!msg) {
        feedback.className = "mb-3 d-none";
        feedback.textContent = "";
        return;
      }
      feedback.className = `blog-feedback blog-feedback--${kind} mb-3`;
      feedback.textContent = msg;
    }

    function renderPreviews() {
      const cards = selectedPhotos.map((item, idx) => {
        const capInput = el("input", {
          type: "text",
          className: "form-control form-control-sm",
          placeholder: idx === 0 ? "Cover caption (optional)" : "Caption (optional)",
          value: item.caption,
          maxlength: "200",
          onInput: (e) => { item.caption = e.target.value; }
        });

        return el("div", { className: "upload-preview-card" }, [
          el("img", { src: item.previewUrl, alt: item.file.name }),
          el("div", { className: "upload-preview-meta" }, [
            el("div", { className: "small fw-semibold text-truncate", text: idx === 0 ? `Cover · ${item.file.name}` : item.file.name }),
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
      const files = Array.from(fileList);
      for (const f of files) {
        if (selectedPhotos.length >= cfg.maxImages) {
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
          if (!selectedPhotos.length) {
            setFeedback("Please upload at least one photograph before publishing.");
            return;
          }
          publishBtn.disabled = true;
          setFeedback("Uploading photographs and publishing your article…", "info");

          const fd = new FormData();
          fd.append("employeeName", nameInput.value.trim());
          fd.append("title", titleInput.value.trim());
          fd.append("category", catSelect.value);
          fd.append("shortDescription", descInput.value.trim());
          fd.append("content", contentInput.value.trim());
          fd.append("captions", JSON.stringify(selectedPhotos.map((p) => p.caption)));
          selectedPhotos.forEach((p) => fd.append("images", p.file, p.file.name));

          try {
            const res = await apiRequest("/api/blogs", {
              method: "POST",
              body: fd,
              timeoutMs: 45000
            });
            const publishedUrl = articleHref(res.article.slug, false);
            const absoluteDisplay = res.article.absoluteUrl || new URL(publishedUrl, location.origin).href;

            if (authState.employee) {
              authState.employee.name = nameInput.value.trim();
              notifyAuthChange();
            }

            // Reset form & previews
            selectedPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
            selectedPhotos = [];
            renderPreviews();
            titleInput.value = "";
            descInput.value = "";
            contentInput.value = "";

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
            successPane.replaceChildren(
              el("div", { className: "dir-state-icon mb-3", style: "background: var(--ak-live-bg); color: var(--ak-live-text);" }, [
                el("i", { className: "fas fa-check", "aria-hidden": "true" })
              ]),
              el("h3", { className: "h5 mb-2", text: "Your Blog Is Now Live!" }),
              el("p", {
                className: "small text-muted mb-3",
                text: res.confirmationEmailSent
                  ? `Article ${res.article.blog_id} has been published and a confirmation email was sent to ${authState.employee?.email || "your inbox"}.`
                  : `Article ${res.article.blog_id} has been published to the public Blogs & Updates archive.`
              }),
              el("div", { className: "p-2 bg-light border rounded small font-monospace mb-3 text-break", text: absoluteDisplay }),
              el("div", { className: "d-flex flex-wrap justify-content-center gap-2" }, [
                el("a", { href: publishedUrl, className: "btn btn-primary btn-sm" }, [
                  el("i", { className: "fas fa-external-link-alt", "aria-hidden": "true" }),
                  " View Published Article"
                ]),
                copyBtn,
                el("button", {
                  type: "button",
                  className: "btn btn-outline-secondary btn-sm",
                  text: "Done",
                  onClick: () => {
                    dialog.close();
                    location.reload();
                  }
                })
              ])
            );
            successPane.classList.remove("d-none");
          } catch (err) {
            if (err.status === 401) {
              dialog.close();
              requireVerifiedEmployee(() => openSubmitDialog());
              return;
            }
            setFeedback(err.message || "Unable to publish article.");
          } finally {
            publishBtn.disabled = false;
          }
        }
      },
      [
        el("div", { className: "row g-3" }, [
          el("div", { className: "col-md-6" }, [
            el("label", { className: "form-label small fw-semibold", for: "blogAuthorName", text: "Employee Name *" }),
            nameInput
          ]),
          el("div", { className: "col-md-6" }, [
            el("label", { className: "form-label small fw-semibold", for: "blogAuthorEmail", text: "Verified Company Email" }),
            emailReadonly
          ])
        ]),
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
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", for: "blogShortDesc", text: "Short Description *" }),
          descInput
        ]),
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", for: "blogContentInput", text: "Full Article Content *" }),
          contentInput
        ]),
        el("div", {}, [
          el("label", { className: "form-label small fw-semibold", text: "Photographs * (First photo becomes cover)" }),
          fileInput,
          replaceInput,
          dropzone,
          previewGrid
        ]),
        el("div", { className: "d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top" }, [
          el("span", { className: "small text-muted", text: "Published immediately to the public Blogs & Updates archive." }),
          el("div", { className: "d-flex gap-2" }, [
            el("button", { type: "button", className: "btn btn-outline-secondary", text: "Cancel", onClick: () => dialog.close() }),
            publishBtn
          ])
        ])
      ]
    );

    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });

    body.append(feedback, form, successPane);
    dialog.append(head, body);
    document.body.append(dialog);

    submitDialogState = { dialog, form, successPane, nameInput, emailReadonly, catSelect, setFeedback };
    return submitDialogState;
  }

  async function openSubmitDialog() {
    const state = ensureSubmitDialog();
    const cats = await loadCategoryOptions();
    state.catSelect.replaceChildren(...cats.map((c) => el("option", { value: c.slug, text: c.name })));
    state.nameInput.value = authState.employee?.name || "";
    state.emailReadonly.value = authState.employee?.email || "";
    state.setFeedback("");
    state.successPane.classList.add("d-none");
    state.form.classList.remove("d-none");
    if (typeof state.dialog.showModal === "function") state.dialog.showModal();
    else state.dialog.setAttribute("open", "");
    state.nameInput.focus();
  }

  function initSubmitTriggers() {
    document.querySelectorAll("[data-open-blog-submit]").forEach((btn) => {
      btn.addEventListener("click", () => requireVerifiedEmployee(() => openSubmitDialog()));
    });
    // Support deep link: /learning/blogs?action=submit
    if (new URLSearchParams(location.search).get("action") === "submit") {
      requireVerifiedEmployee(() => openSubmitDialog());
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

  function buildBlogCard(item, isRootPage = false) {
    const href = articleHref(item.slug, isRootPage);
    return el("div", { className: "col-md-6 col-lg-4" }, [
      el("article", { className: "blog-card" }, [
        el("a", { href, className: "text-decoration-none" }, [makeCardMedia(item.cover_image_url, item.title)]),
        el("div", { className: "blog-card-body" }, [
          el("span", { className: "blog-cat-badge", text: item.category || "Updates" }),
          el("h3", { className: "blog-card-title" }, [el("a", { href, text: item.title })]),
          el("p", { className: "blog-card-excerpt", text: item.excerpt || "" }),
          el("div", { className: "blog-meta-row mb-3" }, [
            el("span", {}, [el("i", { className: "fas fa-user me-1", "aria-hidden": "true" }), item.author_name || "Abhilekh Team"]),
            el("span", {}, [el("i", { className: "far fa-calendar-alt me-1", "aria-hidden": "true" }), formatDate(item.published_at)])
          ]),
          el("div", { className: "blog-card-foot" }, [
            el("a", { href, className: "btn btn-soft btn-sm" }, ["Read More ", el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })])
          ])
        ])
      ])
    ]);
  }

  function buildFeaturedCard(item, isRootPage = false) {
    const href = articleHref(item.slug, isRootPage);
    return el("article", { className: "blog-featured mb-4" }, [
      el("a", { href, className: "text-decoration-none d-block" }, [makeCardMedia(item.cover_image_url, item.title, "blog-featured-media h-100")]),
      el("div", { className: "blog-featured-body" }, [
        el("div", { className: "d-flex flex-wrap align-items-center gap-2 mb-3" }, [
          el("span", { className: "status-pill status-pill--live", text: "Featured Story" }),
          el("span", { className: "blog-cat-badge mb-0", text: item.category || "Updates" })
        ]),
        el("h2", { className: "blog-featured-title" }, [el("a", { href, text: item.title })]),
        el("p", { className: "text-body mb-4", text: item.excerpt || "" }),
        el("div", { className: "blog-meta-row mb-4" }, [
          el("span", {}, [el("i", { className: "fas fa-user me-1 text-primary", "aria-hidden": "true" }), item.author_name || "Abhilekh Team"]),
          el("span", {}, [el("i", { className: "far fa-calendar-alt me-1 text-primary", "aria-hidden": "true" }), formatDate(item.published_at)])
        ]),
        el("div", {}, [el("a", { href, className: "btn btn-primary" }, ["Read Full Article ", el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })])])
      ])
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
  // Learning Hub & Homepage Previews (Public, zero auth)
  // =========================================================================
  async function initLearningPreview(rootEl) {
    try {
      const data = await apiGet("/api/blogs?limit=3&page=1");
      if (!data.items || !data.items.length) {
        renderOfflineState(
          rootEl,
          "No published blogs yet",
          "Be the first @shapoorji.com contributor to publish a project update or engineering insight."
        );
        return;
      }
      rootEl.replaceChildren(el("div", { className: "row g-4" }, data.items.map((item) => buildBlogCard(item, true))));
    } catch {
      renderOfflineState(
        rootEl,
        "No published updates available right now",
        "Please check back shortly or click Submit a Blog to share a project update."
      );
    }
  }

  async function initHomePreview(rootEl) {
    try {
      const data = await apiGet("/api/blogs?limit=3&page=1");
      if (!data.items || !data.items.length) return;
      rootEl.replaceChildren(
        el("div", { className: "mt-5 pt-4 border-top" }, [
          el("div", { className: "d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3" }, [
            el("div", {}, [
              el("span", { className: "section-eyebrow mb-1", text: "Live From Newsroom" }),
              el("h3", { className: "h4 mb-0", text: "Latest Published Blogs & Updates" })
            ]),
            el("a", { href: "/learning/blogs", className: "btn btn-soft btn-sm" }, [
              "View All Blogs ",
              el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })
            ])
          ]),
          el("div", { className: "row g-4" }, data.items.map((item) => buildBlogCard(item, true)))
        ])
      );
    } catch {
      // Keep existing homepage Learning cards silently intact
    }
  }

  // =========================================================================
  // Full Blog Listing Page (/learning/blogs)
  // =========================================================================
  function initBlogListing() {
    const featuredEl = document.getElementById("blogFeatured");
    const gridEl = document.getElementById("blogGrid");
    const catsEl = document.getElementById("blogCategories");
    const searchInput = document.getElementById("blogSearchInput");
    const countEl = document.getElementById("blogResultCount");
    const loadMoreBtn = document.getElementById("blogLoadMore");

    const params = new URLSearchParams(location.search);
    const state = {
      category: params.get("category") || "all",
      search: params.get("search") || "",
      page: 1,
      items: [],
      loading: false
    };
    if (searchInput && state.search) searchInput.value = state.search;

    async function loadCategories() {
      if (!catsEl) return;
      try {
        const data = await apiGet("/api/blogs/categories");
        cachedCategories = data.categories || DEFAULT_CATEGORIES;
        catsEl.replaceChildren(
          el("button", { type: "button", className: "blog-cat-pill", "aria-pressed": String(state.category === "all"), onClick: () => selectCategory("all") }, ["All Categories"]),
          ...cachedCategories.map((c) =>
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
      if (state.search.trim()) qs.set("search", state.search.trim());

      try {
        const data = await apiGet(`/api/blogs?${qs.toString()}`);
        state.items = append ? state.items.concat(data.items || []) : data.items || [];

        const showFeatured = !state.search.trim() && state.category === "all" && data.featured && state.items.length > 0;
        if (featuredEl) {
          featuredEl.replaceChildren(...(showFeatured ? [buildFeaturedCard(data.featured, false)] : []));
        }

        const gridItems = showFeatured ? state.items.slice(1) : state.items;
        if (!state.items.length) {
          gridEl.replaceChildren(
            el("div", { className: "col-12" }, [
              el("div", { className: "dir-state bg-white border rounded-3" }, [
                el("div", { className: "dir-state-icon" }, [el("i", { className: "fas fa-search", "aria-hidden": "true" })]),
                el("h3", { className: "h6 mb-1", text: "No published articles found" }),
                el("p", { className: "small text-muted mb-3", text: "Try clearing your search or choosing another category." }),
                el("button", {
                  type: "button",
                  className: "btn btn-soft btn-sm",
                  text: "Reset Filters",
                  onClick: () => {
                    state.search = "";
                    if (searchInput) searchInput.value = "";
                    selectCategory("all");
                  }
                })
              ])
            ])
          );
        } else {
          gridEl.replaceChildren(...gridItems.map((item) => buildBlogCard(item, false)));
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

    loadCategories();
    fetchBlogs(false);
  }

  // =========================================================================
  // Threaded Comments & Discussions Module (Public read, OTP only on write)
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
      activeReportFor: null,
      composerOpen: false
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
          onClick: () =>
            requireVerifiedEmployee(() => {
              state.composerOpen = true;
              renderComposer();
              const ta = composerHost.querySelector("textarea");
              if (ta) ta.focus();
            })
        }, [el("i", { className: "fas fa-plus", "aria-hidden": "true" }), " Add Comment"])
      ]),
      composerHost,
      listHost,
      el("div", { className: "text-center" }, [loadMoreBtn])
    ]);

    container.replaceChildren(section);

    function renderComposer() {
      if (!authState.authenticated || !state.composerOpen) {
        composerHost.replaceChildren();
        return;
      }

      const nameInput = el("input", {
        type: "text",
        className: "form-control form-control-sm",
        placeholder: "Your display name",
        value: authState.employee?.name || "",
        maxlength: "100"
      });
      const textArea = el("textarea", {
        className: "form-control",
        rows: "3",
        placeholder: "Share your question, insight, or experience from this project…",
        required: true,
        minlength: "2",
        maxlength: "2000"
      });
      const msgEl = el("div", { className: "d-none mt-2", role: "alert" });
      const submitBtn = el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Post Comment" });
      let reqId = makeClientRequestId();

      const form = el(
        "form",
        {
          className: "comment-composer",
          onSubmit: async (e) => {
            e.preventDefault();
            const content = textArea.value.trim();
            if (content.length < 2) {
              msgEl.className = "blog-feedback blog-feedback--error mt-2";
              msgEl.textContent = "Please write at least 2 characters.";
              return;
            }
            submitBtn.disabled = true;
            msgEl.className = "d-none";
            try {
              await apiRequest(`/api/blogs/${encodeURIComponent(slug)}/comments`, {
                method: "POST",
                json: {
                  content,
                  employeeName: nameInput.value.trim(),
                  clientRequestId: reqId
                }
              });
              if (nameInput.value.trim() && authState.employee) {
                authState.employee.name = nameInput.value.trim();
                notifyAuthChange();
              }
              textArea.value = "";
              reqId = makeClientRequestId();
              state.composerOpen = false;
              state.page = 1;
              await loadComments(false);
            } catch (err) {
              if (err.status === 401) {
                requireVerifiedEmployee(() => renderComposer());
                return;
              }
              msgEl.className = "blog-feedback blog-feedback--error mt-2";
              msgEl.textContent = err.message || "Unable to post comment.";
            } finally {
              submitBtn.disabled = false;
            }
          }
        },
        [
          el("div", { className: "row g-2 mb-2 align-items-center" }, [
            el("div", { className: "col-sm-6" }, [nameInput]),
            el("div", { className: "col-sm-6 small text-muted text-sm-end", text: `Posting as ${authState.employee?.email || ""}` })
          ]),
          textArea,
          msgEl,
          el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
            el("button", {
              type: "button",
              className: "btn btn-outline-secondary btn-sm",
              text: "Cancel",
              onClick: () => {
                state.composerOpen = false;
                renderComposer();
              }
            }),
            submitBtn
          ])
        ]
      );
      composerHost.replaceChildren(form);
    }

    function renderCommentNode(comment) {
      const isOwner = Boolean(
        authState.authenticated &&
          authState.employee &&
          !comment.is_deleted &&
          comment.employee_id === authState.employee.id
      );

      const edited = comment.updated_at && comment.created_at && comment.updated_at !== comment.created_at && !comment.is_deleted;

      const actions = [];
      if (!comment.is_deleted) {
        actions.push(
          el("button", {
            type: "button",
            className: "comment-action-btn",
            onClick: () =>
              requireVerifiedEmployee(() => {
                state.activeReplyFor = state.activeReplyFor === comment.id ? null : comment.id;
                state.activeEditFor = null;
                state.activeReportFor = null;
                renderComments();
              })
          }, [el("i", { className: "fas fa-reply", "aria-hidden": "true" }), " Reply"])
        );
      }

      if (isOwner) {
        actions.push(
          el("button", {
            type: "button",
            className: "comment-action-btn",
            onClick: () => {
              state.activeEditFor = state.activeEditFor === comment.id ? null : comment.id;
              state.activeReplyFor = null;
              state.activeReportFor = null;
              renderComments();
            }
          }, [el("i", { className: "fas fa-edit", "aria-hidden": "true" }), " Edit"]),
          el("button", {
            type: "button",
            className: "comment-action-btn comment-action-btn--danger",
            onClick: async () => {
              if (!window.confirm("Delete this comment?")) return;
              try {
                await apiRequest(`/api/comments/${encodeURIComponent(comment.id)}`, { method: "DELETE" });
                state.page = 1;
                await loadComments(false);
              } catch (err) {
                if (err.status === 401) requireVerifiedEmployee(() => renderComments());
              }
            }
          }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" }), " Delete"])
        );
      } else if (!comment.is_deleted) {
        actions.push(
          el("button", {
            type: "button",
            className: "comment-action-btn",
            onClick: () =>
              requireVerifiedEmployee(() => {
                state.activeReportFor = state.activeReportFor === comment.id ? null : comment.id;
                state.activeReplyFor = null;
                state.activeEditFor = null;
                renderComments();
              })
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

      // Inline Edit Form (owner only)
      if (state.activeEditFor === comment.id) {
        const ta = el("textarea", { className: "form-control form-control-sm", rows: "3", value: comment.content, maxlength: "2000", required: true });
        ta.value = comment.content;
        const msg = el("div", { className: "d-none mt-2", role: "alert" });
        children.push(
          el("form", {
            className: "comment-inline-form",
            onSubmit: async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/api/comments/${encodeURIComponent(comment.id)}`, {
                  method: "PATCH",
                  json: { content: ta.value.trim() }
                });
                state.activeEditFor = null;
                state.page = 1;
                await loadComments(false);
              } catch (err) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = err.message || "Unable to update comment.";
              }
            }
          }, [
            ta,
            msg,
            el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
              el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: () => { state.activeEditFor = null; renderComments(); } }),
              el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Save Changes" })
            ])
          ])
        );
      }

      // Inline Reply Form
      if (state.activeReplyFor === comment.id) {
        const ta = el("textarea", { className: "form-control form-control-sm", rows: "2", placeholder: `Reply to ${comment.employee_name}…`, maxlength: "2000", required: true });
        const msg = el("div", { className: "d-none mt-2", role: "alert" });
        const reqId = makeClientRequestId();
        children.push(
          el("form", {
            className: "comment-inline-form",
            onSubmit: async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/api/blogs/${encodeURIComponent(slug)}/comments`, {
                  method: "POST",
                  json: {
                    content: ta.value.trim(),
                    parentId: comment.id,
                    employeeName: authState.employee?.name || "",
                    clientRequestId: reqId
                  }
                });
                state.activeReplyFor = null;
                state.page = 1;
                await loadComments(false);
              } catch (err) {
                msg.className = "blog-feedback blog-feedback--error mt-2";
                msg.textContent = err.message || "Unable to post reply.";
              }
            }
          }, [
            ta,
            msg,
            el("div", { className: "d-flex justify-content-end gap-2 mt-2" }, [
              el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: () => { state.activeReplyFor = null; renderComments(); } }),
              el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Post Reply" })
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
            "No comments yet. Be the first verified @shapoorji.com employee to start the discussion!"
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

    onAuthChange(() => {
      renderComposer();
      renderComments();
    });

    loadComments(false);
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

      const copyBtn = el(
        "button",
        {
          type: "button",
          className: "btn btn-soft btn-sm",
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(shareUrl);
              copyBtn.textContent = "Link Copied!";
              window.setTimeout(() => copyBtn.replaceChildren(el("i", { className: "fas fa-link", "aria-hidden": "true" }), " Copy Link"), 2000);
            } catch {
              copyBtn.textContent = "Copy manually";
            }
          }
        },
        [el("i", { className: "fas fa-link", "aria-hidden": "true" }), " Copy Link"]
      );

      const header = el("header", { className: "article-header" }, [
        el("span", { className: "blog-cat-badge", text: article.category || "Updates" }),
        el("h1", { className: "article-title", text: article.title }),
        el("div", { className: "article-author-bar" }, [
          el("div", { className: "d-flex align-items-center gap-3" }, [
            el("span", { className: "article-author-avatar", text: initials(article.author_name), "aria-hidden": "true" }),
            el("div", {}, [
              el("div", { className: "fw-bold text-dark", text: article.author_name || "Abhilekh Team" }),
              el("div", { className: "small text-muted", text: `Published ${formatDate(article.published_at)} · ${article.blog_id}` })
            ])
          ]),
          el("div", { className: "share-bar", "aria-label": "Share this article" }, [
            copyBtn,
            el("a", { href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`, target: "_blank", rel: "noopener noreferrer", className: "btn btn-outline-primary btn-sm" }, [
              el("i", { className: "fab fa-linkedin", "aria-hidden": "true" }), " LinkedIn"
            ]),
            el("a", { href: `mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareUrl)}`, className: "btn btn-outline-secondary btn-sm" }, [
              el("i", { className: "fas fa-envelope", "aria-hidden": "true" }), " Email"
            ])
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
          el("a", { href: "/learning", className: "btn btn-outline-primary" }, "Learning Hub")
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
    // Silent cookie check ONLY to display contributor chip/logout if already verified (zero popups!)
    refreshSession();

    const homePreview = document.querySelector("[data-blog-home-preview]");
    if (homePreview) initHomePreview(homePreview);
    const learningPreview = document.querySelector("[data-blog-learning-preview]");
    if (learningPreview) initLearningPreview(learningPreview);
    const listing = document.querySelector("[data-blog-listing]");
    if (listing) initBlogListing(listing);
    const article = document.querySelector("[data-blog-article]");
    if (article) initArticlePage(article);
  });
})();
