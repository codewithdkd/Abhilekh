/**
 * Abhilekh — Blogs & Updates Frontend Module
 * Powers:
 *  - Homepage #blog preview enhancement (data-blog-home-preview)
 *  - Learning hub latest articles strip (data-blog-learning-preview)
 *  - Blog listing page (data-blog-listing) with search, categories, featured card & pagination
 *  - Individual article page (data-blog-article) with gallery lightbox, share actions & related posts
 *
 * Security: Strictly XSS-safe rendering via createElement/textContent/replaceChildren
 * and allowlist DOMParser sanitization of article content_html.
 */
(function () {
  "use strict";

  const cfg = Object.assign(
    { apiBaseUrl: "", sharedMailbox: "deepak.kumar8@shapoorji.com", pageSize: 6 },
    window.ABHILEKH_BLOG_CONFIG || {}
  );
  const API_BASE = String(cfg.apiBaseUrl || "").replace(/\/+$/, "");

  const ALLOWED_TAGS = new Set([
    "P", "BR", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI", "BLOCKQUOTE", "H2", "H3", "H4", "A", "HR"
  ]);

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

  /**
   * Defense-in-depth client-side HTML sanitizer using DOMParser allowlist.
   * Never inserts raw untrusted markup directly into innerHTML.
   */
  function buildSafeFragment(rawHtml) {
    const frag = document.createDocumentFragment();
    const doc = new DOMParser().parseFromString(String(rawHtml || ""), "text/html");

    function cloneNodeSafe(src) {
      if (src.nodeType === Node.TEXT_NODE) {
        return document.createTextNode(src.textContent || "");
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
          // Skip invalid href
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

  async function apiGet(endpoint) {
    const controller = new AbortController();
    let timerId = null;
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(8000)
        : (() => {
            timerId = window.setTimeout(() => controller.abort(), 8000);
            return controller.signal;
          })();
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, { signal });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      if (timerId !== null) window.clearTimeout(timerId);
    }
  }

  function makeCardMedia(coverUrl, title, cls = "blog-card-media") {
    const resolved = resolveAssetUrl(coverUrl);
    if (resolved) {
      return el("div", { className: cls }, [
        el("img", { src: resolved, loading: "lazy", alt: title || "Blog cover image" })
      ]);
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
            el("a", { href, className: "btn btn-soft btn-sm" }, [
              "Read More ",
              el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })
            ])
          ])
        ])
      ])
    ]);
  }

  function buildFeaturedCard(item, isRootPage = false) {
    const href = articleHref(item.slug, isRootPage);
    return el("article", { className: "blog-featured mb-4" }, [
      el("a", { href, className: "text-decoration-none d-block" }, [
        makeCardMedia(item.cover_image_url, item.title, "blog-featured-media h-100")
      ]),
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
        el("div", {}, [
          el("a", { href, className: "btn btn-primary" }, [
            "Read Full Article ",
            el("i", { className: "fas fa-arrow-right", "aria-hidden": "true" })
          ])
        ])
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

  // 1. Optional submit-guide modal dialog triggers
  function initGuideDialogs() {
    const triggers = document.querySelectorAll("[data-open-submit-guide]");
    const dialog = document.getElementById("submitGuideDialog");
    if (!triggers.length || !dialog) return;

    triggers.forEach((btn) =>
      btn.addEventListener("click", () => {
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
      })
    );
    dialog.querySelectorAll("[data-close-guide]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
      })
    );
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog && typeof dialog.close === "function") dialog.close();
    });
  }

  // 2. Learning Hub latest articles strip
  async function initLearningPreview(rootEl) {
    try {
      const data = await apiGet("/api/blogs?limit=3&page=1");
      if (!data.items || !data.items.length) {
        renderOfflineState(
          rootEl,
          "No published blogs yet",
          `Be the first to share a project update or milestone by emailing ${cfg.sharedMailbox} with subject "BLOG: Your Title".`
        );
        return;
      }
      const grid = el("div", { className: "row g-4" }, data.items.map((item) => buildBlogCard(item, true)));
      rootEl.replaceChildren(grid);
    } catch (err) {
      console.warn("[Abhilekh Blogs] Unable to fetch live blog preview:", err);
      renderOfflineState(
        rootEl,
        "No published updates available right now",
        `Please check back shortly, or submit a story by emailing ${cfg.sharedMailbox} with subject "BLOG: Your Title".`
      );
    }
  }

  // 3. Homepage #blog optional live strip (keeps existing 4 Learning cards intact if API offline/empty)
  async function initHomePreview(rootEl) {
    try {
      const data = await apiGet("/api/blogs?limit=3&page=1");
      if (!data.items || !data.items.length) return;
      const wrap = el("div", { className: "mt-5 pt-4 border-top" }, [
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
      ]);
      rootEl.replaceChildren(wrap);
    } catch {
      // Gracefully keep existing homepage #blog cards untouched when static-only
    }
  }

  // 4. Full Blogs & Updates Listing Page (/learning/blogs)
  function initBlogListing(rootEl) {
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
        const pills = [
          el(
            "button",
            {
              type: "button",
              className: "blog-cat-pill",
              "aria-pressed": String(state.category === "all"),
              onClick: () => selectCategory("all")
            },
            ["All Categories"]
          ),
          ...(data.categories || []).map((c) =>
            el(
              "button",
              {
                type: "button",
                className: "blog-cat-pill",
                "aria-pressed": String(state.category === c.slug),
                onClick: () => selectCategory(c.slug)
              },
              [c.name, el("span", { className: "blog-cat-count", text: `(${c.published_count})` })]
            )
          )
        ];
        catsEl.replaceChildren(...pills);
      } catch {
        catsEl.replaceChildren();
      }
    }

    function selectCategory(slug) {
      state.category = slug;
      state.page = 1;
      state.items = [];
      if (catsEl) {
        catsEl.querySelectorAll(".blog-cat-pill").forEach((btn, idx) => {
          const isAll = idx === 0 && slug === "all";
          btn.setAttribute("aria-pressed", String(isAll || btn.textContent.toLowerCase().includes(slug.replace(/-/g, " "))));
        });
        loadCategories();
      }
      fetchBlogs(false);
    }

    async function fetchBlogs(append) {
      if (state.loading) return;
      state.loading = true;
      if (loadMoreBtn) loadMoreBtn.disabled = true;

      if (!append) {
        gridEl.replaceChildren(
          el("div", { className: "col-12 dir-state" }, [
            el("div", { className: "spinner-border text-primary spinner-border-sm", role: "status" }, [
              el("span", { className: "visually-hidden", text: "Loading blogs..." })
            ])
          ])
        );
      }

      const qs = new URLSearchParams({
        page: String(state.page),
        limit: String(cfg.pageSize)
      });
      if (state.category && state.category !== "all") qs.set("category", state.category);
      if (state.search.trim()) qs.set("search", state.search.trim());

      try {
        const data = await apiGet(`/api/blogs?${qs.toString()}`);
        state.items = append ? state.items.concat(data.items || []) : data.items || [];

        const showFeatured = !state.search.trim() && state.category === "all" && data.featured && state.items.length > 0;
        if (featuredEl) {
          if (showFeatured) {
            featuredEl.replaceChildren(buildFeaturedCard(data.featured, false));
          } else {
            featuredEl.replaceChildren();
          }
        }

        const gridItems = showFeatured ? state.items.slice(1) : state.items;
        if (!state.items.length) {
          gridEl.replaceChildren(
            el("div", { className: "col-12" }, [
              el("div", { className: "dir-state bg-white border rounded-3" }, [
                el("div", { className: "dir-state-icon" }, [el("i", { className: "fas fa-search", "aria-hidden": "true" })]),
                el("h3", { className: "h6 mb-1", text: "No published articles found" }),
                el("p", { className: "small text-muted mb-3", text: "Try clearing your search or choosing another category." }),
                el(
                  "button",
                  {
                    type: "button",
                    className: "btn btn-soft btn-sm",
                    onClick: () => {
                      state.search = "";
                      if (searchInput) searchInput.value = "";
                      selectCategory("all");
                    }
                  },
                  "Reset Filters"
                )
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
        if (loadMoreBtn) {
          loadMoreBtn.classList.toggle("d-none", !data.pagination?.hasMore);
        }
      } catch {
        if (featuredEl) featuredEl.replaceChildren();
        gridEl.replaceChildren(
          el("div", { className: "col-12" }, [
            el("div", { className: "dir-state dir-state--error bg-white border rounded-3" }, [
              el("div", { className: "dir-state-icon" }, [el("i", { className: "fas fa-plug", "aria-hidden": "true" })]),
              el("h3", { className: "h6 mb-1", text: "Unable to load published blogs" }),
              el("p", {
                className: "small text-muted mx-auto mb-3",
                style: "max-width: 520px;",
                text: "The Blog API service is currently unreachable. Ensure the Abhilekh backend is running or configure apiBaseUrl in js/blog-config.js."
              }),
              el("button", { type: "button", className: "btn btn-primary btn-sm", onClick: () => fetchBlogs(false) }, "Try Again")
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

  // 5. Individual Blog Article Page (/learning/blogs/:slug)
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

      // Dynamic client-side title & meta description for SPA/static navigation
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
              window.setTimeout(() => {
                copyBtn.replaceChildren(el("i", { className: "fas fa-link", "aria-hidden": "true" }), " Copy Link");
              }, 2000);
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
              el("div", {
                className: "small text-muted",
                text: `Published ${formatDate(article.published_at)} · ${article.blog_id}`
              })
            ])
          ]),
          el("div", { className: "share-bar", "aria-label": "Share this article" }, [
            copyBtn,
            el(
              "a",
              {
                href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "btn btn-outline-primary btn-sm"
              },
              [el("i", { className: "fab fa-linkedin", "aria-hidden": "true" }), " LinkedIn"]
            ),
            el(
              "a",
              {
                href: `mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareUrl)}`,
                className: "btn btn-outline-secondary btn-sm"
              },
              [el("i", { className: "fas fa-envelope", "aria-hidden": "true" }), " Email"]
            )
          ])
        ])
      ]);

      const cover = article.cover_image_url
        ? el("div", { className: "article-cover" }, [
            el("img", { src: resolveAssetUrl(article.cover_image_url), fetchpriority: "high", alt: article.title })
          ])
        : null;

      const prose = el("div", { className: "article-prose" });
      prose.append(buildSafeFragment(article.content_html));

      const sections = [header, cover, prose].filter(Boolean);

      // Multi-photo gallery with native <dialog> lightbox
      if (Array.isArray(article.images) && article.images.length > 0) {
        const lightbox = el("dialog", { className: "lightbox-dialog", "aria-label": "Image preview" });
        const lbImg = el("img", { alt: "" });
        const lbCaption = el("span", { className: "small text-white-50" });
        const lbClose = el("button", {
          type: "button",
          className: "btn btn-sm btn-outline-light",
          text: "Close",
          onClick: () => lightbox.close()
        });
        lightbox.append(lbImg, el("div", { className: "lightbox-foot" }, [lbCaption, lbClose]));
        lightbox.addEventListener("click", (e) => {
          if (e.target === lightbox) lightbox.close();
        });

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

      sections.push(
        el("div", { className: "mt-5 pt-4 border-top d-flex flex-wrap justify-content-between gap-2" }, [
          el("a", { href: "/learning/blogs", className: "btn btn-soft" }, [
            el("i", { className: "fas fa-arrow-left", "aria-hidden": "true" }),
            " Back to Blogs & Updates"
          ]),
          el("a", { href: "/learning", className: "btn btn-outline-primary" }, "Learning Hub")
        ])
      );

      rootEl.replaceChildren(el("article", { className: "article-shell" }, sections));

      // Related articles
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
          ? "This article either does not exist or has not been approved for publication yet."
          : "Unable to connect to the Abhilekh Blog API right now.";
      renderOfflineState(rootEl, "Article unavailable", msg);
    }
  }

  function rewriteCrossOriginLinks() {
    if (!API_BASE || location.protocol === "file:" || location.origin.startsWith(API_BASE)) return;
    document.querySelectorAll('a[href="/learning/blogs"], a[href="/learning"]').forEach((a) => {
      const target = a.getAttribute("href");
      a.setAttribute("href", `${API_BASE}${target}`);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    rewriteCrossOriginLinks();
    initGuideDialogs();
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
