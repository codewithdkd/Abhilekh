"use strict";

const { FieldValue } = require("firebase-admin/firestore");
const { generateId, normalizeEmail, employeeUidFromEmail } = require("./security");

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

function docKeyForEmail(email) {
  return employeeUidFromEmail(email);
}

/**
 * Shared pure filter/pagination helpers so Firestore & Memory backends behave identically.
 */
function filterAndPaginateBlogs(allBlogs, { category = "all", tag = "", search = "", sort = "latest", page = 1, limit = 8 } = {}) {
  const sortMode = String(sort || "latest").trim().toLowerCase();
  const published = allBlogs
    .filter((b) => b.status === "PUBLISHED")
    .sort((a, b) => {
      if (sortMode === "popular" || sortMode === "views") {
        const diff = (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0);
        if (diff !== 0) return diff;
      }
      return String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));
    });

  const catSlug = String(category || "all").trim().toLowerCase();
  const tagFilter = String(tag || "").trim().toLowerCase();
  const q = String(search || "").trim().toLowerCase();

  const filtered = published.filter((b) => {
    if (catSlug && catSlug !== "all" && b.categorySlug !== catSlug) return false;
    const tagList = Array.isArray(b.tags) ? b.tags : [];
    if (tagFilter && !tagList.some((t) => String(t).toLowerCase() === tagFilter)) return false;
    if (q) {
      const hay = `${b.title} ${b.excerpt} ${b.content} ${b.authorName} ${b.category} ${b.blogId} ${tagList.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const safeLimit = Math.min(Math.max(1, Number(limit) || 8), 50);
  const safePage = Math.max(1, Number(page) || 1);
  const total = filtered.length;
  const end = safePage * safeLimit;
  const slice = filtered.slice((safePage - 1) * safeLimit, end);

  return {
    items: slice,
    featured: published.length && catSlug === "all" && !tagFilter && !q ? published[0] : null,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      hasMore: end < total
    }
  };
}

function buildThreadedComments(allComments, { page = 1, limit = 10 } = {}) {
  const sorted = allComments
    .slice()
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));

  const byParent = new Map();
  const topLevel = [];
  for (const c of sorted) {
    if (c.parentId) {
      if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
      byParent.get(c.parentId).push(c);
    } else {
      topLevel.push(c);
    }
  }

  function hydrate(node) {
    const replies = (byParent.get(node.id) || []).map(hydrate);
    return {
      id: node.id,
      blog_id: node.blogId,
      parent_id: node.parentId || null,
      employee_id: node.employeeId,
      employee_name: node.deleted ? "Deleted" : node.employeeName,
      content: node.deleted ? "[This comment was deleted by its author]" : node.content,
      is_deleted: Boolean(node.deleted),
      created_at: node.createdAt,
      updated_at: node.updatedAt || node.createdAt,
      replies
    };
  }

  // Newest top-level comments first for active discussions; replies stay chronological
  const visibleTop = topLevel
    .filter((c) => !c.deleted || (byParent.get(c.id) || []).length > 0)
    .reverse();

  const safeLimit = Math.min(Math.max(1, Number(limit) || 10), 50);
  const safePage = Math.max(1, Number(page) || 1);
  const totalTop = visibleTop.length;
  const totalAll = sorted.filter((c) => !c.deleted).length;
  const end = safePage * safeLimit;
  const paged = visibleTop.slice((safePage - 1) * safeLimit, end).map(hydrate);

  return {
    items: paged,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total: totalTop,
      totalComments: totalAll,
      hasMore: end < totalTop
    }
  };
}

const SUGGESTION_CATEGORIES = [
  "Website Improvement",
  "New Feature",
  "Process Improvement",
  "Technical Knowledge Sharing",
  "Project Management",
  "Other"
];

const SUGGESTION_STATUSES = [
  "New",
  "Under Review",
  "Accepted",
  "Implemented",
  "Rejected"
];

const BLOG_STATUSES = [
  "PENDING_REVIEW",
  "PUBLISHED",
  "REJECTED"
];

function filterSuggestions(allItems, { search = "", category = "all", status = "all", from = "", to = "" } = {}) {
  const q = String(search || "").trim().toLowerCase();
  const cat = String(category || "all").trim();
  const st = String(status || "all").trim();
  const fromMs = from ? Date.parse(`${String(from).trim()}T00:00:00.000Z`) : NaN;
  const toMs = to ? Date.parse(`${String(to).trim()}T23:59:59.999Z`) : NaN;

  return allItems
    .filter((s) => {
      if (cat && cat.toLowerCase() !== "all" && s.category !== cat) return false;
      if (st && st.toLowerCase() !== "all" && s.status !== st) return false;
      if (!Number.isNaN(fromMs) || !Number.isNaN(toMs)) {
        const ts = Date.parse(s.submittedAt || "");
        if (Number.isNaN(ts)) return false;
        if (!Number.isNaN(fromMs) && ts < fromMs) return false;
        if (!Number.isNaN(toMs) && ts > toMs) return false;
      }
      if (q) {
        const hay = [s.referenceNumber, s.employeeName, s.employeeEmail, s.department, s.title, s.category, s.description]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")));
}

class FirestoreRepository {
  constructor(firestore) {
    this.fs = firestore;
    this.col = {
      employees: firestore.collection("employees"),
      otp: firestore.collection("otp_verifications"),
      sessions: firestore.collection("employee_sessions"),
      categories: firestore.collection("blog_categories"),
      blogs: firestore.collection("blogs"),
      images: firestore.collection("blog_images"),
      blobs: firestore.collection("blog_image_blobs"),
      comments: firestore.collection("comments"),
      reports: firestore.collection("comment_reports"),
      suggestions: firestore.collection("suggestions"),
      emails: firestore.collection("email_notification_logs"),
      counters: firestore.collection("counters")
    };
  }

  async ensureSeedCategories() {
    const snap = await this.col.categories.limit(1).get();
    if (!snap.empty) return;
    const batch = this.fs.batch();
    DEFAULT_CATEGORIES.forEach((cat, idx) => {
      batch.set(this.col.categories.doc(cat.slug), {
        slug: cat.slug,
        name: cat.name,
        displayOrder: idx,
        createdAt: new Date().toISOString()
      });
    });
    await batch.commit();
  }

  async nextBlogId() {
    const ref = this.col.counters.doc("blog_id_sequence");
    return this.fs.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      const current = doc.exists ? Number(doc.data().value || 1000) : 1000;
      const next = current + 1;
      tx.set(ref, { value: next, updatedAt: new Date().toISOString() });
      return `BLOG-${next}`;
    });
  }

  async getEmployeeByEmail(email) {
    const id = docKeyForEmail(email);
    const snap = await this.col.employees.doc(id).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  async getEmployeeById(id) {
    const snap = await this.col.employees.doc(id).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  async upsertEmployee({ email, name }) {
    const norm = normalizeEmail(email);
    const id = docKeyForEmail(norm);
    const ref = this.col.employees.doc(id);
    const now = new Date().toISOString();
    const existing = await ref.get();
    if (existing.exists) {
      const data = existing.data();
      const updatedName = name && name.trim() ? name.trim() : data.name || norm.split("@")[0];
      await ref.update({
        name: updatedName,
        lastVerifiedAt: now,
        updatedAt: now
      });
      return { id, ...data, name: updatedName, lastVerifiedAt: now, updatedAt: now };
    }
    const record = {
      email: norm,
      firebaseUid: id,
      name: (name && name.trim()) || "",
      domain: norm.split("@")[1] || "",
      isVerified: true,
      createdAt: now,
      lastVerifiedAt: now,
      updatedAt: now
    };
    await ref.set(record);
    return { id, ...record };
  }

  async updateEmployeeName(employeeId, name) {
    const clean = String(name || "").trim().slice(0, 100);
    if (!clean) return;
    await this.col.employees.doc(employeeId).update({
      name: clean,
      updatedAt: new Date().toISOString()
    });
  }

  async saveOtpChallenge({ email, otpHash, expiresAt, lastSentAt }) {
    const id = docKeyForEmail(email);
    await this.col.otp.doc(id).set({
      email: normalizeEmail(email),
      otpHash,
      attempts: 0,
      usedAt: null,
      expiresAt,
      lastSentAt,
      createdAt: new Date().toISOString()
    });
  }

  async getOtpChallenge(email) {
    const snap = await this.col.otp.doc(docKeyForEmail(email)).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  async incrementOtpAttempts(email) {
    const ref = this.col.otp.doc(docKeyForEmail(email));
    await ref.update({ attempts: FieldValue.increment(1) });
  }

  async markOtpUsed(email) {
    await this.col.otp.doc(docKeyForEmail(email)).update({
      usedAt: new Date().toISOString()
    });
  }

  async createSession(sessionData) {
    const id = sessionData.tokenHash;
    const record = {
      ...sessionData,
      revokedAt: null,
      createdAt: new Date().toISOString()
    };
    await this.col.sessions.doc(id).set(record);
    return { id, ...record };
  }

  async getActiveSession(tokenHash) {
    const snap = await this.col.sessions.doc(tokenHash).get();
    if (!snap.exists) return null;
    const data = snap.data();
    if (data.revokedAt) return null;
    if (new Date(data.expiresAt).getTime() <= Date.now()) return null;
    return { id: snap.id, ...data };
  }

  async updateSessionEmployeeName(tokenHash, name) {
    await this.col.sessions.doc(tokenHash).update({ employeeName: name });
  }

  async revokeSession(tokenHash) {
    const ref = this.col.sessions.doc(tokenHash);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.update({ revokedAt: new Date().toISOString() });
    return true;
  }

  async getCategories() {
    await this.ensureSeedCategories();
    const snap = await this.col.categories.orderBy("displayOrder", "asc").get();
    return snap.docs.map((d) => ({ slug: d.id, ...d.data() }));
  }

  async getCategoriesWithCounts() {
    const [categories, blogsSnap] = await Promise.all([
      this.getCategories(),
      this.col.blogs.where("status", "==", "PUBLISHED").get()
    ]);
    const counts = new Map();
    const customNames = new Map();
    const knownSlugs = new Set(categories.map((c) => c.slug));
    for (const d of blogsSnap.docs) {
      const data = d.data();
      const slug = data.categorySlug;
      if (!slug) continue;
      counts.set(slug, (counts.get(slug) || 0) + 1);
      if (!knownSlugs.has(slug) && data.category) {
        customNames.set(slug, data.category);
      }
    }
    const base = categories.map((c) => ({
      slug: c.slug,
      name: c.name,
      published_count: counts.get(c.slug) || 0
    }));
    const custom = [...customNames.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([slug, name]) => ({
        slug,
        name,
        is_custom: true,
        published_count: counts.get(slug) || 0
      }));
    return base.concat(custom);
  }

  async createBlog(blog) {
    await this.col.blogs.doc(blog.blogId).set(blog);
    return blog;
  }

  async addBlogImages(images) {
    const batch = this.fs.batch();
    for (const img of images) {
      batch.set(this.col.images.doc(img.imageId), img);
    }
    await batch.commit();
  }

  async saveImageBlob(blob) {
    await this.col.blobs.doc(blob.imageId).set({
      ...blob,
      createdAt: new Date().toISOString()
    });
  }

  async getImageBlob(imageId) {
    const snap = await this.col.blobs.doc(imageId).get();
    return snap.exists ? snap.data() : null;
  }

  async deleteImageBlob(imageId) {
    await this.col.blobs.doc(imageId).delete();
  }

  async updateBlog(blogId, patch) {
    const next = { ...patch, updatedAt: new Date().toISOString() };
    await this.col.blogs.doc(blogId).update(next);
    const snap = await this.col.blogs.doc(blogId).get();
    return snap.exists ? snap.data() : null;
  }

  async incrementBlogView(blogId) {
    await this.col.blogs.doc(blogId).update({
      viewCount: FieldValue.increment(1)
    });
  }

  async listBlogImages(blogId) {
    const snap = await this.col.images.where("blogId", "==", blogId).get();
    return snap.docs
      .map((d) => d.data())
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
  }

  async removeBlogImage(imageId) {
    await this.col.images.doc(imageId).delete();
  }

  async deleteBlog(blogId) {
    const [imgSnap, cmtSnap, rptSnap] = await Promise.all([
      this.col.images.where("blogId", "==", blogId).get(),
      this.col.comments.where("blogId", "==", blogId).get(),
      this.col.reports.where("blogId", "==", blogId).get()
    ]);
    const imageIds = imgSnap.docs.map((d) => d.id);
    const batch = this.fs.batch();
    imgSnap.docs.forEach((d) => batch.delete(d.ref));
    cmtSnap.docs.forEach((d) => batch.delete(d.ref));
    rptSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(this.col.blogs.doc(blogId));
    await batch.commit();
    return { imageIds };
  }

  async listBlogs(opts) {
    const snap = await this.col.blogs.where("status", "==", "PUBLISHED").get();
    const all = snap.docs.map((d) => d.data());
    return filterAndPaginateBlogs(all, opts);
  }

  async getBlogBySlug(slug) {
    const snap = await this.col.blogs.where("slug", "==", slug).where("status", "==", "PUBLISHED").limit(1).get();
    if (snap.empty) return null;
    const blog = snap.docs[0].data();

    const [imgSnap, relSnap] = await Promise.all([
      this.col.images.where("blogId", "==", blog.blogId).get(),
      this.col.blogs.where("status", "==", "PUBLISHED").get()
    ]);

    const images = imgSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));

    const related = relSnap.docs
      .map((d) => d.data())
      .filter((b) => b.blogId !== blog.blogId)
      .sort((a, b) => {
        const sameCatA = a.categorySlug === blog.categorySlug ? 1 : 0;
        const sameCatB = b.categorySlug === blog.categorySlug ? 1 : 0;
        if (sameCatA !== sameCatB) return sameCatB - sameCatA;
        return String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));
      })
      .slice(0, 4);

    return { ...blog, images, related };
  }

  async getBlogById(blogId) {
    const snap = await this.col.blogs.doc(blogId).get();
    return snap.exists ? snap.data() : null;
  }

  async listComments({ blogId, page, limit }) {
    const snap = await this.col.comments.where("blogId", "==", blogId).get();
    const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return buildThreadedComments(all, { page, limit });
  }

  async getCommentById(commentId) {
    const snap = await this.col.comments.doc(commentId).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  async findCommentByRequestId(clientRequestId, blogId) {
    if (!clientRequestId || !blogId) return null;
    const snap = await this.col.comments
      .where("blogId", "==", blogId)
      .where("clientRequestId", "==", clientRequestId)
      .limit(1)
      .get();
    return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
  }

  async createComment(comment) {
    const id = generateId("cmt");
    const now = new Date().toISOString();
    const record = {
      ...comment,
      deleted: false,
      createdAt: now,
      updatedAt: now
    };
    await this.col.comments.doc(id).set(record);
    return { id, ...record };
  }

  async updateComment(commentId, { content }) {
    const updatedAt = new Date().toISOString();
    await this.col.comments.doc(commentId).update({ content, updatedAt });
    const snap = await this.col.comments.doc(commentId).get();
    return { id: snap.id, ...snap.data() };
  }

  async deleteComment(commentId) {
    const repliesSnap = await this.col.comments.where("parentId", "==", commentId).limit(1).get();
    if (!repliesSnap.empty) {
      await this.col.comments.doc(commentId).update({
        deleted: true,
        content: "",
        updatedAt: new Date().toISOString()
      });
      return { mode: "soft" };
    }
    await this.col.comments.doc(commentId).delete();
    return { mode: "hard" };
  }

  async reportComment({ commentId, blogId, reporterEmployeeId, reporterEmail, reason }) {
    const reportId = `${commentId}_${reporterEmployeeId}`;
    const ref = this.col.reports.doc(reportId);
    const snap = await ref.get();
    if (snap.exists) return { duplicate: true, id: reportId };
    await ref.set({
      commentId,
      blogId,
      reporterEmployeeId,
      reporterEmail,
      reason,
      createdAt: new Date().toISOString()
    });
    return { duplicate: false, id: reportId };
  }

  async logEmail(entry) {
    await this.col.emails.doc(generateId("mail")).set({
      ...entry,
      loggedAt: new Date().toISOString()
    });
  }

  // ---- Suggestions & Admin Console ----
  async nextSuggestionRef() {
    const ref = this.col.counters.doc("suggestion_id_sequence");
    return this.fs.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      const current = doc.exists ? Number(doc.data().value || 1000) : 1000;
      const next = current + 1;
      tx.set(ref, { value: next, updatedAt: new Date().toISOString() });
      return `SUG-${next}`;
    });
  }

  async createSuggestion(data) {
    const now = new Date().toISOString();
    const record = {
      ...data,
      status: "New",
      adminRemarks: "",
      reviewedBy: "",
      submittedAt: now,
      updatedAt: now
    };
    await this.col.suggestions.doc(record.referenceNumber).set(record);
    return record;
  }

  async findSuggestionByRequestId(clientRequestId) {
    if (!clientRequestId) return null;
    const snap = await this.col.suggestions.where("clientRequestId", "==", clientRequestId).limit(1).get();
    return snap.empty ? null : snap.docs[0].data();
  }

  async findRecentSuggestionByFingerprint(fingerprint, sinceIso) {
    if (!fingerprint) return null;
    const snap = await this.col.suggestions.where("fingerprint", "==", fingerprint).limit(10).get();
    const cutoff = Date.parse(sinceIso || "");
    for (const d of snap.docs) {
      const item = d.data();
      if (!Number.isNaN(cutoff) && Date.parse(item.submittedAt || "") >= cutoff) {
        return item;
      }
    }
    return null;
  }

  async getSuggestionByRef(referenceNumber) {
    const snap = await this.col.suggestions.doc(String(referenceNumber)).get();
    return snap.exists ? snap.data() : null;
  }

  async listSuggestions(filters = {}) {
    const snap = await this.col.suggestions.get();
    const all = snap.docs.map((d) => d.data());
    return filterSuggestions(all, filters);
  }

  async updateSuggestion(referenceNumber, { status, adminRemarks, reviewedBy }) {
    const ref = this.col.suggestions.doc(String(referenceNumber));
    const snap = await ref.get();
    if (!snap.exists) return null;
    const patch = { updatedAt: new Date().toISOString() };
    if (status !== undefined) patch.status = status;
    if (adminRemarks !== undefined) patch.adminRemarks = adminRemarks;
    if (reviewedBy !== undefined) patch.reviewedBy = reviewedBy;
    await ref.update(patch);
    return { ...snap.data(), ...patch };
  }

  async deleteSuggestion(referenceNumber) {
    const ref = this.col.suggestions.doc(String(referenceNumber));
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async listAllCommentsAndReports() {
    const [blogsSnap, commentsSnap, reportsSnap] = await Promise.all([
      this.col.blogs.get(),
      this.col.comments.get(),
      this.col.reports.get()
    ]);
    const blogMap = new Map();
    blogsSnap.docs.forEach((d) => {
      const b = d.data();
      blogMap.set(b.blogId, { title: b.title, slug: b.slug });
    });

    const comments = commentsSnap.docs
      .map((d) => {
        const c = { id: d.id, ...d.data() };
        const bm = blogMap.get(c.blogId) || {};
        return { ...c, blogTitle: bm.title || c.blogId, blogSlug: bm.slug || "" };
      })
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    const commentMap = new Map(comments.map((c) => [c.id, c]));
    const reports = reportsSnap.docs
      .map((d) => {
        const r = { id: d.id, ...d.data() };
        const c = commentMap.get(r.commentId) || {};
        const bm = blogMap.get(r.blogId) || {};
        return {
          ...r,
          commentContent: c.content || "",
          commentAuthor: c.employeeName || "Deleted",
          commentDeleted: Boolean(c.deleted),
          blogTitle: bm.title || r.blogId,
          blogSlug: bm.slug || ""
        };
      })
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    return { comments, reports };
  }

  async forceDeleteComment(commentId) {
    const snap = await this.col.comments.get();
    const toDelete = new Set([commentId]);
    let added = true;
    while (added) {
      added = false;
      for (const d of snap.docs) {
        const data = d.data();
        if (data.parentId && toDelete.has(data.parentId) && !toDelete.has(d.id)) {
          toDelete.add(d.id);
          added = true;
        }
      }
    }
    const reportsSnap = await this.col.reports.get();
    const batch = this.fs.batch();
    for (const id of toDelete) batch.delete(this.col.comments.doc(id));
    for (const r of reportsSnap.docs) {
      if (toDelete.has(r.data().commentId)) batch.delete(r.ref);
    }
    await batch.commit();
    return { deletedCount: toDelete.size };
  }

  async deleteReport(reportId) {
    const ref = this.col.reports.doc(String(reportId));
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async deleteCustomCategory(slug) {
    const defaultSlugs = new Set(DEFAULT_CATEGORIES.map((c) => c.slug));
    if (defaultSlugs.has(slug)) return { ok: false, reason: "default" };
    const blogsSnap = await this.col.blogs.where("categorySlug", "==", slug).get();
    if (!blogsSnap.empty) return { ok: false, reason: "in_use", inUseCount: blogsSnap.size };
    await this.col.categories.doc(slug).delete().catch(() => {});
    return { ok: true };
  }

  async listAllBlogs({ status = "all", search = "", category = "all" } = {}) {
    const snap = await this.col.blogs.get();
    const st = String(status || "all").trim().toUpperCase();
    const cat = String(category || "all").trim().toLowerCase();
    const q = String(search || "").trim().toLowerCase();
    return snap.docs
      .map((d) => d.data())
      .filter((b) => {
        if (st && st !== "ALL" && b.status !== st) return false;
        if (cat && cat !== "all" && b.categorySlug !== cat) return false;
        if (q) {
          const hay = [b.blogId, b.title, b.authorName, b.category, ...(Array.isArray(b.tags) ? b.tags : [])]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order = { PENDING_REVIEW: 0, REJECTED: 1, PUBLISHED: 2 };
        const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
        if (diff !== 0) return diff;
        return String(b.createdAt || b.publishedAt || "").localeCompare(String(a.createdAt || a.publishedAt || ""));
      });
  }

  async getBlogBySlugAnyStatus(slug) {
    const snap = await this.col.blogs.where("slug", "==", slug).limit(1).get();
    if (snap.empty) return null;
    const blog = snap.docs[0].data();
    const imgSnap = await this.col.images.where("blogId", "==", blog.blogId).get();
    const images = imgSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    return { ...blog, images };
  }

  async getAdminOverview() {
    const [sugSnap, blogsSnap, commentsSnap, reportsSnap] = await Promise.all([
      this.col.suggestions.get(),
      this.col.blogs.get(),
      this.col.comments.get(),
      this.col.reports.get()
    ]);
    const suggestionsByStatus = {};
    SUGGESTION_STATUSES.forEach((s) => { suggestionsByStatus[s] = 0; });
    sugSnap.docs.forEach((d) => {
      const st = d.data().status || "New";
      suggestionsByStatus[st] = (suggestionsByStatus[st] || 0) + 1;
    });
    let totalViews = 0;
    let pendingBlogs = 0;
    let publishedBlogs = 0;
    let rejectedBlogs = 0;
    blogsSnap.docs.forEach((d) => {
      const b = d.data();
      if (b.status === "PENDING_REVIEW") pendingBlogs += 1;
      else if (b.status === "REJECTED") rejectedBlogs += 1;
      else if (b.status === "PUBLISHED") {
        publishedBlogs += 1;
        totalViews += Number(b.viewCount || 0);
      }
    });
    const activeComments = commentsSnap.docs.filter((d) => !d.data().deleted).length;
    return {
      totalSuggestions: sugSnap.size,
      suggestionsByStatus,
      totalBlogs: publishedBlogs,
      pendingBlogs,
      publishedBlogs,
      rejectedBlogs,
      totalViews,
      totalComments: activeComments,
      totalReports: reportsSnap.size
    };
  }
}

/**
 * In-memory repository strictly for automated unit/integration tests (DB_BACKEND=memory).
 * Mirrors FirestoreRepository semantics identically so tests exercise every business/security rule.
 */
class MemoryRepository {
  constructor() {
    this.seq = 1000;
    this.suggestionSeq = 1000;
    this.employees = new Map();
    this.otp = new Map();
    this.sessions = new Map();
    this.categories = DEFAULT_CATEGORIES.map((c, idx) => ({ ...c, displayOrder: idx }));
    this.blogs = new Map();
    this.images = new Map();
    this.blobs = new Map();
    this.comments = new Map();
    this.reports = new Map();
    this.suggestions = new Map();
    this.emails = [];
  }

  async ensureSeedCategories() {}

  async nextBlogId() {
    this.seq += 1;
    return `BLOG-${this.seq}`;
  }

  async getEmployeeByEmail(email) {
    const id = docKeyForEmail(email);
    return this.employees.get(id) || null;
  }

  async getEmployeeById(id) {
    return this.employees.get(id) || null;
  }

  async upsertEmployee({ email, name }) {
    const norm = normalizeEmail(email);
    const id = docKeyForEmail(norm);
    const now = new Date().toISOString();
    const prev = this.employees.get(id);
    if (prev) {
      const updated = {
        ...prev,
        name: name && name.trim() ? name.trim() : prev.name || norm.split("@")[0],
        lastVerifiedAt: now,
        updatedAt: now
      };
      this.employees.set(id, updated);
      return updated;
    }
    const created = {
      id,
      email: norm,
      firebaseUid: id,
      name: (name && name.trim()) || "",
      domain: norm.split("@")[1] || "",
      isVerified: true,
      createdAt: now,
      lastVerifiedAt: now,
      updatedAt: now
    };
    this.employees.set(id, created);
    return created;
  }

  async updateEmployeeName(employeeId, name) {
    const prev = this.employees.get(employeeId);
    if (!prev) return;
    this.employees.set(employeeId, {
      ...prev,
      name: String(name || "").trim().slice(0, 100),
      updatedAt: new Date().toISOString()
    });
  }

  async saveOtpChallenge({ email, otpHash, expiresAt, lastSentAt }) {
    const id = docKeyForEmail(email);
    this.otp.set(id, {
      id,
      email: normalizeEmail(email),
      otpHash,
      attempts: 0,
      usedAt: null,
      expiresAt,
      lastSentAt,
      createdAt: new Date().toISOString()
    });
  }

  async getOtpChallenge(email) {
    return this.otp.get(docKeyForEmail(email)) || null;
  }

  async incrementOtpAttempts(email) {
    const rec = this.otp.get(docKeyForEmail(email));
    if (rec) rec.attempts += 1;
  }

  async markOtpUsed(email) {
    const rec = this.otp.get(docKeyForEmail(email));
    if (rec) rec.usedAt = new Date().toISOString();
  }

  async createSession(sessionData) {
    const record = { ...sessionData, id: sessionData.tokenHash, revokedAt: null, createdAt: new Date().toISOString() };
    this.sessions.set(record.id, record);
    return record;
  }

  async getActiveSession(tokenHash) {
    const rec = this.sessions.get(tokenHash);
    if (!rec || rec.revokedAt) return null;
    if (new Date(rec.expiresAt).getTime() <= Date.now()) return null;
    return rec;
  }

  async updateSessionEmployeeName(tokenHash, name) {
    const rec = this.sessions.get(tokenHash);
    if (rec) rec.employeeName = name;
  }

  async revokeSession(tokenHash) {
    const rec = this.sessions.get(tokenHash);
    if (!rec) return false;
    rec.revokedAt = new Date().toISOString();
    return true;
  }

  async getCategories() {
    return this.categories;
  }

  async getCategoriesWithCounts() {
    const counts = new Map();
    const customNames = new Map();
    const knownSlugs = new Set(this.categories.map((c) => c.slug));
    for (const b of this.blogs.values()) {
      if (b.status !== "PUBLISHED" || !b.categorySlug) continue;
      counts.set(b.categorySlug, (counts.get(b.categorySlug) || 0) + 1);
      if (!knownSlugs.has(b.categorySlug) && b.category) {
        customNames.set(b.categorySlug, b.category);
      }
    }
    const base = this.categories.map((c) => ({ slug: c.slug, name: c.name, published_count: counts.get(c.slug) || 0 }));
    const custom = [...customNames.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([slug, name]) => ({ slug, name, is_custom: true, published_count: counts.get(slug) || 0 }));
    return base.concat(custom);
  }

  async createBlog(blog) {
    this.blogs.set(blog.blogId, blog);
    return blog;
  }

  async addBlogImages(images) {
    for (const img of images) this.images.set(img.imageId, img);
  }

  async saveImageBlob(blob) {
    this.blobs.set(blob.imageId, { ...blob, createdAt: new Date().toISOString() });
  }

  async getImageBlob(imageId) {
    return this.blobs.get(imageId) || null;
  }

  async deleteImageBlob(imageId) {
    this.blobs.delete(imageId);
  }

  async updateBlog(blogId, patch) {
    const prev = this.blogs.get(blogId);
    if (!prev) return null;
    const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
    this.blogs.set(blogId, next);
    return next;
  }

  async incrementBlogView(blogId) {
    const prev = this.blogs.get(blogId);
    if (!prev) return;
    this.blogs.set(blogId, { ...prev, viewCount: (Number(prev.viewCount) || 0) + 1 });
  }

  async listBlogImages(blogId) {
    return [...this.images.values()]
      .filter((i) => i.blogId === blogId)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
  }

  async removeBlogImage(imageId) {
    this.images.delete(imageId);
  }

  async deleteBlog(blogId) {
    const imageIds = [];
    for (const [id, img] of this.images.entries()) {
      if (img.blogId === blogId) {
        imageIds.push(id);
        this.images.delete(id);
      }
    }
    for (const [id, cmt] of this.comments.entries()) {
      if (cmt.blogId === blogId) this.comments.delete(id);
    }
    for (const [id, rpt] of this.reports.entries()) {
      if (rpt.blogId === blogId) this.reports.delete(id);
    }
    this.blogs.delete(blogId);
    return { imageIds };
  }

  async listBlogs(opts) {
    return filterAndPaginateBlogs([...this.blogs.values()], opts);
  }

  async getBlogBySlug(slug) {
    const blog = [...this.blogs.values()].find((b) => b.slug === slug && b.status === "PUBLISHED");
    if (!blog) return null;
    const images = [...this.images.values()]
      .filter((i) => i.blogId === blog.blogId)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    const related = [...this.blogs.values()]
      .filter((b) => b.status === "PUBLISHED" && b.blogId !== blog.blogId)
      .sort((a, b) => {
        const sa = a.categorySlug === blog.categorySlug ? 1 : 0;
        const sb = b.categorySlug === blog.categorySlug ? 1 : 0;
        if (sa !== sb) return sb - sa;
        return String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));
      })
      .slice(0, 4);
    return { ...blog, images, related };
  }

  async getBlogById(blogId) {
    return this.blogs.get(blogId) || null;
  }

  async listComments({ blogId, page, limit }) {
    const all = [...this.comments.values()].filter((c) => c.blogId === blogId);
    return buildThreadedComments(all, { page, limit });
  }

  async getCommentById(commentId) {
    return this.comments.get(commentId) || null;
  }

  async findCommentByRequestId(clientRequestId, blogId) {
    if (!clientRequestId || !blogId) return null;
    return (
      [...this.comments.values()].find(
        (c) => c.clientRequestId === clientRequestId && c.blogId === blogId
      ) || null
    );
  }

  async createComment(comment) {
    const id = generateId("cmt");
    const now = new Date().toISOString();
    const record = { ...comment, id, deleted: false, createdAt: now, updatedAt: now };
    this.comments.set(id, record);
    return record;
  }

  async updateComment(commentId, { content }) {
    const prev = this.comments.get(commentId);
    if (!prev) return null;
    const next = { ...prev, content, updatedAt: new Date().toISOString() };
    this.comments.set(commentId, next);
    return next;
  }

  async deleteComment(commentId) {
    const hasReplies = [...this.comments.values()].some((c) => c.parentId === commentId);
    if (hasReplies) {
      const prev = this.comments.get(commentId);
      this.comments.set(commentId, { ...prev, deleted: true, content: "", updatedAt: new Date().toISOString() });
      return { mode: "soft" };
    }
    this.comments.delete(commentId);
    return { mode: "hard" };
  }

  async reportComment({ commentId, blogId, reporterEmployeeId, reporterEmail, reason }) {
    const reportId = `${commentId}_${reporterEmployeeId}`;
    if (this.reports.has(reportId)) return { duplicate: true, id: reportId };
    this.reports.set(reportId, {
      id: reportId,
      commentId,
      blogId,
      reporterEmployeeId,
      reporterEmail,
      reason,
      createdAt: new Date().toISOString()
    });
    return { duplicate: false, id: reportId };
  }

  async logEmail(entry) {
    this.emails.push({ ...entry, loggedAt: new Date().toISOString() });
  }

  // ---- Suggestions & Admin Console ----
  async nextSuggestionRef() {
    this.suggestionSeq += 1;
    return `SUG-${this.suggestionSeq}`;
  }

  async createSuggestion(data) {
    const now = new Date().toISOString();
    const record = {
      ...data,
      status: "New",
      adminRemarks: "",
      reviewedBy: "",
      submittedAt: now,
      updatedAt: now
    };
    this.suggestions.set(record.referenceNumber, record);
    return record;
  }

  async findSuggestionByRequestId(clientRequestId) {
    if (!clientRequestId) return null;
    return [...this.suggestions.values()].find((s) => s.clientRequestId === clientRequestId) || null;
  }

  async findRecentSuggestionByFingerprint(fingerprint, sinceIso) {
    if (!fingerprint) return null;
    const cutoff = Date.parse(sinceIso || "");
    for (const item of this.suggestions.values()) {
      if (item.fingerprint === fingerprint && !Number.isNaN(cutoff) && Date.parse(item.submittedAt || "") >= cutoff) {
        return item;
      }
    }
    return null;
  }

  async getSuggestionByRef(referenceNumber) {
    return this.suggestions.get(String(referenceNumber)) || null;
  }

  async listSuggestions(filters = {}) {
    return filterSuggestions([...this.suggestions.values()], filters);
  }

  async updateSuggestion(referenceNumber, { status, adminRemarks, reviewedBy }) {
    const prev = this.suggestions.get(String(referenceNumber));
    if (!prev) return null;
    const next = { ...prev, updatedAt: new Date().toISOString() };
    if (status !== undefined) next.status = status;
    if (adminRemarks !== undefined) next.adminRemarks = adminRemarks;
    if (reviewedBy !== undefined) next.reviewedBy = reviewedBy;
    this.suggestions.set(next.referenceNumber, next);
    return next;
  }

  async deleteSuggestion(referenceNumber) {
    return this.suggestions.delete(String(referenceNumber));
  }

  async listAllCommentsAndReports() {
    const comments = [...this.comments.values()]
      .map((c) => {
        const b = this.blogs.get(c.blogId) || {};
        return { ...c, blogTitle: b.title || c.blogId, blogSlug: b.slug || "" };
      })
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const commentMap = new Map(comments.map((c) => [c.id, c]));
    const reports = [...this.reports.values()]
      .map((r) => {
        const c = commentMap.get(r.commentId) || {};
        const b = this.blogs.get(r.blogId) || {};
        return {
          ...r,
          commentContent: c.content || "",
          commentAuthor: c.employeeName || "Deleted",
          commentDeleted: Boolean(c.deleted),
          blogTitle: b.title || r.blogId,
          blogSlug: b.slug || ""
        };
      })
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    return { comments, reports };
  }

  async forceDeleteComment(commentId) {
    const toDelete = new Set([commentId]);
    let added = true;
    while (added) {
      added = false;
      for (const c of this.comments.values()) {
        if (c.parentId && toDelete.has(c.parentId) && !toDelete.has(c.id)) {
          toDelete.add(c.id);
          added = true;
        }
      }
    }
    for (const id of toDelete) this.comments.delete(id);
    for (const [rid, r] of this.reports.entries()) {
      if (toDelete.has(r.commentId)) this.reports.delete(rid);
    }
    return { deletedCount: toDelete.size };
  }

  async deleteReport(reportId) {
    return this.reports.delete(String(reportId));
  }

  async deleteCustomCategory(slug) {
    const defaultSlugs = new Set(DEFAULT_CATEGORIES.map((c) => c.slug));
    if (defaultSlugs.has(slug)) return { ok: false, reason: "default" };
    const inUseCount = [...this.blogs.values()].filter((b) => b.categorySlug === slug).length;
    if (inUseCount > 0) return { ok: false, reason: "in_use", inUseCount };
    return { ok: true };
  }

  async listAllBlogs({ status = "all", search = "", category = "all" } = {}) {
    const st = String(status || "all").trim().toUpperCase();
    const cat = String(category || "all").trim().toLowerCase();
    const q = String(search || "").trim().toLowerCase();
    return [...this.blogs.values()]
      .filter((b) => {
        if (st && st !== "ALL" && b.status !== st) return false;
        if (cat && cat !== "all" && b.categorySlug !== cat) return false;
        if (q) {
          const hay = [b.blogId, b.title, b.authorName, b.category, ...(Array.isArray(b.tags) ? b.tags : [])]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order = { PENDING_REVIEW: 0, REJECTED: 1, PUBLISHED: 2 };
        const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
        if (diff !== 0) return diff;
        return String(b.createdAt || b.publishedAt || "").localeCompare(String(a.createdAt || a.publishedAt || ""));
      });
  }

  async getBlogBySlugAnyStatus(slug) {
    const blog = [...this.blogs.values()].find((b) => b.slug === slug);
    if (!blog) return null;
    const images = [...this.images.values()]
      .filter((i) => i.blogId === blog.blogId)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    return { ...blog, images };
  }

  async getAdminOverview() {
    const suggestionsByStatus = {};
    SUGGESTION_STATUSES.forEach((s) => { suggestionsByStatus[s] = 0; });
    for (const s of this.suggestions.values()) {
      const st = s.status || "New";
      suggestionsByStatus[st] = (suggestionsByStatus[st] || 0) + 1;
    }
    let pendingBlogs = 0;
    let publishedBlogs = 0;
    let rejectedBlogs = 0;
    let totalViews = 0;
    for (const b of this.blogs.values()) {
      if (b.status === "PENDING_REVIEW") pendingBlogs += 1;
      else if (b.status === "REJECTED") rejectedBlogs += 1;
      else if (b.status === "PUBLISHED") {
        publishedBlogs += 1;
        totalViews += Number(b.viewCount || 0);
      }
    }
    const totalComments = [...this.comments.values()].filter((c) => !c.deleted).length;
    return {
      totalSuggestions: this.suggestions.size,
      suggestionsByStatus,
      totalBlogs: publishedBlogs,
      pendingBlogs,
      publishedBlogs,
      rejectedBlogs,
      totalViews,
      totalComments,
      totalReports: this.reports.size
    };
  }
}

module.exports = {
  DEFAULT_CATEGORIES,
  SUGGESTION_CATEGORIES,
  SUGGESTION_STATUSES,
  BLOG_STATUSES,
  FirestoreRepository,
  MemoryRepository
};
