/**
 * Abhilekh — Core Site JavaScript
 * Handles header state, optional carousels, global quick search,
 * sector/project filtering, and back-to-top navigation.
 * Zero mandatory framework or jQuery dependency for core interactions.
 */
(function () {
  "use strict";

  const SEARCH_INDEX = [
    { title: "Guwahati Airport (LGBI) — Document Repository", meta: "Aviation · Live Documents (Sheet1 & Folder Tree)", url: "Guwahati Airport.html", status: "Live" },
    { title: "Guwahati Airport (LGBI) — Media Gallery", meta: "Aviation · Project Photos & Site Videos", url: "guwahati-gallery.html", status: "Live" },
    { title: "Guwahati Airport — Folder Tree Prototype", meta: "Aviation · Multi-level Folder Browser (Sheet3)", url: "trial.html", status: "Live" },
    { title: "Aviation Infrastructure Sector", meta: "Sector · 3 Projects (Guwahati, Port Blair, Leh)", url: "aviation.html", status: "Live" },
    { title: "Veer Savarkar International Airport, Port Blair", meta: "Aviation · 40,000 m² · 5M pax/yr", url: "Inprogress.html", status: "Coming Soon" },
    { title: "Leh Airport Terminal Building", meta: "Aviation · 16,500 m² · Ladakh", url: "Inprogress.html", status: "Coming Soon" },
    { title: "Commercial Sector", meta: "Sector · Offices, IT parks & campuses", url: "commercial.html", status: "Onboarding" },
    { title: "Healthcare & Hospitality Sector", meta: "Sector · Hospitals & hotels", url: "healthcare.html", status: "Onboarding" },
    { title: "Institutional Sector", meta: "Sector · Education & research campuses", url: "institutional.html", status: "Onboarding" },
    { title: "Residential Sector", meta: "Sector · Luxury to affordable living spaces", url: "Residential.html", status: "Onboarding" },
    { title: "Sports Facilities Sector", meta: "Sector · Stadiums & arenas", url: "sports.html", status: "Onboarding" },
    { title: "About Abhilekh", meta: "Homepage · Design & Build Initiative overview", url: "index.html#about", status: "Page" },
    { title: "Learning Hub", meta: "Learning · Resources, Blogs & Updates", url: "learning.html", status: "Live" },
    { title: "Blogs & Updates", meta: "Learning · Published news, achievements & stories", url: "learning/blogs.html", status: "Live" },
    { title: "Learnings & Best Practices", meta: "Homepage · Lessons from completed projects", url: "index.html#blog", status: "Page" },
    { title: "Site Map", meta: "Navigation · Complete directory of Abhilekh pages", url: "sitemap.html", status: "Page" },
    { title: "Suggestions & Feedback", meta: "Form · Suggest documents, updates, or improvements", url: "suggestions.html", status: "Page" }
  ];

  // 1. Dismiss initial spinner immediately once DOM is ready
  function hideSpinner() {
    const spinner = document.getElementById("spinner");
    if (spinner) spinner.classList.remove("show");
  }

  // 2. Sticky header elevation & back-to-top visibility
  function initScrollChrome() {
    const header = document.querySelector(".site-header");
    const backBtn = document.querySelector(".back-to-top");

    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop;
      if (header) header.classList.toggle("is-scrolled", y > 24);
      if (backBtn) backBtn.classList.toggle("is-visible", y > 320);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (backBtn) {
      backBtn.addEventListener("click", (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }

  // 3. Global Quick Search (<dialog>) — opens via button or Ctrl+K / Cmd+K
  function initQuickSearch() {
    const triggers = document.querySelectorAll("[data-open-search]");
    if (!triggers.length) return;

    let dialog = document.getElementById("globalSearchDialog");
    if (!dialog) {
      dialog = buildSearchDialog();
      document.body.appendChild(dialog);
    }

    const input = dialog.querySelector("#globalSearchInput");
    const resultsEl = dialog.querySelector("#globalSearchResults");
    const closeBtn = dialog.querySelector("[data-close-search]");

    function renderResults(query) {
      const q = (query || "").trim().toLowerCase();
      const matches = q
        ? SEARCH_INDEX.filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              item.meta.toLowerCase().includes(q) ||
              item.status.toLowerCase().includes(q)
          )
        : SEARCH_INDEX;

      if (!matches.length) {
        const empty = document.createElement("div");
        empty.className = "dir-state py-4";
        const p = document.createElement("p");
        p.className = "mb-0";
        p.textContent = `No pages or projects match "${query}".`;
        empty.appendChild(p);
        resultsEl.replaceChildren(empty);
        return;
      }

      const nodes = matches.map((item) => {
        const a = document.createElement("a");
        a.className = "search-result-item";
        a.href = item.url;
        if (item.external) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }

        const textWrap = document.createElement("span");
        const title = document.createElement("span");
        title.className = "search-result-title";
        title.textContent = item.title;
        const meta = document.createElement("span");
        meta.className = "search-result-meta";
        meta.textContent = item.meta;
        textWrap.append(title, meta);

        const badge = document.createElement("span");
        badge.className =
          item.status === "Live"
            ? "status-pill status-pill--live"
            : item.status === "Coming Soon" || item.status === "Onboarding"
            ? "status-pill status-pill--wip"
            : "status-pill status-pill--info";
        badge.textContent = item.status;

        a.append(textWrap, badge);
        return a;
      });

      resultsEl.replaceChildren(...nodes);
    }

    function openDialog() {
      renderResults(input.value);
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      input.focus();
      input.select();
    }

    function closeDialog() {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }

    triggers.forEach((btn) => btn.addEventListener("click", openDialog));
    if (closeBtn) closeBtn.addEventListener("click", closeDialog);
    input.addEventListener("input", () => renderResults(input.value));

    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) closeDialog();
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openDialog();
      } else if (e.key === "Escape" && dialog.open) {
        closeDialog();
      }
    });
  }

  function buildSearchDialog() {
    const dialog = document.createElement("dialog");
    dialog.id = "globalSearchDialog";
    dialog.className = "search-dialog";
    dialog.setAttribute("aria-label", "Quick search across Abhilekh");

    const head = document.createElement("div");
    head.className = "search-dialog-head";

    const icon = document.createElement("i");
    icon.className = "fas fa-search text-primary";
    icon.setAttribute("aria-hidden", "true");

    const input = document.createElement("input");
    input.type = "search";
    input.id = "globalSearchInput";
    input.placeholder = "Search sectors, airports, documents, or pages...";
    input.setAttribute("aria-label", "Search Abhilekh");
    input.autocomplete = "off";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn-sm btn-outline-secondary";
    closeBtn.setAttribute("data-close-search", "");
    closeBtn.setAttribute("aria-label", "Close search");
    closeBtn.textContent = "Esc";

    head.append(icon, input, closeBtn);

    const body = document.createElement("div");
    body.id = "globalSearchResults";
    body.className = "search-dialog-body";
    body.setAttribute("aria-live", "polite");

    const foot = document.createElement("div");
    foot.className = "search-dialog-foot";
    const hintLeft = document.createElement("span");
    hintLeft.textContent = "Abhilekh Quick Navigation";
    const hintRight = document.createElement("span");
    hintRight.textContent = "Tip: Press Ctrl + K anytime";
    foot.append(hintLeft, hintRight);

    dialog.append(head, body, foot);
    return dialog;
  }

  // 4. Sector Filter Pills (index.html)
  function initSectorFilters() {
    const bar = document.querySelector("[data-sector-filters]");
    const items = document.querySelectorAll("[data-sector-status]");
    if (!bar || !items.length) return;

    const buttons = bar.querySelectorAll("[data-filter]");
    const countEl = document.querySelector("[data-sector-count]");

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const filter = btn.getAttribute("data-filter");
        buttons.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });

        let visible = 0;
        items.forEach((el) => {
          const status = el.getAttribute("data-sector-status");
          const show = filter === "all" || status === filter;
          el.classList.toggle("d-none", !show);
          if (show) visible += 1;
        });

        if (countEl) {
          countEl.textContent = `Showing ${visible} of ${items.length} business segments`;
        }
      });
    });
  }

  // 5. Project Listing Filter (aviation.html)
  function initProjectSearch() {
    const input = document.querySelector("[data-project-search]");
    const cards = document.querySelectorAll("[data-project-card]");
    const countEl = document.querySelector("[data-project-count]");
    const emptyEl = document.querySelector("[data-project-empty]");
    if (!input || !cards.length) return;

    function applyFilter() {
      const q = input.value.trim().toLowerCase();
      let visible = 0;
      cards.forEach((card) => {
        const text = (card.getAttribute("data-search-text") || card.textContent).toLowerCase();
        const show = !q || text.includes(q);
        card.classList.toggle("d-none", !show);
        if (show) visible += 1;
      });
      if (countEl) {
        countEl.textContent = `${visible} project${visible === 1 ? "" : "s"}`;
      }
      if (emptyEl) {
        emptyEl.classList.toggle("d-none", visible > 0);
      }
    }

    input.addEventListener("input", applyFilter);
    applyFilter();
  }

  // 6. Native Zero-Dependency Hero Slider (always visible even offline)
  function initHeroSlider() {
    const slider = document.querySelector("[data-hero-slider]");
    if (!slider) return;

    const slides = Array.from(slider.querySelectorAll(".ak-hero-slide"));
    const dots = Array.from(slider.querySelectorAll(".ak-slider-dot"));
    const prevBtn = slider.querySelector("[data-slider-prev]");
    const nextBtn = slider.querySelector("[data-slider-next]");
    if (slides.length < 2) return;

    let current = Math.max(
      0,
      slides.findIndex((s) => s.classList.contains("is-active"))
    );
    let timerId = null;
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function goTo(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        const active = i === current;
        slide.classList.toggle("is-active", active);
        slide.setAttribute("aria-hidden", String(!active));
      });
      dots.forEach((dot, i) => {
        const active = i === current;
        dot.classList.toggle("is-active", active);
        dot.setAttribute("aria-current", String(active));
      });
    }

    function stopAuto() {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    }

    function startAuto() {
      if (reducedMotion) return;
      stopAuto();
      timerId = window.setInterval(() => goTo(current + 1), 6500);
    }

    if (prevBtn) prevBtn.addEventListener("click", () => { goTo(current - 1); startAuto(); });
    if (nextBtn) nextBtn.addEventListener("click", () => { goTo(current + 1); startAuto(); });
    dots.forEach((dot, i) => {
      dot.addEventListener("click", () => { goTo(i); startAuto(); });
    });

    slider.addEventListener("mouseenter", stopAuto);
    slider.addEventListener("mouseleave", startAuto);
    slider.addEventListener("focusin", stopAuto);
    slider.addEventListener("focusout", startAuto);
    slider.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { goTo(current - 1); startAuto(); }
      if (e.key === "ArrowRight") { goTo(current + 1); startAuto(); }
    });

    goTo(current);
    startAuto();
  }

  // 7. Footer Copyright Year
  function initYear() {
    const yearEls = document.querySelectorAll("[data-current-year]");
    const year = String(new Date().getFullYear());
    yearEls.forEach((el) => {
      el.textContent = year;
    });
  }

  function boot() {
    hideSpinner();
    initScrollChrome();
    initQuickSearch();
    initSectorFilters();
    initProjectSearch();
    initHeroSlider();
    initYear();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
