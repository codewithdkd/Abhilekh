/**
 * Abhilekh — Enterprise Admin Console (Firebase Google Sign-In)
 * Manages Suggestions, Published Blogs (bypassing author PIN), Comments & Reports, and Custom Categories.
 * All reads/writes go exclusively through Express /api/admin/* verified via Firebase Admin SDK ID token + ADMIN_EMAILS.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const cfg = window.ABHILEKH_BLOG_CONFIG || {};
const API_BASE = String(cfg.apiBaseUrl || "").replace(/\/+$/, "");

let fbAuth = null;
let currentUser = null;
let adminMeta = {
  suggestionCategories: [
    "Website Improvement",
    "New Feature",
    "Process Improvement",
    "Technical Knowledge Sharing",
    "Project Management",
    "Other"
  ],
  suggestionStatuses: ["New", "Under Review", "Accepted", "Implemented", "Rejected"]
};
let activeTab = "overview";
const sugFilters = { search: "", category: "all", status: "all", from: "", to: "" };
const blogFilters = { status: "all", search: "" };

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "className") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) {
    if (c != null) node.append(c);
  }
  return node;
}

function fmtDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return String(iso);
  }
}

function fmtDateTime(iso) {
  if (!iso) return "—";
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

function statusClass(status) {
  return `sug-status-badge sug-status--${String(status || "new").toLowerCase().replace(/\s+/g, "-")}`;
}

function articleUrl(slug) {
  const encoded = encodeURIComponent(slug || "");
  if (!slug) return "#";
  if (location.protocol === "file:") return `learning/article.html?slug=${encoded}`;
  if (API_BASE && !location.origin.startsWith(API_BASE)) return `${API_BASE}/learning/blogs/${encoded}`;
  return `/learning/blogs/${encoded}`;
}

const feedbackEl = document.getElementById("adminFeedback");
function setFeedback(msg, kind = "error") {
  if (!feedbackEl) return;
  if (!msg) {
    feedbackEl.className = "d-none mb-3";
    feedbackEl.textContent = "";
    return;
  }
  feedbackEl.className = `blog-feedback blog-feedback--${kind} mb-3`;
  feedbackEl.textContent = msg;
}

async function adminApi(endpoint, opts = {}) {
  if (!currentUser) throw new Error("Please sign in with your authorised Google account.");
  const token = await currentUser.getIdToken();
  const method = (opts.method || "GET").toUpperCase();
  const headers = Object.assign({ Authorization: `Bearer ${token}` }, opts.headers || {});
  if (method !== "GET" && method !== "HEAD") headers["X-Abhilekh-CSRF"] = "1";
  if (opts.json !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function showModal({ title, bodyNodes, footerNodes }) {
  const dialog = el("dialog", { className: "blog-modal blog-modal--wide", "aria-label": title });
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.append(
    el("div", { className: "blog-modal-head" }, [
      el("h2", { className: "h5 mb-0", text: title }),
      el("button", { type: "button", className: "btn btn-sm btn-outline-secondary", text: "Close", onClick: close })
    ]),
    el("div", { className: "blog-modal-body" }, [
      ...bodyNodes,
      footerNodes?.length
        ? el("div", { className: "d-flex flex-wrap justify-content-end gap-2 pt-3 mt-3 border-top" }, footerNodes.map((fn) => (typeof fn === "function" ? fn(close) : fn)))
        : null
    ].filter(Boolean))
  );
  dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });
  document.body.append(dialog);
  dialog.showModal();
  return close;
}

// ============================================================================
// Tab Renderers
// ============================================================================
const mountEl = document.getElementById("adminPanelMount");

function setLoading() {
  mountEl.replaceChildren(
    el("div", { className: "dir-state bg-white border rounded-3 py-5" }, [
      el("div", { className: "spinner-border text-primary spinner-border-sm mb-2", role: "status" }),
      el("p", { className: "small text-muted mb-0", text: "Loading…" })
    ])
  );
}

async function renderOverview() {
  setLoading();
  const data = await adminApi("/api/admin/overview");
  const ov = data.overview || {};
  const bySt = ov.suggestionsByStatus || {};

  const statCard = (label, value, icon, accent = "text-primary", onClick = null) =>
    el("div", { className: "col-6 col-md-4 col-lg-2" }, [
      el("div", {
        className: `admin-stat-card${onClick ? " cursor-pointer" : ""}`,
        style: onClick ? "cursor: pointer;" : null,
        onClick
      }, [
        el("div", { className: "d-flex align-items-center justify-content-between mb-1" }, [
          el("span", { className: "admin-stat-label", text: label }),
          el("i", { className: `fas ${icon} ${accent}`, "aria-hidden": "true" })
        ]),
        el("div", { className: "admin-stat-val", text: String(value ?? 0) })
      ])
    ]);

  mountEl.replaceChildren(
    el("div", { className: "row g-3 mb-4" }, [
      statCard("Pending Blogs", ov.pendingBlogs || 0, "fa-hourglass-half", "text-warning", () => {
        blogFilters.status = "PENDING_REVIEW";
        switchTab("blogs");
      }),
      statCard("Published", ov.publishedBlogs ?? ov.totalBlogs, "fa-newspaper", "text-primary", () => {
        blogFilters.status = "PUBLISHED";
        switchTab("blogs");
      }),
      statCard("Suggestions", ov.totalSuggestions, "fa-lightbulb", "text-primary", () => {
        sugFilters.status = "all";
        switchTab("suggestions");
      }),
      statCard("Total Views", ov.totalViews, "fa-eye", "text-success"),
      statCard("Comments", ov.totalComments, "fa-comments", "text-secondary", () => switchTab("comments")),
      statCard("Reports", ov.totalReports, "fa-flag", "text-danger", () => switchTab("comments"))
    ]),
    el("div", { className: "admin-panel-card p-3 p-md-4" }, [
      el("h2", { className: "h6 text-uppercase text-muted mb-3", text: "Suggestions by Status" }),
      el("div", { className: "d-flex flex-wrap gap-2" }, adminMeta.suggestionStatuses.map((st) =>
        el("button", {
          type: "button",
          className: "btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-2",
          onClick: () => {
            sugFilters.status = st;
            switchTab("suggestions");
          }
        }, [
          el("span", { className: statusClass(st), text: st }),
          el("strong", { text: String(bySt[st] || 0) })
        ])
      )),
      el("p", {
        className: "small text-muted mt-3 mb-0",
        text: "All operations run through your Firebase-authenticated admin account. For low-level backups or raw exports, open Firebase Console → Firestore (abhilekh-blog-db)."
      })
    ])
  );
}

async function renderSuggestions() {
  setLoading();
  const qs = new URLSearchParams();
  if (sugFilters.search.trim()) qs.set("search", sugFilters.search.trim());
  if (sugFilters.category !== "all") qs.set("category", sugFilters.category);
  if (sugFilters.status !== "all") qs.set("status", sugFilters.status);
  if (sugFilters.from) qs.set("from", sugFilters.from);
  if (sugFilters.to) qs.set("to", sugFilters.to);

  const data = await adminApi(`/api/admin/suggestions?${qs.toString()}`);
  const items = Array.isArray(data.items) ? data.items : [];

  const searchInput = el("input", {
    type: "search",
    className: "form-control form-control-sm suggestion-input",
    placeholder: "Search name, dept, title, ref #...",
    value: sugFilters.search
  });
  const catSel = el("select", { className: "form-select form-select-sm suggestion-input" }, [
    el("option", { value: "all", text: "All Categories", selected: sugFilters.category === "all" }),
    ...adminMeta.suggestionCategories.map((c) => el("option", { value: c, text: c, selected: sugFilters.category === c }))
  ]);
  const statusSel = el("select", { className: "form-select form-select-sm suggestion-input" }, [
    el("option", { value: "all", text: "All Statuses", selected: sugFilters.status === "all" }),
    ...adminMeta.suggestionStatuses.map((s) => el("option", { value: s, text: s, selected: sugFilters.status === s }))
  ]);
  const fromInput = el("input", { type: "date", className: "form-control form-control-sm suggestion-input", value: sugFilters.from, title: "From date" });
  const toInput = el("input", { type: "date", className: "form-control form-control-sm suggestion-input", value: sugFilters.to, title: "To date" });

  const applyFilters = () => {
    sugFilters.search = searchInput.value;
    sugFilters.category = catSel.value;
    sugFilters.status = statusSel.value;
    sugFilters.from = fromInput.value;
    sugFilters.to = toInput.value;
    renderSuggestions().catch((err) => setFeedback(err.message));
  };

  const openDetailModal = (item) => {
    const stEdit = el("select", { className: "form-select suggestion-input" }, adminMeta.suggestionStatuses.map((s) =>
      el("option", { value: s, text: s, selected: item.status === s })
    ));
    const remEdit = el("textarea", {
      className: "form-control suggestion-input",
      rows: "3",
      maxlength: "2000",
      placeholder: "Internal admin remarks (not shown publicly)…"
    });
    remEdit.value = item.admin_remarks || "";

    showModal({
      title: `Suggestion ${item.reference_number}`,
      bodyNodes: [
        el("div", { className: "d-grid gap-3" }, [
          el("div", { className: "p-3 bg-light border rounded-3" }, [
            el("div", { className: "d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2" }, [
              el("span", { className: "blog-cat-badge mb-0", text: item.category }),
              el("span", { className: statusClass(item.status), text: item.status })
            ]),
            el("h3", { className: "h5 mb-2", text: item.title }),
            el("p", { className: "mb-2 small text-body", style: "white-space: pre-wrap;", text: item.description }),
            el("div", { className: "small text-muted border-top pt-2 mt-2" }, [
              `${item.employee_name} (${item.employee_email})${item.department ? ` · Dept: ${item.department}` : ""} · Submitted ${fmtDateTime(item.submitted_at)}`
            ])
          ]),
          el("div", { className: "row g-3" }, [
            el("div", { className: "col-md-5" }, [
              el("label", { className: "form-label small fw-semibold mb-1", text: "Update Status" }),
              stEdit
            ]),
            el("div", { className: "col-md-7" }, [
              el("label", { className: "form-label small fw-semibold mb-1", text: "Internal Admin Remarks" }),
              remEdit
            ])
          ]),
          item.reviewed_by
            ? el("div", { className: "small text-muted", text: `Last updated by ${item.reviewed_by} on ${fmtDateTime(item.updated_at)}` })
            : null
        ].filter(Boolean))
      ],
      footerNodes: [
        (close) => el("button", {
          type: "button",
          className: "btn btn-outline-danger btn-sm me-auto",
          text: "Delete Suggestion",
          onClick: async () => {
            if (!window.confirm(`Permanently delete suggestion ${item.reference_number}?`)) return;
            try {
              await adminApi(`/api/admin/suggestions/${encodeURIComponent(item.reference_number)}`, { method: "DELETE" });
              setFeedback(`Deleted ${item.reference_number}.`, "success");
              close();
              await renderSuggestions();
            } catch (err) {
              setFeedback(err.message);
            }
          }
        }),
        (close) => el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: close }),
        (close) => el("button", {
          type: "button",
          className: "btn btn-primary btn-sm",
          text: "Save Changes",
          onClick: async () => {
            try {
              await adminApi(`/api/admin/suggestions/${encodeURIComponent(item.reference_number)}`, {
                method: "PATCH",
                json: { status: stEdit.value, adminRemarks: remEdit.value.trim() }
              });
              setFeedback(`Updated ${item.reference_number} to "${stEdit.value}".`, "success");
              close();
              await renderSuggestions();
            } catch (err) {
              setFeedback(err.message);
            }
          }
        })
      ]
    });
  };

  const rows = items.map((s) =>
    el("tr", {}, [
      el("td", { className: "font-monospace fw-semibold text-primary", text: s.reference_number }),
      el("td", {}, [
        el("div", { className: "fw-semibold text-dark", text: s.title }),
        s.department ? el("div", { className: "small text-muted", text: `Dept: ${s.department}` }) : null
      ].filter(Boolean)),
      el("td", {}, [
        el("div", { className: "small fw-semibold", text: s.employee_name }),
        el("div", { className: "small text-muted", text: s.employee_email })
      ]),
      el("td", { className: "small", text: s.category }),
      el("td", { className: "small text-muted text-nowrap", text: fmtDate(s.submitted_at) }),
      el("td", {}, [el("span", { className: statusClass(s.status), text: s.status })]),
      el("td", { className: "text-end text-nowrap" }, [
        el("button", { type: "button", className: "btn btn-soft btn-sm me-1", text: "Review", onClick: () => openDetailModal(s) }),
        el("button", {
          type: "button",
          className: "btn btn-outline-danger btn-sm",
          title: "Delete suggestion",
          "aria-label": `Delete ${s.reference_number}`,
          onClick: async () => {
            if (!window.confirm(`Permanently delete suggestion ${s.reference_number}?`)) return;
            try {
              await adminApi(`/api/admin/suggestions/${encodeURIComponent(s.reference_number)}`, { method: "DELETE" });
              setFeedback(`Deleted ${s.reference_number}.`, "success");
              await renderSuggestions();
            } catch (err) {
              setFeedback(err.message);
            }
          }
        }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" })])
      ])
    ])
  );

  mountEl.replaceChildren(
    el("div", { className: "admin-panel-card mb-3 p-3" }, [
      el("form", {
        className: "row g-2 align-items-end",
        onSubmit: (e) => { e.preventDefault(); applyFilters(); }
      }, [
        el("div", { className: "col-md-3" }, [el("label", { className: "small fw-semibold text-muted", text: "Search" }), searchInput]),
        el("div", { className: "col-md-2" }, [el("label", { className: "small fw-semibold text-muted", text: "Category" }), catSel]),
        el("div", { className: "col-md-2" }, [el("label", { className: "small fw-semibold text-muted", text: "Status" }), statusSel]),
        el("div", { className: "col-6 col-md-2" }, [el("label", { className: "small fw-semibold text-muted", text: "From" }), fromInput]),
        el("div", { className: "col-6 col-md-2" }, [el("label", { className: "small fw-semibold text-muted", text: "To" }), toInput]),
        el("div", { className: "col-md-1 d-grid" }, [el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Go" })])
      ])
    ]),
    el("div", { className: "admin-panel-card" }, [
      items.length
        ? el("div", { className: "table-responsive" }, [
            el("table", { className: "table table-hover admin-table" }, [
              el("thead", {}, [
                el("tr", {}, ["Ref #", "Title / Dept", "Submitted By", "Category", "Date", "Status", "Actions"].map((h) => el("th", { text: h })))
              ]),
              el("tbody", {}, rows)
            ])
          ])
        : el("div", { className: "p-4 text-center text-muted small", text: "No suggestions match your filters yet." })
    ])
  );
}

function blogModBadge(status) {
  const s = String(status || "PUBLISHED").toUpperCase();
  if (s === "PENDING_REVIEW") return el("span", { className: "sug-status-badge sug-status--under-review", text: "Pending Review" });
  if (s === "REJECTED") return el("span", { className: "sug-status-badge sug-status--rejected", text: "Rejected" });
  return el("span", { className: "sug-status-badge sug-status--accepted", text: "Published" });
}

function buildSafeAdminPreview(rawHtml) {
  const allowed = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "S", "DEL", "UL", "OL", "LI", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "A", "HR", "IMG", "SPAN", "DIV"]);
  const doc = new DOMParser().parseFromString(String(rawHtml || ""), "text/html");
  const frag = document.createDocumentFragment();
  const clone = (src) => {
    if (src.nodeType === Node.TEXT_NODE) return document.createTextNode((src.textContent || "").replace(/\u00a0/g, " "));
    if (src.nodeType !== Node.ELEMENT_NODE) return null;
    if (!allowed.has(src.tagName)) {
      const sub = document.createDocumentFragment();
      for (const ch of src.childNodes) {
        const sc = clone(ch);
        if (sc) sub.append(sc);
      }
      return sub;
    }
    if (src.tagName === "IMG") {
      const rawSrc = (src.getAttribute("src") || "").trim();
      const okInt = /^\/api\/images\/img_[a-f0-9]{20}$/i.test(rawSrc);
      const okHttp = /^https?:\/\/[^\s"'<>]+$/i.test(rawSrc);
      if (!okInt && !okHttp) return null;
      const img = document.createElement("img");
      img.setAttribute("src", okInt ? `${API_BASE}${rawSrc}` : rawSrc);
      img.setAttribute("alt", (src.getAttribute("alt") || "").slice(0, 200));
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
      } catch {}
    }
    for (const ch of src.childNodes) {
      const sc = clone(ch);
      if (sc) out.append(sc);
    }
    return out;
  };
  for (const ch of doc.body.childNodes) {
    const sc = clone(ch);
    if (sc) frag.append(sc);
  }
  return frag;
}

async function renderBlogs() {
  setLoading();
  const qs = new URLSearchParams();
  if (blogFilters.status !== "all") qs.set("status", blogFilters.status);
  if (blogFilters.search.trim()) qs.set("search", blogFilters.search.trim());
  const data = await adminApi(`/api/admin/blogs?${qs.toString()}`);
  const items = Array.isArray(data.items) ? data.items : [];

  const moderateBlog = async (blog, action, reason = "") => {
    try {
      await adminApi(`/api/admin/blogs/${encodeURIComponent(blog.slug)}/moderate`, {
        method: "PATCH",
        json: { action, reason }
      });
      setFeedback(
        action === "approve"
          ? `Approved & published "${blog.title}" (${blog.blog_id}).`
          : `Rejected "${blog.title}" (${blog.blog_id}).`,
        "success"
      );
      await renderBlogs();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const openPreviewBlog = async (blog) => {
    try {
      const full = (await adminApi(`/api/admin/blogs/${encodeURIComponent(blog.slug)}`)).article;
      const reasonInput = el("textarea", {
        className: "form-control suggestion-input",
        rows: "2",
        maxlength: "500",
        placeholder: "Optional rejection reason / note…"
      });
      reasonInput.value = full.rejection_reason || "";

      const prose = el("div", { className: "admin-preview-prose" });
      prose.append(buildSafeAdminPreview(full.content_html || ""));

      const coverSrc = full.cover_image_url
        ? (/^https?:\/\//i.test(full.cover_image_url) ? full.cover_image_url : `${API_BASE}${full.cover_image_url}`)
        : "";

      showModal({
        title: `Review ${full.blog_id} — ${full.title}`,
        bodyNodes: [
          el("div", { className: "d-grid gap-3" }, [
            el("div", { className: "d-flex flex-wrap align-items-center gap-2" }, [
              blogModBadge(full.status),
              el("span", { className: "blog-cat-badge mb-0", text: full.category || "Updates" }),
              el("span", { className: "small text-muted", text: `by ${full.author_name || "Team"} · ${fmtDateTime(full.created_at || full.published_at)}` })
            ]),
            full.rejection_reason
              ? el("div", { className: "blog-feedback blog-feedback--error small", text: `Rejection note: ${full.rejection_reason}` })
              : null,
            coverSrc
              ? el("img", { src: coverSrc, alt: full.title, style: "width: 100%; max-height: 260px; object-fit: cover; border-radius: 10px; border: 1px solid #e2e8f0;" })
              : null,
            prose,
            el("div", {}, [
              el("label", { className: "form-label small fw-semibold mb-1", text: "Rejection Note (used only when clicking Reject)" }),
              reasonInput
            ])
          ].filter(Boolean))
        ],
        footerNodes: [
          (close) => el("button", { type: "button", className: "btn btn-outline-secondary btn-sm me-auto", text: "Close", onClick: close }),
          full.status !== "REJECTED"
            ? (close) => el("button", {
                type: "button",
                className: "btn btn-outline-danger btn-sm",
                onClick: async () => {
                  await moderateBlog(full, "reject", reasonInput.value.trim());
                  close();
                }
              }, [el("i", { className: "fas fa-times", "aria-hidden": "true" }), " Reject"])
            : null,
          full.status !== "PUBLISHED"
            ? (close) => el("button", {
                type: "button",
                className: "btn btn-success btn-sm",
                onClick: async () => {
                  await moderateBlog(full, "approve");
                  close();
                }
              }, [el("i", { className: "fas fa-check", "aria-hidden": "true" }), " Approve & Publish"])
            : null
        ].filter(Boolean)
      });
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const openEditBlog = async (blog) => {
    try {
      const full = (await adminApi(`/api/admin/blogs/${encodeURIComponent(blog.slug)}`)).article;
      const titleInput = el("input", { type: "text", className: "form-control suggestion-input", value: full.title || "", maxlength: "160" });
      const catInput = el("input", { type: "text", className: "form-control suggestion-input", value: full.category || "", placeholder: "Category name" });
      const tagsInput = el("input", { type: "text", className: "form-control suggestion-input", value: (full.tags || []).join(", "), placeholder: "Comma-separated tags" });
      const excerptInput = el("textarea", { className: "form-control suggestion-input", rows: "2", maxlength: "320" });
      excerptInput.value = full.excerpt || "";
      const htmlInput = el("textarea", { className: "form-control font-monospace suggestion-input", rows: "10" });
      htmlInput.value = full.content_html || "";

      showModal({
        title: `Edit ${full.blog_id}`,
        bodyNodes: [
          el("div", { className: "d-grid gap-3" }, [
            el("div", {}, [el("label", { className: "form-label small fw-semibold mb-1", text: "Title" }), titleInput]),
            el("div", { className: "row g-3" }, [
              el("div", { className: "col-md-6" }, [el("label", { className: "form-label small fw-semibold mb-1", text: "Category" }), catInput]),
              el("div", { className: "col-md-6" }, [el("label", { className: "form-label small fw-semibold mb-1", text: "Tags (comma-separated)" }), tagsInput])
            ]),
            el("div", {}, [el("label", { className: "form-label small fw-semibold mb-1", text: "Short Excerpt" }), excerptInput]),
            el("div", {}, [el("label", { className: "form-label small fw-semibold mb-1", text: "Article Body HTML (sanitized on save)" }), htmlInput])
          ])
        ],
        footerNodes: [
          (close) => el("button", { type: "button", className: "btn btn-outline-secondary btn-sm", text: "Cancel", onClick: close }),
          (close) => el("button", {
            type: "button",
            className: "btn btn-primary btn-sm",
            text: "Save Blog",
            onClick: async () => {
              try {
                await adminApi(`/api/admin/blogs/${encodeURIComponent(full.slug)}`, {
                  method: "PATCH",
                  json: {
                    title: titleInput.value.trim(),
                    category: "__custom__",
                    customCategory: catInput.value.trim(),
                    tags: tagsInput.value,
                    excerpt: excerptInput.value.trim(),
                    contentHtml: htmlInput.value
                  }
                });
                setFeedback(`Updated blog ${full.blog_id}.`, "success");
                close();
                await renderBlogs();
              } catch (err) {
                setFeedback(err.message);
              }
            }
          })
        ]
      });
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const searchInput = el("input", {
    type: "search",
    className: "form-control form-control-sm suggestion-input",
    placeholder: "Search title, author, ID, category…",
    value: blogFilters.search,
    style: "max-width: 280px;"
  });
  const filterBtns = [
    ["all", "All"],
    ["PENDING_REVIEW", "Pending Review"],
    ["PUBLISHED", "Published"],
    ["REJECTED", "Rejected"]
  ].map(([val, label]) =>
    el("button", {
      type: "button",
      className: `btn btn-sm ${blogFilters.status === val ? "btn-primary" : "btn-outline-secondary"}`,
      text: label,
      onClick: () => {
        blogFilters.status = val;
        renderBlogs().catch((err) => setFeedback(err.message));
      }
    })
  );

  const rows = items.map((b) =>
    el("tr", {}, [
      el("td", { className: "font-monospace small text-primary", text: b.blog_id }),
      el("td", {}, [
        b.status === "PUBLISHED"
          ? el("a", { href: articleUrl(b.slug), target: "_blank", rel: "noopener noreferrer", className: "fw-semibold text-dark text-decoration-none", text: b.title })
          : el("span", { className: "fw-semibold text-dark", text: b.title }),
        el("div", { className: "small text-muted", text: `by ${b.author_name || "Team"}${b.reviewed_by ? ` · reviewed by ${b.reviewed_by}` : ""}` }),
        b.rejection_reason ? el("div", { className: "small text-danger", text: `Note: ${b.rejection_reason}` }) : null
      ].filter(Boolean)),
      el("td", { className: "small", text: b.category }),
      el("td", {}, [blogModBadge(b.status)]),
      el("td", { className: "small text-nowrap", text: String(b.view_count || 0) }),
      el("td", { className: "small text-muted text-nowrap", text: fmtDate(b.published_at || b.created_at) }),
      el("td", { className: "text-end text-nowrap" }, [
        el("button", {
          type: "button",
          className: "btn btn-soft btn-sm me-1",
          title: "Preview before approving",
          onClick: () => openPreviewBlog(b)
        }, ["Preview"]),
        b.status !== "PUBLISHED"
          ? el("button", {
              type: "button",
              className: "btn btn-success btn-sm me-1",
              title: "Approve & Publish",
              "aria-label": `Approve ${b.blog_id}`,
              onClick: () => moderateBlog(b, "approve")
            }, [el("i", { className: "fas fa-check", "aria-hidden": "true" })])
          : null,
        b.status !== "REJECTED"
          ? el("button", {
              type: "button",
              className: "btn btn-outline-warning btn-sm me-1",
              title: "Reject blog",
              "aria-label": `Reject ${b.blog_id}`,
              onClick: () => openPreviewBlog(b)
            }, [el("i", { className: "fas fa-times", "aria-hidden": "true" })])
          : null,
        el("button", { type: "button", className: "btn btn-outline-secondary btn-sm me-1", title: "Edit blog", onClick: () => openEditBlog(b) }, [
          el("i", { className: "fas fa-pen", "aria-hidden": "true" })
        ]),
        el("button", {
          type: "button",
          className: "btn btn-outline-danger btn-sm",
          title: "Delete blog",
          onClick: async () => {
            if (!window.confirm(`Permanently delete "${b.title}" along with its photos and comments?`)) return;
            try {
              await adminApi(`/api/admin/blogs/${encodeURIComponent(b.slug)}`, { method: "DELETE" });
              setFeedback(`Deleted blog ${b.blog_id}.`, "success");
              await renderBlogs();
            } catch (err) {
              setFeedback(err.message);
            }
          }
        }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" })])
      ].filter(Boolean))
    ])
  );

  mountEl.replaceChildren(
    el("div", { className: "admin-panel-card mb-3 p-3 d-flex flex-wrap align-items-center justify-content-between gap-2" }, [
      el("div", { className: "d-flex flex-wrap gap-2" }, filterBtns),
      el("form", {
        className: "d-flex gap-2",
        onSubmit: (e) => {
          e.preventDefault();
          blogFilters.search = searchInput.value;
          renderBlogs().catch((err) => setFeedback(err.message));
        }
      }, [searchInput, el("button", { type: "submit", className: "btn btn-primary btn-sm", text: "Search" })])
    ]),
    el("div", { className: "admin-panel-card" }, [
      items.length
        ? el("div", { className: "table-responsive" }, [
            el("table", { className: "table table-hover admin-table" }, [
              el("thead", {}, [el("tr", {}, ["ID", "Title / Author", "Category", "Status", "Views", "Date", "Actions"].map((h) => el("th", { text: h })))]),
              el("tbody", {}, rows)
            ])
          ])
        : el("div", { className: "p-4 text-center text-muted small", text: "No blog articles match this status filter." })
    ])
  );
}

async function renderComments() {
  setLoading();
  const data = await adminApi("/api/admin/comments");
  const reports = Array.isArray(data.reports) ? data.reports : [];
  const comments = Array.isArray(data.comments) ? data.comments : [];

  const reportRows = reports.map((r) =>
    el("tr", {}, [
      el("td", { className: "small fw-semibold text-danger", text: r.reason || "Flagged" }),
      el("td", { className: "small", text: r.comment_content || "(deleted)" }),
      el("td", { className: "small", text: r.comment_author || "—" }),
      el("td", {}, [el("a", { href: articleUrl(r.blog_slug), target: "_blank", rel: "noopener noreferrer", className: "small", text: r.blog_title })]),
      el("td", { className: "text-end text-nowrap" }, [
        el("button", {
          type: "button",
          className: "btn btn-outline-secondary btn-sm me-1",
          text: "Dismiss",
          onClick: async () => {
            try {
              await adminApi(`/api/admin/reports/${encodeURIComponent(r.id)}`, { method: "DELETE" });
              setFeedback("Report dismissed.", "success");
              await renderComments();
            } catch (err) {
              setFeedback(err.message);
            }
          }
        }),
        !r.comment_deleted
          ? el("button", {
              type: "button",
              className: "btn btn-outline-danger btn-sm",
              text: "Delete Comment",
              onClick: async () => {
                if (!window.confirm("Permanently delete this reported comment and any nested replies?")) return;
                try {
                  await adminApi(`/api/admin/comments/${encodeURIComponent(r.comment_id)}`, { method: "DELETE" });
                  setFeedback("Comment deleted.", "success");
                  await renderComments();
                } catch (err) {
                  setFeedback(err.message);
                }
              }
            })
          : null
      ].filter(Boolean))
    ])
  );

  const commentRows = comments.map((c) =>
    el("tr", {}, [
      el("td", { className: "small fw-semibold", text: c.employee_name }),
      el("td", { className: "small", text: c.deleted ? "[Deleted placeholder]" : c.content }),
      el("td", {}, [el("a", { href: articleUrl(c.blog_slug), target: "_blank", rel: "noopener noreferrer", className: "small", text: c.blog_title })]),
      el("td", { className: "small text-muted text-nowrap", text: fmtDateTime(c.created_at) }),
      el("td", { className: "text-end text-nowrap" }, [
        el("button", {
          type: "button",
          className: "btn btn-outline-danger btn-sm",
          title: "Permanently delete comment & replies",
          onClick: async () => {
            if (!window.confirm("Permanently delete this comment and any nested replies?")) return;
            try {
              await adminApi(`/api/admin/comments/${encodeURIComponent(c.id)}`, { method: "DELETE" });
              setFeedback("Comment deleted permanently.", "success");
              await renderComments();
            } catch (err) {
              setFeedback(err.message);
            }
          }
        }, [el("i", { className: "fas fa-trash-alt", "aria-hidden": "true" })])
      ])
    ])
  );

  mountEl.replaceChildren(
    el("div", { className: "admin-panel-card mb-4" }, [
      el("div", { className: "p-3 border-bottom fw-bold small text-uppercase text-muted", text: `Flagged Comment Reports (${reports.length})` }),
      reports.length
        ? el("div", { className: "table-responsive" }, [
            el("table", { className: "table table-hover admin-table" }, [
              el("thead", {}, [el("tr", {}, ["Reason", "Comment", "Author", "Article", "Actions"].map((h) => el("th", { text: h })))]),
              el("tbody", {}, reportRows)
            ])
          ])
        : el("div", { className: "p-3 small text-muted", text: "No flagged comment reports." })
    ]),
    el("div", { className: "admin-panel-card" }, [
      el("div", { className: "p-3 border-bottom fw-bold small text-uppercase text-muted", text: `All Comments (${comments.length})` }),
      comments.length
        ? el("div", { className: "table-responsive" }, [
            el("table", { className: "table table-hover admin-table" }, [
              el("thead", {}, [el("tr", {}, ["Author", "Comment", "Article", "Date", "Action"].map((h) => el("th", { text: h })))]),
              el("tbody", {}, commentRows)
            ])
          ])
        : el("div", { className: "p-3 small text-muted", text: "No comments posted yet." })
    ])
  );
}

async function renderCategories() {
  setLoading();
  const data = await adminApi("/api/admin/categories");
  const cats = Array.isArray(data.categories) ? data.categories : [];

  const rows = cats.map((c) =>
    el("tr", {}, [
      el("td", { className: "fw-semibold", text: c.name }),
      el("td", { className: "font-monospace small text-muted", text: c.slug }),
      el("td", {}, [el("span", { className: `status-pill ${c.is_custom ? "status-pill--info" : "status-pill--live"}`, text: c.is_custom ? "Custom" : "Default" })]),
      el("td", { className: "small", text: String(c.published_count || 0) }),
      el("td", { className: "text-end" }, [
        c.is_custom && Number(c.published_count || 0) === 0
          ? el("button", {
              type: "button",
              className: "btn btn-outline-danger btn-sm",
              text: "Delete",
              onClick: async () => {
                try {
                  await adminApi(`/api/admin/categories/${encodeURIComponent(c.slug)}`, { method: "DELETE" });
                  setFeedback(`Deleted unused category "${c.name}".`, "success");
                  await renderCategories();
                } catch (err) {
                  setFeedback(err.message);
                }
              }
            })
          : el("span", { className: "small text-muted", text: c.is_custom ? "In use" : "Protected" })
      ])
    ])
  );

  mountEl.replaceChildren(
    el("div", { className: "admin-panel-card" }, [
      el("div", { className: "table-responsive" }, [
        el("table", { className: "table table-hover admin-table" }, [
          el("thead", {}, [el("tr", {}, ["Name", "Slug", "Type", "Blogs", "Action"].map((h) => el("th", { text: h })))]),
          el("tbody", {}, rows)
        ])
      ])
    ])
  );
}

async function switchTab(tab) {
  activeTab = tab;
  setFeedback("");
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.setAttribute("aria-selected", String(btn.getAttribute("data-admin-tab") === tab));
  });
  try {
    if (tab === "overview") await renderOverview();
    else if (tab === "suggestions") await renderSuggestions();
    else if (tab === "blogs") await renderBlogs();
    else if (tab === "comments") await renderComments();
    else if (tab === "categories") await renderCategories();
  } catch (err) {
    setFeedback(err.message || "Failed to load admin section.");
    if (err.status === 401 || err.status === 403) {
      showSignedOut(err.message);
    }
  }
}

// ============================================================================
// Firebase Auth Bootstrap
// ============================================================================
const authView = document.getElementById("adminAuthView");
const dashView = document.getElementById("adminDashboardView");
const signInBtn = document.getElementById("adminGoogleSignInBtn");
const signOutBtn = document.getElementById("adminSignOutBtn");
const userChip = document.getElementById("adminUserChip");
const userEmailEl = document.getElementById("adminUserEmail");
const authNote = document.getElementById("adminAuthNote");

function showSignedOut(message = "") {
  dashView.classList.add("d-none");
  authView.classList.remove("d-none");
  userChip.classList.add("d-none");
  userChip.classList.remove("d-flex");
  if (message) authNote.textContent = message;
}

function showSignedIn(admin) {
  authView.classList.add("d-none");
  dashView.classList.remove("d-none");
  userEmailEl.textContent = admin.email;
  userChip.classList.remove("d-none");
  userChip.classList.add("d-flex");
  authNote.textContent = "";
}

document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.getAttribute("data-admin-tab")));
});
document.getElementById("adminRefreshBtn")?.addEventListener("click", () => switchTab(activeTab));

async function bootstrap() {
  try {
    const res = await fetch(`${API_BASE}/api/auth/client-config`);
    const fbCfg = await res.json();
    if (!res.ok || !fbCfg.apiKey) {
      throw new Error(fbCfg.error || "Unable to load Firebase configuration.");
    }
    const app = initializeApp(fbCfg);
    fbAuth = getAuth(app);

    signInBtn.disabled = false;
    signInBtn.replaceChildren(
      el("i", { className: "fab fa-google", "aria-hidden": "true" }),
      el("span", { text: "Sign in with Google" })
    );

    signInBtn.addEventListener("click", async () => {
      setFeedback("");
      authNote.textContent = "";
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        await signInWithPopup(fbAuth, provider);
      } catch (err) {
        setFeedback(err.message || "Google Sign-In failed.");
      }
    });

    signOutBtn.addEventListener("click", async () => {
      if (fbAuth) await signOut(fbAuth);
      currentUser = null;
      setFeedback("");
      showSignedOut("Signed out.");
    });

    onAuthStateChanged(fbAuth, async (user) => {
      currentUser = user || null;
      if (!user) {
        showSignedOut();
        return;
      }
      try {
        const me = await adminApi("/api/admin/me");
        if (me.meta) adminMeta = me.meta;
        showSignedIn(me.admin);
        await switchTab(activeTab);
      } catch (err) {
        setFeedback(err.message || "Access denied for this Google account.");
        await signOut(fbAuth).catch(() => {});
        currentUser = null;
        showSignedOut("Only authorised admin Google accounts can access this console.");
      }
    });
  } catch (err) {
    signInBtn.disabled = true;
    signInBtn.replaceChildren(el("span", { text: "Auth Unavailable" }));
    authNote.textContent = err.message || "Firebase Auth could not initialize.";
  }
}

bootstrap();
