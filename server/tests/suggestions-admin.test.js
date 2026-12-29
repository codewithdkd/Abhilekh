"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../app");
const { loadConfig } = require("../lib/config");

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "abhilekh-sug-admin-"));
  const config = loadConfig({
    NODE_ENV: "test",
    DB_BACKEND: "memory",
    STORAGE_PROVIDER: "local",
    MAIL_MODE: "disabled",
    UPLOAD_DIR: path.join(tmpDir, "uploads"),
    ADMIN_EMAILS: "deepakrajgir43@gmail.com,email17mayank@gmail.com",
    SITE_BASE_URL: "http://127.0.0.1:0",
    CORS_ALLOWED_ORIGINS: "http://127.0.0.1:8080,https://codewithdkd.github.io"
  });

  const tokenMap = new Map([
    ["valid-admin", { uid: "u_admin", email: "deepakrajgir43@gmail.com", email_verified: true, name: "Deepak Admin" }],
    ["valid-admin-2", { uid: "u_mayank", email: "email17mayank@gmail.com", email_verified: true, name: "Mayank Admin" }],
    ["valid-other", { uid: "u_other", email: "random@gmail.com", email_verified: true, name: "Random User" }],
    ["unverified-admin", { uid: "u_unver", email: "deepakrajgir43@gmail.com", email_verified: false, name: "Unverified" }]
  ]);

  const ctx = createApp({
    config,
    verifyAdminToken: async (token) => {
      const decoded = tokenMap.get(token);
      if (!decoded) throw new Error("Invalid token");
      return decoded;
    }
  });

  return new Promise((resolve) => {
    const server = ctx.app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        base: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => {
              fs.rmSync(tmpDir, { recursive: true, force: true });
              done();
            });
          })
      });
    });
  });
}

