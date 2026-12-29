"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../app");
const { loadConfig } = require("../lib/config");
const { sanitizeHtmlAllowlist } = require("../lib/security");

const PNG_1X1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf0000000300015d2638a10000000049454e44ae426082",
  "hex"
);
const JPEG_MIN = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "abhilekh-opt3-test-"));
  const config = loadConfig({
    NODE_ENV: "test",
    DB_BACKEND: "memory",
    STORAGE_PROVIDER: "local",
    MAIL_MODE: "test",
    UPLOAD_DIR: path.join(tmpDir, "uploads"),
    ADMIN_EMAILS: "deepakrajgir43@gmail.com,email17mayank@gmail.com",
    SITE_BASE_URL: "http://127.0.0.1:0",
    CORS_ALLOWED_ORIGINS: "http://127.0.0.1:8080,https://codewithdkd.github.io"
  });
  const ctx = createApp({
    config,
    verifyAdminToken: async (tok) => {
      if (tok === "admin-tok") {
        return { uid: "u_admin", email: "deepakrajgir43@gmail.com", email_verified: true, name: "Deepak" };
      }
      throw new Error("Invalid token");
    }
  });
  return new Promise((resolve) => {
    const server = ctx.app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const base = `http://127.0.0.1:${addr.port}`;
      resolve({
        base,
        ctx,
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

test("Option 3 Ownership (Auto Same-Browser Token + Cross-Device PIN) for Blogs & Comments", async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  const csrf = { "X-Abhilekh-CSRF": "1" };

  await t.test("1. Health check, CORS headers & OTP removal", async () => {
    const health = await fetch(`${srv.base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).mode, "open-no-password");

    const pre = await fetch(`${srv.base}/api/blogs/test-slug`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://codewithdkd.github.io",
        "Access-Control-Request-Method": "PATCH",
        "Access-Control-Request-Headers": "X-Abhilekh-CSRF,X-Abhilekh-Owner-Token,X-Abhilekh-Edit-Pin"
      }
    });
    assert.equal(pre.status, 204);
    const allow = pre.headers.get("access-control-allow-headers") || "";
    assert.ok(allow.includes("X-Abhilekh-Owner-Token"));
    assert.ok(allow.includes("X-Abhilekh-Edit-Pin"));

    const otp = await fetch(`${srv.base}/api/auth/request-otp`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@shapoorji.com" })
    });
    assert.equal(otp.status, 404);
  });

  let inlineImageUrl = "";
  await t.test("2. Inline image upload validates magic bytes & rich-text sanitizer strips XSS", async () => {
    const fakeFd = new FormData();
    fakeFd.append("image", new Blob([Buffer.from("not a real png!!")], { type: "image/png" }), "fake.png");
    assert.equal((await fetch(`${srv.base}/api/images`, { method: "POST", headers: csrf, body: fakeFd })).status, 400);

    const goodFd = new FormData();
    goodFd.append("image", new Blob([PNG_1X1], { type: "image/png" }), "diagram.png");
    const ok = await fetch(`${srv.base}/api/images`, { method: "POST", headers: csrf, body: goodFd });
    assert.equal(ok.status, 201);
    inlineImageUrl = (await ok.json()).imageUrl;

    const clean = sanitizeHtmlAllowlist(
      `<h1 style="color: #0072b7; font-size: 26px; position: fixed">Title</h1><img src="${inlineImageUrl}" onerror="alert(1)"><script>x</script>`
    );
    assert.ok(clean.includes('<h1 style="color: #0072b7; font-size: 26px">Title</h1>'));
    assert.ok(!clean.includes("script") && !clean.includes("onerror") && !clean.includes("position"));
  });

  let slug = "";
  let blogOwnerToken = "";
  let firstGalleryImageId = "";
  const blogPin = "SPCL-2026";

  await t.test("3. Blog publish requires PIN, returns ownerToken once & never leaks hashes", async () => {
    const noPinFd = new FormData();
    noPinFd.append("authorName", "Deepak");
    noPinFd.append("title", "Missing Pin Post");
    noPinFd.append("category", "company-news");
    noPinFd.append("contentHtml", "<p>Body text with enough length here.</p>");
    assert.equal((await fetch(`${srv.base}/api/blogs`, { method: "POST", headers: csrf, body: noPinFd })).status, 400);

    const fd = new FormData();
    fd.append("authorName", "Deepak Kumar");
    fd.append("editPin", blogPin);
    fd.append("title", "Option 3 Blog Ownership Test");
    fd.append("category", "technology-innovation");
    fd.append("contentHtml", `<h2 style="color: #004773">Original</h2><p>Initial article content with inline photo.</p><p><img src="${inlineImageUrl}" alt="Inline"></p>`);
    fd.append("captions", JSON.stringify(["Initial gallery photo"]));
    fd.append("images", new Blob([JPEG_MIN], { type: "image/jpeg" }), "gallery1.jpg");

    const res = await fetch(`${srv.base}/api/blogs`, { method: "POST", headers: csrf, body: fd });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.ok(data.ownerToken && data.ownerToken.length >= 20);
    assert.equal(data.pendingReview, true);
    assert.equal(data.article.status, "PENDING_REVIEW");
    blogOwnerToken = data.ownerToken;
    slug = data.article.slug;

    // Pending blog must NOT be publicly visible before admin approval
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`)).status, 404);

    // Admin approves blog -> now publicly readable
    const appr = await fetch(`${srv.base}/api/admin/blogs/${slug}/moderate`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer admin-tok", ...csrf },
      body: JSON.stringify({ action: "approve" })
    });
    assert.equal(appr.status, 200);
    assert.equal((await appr.json()).article.status, "PUBLISHED");

    // Public read must NEVER expose ownerTokenHash or editPinHash
    const art = (await (await fetch(`${srv.base}/api/blogs/${slug}`)).json()).article;
    assert.equal(art.ownerTokenHash, undefined);
    assert.equal(art.editPinHash, undefined);
    assert.equal(art.has_edit_pin, true);
    assert.equal(art.images.length, 1);
    firstGalleryImageId = art.images[0].image_id;
  });

  await t.test("4. Blog edit works via same-browser token OR cross-device PIN & rejects wrong/missing creds", async () => {
    // Missing creds -> 401
    const noAuthFd = new FormData();
    noAuthFd.append("title", "Unauthorized Edit");
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`, { method: "PATCH", headers: csrf, body: noAuthFd })).status, 401);

    // Wrong PIN -> 403
    const badVerify = await fetch(`${srv.base}/api/blogs/${slug}/verify-ownership`, {
      method: "POST",
      headers: { ...csrf, "X-Abhilekh-Edit-Pin": "wrong-pin" }
    });
    assert.equal(badVerify.status, 403);

    // Valid cross-device PIN verify -> 200
    const okVerify = await fetch(`${srv.base}/api/blogs/${slug}/verify-ownership`, {
      method: "POST",
      headers: { ...csrf, "X-Abhilekh-Edit-Pin": blogPin }
    });
    assert.equal(okVerify.status, 200);
    assert.equal((await okVerify.json()).via, "pin");

    // Same-browser token edit removes old gallery image & adds a new PNG
    const editFd1 = new FormData();
    editFd1.append("title", "Edited Via Same Browser Token");
    editFd1.append("contentHtml", "<p>Updated content via same browser token.</p>");
    editFd1.append("removedImageIds", JSON.stringify([firstGalleryImageId]));
    editFd1.append("images", new Blob([PNG_1X1], { type: "image/png" }), "gallery2.png");
    const e1 = await fetch(`${srv.base}/api/blogs/${slug}`, {
      method: "PATCH",
      headers: { ...csrf, "X-Abhilekh-Owner-Token": blogOwnerToken },
      body: editFd1
    });
    assert.equal(e1.status, 200);
    const e1Art = (await e1.json()).article;
    assert.equal(e1Art.title, "Edited Via Same Browser Token");
    assert.equal(e1Art.images.length, 1);
    assert.notEqual(e1Art.images[0].image_id, firstGalleryImageId);

    // Old removed gallery image is gone (404)
    assert.equal((await fetch(`${srv.base}/api/images/${firstGalleryImageId}`)).status, 404);

    // Different device edit via PIN
    const editFd2 = new FormData();
    editFd2.append("title", "Edited Via Cross-Device PIN");
    editFd2.append("contentHtml", "<p>Updated content from another laptop using PIN.</p>");
    const e2 = await fetch(`${srv.base}/api/blogs/${slug}`, {
      method: "PATCH",
      headers: { ...csrf, "X-Abhilekh-Edit-Pin": blogPin },
      body: editFd2
    });
    assert.equal(e2.status, 200);
    assert.equal((await e2.json()).article.title, "Edited Via Cross-Device PIN");
  });

  await t.test("5. Comments & nested sub-comments: Option 3 edit/delete (token + PIN + soft-delete)", async () => {
    // Missing PIN -> 400
    assert.equal(
      (await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
        method: "POST",
        headers: { ...csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ authorName: "Asha", content: "No pin" })
      })).status,
      400
    );

    // Post top-level comment
    const c1Res = await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ authorName: "Asha", editPin: "1234", content: "Top comment", clientRequestId: "opt3-c1" })
    });
    assert.equal(c1Res.status, 201);
    const c1Data = await c1Res.json();
    const c1 = c1Data.comment;
    const c1Token = c1Data.ownerToken;
    assert.ok(c1Token);

    // Post reply (level 2) & sub-comment (level 3)
    const c2Data = await (
      await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
        method: "POST",
        headers: { ...csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ authorName: "Rohan", editPin: "5678", content: "Reply level 2", parentId: c1.id })
      })
    ).json();
    const c2 = c2Data.comment;

    const c3Data = await (
      await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
        method: "POST",
        headers: { ...csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ authorName: "Meera", editPin: "9999", content: "Sub-comment level 3", parentId: c2.id })
      })
    ).json();
    const c3 = c3Data.comment;

    // Public list must NOT leak ownerTokenHash or editPinHash
    const listBefore = await (await fetch(`${srv.base}/api/blogs/${slug}/comments`)).json();
    assert.equal(listBefore.items[0].ownerTokenHash, undefined);
    assert.equal(listBefore.items[0].editPinHash, undefined);
    assert.equal(listBefore.items[0].replies[0].replies[0].content, "Sub-comment level 3");

    // Wrong PIN edit -> 403
    assert.equal(
      (await fetch(`${srv.base}/api/comments/${c1.id}`, {
        method: "PATCH",
        headers: { ...csrf, "Content-Type": "application/json", "X-Abhilekh-Edit-Pin": "0000" },
        body: JSON.stringify({ content: "Hijack" })
      })).status,
      403
    );

    // Same-browser token edits parent comment
    const p1 = await fetch(`${srv.base}/api/comments/${c1.id}`, {
      method: "PATCH",
      headers: { ...csrf, "Content-Type": "application/json", "X-Abhilekh-Owner-Token": c1Token },
      body: JSON.stringify({ content: "Top comment (edited via token)" })
    });
    assert.equal(p1.status, 200);

    // Cross-device PIN edits level-3 sub-comment
    const p3 = await fetch(`${srv.base}/api/comments/${c3.id}`, {
      method: "PATCH",
      headers: { ...csrf, "Content-Type": "application/json", "X-Abhilekh-Edit-Pin": "9999" },
      body: JSON.stringify({ content: "Sub-comment (edited via PIN)" })
    });
    assert.equal(p3.status, 200);

    // Soft-delete parent comment (has replies, so thread remains!)
    const d1 = await fetch(`${srv.base}/api/comments/${c1.id}`, {
      method: "DELETE",
      headers: { ...csrf, "X-Abhilekh-Edit-Pin": "1234" }
    });
    assert.equal(d1.status, 200);
    assert.equal((await d1.json()).mode, "soft");

    // Hard-delete leaf sub-comment using PIN
    const d3 = await fetch(`${srv.base}/api/comments/${c3.id}`, {
      method: "DELETE",
      headers: { ...csrf, "X-Abhilekh-Edit-Pin": "9999" }
    });
    assert.equal(d3.status, 200);
    assert.equal((await d3.json()).mode, "hard");

    // Report works openly
    const rpt = await fetch(`${srv.base}/api/comments/${c2.id}/report`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Review check" })
    });
    assert.equal(rpt.status, 200);
  });

  await t.test("6. PIN brute-force rate limit locks after 8 wrong attempts", async () => {
    for (let i = 0; i < 8; i += 1) {
      const r = await fetch(`${srv.base}/api/blogs/${slug}/verify-ownership`, {
        method: "POST",
        headers: { ...csrf, "X-Abhilekh-Edit-Pin": `bad-${i}` }
      });
      assert.ok(r.status === 403 || r.status === 429);
    }
    const locked = await fetch(`${srv.base}/api/blogs/${slug}/verify-ownership`, {
      method: "POST",
      headers: { ...csrf, "X-Abhilekh-Edit-Pin": blogPin }
    });
    assert.equal(locked.status, 429);
  });

  await t.test("7. Delete blog via same-browser ownerToken wipes article, comments & gallery images", async () => {
    const delBad = await fetch(`${srv.base}/api/blogs/${slug}`, {
      method: "DELETE",
      headers: { ...csrf, "X-Abhilekh-Owner-Token": "fake-token" }
    });
    assert.equal(delBad.status, 401);

    const delOk = await fetch(`${srv.base}/api/blogs/${slug}`, {
      method: "DELETE",
      headers: { ...csrf, "X-Abhilekh-Owner-Token": blogOwnerToken }
    });
    assert.equal(delOk.status, 200);
    assert.equal((await fetch(`${srv.base}/api/blogs/${slug}`)).status, 404);
  });

  await t.test("8. Custom categories, tags search/filter & Word-style image resize/wrap sanitization", async () => {
    const cleanImg = sanitizeHtmlAllowlist(
      `<p><img src="${inlineImageUrl}" alt="Site" width="420" style="width: 50%; height: auto; float: left; margin: 0.25rem 1.1rem 0.65rem 0; position: absolute" onerror="alert(1)"></p>`
    );
    assert.ok(cleanImg.includes('width="420"'));
    assert.ok(cleanImg.includes("width: 50%"));
    assert.ok(cleanImg.includes("float: left"));
    assert.ok(!cleanImg.includes("position") && !cleanImg.includes("onerror"));

    const fd = new FormData();
    fd.append("authorName", "Deepak");
    fd.append("editPin", "9876");
    fd.append("title", "Custom Category & Tag Test Post");
    fd.append("category", "__custom__");
    fd.append("customCategory", "MEP Coordination");
    fd.append("tags", JSON.stringify(["BIM", "Guwahati", "bim", "HVAC"]));
    fd.append("contentHtml", `<p><img src="${inlineImageUrl}" style="width: 50%; float: left; margin: 0.25rem 1rem 0.5rem 0">Detailed engineering insights for MEP coordination.</p>`);

    const pub = await fetch(`${srv.base}/api/blogs`, { method: "POST", headers: csrf, body: fd });
    assert.equal(pub.status, 201);
    const pubData = await pub.json();
    assert.equal(pubData.article.category, "MEP Coordination");
    assert.equal(pubData.article.category_slug, "mep-coordination");
    assert.deepEqual(pubData.article.tags, ["BIM", "Guwahati", "HVAC"]);

    // Approve before checking public category/tag/search endpoints
    await fetch(`${srv.base}/api/admin/blogs/${pubData.article.slug}/moderate`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer admin-tok", ...csrf },
      body: JSON.stringify({ action: "approve" })
    });

    // Custom category shows up in /api/blogs/categories with count
    const cats = (await (await fetch(`${srv.base}/api/blogs/categories`)).json()).categories;
    const custom = cats.find((c) => c.slug === "mep-coordination");
    assert.ok(custom && custom.published_count === 1 && custom.is_custom === true);

    // Tag filter works case-insensitively
    const byTag = await (await fetch(`${srv.base}/api/blogs?tag=guwahati`)).json();
    assert.equal(byTag.items.length, 1);
    assert.equal(byTag.items[0].blog_id, pubData.article.blog_id);

    // Search query matches tags too
    const bySearch = await (await fetch(`${srv.base}/api/blogs?search=hvac`)).json();
    assert.equal(bySearch.items.length, 1);
    assert.equal(bySearch.items[0].blog_id, pubData.article.blog_id);
  });

  await t.test("9. View counting increments on article read & sort=popular ranks Top Viewed first", async () => {
    const fd = new FormData();
    fd.append("authorName", "Deepak");
    fd.append("editPin", "4321");
    fd.append("title", "Most Viewed Engineering Article");
    fd.append("category", "company-news");
    fd.append("contentHtml", "<p>This article will be opened multiple times to test top views.</p>");
    const pubData = await (await fetch(`${srv.base}/api/blogs`, { method: "POST", headers: csrf, body: fd })).json();
    const popSlug = pubData.article.slug;

    await fetch(`${srv.base}/api/admin/blogs/${popSlug}/moderate`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer admin-tok", ...csrf },
      body: JSON.stringify({ action: "approve" })
    });

    // 3 reads increment view_count to 3
    await fetch(`${srv.base}/api/blogs/${popSlug}`);
    await fetch(`${srv.base}/api/blogs/${popSlug}`);
    const third = await (await fetch(`${srv.base}/api/blogs/${popSlug}`)).json();
    assert.equal(third.article.view_count, 3);

    // noView=1 must NOT increment
    const nv = await (await fetch(`${srv.base}/api/blogs/${popSlug}?noView=1`)).json();
    assert.equal(nv.article.view_count, 3);

    // sort=popular returns most-viewed article first
    const popular = await (await fetch(`${srv.base}/api/blogs?sort=popular&limit=5`)).json();
    assert.equal(popular.items[0].slug, popSlug);
    assert.equal(popular.items[0].view_count, 3);
  });

  await t.test("10. Sanitizer normalizes NBSP spaces, preserves spacer lines, Quill classes & self-closing inline images", async () => {
    const raw = [
      `<p class="ql-align-justify">Every&nbsp;completed&nbsp;project&nbsp;has&nbsp;something\u00a0to\u00a0teach.</p>`,
      `<p>&nbsp;</p>`,
      `<p class="ql-align-center"><img src="${inlineImageUrl}" alt="Mid-text diagram" width="520" style="width: 60%; display: block; margin: 0.9rem auto" /></p>`,
      `<p class="ql-indent-2">Indented&nbsp;note&nbsp;text.</p>`
    ].join("");
    const out = sanitizeHtmlAllowlist(raw);
    assert.ok(!out.includes("&nbsp;"), "NBSP entities must be converted to normal wrapping spaces");
    assert.ok(!out.includes("\u00a0"), "Unicode NBSP must be converted to normal wrapping spaces");
    assert.ok(!out.includes("$2"), "Optional regex group must never emit literal $2");
    assert.ok(out.includes('<p style="text-align: justify">Every completed project has something to teach.</p>'));
    assert.ok(out.includes("<p><br></p>"));
    assert.ok(out.includes(`<img src="${inlineImageUrl}" alt="Mid-text diagram" loading="lazy" width="520" style="width: 60%; display: block; margin: 0.9rem auto">`));
    assert.ok(out.includes('<p style="padding-left: 4em">Indented note text.</p>'));
  });
});
