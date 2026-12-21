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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "abhilekh-open-test-"));
  const config = loadConfig({
    NODE_ENV: "test",
    DB_BACKEND: "memory",
    STORAGE_PROVIDER: "local",
    MAIL_MODE: "test",
    UPLOAD_DIR: path.join(tmpDir, "uploads"),
    SITE_BASE_URL: "http://127.0.0.1:0",
    CORS_ALLOWED_ORIGINS: "http://127.0.0.1:8080,https://codewithdkd.github.io"
  });
  const ctx = createApp({ config });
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

test("Open Blog Module (No Password) + Word-Style Rich Text + Inline Images + Nested Sub-Comments", async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  const csrf = { "X-Abhilekh-CSRF": "1" };

  await t.test("1. Health check reports open-no-password mode & OTP routes are removed", async () => {
    const health = await fetch(`${srv.base}/api/health`);
    assert.equal(health.status, 200);
    const hBody = await health.json();
    assert.equal(hBody.mode, "open-no-password");

    const otp = await fetch(`${srv.base}/api/auth/request-otp`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@shapoorji.com" })
    });
    assert.equal(otp.status, 404);
  });

  await t.test("2. CSRF header is required on mutations", async () => {
    const r = await fetch(`${srv.base}/api/images`, { method: "POST" });
    assert.equal(r.status, 403);
  });

  let inlineImageUrl = "";
  await t.test("3. Inline image upload validates magic bytes & serves real images", async () => {
    const fakeFd = new FormData();
    fakeFd.append("image", new Blob([Buffer.from("not a real png!!")], { type: "image/png" }), "fake.png");
    const bad = await fetch(`${srv.base}/api/images`, { method: "POST", headers: csrf, body: fakeFd });
    assert.equal(bad.status, 400);

    const goodFd = new FormData();
    goodFd.append("image", new Blob([PNG_1X1], { type: "image/png" }), "diagram.png");
    const ok = await fetch(`${srv.base}/api/images`, { method: "POST", headers: csrf, body: goodFd });
    assert.equal(ok.status, 201);
    const data = await ok.json();
    assert.match(data.imageUrl, /^\/api\/images\/img_[a-f0-9]{20}$/);
    inlineImageUrl = data.imageUrl;

    const served = await fetch(`${srv.base}${inlineImageUrl}`);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get("content-type"), "image/png");
    assert.equal(served.headers.get("x-content-type-options"), "nosniff");
  });

  await t.test("4. Rich text sanitizer keeps Word styling & strips XSS vectors", () => {
    const dirty =
      '<h1 style="color: #0072b7; font-size: 26px; position: fixed">Title</h1>' +
      '<h3 style="font-family: Georgia, serif; background-color: #fef08a; text-align: center">Sub</h3>' +
      `<p><img src="${inlineImageUrl}" onerror="alert(1)" alt="Site"></p>` +
      '<p><img src="javascript:alert(2)"></p>' +
      '<script>alert(3)</script>' +
      '<p><a href="javascript:alert(4)">Bad Link</a></p>' +
      '<p style="background-image: url(https://evil.test/x)">Plain</p>';

    const clean = sanitizeHtmlAllowlist(dirty);
    assert.ok(clean.includes('<h1 style="color: #0072b7; font-size: 26px">Title</h1>'));
    assert.ok(clean.includes('<h3 style="font-family: Georgia, serif; background-color: #fef08a; text-align: center">Sub</h3>'));
    assert.ok(clean.includes(`<img src="${inlineImageUrl}" alt="Site" loading="lazy">`));
    assert.ok(!clean.includes("script"));
    assert.ok(!clean.includes("onerror"));
    assert.ok(!clean.includes("javascript:"));
    assert.ok(!clean.includes("position: fixed"));
    assert.ok(!clean.includes("url("));
  });

  let slug = "";
  await t.test("5. Open blog publishing works with zero login, rich HTML, inline image & gallery photos", async () => {
    const fd = new FormData();
    fd.append("authorName", "Deepak Kumar");
    fd.append("title", "Rich Word-Style Blog Post Test");
    fd.append("category", "technology-innovation");
    fd.append(
      "contentHtml",
      `<h2 style="color: #004773; font-size: 22px">Main Heading</h2><h3 style="font-family: Georgia, serif">Subheading</h3><p>Formatted <strong style="background-color: #fef08a">highlight text</strong>.</p><p><img src="${inlineImageUrl}" alt="Inline photo"></p><script>window.evil=1</script>`
    );
    fd.append("captions", JSON.stringify(["Gallery photo 1"]));
    fd.append("images", new Blob([JPEG_MIN], { type: "image/jpeg" }), "gallery.jpg");

    const res = await fetch(`${srv.base}/api/blogs`, { method: "POST", headers: csrf, body: fd });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.article.status, "PUBLISHED");
    assert.equal(data.article.images_stored, 1);
    slug = data.article.slug;

    // Fetch public article and verify rich formatting preserved & XSS stripped
    const getRes = await fetch(`${srv.base}/api/blogs/${slug}`);
    assert.equal(getRes.status, 200);
    const art = (await getRes.json()).article;
    assert.ok(art.content_html.includes("color: #004773"));
    assert.ok(art.content_html.includes("font-family: Georgia, serif"));
    assert.ok(art.content_html.includes(inlineImageUrl));
    assert.ok(!art.content_html.includes("<script"));
    assert.equal(art.images.length, 1);
  });

  await t.test("6. Open commenting, reply, nested sub-comment, dedup, report & tamper protection", async () => {
    // Top-level comment
    const c1Res = await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ authorName: "Asha", content: "Top level comment", clientRequestId: "open-c1" })
    });
    assert.equal(c1Res.status, 201);
    const c1 = (await c1Res.json()).comment;

    // Duplicate clientRequestId returns dedup
    const dupRes = await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ authorName: "Asha", content: "Top level comment", clientRequestId: "open-c1" })
    });
    assert.equal(dupRes.status, 200);
    assert.equal((await dupRes.json()).duplicate, true);

    // Level-2 reply
    const c2Res = await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ authorName: "Rohan", content: "Reply to Asha", parentId: c1.id })
    });
    assert.equal(c2Res.status, 201);
    const c2 = (await c2Res.json()).comment;

    // Level-3 sub-comment (reply to reply!)
    const c3Res = await fetch(`${srv.base}/api/blogs/${slug}/comments`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ authorName: "Meera", content: "Nested sub-comment reply!", parentId: c2.id })
    });
    assert.equal(c3Res.status, 201);

    // Verify 3-level nested structure returned publicly
    const listRes = await fetch(`${srv.base}/api/blogs/${slug}/comments`);
    assert.equal(listRes.status, 200);
    const listed = await listRes.json();
    assert.equal(listed.pagination.totalComments, 3);
    assert.equal(listed.items[0].replies[0].content, "Reply to Asha");
    assert.equal(listed.items[0].replies[0].replies[0].content, "Nested sub-comment reply!");

    // Anonymous edit/delete must be refused (403)
    const patchRes = await fetch(`${srv.base}/api/comments/${c1.id}`, {
      method: "PATCH",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Hijacked" })
    });
    assert.equal(patchRes.status, 403);
    const delRes = await fetch(`${srv.base}/api/comments/${c1.id}`, { method: "DELETE", headers: csrf });
    assert.equal(delRes.status, 403);

    // Open reporting works & deduplicates
    const rpt1 = await fetch(`${srv.base}/api/comments/${c1.id}/report`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Off topic" })
    });
    assert.equal(rpt1.status, 200);
    assert.equal((await rpt1.json()).duplicate, false);

    const rpt2 = await fetch(`${srv.base}/api/comments/${c1.id}/report`, {
      method: "POST",
      headers: { ...csrf, "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Off topic again" })
    });
    assert.equal(rpt2.status, 200);
    assert.equal((await rpt2.json()).duplicate, true);
  });

  await t.test("7. Private config files remain blocked from static hosting", async () => {
    for (const p of ["/.env", "/firestore.rules", "/server/app.js", "/package.json"]) {
      const r = await fetch(`${srv.base}${p}`);
      assert.equal(r.status, 404, `${p} should be 404`);
    }
  });
});
