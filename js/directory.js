/**
 * Abhilekh — Unified Engineering Document Repository Browser
 * Replaces duplicated inline scripts from Guwahati Airport.html & trial.html.
 *
 * Security & Quality Improvements:
 * - Zero innerHTML injection of untrusted Google Sheet values (XSS-safe DOM APIs).
 * - Strict URL protocol allowlist (http: / https:) with rel="noopener noreferrer".
 * - Uses Element.prototype.replaceChildren() for atomic DOM updates.
 * - Uses AbortSignal.timeout() (with fallback) for resilient network fetches.
 * - Fixes stacked click-listener leak from legacy trial.html.
 * - Adds live search, column sorting, breadcrumbs, folder tiles, and loading/error/empty states.
 */
(function () {
  "use strict";

  const FILE_TYPE_META = [
    { ext: /\.(pdf)$/i, label: "PDF", cls: "file-badge--pdf" },
    { ext: /\.(dwg|dxf|rvt|nwd|cad)$/i, label: "CAD", cls: "file-badge--dwg" },
    { ext: /\.(xls|xlsx|csv)$/i, label: "XLS", cls: "file-badge--xls" },
    { ext: /\.(doc|docx|rtf|txt)$/i, label: "DOC", cls: "file-badge--doc" },
    { ext: /\.(ppt|pptx)$/i, label: "PPT", cls: "file-badge--ppt" },
    { ext: /\.(png|jpe?g|gif|webp|svg)$/i, label: "IMG", cls: "file-badge--img" }
  ];

  function getFileBadge(fileName) {
    const name = String(fileName || "");
    for (const entry of FILE_TYPE_META) {
      if (entry.ext.test(name)) return entry;
    }
    return { label: "FILE", cls: "file-badge--file" };
  }

  function safeHttpUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === "className") {
        node.className = value;
      } else if (key === "text") {
        node.textContent = value;
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else {
        node.setAttribute(key, value === true ? "" : String(value));
      }
    }
    for (const child of children) {
      if (child != null) node.append(child);
    }
    return node;
  }

  async function fetchSheetValues(sheetId, sheetName, apiKey, timeoutMs = 12000) {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      sheetId
    )}/values/${encodeURIComponent(sheetName)}?key=${encodeURIComponent(apiKey)}`;

    const controller = new AbortController();
    let timerId = null;
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(timeoutMs)
        : (() => {
            timerId = window.setTimeout(() => controller.abort(), timeoutMs);
            return controller.signal;
          })();

    try {
      const response = await fetch(url, { signal });
      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson?.error?.message) detail = errJson.error.message;
        } catch {
          // Ignore non-JSON error body
        }
        throw new Error(detail);
      }
      const data = await response.json();
      return Array.isArray(data.values) ? data.values : [];
    } catch (err) {
      if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new Error("The repository request timed out. Please check your connection and retry.", { cause: err });
      }
      throw err;
    } finally {
      if (timerId !== null) window.clearTimeout(timerId);
    }
  }

  function normalizeRows(rawRows) {
    if (!rawRows || rawRows.length < 2) return [];
    const items = [];
    for (const row of rawRows.slice(1)) {
      const type = String(row[0] || "").trim();
      const description = String(row[1] || "").trim();
      const fileName = String(row[2] || "").trim();
      const fileLink = safeHttpUrl(row[3]);
      if (!fileName || !fileLink) continue;

      const rawPath = [type, description].filter(Boolean).join(" > ");
      const segments = rawPath
        .split(">")
        .map((s) => s.trim())
        .filter(Boolean);

      items.push({
        type: type || "General",
        description: description || "Uncategorized",
        segments: segments.length ? segments : ["General"],
        fileName,
        fileLink
      });
    }
    return items;
  }

  function buildTree(records) {
    const root = { name: "All Documents", children: new Map(), files: [], totalFiles: 0 };
    for (const record of records) {
      let node = root;
      node.totalFiles += 1;
      for (const seg of record.segments) {
        if (!node.children.has(seg)) {
          node.children.set(seg, { name: seg, children: new Map(), files: [], totalFiles: 0 });
        }
        node = node.children.get(seg);
        node.totalFiles += 1;
      }
      node.files.push(record);
    }
    return root;
  }

  function initDirectory(rootEl) {
    const sheetId = rootEl.dataset.sheetId;
    const apiKey = rootEl.dataset.apiKey;
    const flatSheet = rootEl.dataset.flatSheet || "Sheet1";
    const treeSheet = rootEl.dataset.treeSheet || "Sheet3";
    const defaultMode = rootEl.dataset.defaultMode === "tree" ? "tree" : "flat";
    const allowSwitch = rootEl.dataset.allowSwitch !== "false";

    if (!sheetId || !apiKey) return;

    const state = {
      mode: defaultMode,
      cache: new Map(), // sheetName -> normalized record[]
      loading: false,
      error: null,
      // Classic (flat) filters
      selectedType: "",
      selectedDesc: "",
      searchQuery: "",
      // Tree path
      treePath: [],
      // Sorting
      sortKey: "fileName",
      sortDir: "asc"
    };

    // Mount static skeleton containers inside rootEl
    const tabs = allowSwitch
      ? el("div", { className: "dir-tabs", role: "tablist", "aria-label": "Document view mode" }, [
          el("button", {
            type: "button",
            className: "dir-tab",
            role: "tab",
            id: "tab-flat",
            "aria-selected": String(state.mode === "flat"),
            onClick: () => switchMode("flat")
          }, [el("i", { className: "fas fa-list", "aria-hidden": "true" }), " Category View"]),
          el("button", {
            type: "button",
            className: "dir-tab",
            role: "tab",
            id: "tab-tree",
            "aria-selected": String(state.mode === "tree"),
            onClick: () => switchMode("tree")
          }, [el("i", { className: "fas fa-sitemap", "aria-hidden": "true" }), " Folder Tree"])
        ])
      : null;

    const headerTitle = el("div", {}, [
      el("h3", { className: "h5 mb-0", text: rootEl.dataset.title || "Project Document Directory" }),
      el("p", {
        className: "small text-muted mb-0",
        text: "Search, filter, and open drawings, specifications, and project records."
      })
    ]);

    const header = el("div", { className: "dir-header" }, [headerTitle, tabs].filter(Boolean));
    const toolbar = el("div", { className: "dir-toolbar" });
    const metaBar = el("div", { className: "dir-meta-bar" });
    const body = el("div", { className: "dir-body", "aria-live": "polite" });

    rootEl.classList.add("dir-shell");
    rootEl.replaceChildren(header, toolbar, metaBar, body);

    function currentSheetName() {
      return state.mode === "tree" ? treeSheet : flatSheet;
    }

    function currentRecords() {
      return state.cache.get(currentSheetName()) || [];
    }

    function switchMode(mode) {
      if (state.mode === mode) return;
      state.mode = mode;
      state.error = null;
      state.searchQuery = "";
      state.selectedType = "";
      state.selectedDesc = "";
      state.treePath = [];
      if (tabs) {
        tabs.querySelector("#tab-flat").setAttribute("aria-selected", String(mode === "flat"));
        tabs.querySelector("#tab-tree").setAttribute("aria-selected", String(mode === "tree"));
      }
      loadCurrentSheet();
    }

    async function loadCurrentSheet(forceRefresh = false) {
      const sheetName = currentSheetName();
      if (!forceRefresh && state.cache.has(sheetName)) {
        state.loading = false;
        state.error = null;
        render();
        return;
      }

      state.loading = true;
      state.error = null;
      render();

      try {
        const rows = await fetchSheetValues(sheetId, sheetName, apiKey);
        state.cache.set(sheetName, normalizeRows(rows));
        state.error = null;
      } catch (err) {
        state.error = err instanceof Error ? err.message : "Unable to load documents right now.";
      } finally {
        state.loading = false;
        render();
      }
    }

    function toggleSort(key) {
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortKey = key;
        state.sortDir = "asc";
      }
      renderBody(getDisplayFiles());
    }

    function getTreeNode(tree) {
      let node = tree;
      const validPath = [];
      for (const seg of state.treePath) {
        if (node.children.has(seg)) {
          node = node.children.get(seg);
          validPath.push(seg);
        } else {
          break;
        }
      }
      state.treePath = validPath;
      return node;
    }

    function sortFiles(list) {
      const factor = state.sortDir === "asc" ? 1 : -1;
      return list.toSorted((a, b) => {
        const av = String(a[state.sortKey] || "").toLowerCase();
        const bv = String(b[state.sortKey] || "").toLowerCase();
        return av.localeCompare(bv) * factor;
      });
    }

    function getDisplayFiles() {
      const records = currentRecords();
      const q = state.searchQuery.trim().toLowerCase();

      if (state.mode === "flat") {
        const filtered = records.filter((item) => {
          if (state.selectedType && item.type !== state.selectedType) return false;
          if (state.selectedDesc && item.description !== state.selectedDesc) return false;
          if (q) {
            const hay = `${item.fileName} ${item.type} ${item.description}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return sortFiles(filtered);
      }

      // Tree mode: if searching, search across the entire sheet so users find files immediately
      if (q) {
        const matches = records.filter((item) => {
          const hay = `${item.fileName} ${item.segments.join(" ")}`.toLowerCase();
          return hay.includes(q);
        });
        return sortFiles(matches);
      }

      const tree = buildTree(records);
      const node = getTreeNode(tree);
      return sortFiles(node.files);
    }

    function resetFilters() {
      state.selectedType = "";
      state.selectedDesc = "";
      state.searchQuery = "";
      state.treePath = [];
      render();
    }

    function renderToolbar() {
      const records = currentRecords();
      const searchInput = el("input", {
        type: "search",
        id: "dirSearchInput",
        className: "form-control dir-control",
        placeholder: "Search by file name, discipline, or keyword...",
        value: state.searchQuery,
        "aria-label": "Search repository documents",
        onInput: (e) => {
          state.searchQuery = e.target.value;
          const files = getDisplayFiles();
          renderMetaBar(files);
          renderBody(files);
        }
      });

      const searchGroup = el("div", { className: "dir-search-field" }, [
        el("label", { className: "dir-label", for: "dirSearchInput", text: "Search Documents" }),
        el("div", { className: "dir-search-wrap" }, [
          el("i", { className: "fas fa-search", "aria-hidden": "true" }),
          searchInput
        ])
      ]);

      const controls = [searchGroup];

      if (state.mode === "flat") {
        const types = [...new Set(records.map((r) => r.type))].toSorted((a, b) => a.localeCompare(b));
        const typeSelect = el(
          "select",
          {
            id: "dirTypeSelect",
            className: "form-select dir-control",
            "aria-label": "Filter by document type",
            onChange: (e) => {
              state.selectedType = e.target.value;
              state.selectedDesc = "";
              render();
            }
          },
          [
            el("option", { value: "", text: "All Document Types" }),
            ...types.map((t) => el("option", { value: t, text: t, selected: state.selectedType === t }))
          ]
        );

        const descOptions = [
          ...new Set(
            records
              .filter((r) => !state.selectedType || r.type === state.selectedType)
              .map((r) => r.description)
          )
        ].toSorted((a, b) => a.localeCompare(b));

        const descSelect = el(
          "select",
          {
            id: "dirDescSelect",
            className: "form-select dir-control",
            disabled: !descOptions.length,
            "aria-label": "Filter by description",
            onChange: (e) => {
              state.selectedDesc = e.target.value;
              const files = getDisplayFiles();
              renderMetaBar(files);
              renderBody(files);
            }
          },
          [
            el("option", { value: "", text: "All Descriptions" }),
            ...descOptions.map((d) => el("option", { value: d, text: d, selected: state.selectedDesc === d }))
          ]
        );

        controls.push(
          el("div", {}, [el("label", { className: "dir-label", for: "dirTypeSelect", text: "Document Type" }), typeSelect]),
          el("div", {}, [el("label", { className: "dir-label", for: "dirDescSelect", text: "Description / Category" }), descSelect])
        );
      } else {
        const tree = buildTree(records);
        let node = tree;
        state.treePath.forEach((seg, idx) => {
          const children = [...node.children.keys()].toSorted((a, b) => a.localeCompare(b));
          const sel = el(
            "select",
            {
              id: `dirFolderLevel${idx}`,
              className: "form-select dir-control",
              "aria-label": `Folder level ${idx + 1}`,
              onChange: (e) => {
                const val = e.target.value;
                state.treePath = val ? state.treePath.slice(0, idx).concat(val) : state.treePath.slice(0, idx);
                render();
              }
            },
            [
              el("option", { value: "", text: "All" }),
              ...children.map((c) => el("option", { value: c, text: c, selected: c === seg }))
            ]
          );
          controls.push(
            el("div", {}, [
              el("label", {
                className: "dir-label",
                for: `dirFolderLevel${idx}`,
                text: idx === 0 ? "Folder Level 1" : `Inside: ${state.treePath[idx - 1]}`
              }),
              sel
            ])
          );
          node = node.children.get(seg) || node;
        });

        if (node.children.size > 0 && !state.searchQuery.trim()) {
          const nextIdx = state.treePath.length;
          const nextSelect = el(
            "select",
            {
              id: `dirFolderLevel${nextIdx}`,
              className: "form-select dir-control",
              "aria-label": nextIdx === 0 ? "Select folder" : "Select subfolder",
              onChange: (e) => {
                if (e.target.value) {
                  state.treePath = state.treePath.concat(e.target.value);
                  render();
                }
              }
            },
            [
              el("option", { value: "", text: nextIdx === 0 ? "Browse Folder..." : "Open Subfolder..." }),
              ...[...node.children.keys()]
                .toSorted((a, b) => a.localeCompare(b))
                .map((c) => el("option", { value: c, text: c }))
            ]
          );
          controls.push(
            el("div", {}, [
              el("label", {
                className: "dir-label",
                for: `dirFolderLevel${nextIdx}`,
                text: nextIdx === 0 ? "Document Folder" : "Subfolder"
              }),
              nextSelect
            ])
          );
        }
      }

      const resetBtn = el(
        "button",
        {
          type: "button",
          className: "btn btn-outline-secondary",
          onClick: resetFilters
        },
        [el("i", { className: "fas fa-undo", "aria-hidden": "true" }), "Reset"]
      );

      controls.push(el("div", { className: "dir-reset-col" }, [resetBtn]));
      toolbar.replaceChildren(el("div", { className: "dir-grid" }, controls));
    }

    function renderMetaBar(files) {
      const left = el("div", { className: "dir-breadcrumb" });
      if (state.mode === "tree") {
        left.append(
          el("button", {
            type: "button",
            className: "dir-crumb-btn",
            "aria-current": state.treePath.length === 0 ? "true" : "false",
            onClick: () => {
              state.treePath = [];
              state.searchQuery = "";
              render();
            }
          }, [el("i", { className: "fas fa-home me-1", "aria-hidden": "true" }), "All Folders"])
        );
        state.treePath.forEach((seg, idx) => {
          left.append(el("span", { text: "/", "aria-hidden": "true" }));
          left.append(
            el("button", {
              type: "button",
              className: "dir-crumb-btn",
              "aria-current": idx === state.treePath.length - 1 ? "true" : "false",
              onClick: () => {
                state.treePath = state.treePath.slice(0, idx + 1);
                render();
              },
              text: seg
            })
          );
        });
      } else {
        const total = currentRecords().length;
        const summary = state.loading
          ? "Loading repository index..."
          : state.error
          ? "Connection issue"
          : `Showing ${files.length} of ${total} document${total === 1 ? "" : "s"}`;
        left.append(el("span", { className: "fw-semibold text-dark", text: summary }));
      }

      const right = el("div", { className: "d-flex align-items-center gap-2" });
      if (state.mode === "tree" && !state.loading && !state.error) {
        right.append(
          el("span", {
            text: state.searchQuery.trim()
              ? `${files.length} matching file${files.length === 1 ? "" : "s"}`
              : `${currentRecords().length} total records`
          })
        );
      }
      right.append(
        el("button", {
          type: "button",
          className: "btn btn-sm btn-soft",
          onClick: () => loadCurrentSheet(true),
          title: "Refresh latest data from Google Sheets"
        }, [el("i", { className: "fas fa-sync-alt", "aria-hidden": "true" }), "Refresh"])
      );

      metaBar.replaceChildren(left, right);
    }

    function renderBody(files) {
      if (state.loading) {
        body.replaceChildren(
          el("div", { className: "dir-state" }, [
            el("div", { className: "dir-state-icon" }, [
              el("div", { className: "spinner-border spinner-border-sm", role: "status" }, [
                el("span", { className: "visually-hidden", text: "Loading..." })
              ])
            ]),
            el("h4", { className: "h6 mb-1", text: "Loading engineering documents..." }),
            el("p", { className: "small text-muted mb-0", text: `Fetching index from ${currentSheetName()}` })
          ])
        );
        return;
      }

      if (state.error) {
        body.replaceChildren(
          el("div", { className: "dir-state dir-state--error" }, [
            el("div", { className: "dir-state-icon" }, [
              el("i", { className: "fas fa-exclamation-triangle", "aria-hidden": "true" })
            ]),
            el("h4", { className: "h6 mb-2", text: "Unable to fetch live document directory" }),
            el("p", { className: "small text-muted mx-auto mb-3", style: "max-width: 520px;", text: state.error }),
            el("button", {
              type: "button",
              className: "btn btn-primary btn-sm",
              onClick: () => loadCurrentSheet(true)
            }, [el("i", { className: "fas fa-redo", "aria-hidden": "true" }), "Try Again"])
          ])
        );
        return;
      }

      const nodesToMount = [];

      // Render folder tiles in Tree Mode when not actively searching
      if (state.mode === "tree" && !state.searchQuery.trim()) {
        const tree = buildTree(currentRecords());
        const node = getTreeNode(tree);
        if (node.children.size > 0) {
          const tiles = [...node.children.values()]
            .toSorted((a, b) => a.name.localeCompare(b.name))
            .map((child) =>
              el(
                "button",
                {
                  type: "button",
                  className: "folder-tile",
                  onClick: () => {
                    state.treePath = state.treePath.concat(child.name);
                    render();
                  }
                },
                [
                  el("i", { className: "fas fa-folder", "aria-hidden": "true" }),
                  el("span", { className: "overflow-hidden" }, [
                    el("span", { className: "folder-tile-name", text: child.name }),
                    el("span", {
                      className: "folder-tile-count",
                      text: `${child.totalFiles} file${child.totalFiles === 1 ? "" : "s"}`
                    })
                  ])
                ]
              )
            );
          nodesToMount.push(el("div", { className: "folder-tiles border-bottom" }, tiles));
        }
      }

      if (files.length === 0) {
        if (nodesToMount.length === 0) {
          body.replaceChildren(
            el("div", { className: "dir-state" }, [
              el("div", { className: "dir-state-icon" }, [
                el("i", { className: "fas fa-folder-open", "aria-hidden": "true" })
              ]),
              el("h4", { className: "h6 mb-1", text: "No documents match your filter" }),
              el("p", {
                className: "small text-muted mb-3",
                text: "Try clearing your search term or selecting a different document category."
              }),
              el("button", {
                type: "button",
                className: "btn btn-soft btn-sm",
                onClick: resetFilters
              }, "Clear Filters")
            ])
          );
          return;
        }
        body.replaceChildren(...nodesToMount);
        return;
      }

      const sortIcon = (key) => {
        if (state.sortKey !== key) return "fas fa-sort text-muted";
        return state.sortDir === "asc" ? "fas fa-sort-up text-primary" : "fas fa-sort-down text-primary";
      };

      const thead = el("thead", {}, [
        el("tr", {}, [
          el("th", {}, [
            el("button", { type: "button", className: "dir-sort-btn", onClick: () => toggleSort("fileName") }, [
              "File Name",
              el("i", { className: sortIcon("fileName"), "aria-hidden": "true" })
            ])
          ]),
          el("th", {}, [
            el("button", { type: "button", className: "dir-sort-btn", onClick: () => toggleSort("type") }, [
              "Category / Path",
              el("i", { className: sortIcon("type"), "aria-hidden": "true" })
            ])
          ]),
          el("th", { className: "text-end", style: "width: 130px;", text: "Action" })
        ])
      ]);

      const tbody = el(
        "tbody",
        {},
        files.map((file) => {
          const badge = getFileBadge(file.fileName);
          const pathLabel =
            state.mode === "tree" ? file.segments.join(" / ") : `${file.type} / ${file.description}`;

          return el("tr", {}, [
            el("td", {}, [
              el("div", { className: "file-cell" }, [
                el("span", { className: `file-badge ${badge.cls}`, text: badge.label }),
                el("span", { className: "fw-semibold", text: file.fileName })
              ])
            ]),
            el("td", {}, [el("span", { className: "dir-path-pill", text: pathLabel })]),
            el("td", { className: "text-end" }, [
              el(
                "a",
                {
                  href: file.fileLink,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  className: "btn btn-sm btn-soft"
                },
                [el("i", { className: "fas fa-external-link-alt", "aria-hidden": "true" }), "View"]
              )
            ])
          ]);
        })
      );

      nodesToMount.push(el("div", { className: "dir-table-wrap" }, [el("table", { className: "dir-table" }, [thead, tbody])]));
      body.replaceChildren(...nodesToMount);
    }

    function render() {
      const files = getDisplayFiles();
      renderToolbar();
      renderMetaBar(files);
      renderBody(files);
    }

    loadCurrentSheet();
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-abhilekh-directory]").forEach(initDirectory);
  });
})();
