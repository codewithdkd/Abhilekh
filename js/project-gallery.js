/**
 * Abhilekh — Reusable Project Media Gallery
 * Supports Images & Videos from:
 *   1. Built-in project archive (fallbackItems)
 *   2. GitHub repository folders (via public GitHub Contents API, cached in sessionStorage)
 *   3. Optional manifest.json for custom captions or external video links
 */
(function () {
  "use strict";

  const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "svg"]);
  const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "m4v", "ogg"]);
  const CACHE_TTL_MS = 5 * 60 * 1000;

  function getExt(filename) {
    const idx = filename.lastIndexOf(".");
    return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : "";
  }

  function formatTitle(filename) {
    const base = filename.replace(/\.[^/.]+$/, "");
    return base
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function formatBytes(bytes) {
    if (!bytes || typeof bytes !== "number") return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  async function fetchGitHubFolder(repo, branch, folderPath, expectedType) {
    if (!repo || !folderPath) return [];
    const cacheKey = `ak_gallery_${repo}_${branch}_${folderPath}`;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.ts < CACHE_TTL_MS && Array.isArray(parsed.items)) {
          return parsed.items;
        }
      }
    } catch (_) {
      // Ignore storage errors
    }

    const apiUrl = `https://api.github.com/repos/${repo}/contents/${folderPath}?ref=${encodeURIComponent(branch || "main")}`;
    try {
      const res = await fetch(apiUrl, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];

      const items = data
        .filter((entry) => entry.type === "file" && entry.name && !entry.name.startsWith("."))
        .map((entry) => {
          const ext = getExt(entry.name);
          const isImage = IMAGE_EXTS.has(ext);
          const isVideo = VIDEO_EXTS.has(ext);
          if (expectedType === "image" && !isImage) return null;
          if (expectedType === "video" && !isVideo) return null;
          if (!isImage && !isVideo) return null;

          return {
            id: entry.sha || entry.path,
            type: isVideo ? "video" : "image",
            title: formatTitle(entry.name),
            caption: `Uploaded to ${folderPath}/`,
            category: isVideo ? "Site Video" : "Project Photo",
            src: `${folderPath}/${encodeURIComponent(entry.name)}`,
            fallbackSrc: entry.download_url || "",
            filename: entry.name,
            ext: ext.toUpperCase(),
            size: formatBytes(entry.size),
            source: "github"
          };
        })
        .filter(Boolean);

      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), items }));
      } catch (_) {
        // Ignore storage quota errors
      }
      return items;
    } catch (_) {
      return [];
    }
  }

  async function fetchManifest(manifestUrl) {
    if (!manifestUrl) return [];
    try {
      const res = await fetch(manifestUrl);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : Array.isArray(data.items) ? data.items : [];
    } catch (_) {
      return [];
    }
  }

  function initGallery() {
    const config = window.ABHILEKH_GALLERY_CONFIG;
    if (!config) return;

    const gridEl = document.getElementById("galleryGrid");
    const emptyEl = document.getElementById("galleryEmpty");
    const searchInput = document.getElementById("gallerySearchInput");
    const statusEl = document.getElementById("gallerySyncStatus");
    const filterButtons = document.querySelectorAll("[data-gallery-filter]");

    const countAllEl = document.getElementById("countAll");
    const countImagesEl = document.getElementById("countImages");
    const countVideosEl = document.getElementById("countVideos");

    // Lightbox elements
    const lightbox = document.getElementById("galleryLightbox");
    const lbStage = document.getElementById("lightboxStage");
    const lbTitle = document.getElementById("lightboxTitle");
    const lbMeta = document.getElementById("lightboxMeta");
    const lbDownload = document.getElementById("lightboxDownload");
    const lbCounter = document.getElementById("lightboxCounter");
    const lbClose = document.getElementById("lightboxClose");
    const lbPrev = document.getElementById("lightboxPrev");
    const lbNext = document.getElementById("lightboxNext");

    if (!gridEl) return;

    let allItems = [];
    let filteredItems = [];
    let activeFilter = "all";
    let searchQuery = "";
    let activeLightboxIndex = -1;

    function updateCounts() {
      const imgCount = allItems.filter((i) => i.type === "image").length;
      const vidCount = allItems.filter((i) => i.type === "video").length;
      if (countAllEl) countAllEl.textContent = String(allItems.length);
      if (countImagesEl) countImagesEl.textContent = String(imgCount);
      if (countVideosEl) countVideosEl.textContent = String(vidCount);
    }

    function applyFilters() {
      const q = searchQuery.trim().toLowerCase();
      filteredItems = allItems.filter((item) => {
        if (activeFilter !== "all" && item.type !== activeFilter) return false;
        if (!q) return true;
        const haystack = `${item.title} ${item.caption || ""} ${item.category || ""} ${item.filename || ""}`.toLowerCase();
        return haystack.includes(q);
      });
      renderGrid();
    }

    function renderGrid() {
      if (!filteredItems.length) {
        gridEl.innerHTML = "";
        if (emptyEl) {
          emptyEl.classList.remove("d-none");
          const emptyTitle = document.getElementById("galleryEmptyTitle");
          const emptyDesc = document.getElementById("galleryEmptyDesc");
          if (activeFilter === "video" && !allItems.some((i) => i.type === "video")) {
            if (emptyTitle) emptyTitle.textContent = "No videos uploaded yet";
            if (emptyDesc) {
              emptyDesc.innerHTML = `Upload <code>.mp4</code> or <code>.webm</code> files to <code>${config.videosFolder || "media/videos"}/</code> on GitHub and they will appear here automatically.`;
            }
          } else {
            if (emptyTitle) emptyTitle.textContent = "No matching media found";
            if (emptyDesc) emptyDesc.textContent = "Try clearing your search or switching between All, Images, and Videos.";
          }
        }
        return;
      }

      if (emptyEl) emptyEl.classList.add("d-none");

      const fragment = document.createDocumentFragment();
      filteredItems.forEach((item, index) => {
        const col = document.createElement("div");
        col.className = "col-sm-6 col-lg-4";

        const card = document.createElement("article");
        card.className = "gallery-card h-100";
        card.setAttribute("tabindex", "0");
        card.setAttribute("role", "button");
        card.setAttribute("aria-label", `Open ${item.type}: ${item.title}`);

        const mediaWrap = document.createElement("div");
        mediaWrap.className = "gallery-card-media";

        if (item.type === "video") {
          const video = document.createElement("video");
          video.src = item.src;
          video.preload = "metadata";
          video.muted = true;
          video.playsInline = true;
          if (item.poster) video.poster = item.poster;
          mediaWrap.appendChild(video);

          const playOverlay = document.createElement("div");
          playOverlay.className = "gallery-play-badge";
          playOverlay.innerHTML = '<i class="fas fa-play" aria-hidden="true"></i>';
          mediaWrap.appendChild(playOverlay);
        } else {
          const img = document.createElement("img");
          img.src = item.src;
          img.alt = item.title;
          img.loading = "lazy";
          if (item.fallbackSrc) {
            img.addEventListener("error", function onErr() {
              img.removeEventListener("error", onErr);
              img.src = item.fallbackSrc;
            });
          }
          mediaWrap.appendChild(img);

          const zoomHint = document.createElement("div");
          zoomHint.className = "gallery-zoom-hint";
          zoomHint.innerHTML = '<i class="fas fa-expand-alt" aria-hidden="true"></i>';
          mediaWrap.appendChild(zoomHint);
        }

        const typePill = document.createElement("span");
        typePill.className = `gallery-type-pill ${item.type === "video" ? "gallery-type-pill--video" : "gallery-type-pill--image"}`;
        typePill.innerHTML = item.type === "video"
          ? `<i class="fas fa-video" aria-hidden="true"></i> ${item.ext || "Video"}`
          : `<i class="fas fa-image" aria-hidden="true"></i> ${item.ext || "Photo"}`;
        mediaWrap.appendChild(typePill);

        const body = document.createElement("div");
        body.className = "gallery-card-body";

        const metaRow = document.createElement("div");
        metaRow.className = "gallery-card-meta";
        const catSpan = document.createElement("span");
        catSpan.className = "gallery-cat-chip";
        catSpan.textContent = item.category || (item.type === "video" ? "Video" : "Photo");
        metaRow.appendChild(catSpan);

        if (item.size) {
          const sizeSpan = document.createElement("span");
          sizeSpan.className = "text-muted small";
          sizeSpan.textContent = item.size;
          metaRow.appendChild(sizeSpan);
        }

        const titleEl = document.createElement("h3");
        titleEl.className = "gallery-card-title";
        titleEl.textContent = item.title;

        const capEl = document.createElement("p");
        capEl.className = "gallery-card-caption";
        capEl.textContent = item.caption || "";

        body.append(metaRow, titleEl, capEl);
        card.append(mediaWrap, body);

        const openHandler = () => openLightbox(index);
        card.addEventListener("click", openHandler);
        card.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openHandler();
          }
        });

        col.appendChild(card);
        fragment.appendChild(col);
      });

      gridEl.replaceChildren(fragment);
    }

    function openLightbox(index) {
      if (!lightbox || index < 0 || index >= filteredItems.length) return;
      activeLightboxIndex = index;
      renderLightboxItem();
      if (typeof lightbox.showModal === "function") {
        if (!lightbox.open) lightbox.showModal();
      } else {
        lightbox.setAttribute("open", "");
      }
      document.body.style.overflow = "hidden";
    }

    function closeLightbox() {
      if (!lightbox) return;
      const vid = lbStage ? lbStage.querySelector("video") : null;
      if (vid) vid.pause();
      if (lbStage) lbStage.innerHTML = "";
      if (typeof lightbox.close === "function" && lightbox.open) {
        lightbox.close();
      } else {
        lightbox.removeAttribute("open");
      }
      document.body.style.overflow = "";
      activeLightboxIndex = -1;
    }

    function renderLightboxItem() {
      const item = filteredItems[activeLightboxIndex];
      if (!item || !lbStage) return;

      const prevVid = lbStage.querySelector("video");
      if (prevVid) prevVid.pause();
      lbStage.innerHTML = "";

      if (item.type === "video") {
        const video = document.createElement("video");
        video.src = item.src;
        video.controls = true;
        video.autoplay = true;
        video.playsInline = true;
        video.className = "lightbox-media";
        if (item.fallbackSrc) {
          video.addEventListener("error", function onErr() {
            video.removeEventListener("error", onErr);
            video.src = item.fallbackSrc;
          });
        }
        lbStage.appendChild(video);
      } else {
        const img = document.createElement("img");
        img.src = item.src;
        img.alt = item.title;
        img.className = "lightbox-media";
        if (item.fallbackSrc) {
          img.addEventListener("error", function onErr() {
            img.removeEventListener("error", onErr);
            img.src = item.fallbackSrc;
          });
        }
        lbStage.appendChild(img);
      }

      if (lbTitle) lbTitle.textContent = item.title;
      if (lbMeta) {
        const parts = [item.category, item.caption, item.size].filter(Boolean);
        lbMeta.textContent = parts.join(" · ");
      }
      if (lbDownload) {
        lbDownload.href = item.src;
      }
      if (lbCounter) {
        lbCounter.textContent = `${activeLightboxIndex + 1} / ${filteredItems.length}`;
      }
      if (lbPrev) lbPrev.disabled = filteredItems.length <= 1;
      if (lbNext) lbNext.disabled = filteredItems.length <= 1;
    }

    function stepLightbox(delta) {
      if (!filteredItems.length) return;
      activeLightboxIndex = (activeLightboxIndex + delta + filteredItems.length) % filteredItems.length;
      renderLightboxItem();
    }

    // Event listeners
    filterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        filterButtons.forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");
        activeFilter = btn.getAttribute("data-gallery-filter") || "all";
        applyFilters();
      });
    });

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value;
        applyFilters();
      });
    }

    if (lbClose) lbClose.addEventListener("click", closeLightbox);
    if (lbPrev) lbPrev.addEventListener("click", () => stepLightbox(-1));
    if (lbNext) lbNext.addEventListener("click", () => stepLightbox(1));

    if (lightbox) {
      lightbox.addEventListener("click", (e) => {
        if (e.target === lightbox) closeLightbox();
      });
      lightbox.addEventListener("cancel", (e) => {
        e.preventDefault();
        closeLightbox();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (activeLightboxIndex === -1) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") stepLightbox(-1);
      else if (e.key === "ArrowRight") stepLightbox(1);
    });

    // Load items: fallbackItems + optional manifest + GitHub folders
    async function loadAllMedia() {
      const baseItems = Array.isArray(config.fallbackItems) ? config.fallbackItems : [];
      allItems = [...baseItems];
      updateCounts();
      applyFilters();

      const [manifestItems, ghImages, ghVideos] = await Promise.all([
        fetchManifest(config.manifestUrl),
        fetchGitHubFolder(config.repo, config.branch, config.imagesFolder, "image"),
        fetchGitHubFolder(config.repo, config.branch, config.videosFolder, "video")
      ]);

      const seenSrc = new Set(allItems.map((i) => i.src));
      const extras = [...manifestItems, ...ghImages, ...ghVideos].filter((item) => {
        if (!item || !item.src || seenSrc.has(item.src)) return false;
        seenSrc.add(item.src);
        return true;
      });

      if (extras.length) {
        allItems = [...extras, ...allItems];
        updateCounts();
        applyFilters();
      }

      if (statusEl) {
        const ghCount = ghImages.length + ghVideos.length;
        statusEl.innerHTML = ghCount > 0
          ? `<i class="fas fa-check-circle text-success" aria-hidden="true"></i> Synced ${ghCount} file${ghCount === 1 ? "" : "s"} from GitHub media folder`
          : `<i class="fas fa-cloud text-primary" aria-hidden="true"></i> Ready for GitHub uploads in <code>${config.imagesFolder}</code> &amp; <code>${config.videosFolder}</code>`;
      }
    }

    loadAllMedia();
  }

  document.addEventListener("DOMContentLoaded", initGallery);
})();
