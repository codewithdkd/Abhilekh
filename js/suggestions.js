/**
 * Abhilekh — Native Suggestions Form Client
 * Submits suggestions directly to POST /api/suggestions (Firestore Enterprise),
 * enforces client-side validation, prevents accidental double submissions via clientRequestId,
 * and displays the unique generated reference number on success.
 */
(function () {
  "use strict";

  const cfg = window.ABHILEKH_BLOG_CONFIG || {};
  const API_BASE = String(cfg.apiBaseUrl || "").replace(/\/+$/, "");

  function makeRequestId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `sugreq_${crypto.randomUUID()}`;
    }
    return `sugreq_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function isValidEmail(val) {
    return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(val || "").trim());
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

  document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("suggestionForm");
    if (!form) return;

    const feedback = document.getElementById("suggestionFeedback");
    const successPane = document.getElementById("suggestionSuccess");
    const refValEl = document.getElementById("sugRefValue");
    const submittedAtEl = document.getElementById("sugSubmittedAt");
    const copyRefBtn = document.getElementById("sugCopyRefBtn");
    const anotherBtn = document.getElementById("sugAnotherBtn");
    const submitBtn = document.getElementById("sugSubmitBtn");
    const descEl = document.getElementById("sugDesc");
    const charCountEl = document.getElementById("sugCharCount");

    let currentRequestId = makeRequestId();
    let submitting = false;

    const setFeedback = (msg, kind = "error") => {
      if (!feedback) return;
      if (!msg) {
        feedback.className = "d-none mb-3";
        feedback.textContent = "";
        return;
      }
      feedback.className = `blog-feedback blog-feedback--${kind} mb-3`;
      feedback.textContent = msg;
    };

    descEl?.addEventListener("input", () => {
      if (charCountEl) charCountEl.textContent = `${descEl.value.length} / 4000`;
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (submitting) return;
      setFeedback("");

      const employeeName = (document.getElementById("sugName")?.value || "").trim();
      const employeeEmail = (document.getElementById("sugEmail")?.value || "").trim().toLowerCase();
      const department = (document.getElementById("sugDept")?.value || "").trim();
      const category = (document.getElementById("sugCategory")?.value || "").trim();
      const title = (document.getElementById("sugTitle")?.value || "").trim();
      const description = (descEl?.value || "").trim();
      const website = (document.getElementById("sugWebsite")?.value || "").trim();

      if (employeeName.length < 2) {
        setFeedback("Please enter your name (at least 2 characters).");
        document.getElementById("sugName")?.focus();
        return;
      }
      if (!isValidEmail(employeeEmail)) {
        setFeedback("Please enter a valid email address.");
        document.getElementById("sugEmail")?.focus();
        return;
      }
      if (!category) {
        setFeedback("Please select a suggestion category.");
        document.getElementById("sugCategory")?.focus();
        return;
      }
      if (title.length < 5) {
        setFeedback("Please enter a suggestion title (at least 5 characters).");
        document.getElementById("sugTitle")?.focus();
        return;
      }
      if (description.length < 10) {
        setFeedback("Please describe your suggestion in at least 10 characters.");
        descEl?.focus();
        return;
      }

      submitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.querySelector("span").textContent = "Submitting…";
      }

      try {
        const res = await fetch(`${API_BASE}/api/suggestions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Abhilekh-CSRF": "1"
          },
          body: JSON.stringify({
            employeeName,
            employeeEmail,
            department,
            category,
            title,
            description,
            website,
            clientRequestId: currentRequestId
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Unable to submit suggestion (HTTP ${res.status}).`);
        }

        if (refValEl) refValEl.textContent = data.reference_number || "SUG-0000";
        if (submittedAtEl) {
          submittedAtEl.textContent = data.submitted_at
            ? `Submitted on ${formatDateTime(data.submitted_at)}${data.duplicate ? " (existing submission returned)" : ""}`
            : "";
        }
        form.classList.add("d-none");
        successPane?.classList.remove("d-none");
        setFeedback("");
        currentRequestId = makeRequestId();
      } catch (err) {
        setFeedback(err.message || "Unable to submit your suggestion right now. Please try again.");
      } finally {
        submitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.querySelector("span").textContent = "Submit Suggestion";
        }
      }
    });

    copyRefBtn?.addEventListener("click", async () => {
      const refText = refValEl?.textContent || "";
      if (!refText) return;
      try {
        await navigator.clipboard.writeText(refText);
        copyRefBtn.textContent = "Copied!";
        window.setTimeout(() => {
          copyRefBtn.replaceChildren(
            Object.assign(document.createElement("i"), { className: "fas fa-copy", "aria-hidden": "true" }),
            " Copy Reference"
          );
        }, 1400);
      } catch {
        copyRefBtn.textContent = refText;
      }
    });

    anotherBtn?.addEventListener("click", () => {
      form.reset();
      if (charCountEl) charCountEl.textContent = "0 / 4000";
      currentRequestId = makeRequestId();
      successPane?.classList.add("d-none");
      form.classList.remove("d-none");
      setFeedback("");
      document.getElementById("sugName")?.focus();
    });
  });
})();