test("Native Suggestions & Firebase-Protected Admin Console", async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  const csrf = { "X-Abhilekh-CSRF": "1" };
  const adminHdr = { Authorization: "Bearer valid-admin", ...csrf };
  const otherHdr = { Authorization: "Bearer valid-other", ...csrf };
  const unverHdr = { Authorization: "Bearer unverified-admin", ...csrf };

  await t.test("1. Public client-config exposes only non-secret Firebase fields", async () => {
    const res = await fetch(`${srv.base}/api/auth/client-config`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.projectId);
    assert.equal(data.adminEmails, undefined);
    assert.equal(data.otpSecret, undefined);
  });

  let ref1 = "";
  let ref2 = "";
  await t.test("2. Suggestions validate fields, allow optional department, generate sequential refs & deduplicate", async () => {
    const bad = await fetch(`${srv.base}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({
        employeeName: "A",
        employeeEmail: "not-an-email",
        category: "Invalid",
        title: "Hi",
        description: "Too short"
      })
    });
    assert.equal(bad.status, 400);

    // Valid suggestion WITH department
    const ok1 = await fetch(`${srv.base}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({
        employeeName: "Rohan Sharma",
        employeeEmail: "rohan@shapoorji.com",
        department: "MEP",
        category: "Website Improvement",
        title: "Add dark mode reading toggle",
        description: "A dark mode option on long engineering articles would reduce eye strain.",
        clientRequestId: "req-1001"
      })
    });
    assert.equal(ok1.status, 201);
    const d1 = await ok1.json();
    ref1 = d1.reference_number;
    assert.equal(ref1, "SUG-1001");
    assert.equal(d1.status, "New");

    // Duplicate retry via clientRequestId returns same ref
    const dupReq = await fetch(`${srv.base}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({
        employeeName: "Rohan Sharma",
        employeeEmail: "rohan@shapoorji.com",
        department: "MEP",
        category: "Website Improvement",
        title: "Add dark mode reading toggle",
        description: "A dark mode option on long engineering articles would reduce eye strain.",
        clientRequestId: "req-1001"
      })
    });
    assert.equal(dupReq.status, 200);
    const dd = await dupReq.json();
    assert.equal(dd.duplicate, true);
    assert.equal(dd.reference_number, ref1);

    // Duplicate content without clientRequestId within 2 minutes also suppressed
    const dupFp = await fetch(`${srv.base}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({
        employeeName: "Rohan Sharma",
        employeeEmail: "rohan@shapoorji.com",
        category: "Website Improvement",
        title: "Add dark mode reading toggle",
        description: "A dark mode option on long engineering articles would reduce eye strain."
      })
    });
    assert.equal((await dupFp.json()).reference_number, ref1);

    // Second unique suggestion WITHOUT optional department succeeds
    const ok2 = await fetch(`${srv.base}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({
        employeeName: "Meera Nair",
        employeeEmail: "meera@shapoorji.com",
        category: "Process Improvement",
        title: "Standardise BOQ template",
        description: "Create a unified Excel template for hospital HVAC preliminary BOQs."
      })
    });
    assert.equal(ok2.status, 201);
    ref2 = (await ok2.json()).reference_number;
    assert.equal(ref2, "SUG-1002");
  });

  await t.test("3. Admin endpoints strictly reject missing, invalid, unverified & non-allowlisted accounts", async () => {
    assert.equal((await fetch(`${srv.base}/api/admin/suggestions`)).status, 401);
    assert.equal((await fetch(`${srv.base}/api/admin/suggestions`, { headers: { Authorization: "Bearer bad-tok" } })).status, 401);
    assert.equal((await fetch(`${srv.base}/api/admin/suggestions`, { headers: unverHdr })).status, 403);
    assert.equal((await fetch(`${srv.base}/api/admin/suggestions`, { headers: otherHdr })).status, 403);
    assert.equal((await fetch(`${srv.base}/api/admin/me`, { headers: adminHdr })).status, 200);
  });

  await t.test("4. Admin can search, filter, update status/remarks & delete suggestions", async () => {
    const byDept = await (await fetch(`${srv.base}/api/admin/suggestions?search=MEP`, { headers: adminHdr })).json();
    assert.equal(byDept.items.length, 1);
    assert.equal(byDept.items[0].reference_number, ref1);

    const byCat = await (await fetch(`${srv.base}/api/admin/suggestions?category=${encodeURIComponent("Process Improvement")}`, { headers: adminHdr })).json();
    assert.equal(byCat.items.length, 1);
    assert.equal(byCat.items[0].reference_number, ref2);

    const upd = await fetch(`${srv.base}/api/admin/suggestions/${ref1}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...adminHdr },
      body: JSON.stringify({ status: "Accepted", adminRemarks: "Planned for next sprint" })
    });
    assert.equal(upd.status, 200);
    const ud = await upd.json();
    assert.equal(ud.suggestion.status, "Accepted");
    assert.equal(ud.suggestion.admin_remarks, "Planned for next sprint");
    assert.equal(ud.suggestion.reviewed_by, "deepakrajgir43@gmail.com");

    const del = await fetch(`${srv.base}/api/admin/suggestions/${ref2}`, { method: "DELETE", headers: adminHdr });
    assert.equal(del.status, 200);
    const afterDel = await (await fetch(`${srv.base}/api/admin/suggestions`, { headers: adminHdr })).json();
    assert.equal(afterDel.items.length, 1);
  });

  await t.test("5. Admin can edit/delete any blog without PIN and force-delete comments & nested replies", async () => {
    const admin2Hdr = { Authorization: "Bearer valid-admin-2", ...csrf };

    // Publish a blog with author PIN "9999" -> starts PENDING_REVIEW
    const fd = new FormData();
    fd.append("authorName", "Site Engineer");
    fd.append("editPin", "9999");
    fd.append("title", "Original Blog For Admin Control");
    fd.append("category", "__custom__");
    fd.append("customCategory", "Temp Custom");
    fd.append("contentHtml", "<p>Body text written by an employee.</p>");
    const pub = await (await fetch(`${srv.base}/api/blogs`, { method: "POST", headers: csrf, body: fd })).json();
    const slug = pub.article.slug;
    assert.equal(pub.article.status, "PENDING_REVIEW");
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`)).status, 404);

    // Primary admin rejects with reason -> still hidden publicly
    const rej = await fetch(`${srv.base}/api/admin/blogs/${slug}/moderate`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...adminHdr },
      body: JSON.stringify({ action: "reject", reason: "Add site photo before publishing" })
    });
    assert.equal(rej.status, 200);
    const rejData = await rej.json();
    assert.equal(rejData.article.status, "REJECTED");
    assert.equal(rejData.article.rejection_reason, "Add site photo before publishing");
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`)).status, 404);

    // Secondary admin (email17mayank@gmail.com) can log in and approve -> goes live publicly!
    const me2 = await fetch(`${srv.base}/api/admin/me`, { headers: admin2Hdr });
    assert.equal(me2.status, 200);
    assert.equal((await me2.json()).admin.email, "email17mayank@gmail.com");

    const appr = await fetch(`${srv.base}/api/admin/blogs/${slug}/moderate`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...admin2Hdr },
      body: JSON.stringify({ action: "approve" })
    });
    assert.equal(appr.status, 200);
    const apprData = await appr.json();
    assert.equal(apprData.article.status, "PUBLISHED");
    assert.equal(apprData.article.reviewed_by, "email17mayank@gmail.com");
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`)).status, 200);

    // Add comment + nested reply + report
    const c1 = await (await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({ authorName: "Reader One", editPin: "1111", content: "Parent comment to remove" })
    })).json();
    await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({ authorName: "Reader Two", editPin: "2222", parentId: c1.comment.id, content: "Nested child reply" })
    });
    await fetch(`${srv.base}/api/comments/${c1.comment.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrf },
      body: JSON.stringify({ reason: "Spam link" })
    });

    // Admin overview reflects 1 suggestion, 1 published blog, 0 pending, 2 comments, 1 report
    const ov = (await (await fetch(`${srv.base}/api/admin/overview`, { headers: adminHdr })).json()).overview;
    assert.equal(ov.totalSuggestions, 1);
    assert.equal(ov.totalBlogs, 1);
    assert.equal(ov.pendingBlogs, 0);
    assert.equal(ov.totalComments, 2);
    assert.equal(ov.totalReports, 1);

    // Admin edits blog WITHOUT author PIN
    const editRes = await fetch(`${srv.base}/api/admin/blogs/${slug}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...adminHdr },
      body: JSON.stringify({ title: "Admin Updated Blog Title", contentHtml: "<p>Cleaned content by admin.</p>" })
    });
    assert.equal(editRes.status, 200);
    assert.equal((await editRes.json()).article.title, "Admin Updated Blog Title");

    // Admin deletes parent comment -> removes reply AND linked report!
    const delCmt = await fetch(`${srv.base}/api/admin/comments/${c1.comment.id}`, { method: "DELETE", headers: adminHdr });
    assert.equal(delCmt.status, 200);
    assert.equal((await delCmt.json()).deleted_count, 2);
    const cmtsAfter = await (await fetch(`${srv.base}/api/admin/comments`, { headers: adminHdr })).json();
    assert.equal(cmtsAfter.comments.length, 0);
    assert.equal(cmtsAfter.reports.length, 0);

    // Cannot delete default category
    const badCat = await fetch(`${srv.base}/api/admin/categories/company-news`, { method: "DELETE", headers: adminHdr });
    assert.equal(badCat.status, 400);

    // Cannot delete custom category while in use
    const inUseCat = await fetch(`${srv.base}/api/admin/categories/temp-custom`, { method: "DELETE", headers: adminHdr });
    assert.equal(inUseCat.status, 400);

    // Admin deletes blog WITHOUT author PIN
    const delBlog = await fetch(`${srv.base}/api/admin/blogs/${slug}`, { method: "DELETE", headers: adminHdr });
    assert.equal(delBlog.status, 200);
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`)).status, 404);
  });
});
