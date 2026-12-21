"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../app");

// Valid 1x1 PNG bytes
const VALID_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const SECRET = "test-webhook-secret-with-plenty-of-entropy-12345";
const ADMIN_EMAIL = "deepak.kumar8@shapoorji.com";
const SENDER_EMAIL = "engineer@shapoorji.com";

describe("Abhilekh Blogs & Updates Backend API", () => {
  let tmpDir;
  let app;
  let baseUrl;
  let blog1Id;
  let blog1Slug;
  let blog2Id;

  const webhookHeaders = {
    "Content-Type": "application/json",
    "X-Webhook-Secret": SECRET
  };

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "abhilekh-blog-test-"));
    app = createApp({
      rootDir: path.resolve(__dirname, "..", ".."),
      nodeEnv: "development",
      isProd: false,
      enableDevTools: true,
      host: "127.0.0.1",
      port: 0,
      siteBaseUrl: "https://codewithdkd.github.io/Abhilekh",
      corsAllowedOrigins: ["http://127.0.0.1:8080"],
      databasePath: path.join(tmpDir, "test.db"),
      sharedMailboxEmail: "deepak.kumar8@shapoorji.com",
      adminEmail: ADMIN_EMAIL,
      allowedEmailDomain: "shapoorji.com",
      webhookSecret: SECRET,
      storageProvider: "local",
      uploadDir: path.join(tmpDir, "uploads"),
      publicUploadBaseUrl: "/uploads",
      maxImageSizeBytes: 1024 * 100, // 100 KB for fast size-limit tests
      maxImagesPerBlog: 3,
      mailMode: "log",
      rateLimitWindowMs: 60000,
      rateLimitPublicMax: 200,
      rateLimitWebhookMax: 100
    });

    await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${app.server.address().port}`;

    // Register authorised test sender
    const seedSender = await fetch(`${baseUrl}/api/dev/senders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: SENDER_EMAIL, employee_name: "Test Engineer", is_active: true })
    });
    assert.equal(seedSender.status, 200);
  });

  after(() => {
    app.server.close();
    app.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("rejects unauthenticated webhook submissions (401)", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sender_email: SENDER_EMAIL, subject: "BLOG: Nope", content: "Content long enough" })
    });
    assert.equal(res.status, 401);
  });

  it("rejects external domain sender (403) and logs ERROR_ACK", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: "outsider@gmail.com",
        subject: "BLOG: External Try",
        content: "Attempting external submission."
      })
    });
    assert.equal(res.status, 403);
  });

  it("rejects unlisted @shapoorji.com sender not in authorised_blog_senders (403)", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: "unlisted@shapoorji.com",
        subject: "BLOG: Unlisted Employee",
        content: "Not in authorised senders table."
      })
    });
    assert.equal(res.status, 403);
  });

  it("rejects missing BLOG: prefix (400)", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: SENDER_EMAIL,
        subject: "Normal Subject Without Prefix",
        content: "This should not be saved as a blog."
      })
    });
    assert.equal(res.status, 400);
  });

  it("rejects disguised malicious attachment with mismatched magic bytes (400)", async () => {
    const fakeBytes = Buffer.from("<script>alert(1)</script>").toString("base64");
    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: SENDER_EMAIL,
        subject: "BLOG: Bad Attachment Test",
        content: "Testing attachment signature verification.",
        attachments: [{ filename: "evil.png", mime_type: "image/png", content_base64: fakeBytes }]
      })
    });
    assert.equal(res.status, 400);
  });

  it("rejects oversized attachment (400)", async () => {
    const bigPng = Buffer.alloc(150 * 1024, 0);
    bigPng[0] = 0x89; bigPng[1] = 0x50; bigPng[2] = 0x4e; bigPng[3] = 0x47;
    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: SENDER_EMAIL,
        subject: "BLOG: Oversized Image",
        content: "Testing image size enforcement.",
        attachments: [{ filename: "huge.png", mime_type: "image/png", content_base64: bigPng.toString("base64") }]
      })
    });
    assert.equal(res.status, 400);
  });

  it("accepts valid submission with image, sanitizes XSS HTML, generates BLOG-1001 as PENDING_APPROVAL", async () => {
    // Valid 1x1 JPEG bytes
    const VALID_JPEG_BASE64 = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
      0x00, 0x48, 0x00, 0x00, 0xff, 0xd9
    ]).toString("base64");

    const res = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: SENDER_EMAIL,
        author_name: "Test Engineer",
        category: "Project Achievements",
        subject: "BLOG: Completion of HVAC Installation at New Hospital",
        submission_reference: "msg-unique-001",
        content: `<p>Successful completion of HVAC installation and testing.</p><script>alert('xss')</script><p onclick="evil()">Read <a href="javascript:alert(1)">bad</a> and <a href="https://example.com">good</a>.</p>`,
        attachments: [
          { filename: "Project-01.png", mime_type: "image/png", content_base64: VALID_PNG_BASE64, caption: "HVAC Chiller Plant" },
          { filename: "Project-02.jpg", mime_type: "image/jpeg", content_base64: VALID_JPEG_BASE64, caption: "AHU Room" },
          { filename: "Project-03.jpg", mime_type: "image/jpeg", content_base64: VALID_JPEG_BASE64, caption: "Testing & Commissioning" }
        ]
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.blog_id, "BLOG-1001");
    assert.equal(data.status, "PENDING_APPROVAL");
    assert.equal(data.images_stored, 3);
    blog1Id = data.blog_id;

    // Duplicate submission_reference blocked
    const dupRes = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: SENDER_EMAIL,
        subject: "BLOG: Duplicate Try",
        submission_reference: "msg-unique-001",
        content: "Should be rejected as duplicate."
      })
    });
    assert.equal(dupRes.status, 409);

    // Must NOT appear in public listing while PENDING_APPROVAL
    const pubList = await (await fetch(`${baseUrl}/api/blogs`)).json();
    assert.equal(pubList.items.length, 0);

    // Verify stored row slug via dev endpoint
    const devList = await (await fetch(`${baseUrl}/api/dev/blogs`)).json();
    blog1Slug = devList.items.find((i) => i.blog_id === blog1Id).slug;

    // Direct public fetch by slug must return 404 while pending
    const slugRes = await fetch(`${baseUrl}/api/blogs/${blog1Slug}`);
    assert.equal(slugRes.status, 404);
  });

  it("blocks approval from non-admin email (403)", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/email-approve`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        blog_id: blog1Id,
        admin_email: SENDER_EMAIL,
        approval_reference: "apr-bad-001"
      })
    });
    assert.equal(res.status, 403);
  });

  it("ignores APPROVE command hidden inside quoted email reply history (400)", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/email-approve`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        admin_email: ADMIN_EMAIL,
        command_text: "Thanks for sending this over.\n\nOn Mon wrote:\n> APPROVE: BLOG-1001"
      })
    });
    assert.equal(res.status, 400);
  });

  it("approves valid admin command, publishes article, blocks XSS, serves image & prevents replay (409)", async () => {
    const approveRes = await fetch(`${baseUrl}/api/blogs/email-approve`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        admin_email: ADMIN_EMAIL,
        command_text: `APPROVE: ${blog1Id}\n\nOn Mon, Dec 21 wrote:\n> old thread`,
        approval_reference: "apr-valid-001"
      })
    });
    assert.equal(approveRes.status, 200);
    const approveData = await approveRes.json();
    assert.equal(approveData.status, "PUBLISHED");

    // Duplicate replay blocked
    const replayRes = await fetch(`${baseUrl}/api/blogs/email-approve`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        admin_email: ADMIN_EMAIL,
        blog_id: blog1Id,
        approval_reference: "apr-valid-001"
      })
    });
    assert.equal(replayRes.status, 409);

    // Public list & slug now return published article
    const pubList = await (await fetch(`${baseUrl}/api/blogs?category=project-achievements&search=HVAC`)).json();
    assert.equal(pubList.items.length, 1);
    assert.equal(pubList.items[0].blog_id, blog1Id);

    const detail = await (await fetch(`${baseUrl}/api/blogs/${blog1Slug}`)).json();
    assert.equal(detail.success, true);
    assert.ok(!detail.article.content_html.includes("<script>"));
    assert.ok(!detail.article.content_html.includes("onclick"));
    assert.ok(!detail.article.content_html.includes("javascript:"));
    assert.ok(detail.article.content_html.includes('href="https://example.com/"'));
    assert.equal(detail.article.images.length, 3);
    assert.deepEqual(
      detail.article.images.map((i) => i.display_order),
      [0, 1, 2]
    );
    assert.equal(detail.article.images[0].image_caption, "HVAC Chiller Plant");
    assert.equal(detail.article.images[1].image_caption, "AHU Room");
    assert.equal(detail.article.images[2].image_caption, "Testing & Commissioning");

    // All 3 uploaded images serve cleanly with correct MIME types
    const imgRes1 = await fetch(`${baseUrl}${detail.article.images[0].image_url}`);
    assert.equal(imgRes1.status, 200);
    assert.equal(imgRes1.headers.get("content-type"), "image/png");
    const imgRes2 = await fetch(`${baseUrl}${detail.article.images[1].image_url}`);
    assert.equal(imgRes2.status, 200);
    assert.equal(imgRes2.headers.get("content-type"), "image/jpeg");
    const imgRes3 = await fetch(`${baseUrl}${detail.article.images[2].image_url}`);
    assert.equal(imgRes3.status, 200);
    assert.equal(imgRes3.headers.get("content-type"), "image/jpeg");

    // Categories endpoint counts published article
    const cats = await (await fetch(`${baseUrl}/api/blogs/categories`)).json();
    assert.equal(cats.categories.length, 8);
    const ach = cats.categories.find((c) => c.slug === "project-achievements");
    assert.equal(ach.published_count, 1);
  });

  it("handles rejection workflow cleanly and keeps rejected articles hidden", async () => {
    const subRes = await fetch(`${baseUrl}/api/blogs/email-submit`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        sender_email: SENDER_EMAIL,
        subject: "BLOG: Draft Pending Rejection",
        content: "This draft article will be rejected by the administrator."
      })
    });
    const subData = await subRes.json();
    assert.equal(subRes.status, 201);
    assert.equal(subData.blog_id, "BLOG-1002");
    blog2Id = subData.blog_id;

    const rejRes = await fetch(`${baseUrl}/api/blogs/email-reject`, {
      method: "POST",
      headers: webhookHeaders,
      body: JSON.stringify({
        admin_email: ADMIN_EMAIL,
        command_text: `REJECT: ${blog2Id}`,
        rejection_reason: "Please attach site photographs before resubmitting.",
        approval_reference: "rej-001"
      })
    });
    assert.equal(rejRes.status, 200);
    assert.equal((await rejRes.json()).status, "REJECTED");

    // Public listing still has only BLOG-1001
    const pubList = await (await fetch(`${baseUrl}/api/blogs`)).json();
    assert.equal(pubList.items.length, 1);
    assert.equal(pubList.items[0].blog_id, "BLOG-1001");

    // Check notification audit log has all 5 notification types
    const notifs = await (await fetch(`${baseUrl}/api/dev/notifications`)).json();
    const types = new Set(notifs.notifications.map((n) => n.notification_type));
    assert.ok(types.has("SUBMISSION_ACK"));
    assert.ok(types.has("ADMIN_APPROVAL_REQUEST"));
    assert.ok(types.has("APPROVAL_ACK"));
    assert.ok(types.has("REJECTION_ACK"));
    assert.ok(types.has("ERROR_ACK"));
  });

  it("disables /api/dev/* routes when enableDevTools is false", async () => {
    const prodApp = createApp({
      rootDir: path.resolve(__dirname, "..", ".."),
      nodeEnv: "production",
      isProd: true,
      enableDevTools: false,
      host: "127.0.0.1",
      port: 0,
      siteBaseUrl: "https://codewithdkd.github.io/Abhilekh",
      corsAllowedOrigins: [],
      databasePath: ":memory:",
      sharedMailboxEmail: "deepak.kumar8@shapoorji.com",
      adminEmail: ADMIN_EMAIL,
      allowedEmailDomain: "shapoorji.com",
      webhookSecret: SECRET,
      storageProvider: "local",
      uploadDir: path.join(tmpDir, "prod-uploads"),
      publicUploadBaseUrl: "/uploads",
      maxImageSizeBytes: 1024 * 100,
      maxImagesPerBlog: 3,
      mailMode: "log",
      rateLimitWindowMs: 60000,
      rateLimitPublicMax: 100,
      rateLimitWebhookMax: 50
    });
    await new Promise((resolve) => prodApp.server.listen(0, "127.0.0.1", resolve));
    const prodBase = `http://127.0.0.1:${prodApp.server.address().port}`;
    try {
      const devRes = await fetch(`${prodBase}/api/dev/blogs`);
      assert.equal(devRes.status, 404);
      const blockedServer = await fetch(`${prodBase}/server/app.js`);
      assert.equal(blockedServer.status, 404);
    } finally {
      prodApp.server.close();
      prodApp.db.close();
    }
  });
});
