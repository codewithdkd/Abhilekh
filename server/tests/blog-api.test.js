"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../app");
const { loadConfig } = require("../lib/config");
const { hashOtp } = require("../lib/security");
const { seed } = require("../dev/seed");

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

// Minimal valid JPEG magic bytes buffer
const TINY_JPG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0xff, 0xd9
]);

function extractOtpFromOutbox(mailer, email) {
  const mails = mailer.testOutbox.filter((m) => m.to === email && m.type === "OTP_VERIFICATION");
  assert.ok(mails.length > 0, `Expected OTP email sent to ${email}`);
  const last = mails[mails.length - 1];
  const m = last.text.match(/\b(\d{6})\b/);
  assert.ok(m, "OTP code not found in test email text");
  return m[1];
}

function getSetCookie(res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (!list.length) return "";
  return list[0];
}

describe("Abhilekh Blog Module — OTP Auth, 15-Day Sessions, Auto-Publish & Threaded Discussions", () => {
  let server;
  let baseUrl;
  let ctx;

  before(async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      DB_BACKEND: "memory",
      STORAGE_PROVIDER: "local",
      MAIL_MODE: "test",
      OTP_HMAC_SECRET: "test-secret-key-at-least-32-chars-long-0123456789",
      OTP_RESEND_COOLDOWN_SECONDS: "60",
      OTP_EXPIRY_SECONDS: "300",
      OTP_MAX_ATTEMPTS: "5",
      SESSION_TTL_DAYS: "15",
      COOKIE_SECURE: "false",
      COOKIE_SAMESITE: "lax",
      UPLOAD_DIR: "/tmp/abhilekh-test-uploads"
    });
    ctx = createApp({ config });
    await seed({ config, context: ctx });

    await new Promise((resolve) => {
      server = ctx.app.listen(0, "127.0.0.1", () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  const csrfHeaders = { "X-Abhilekh-CSRF": "1" };

  it("1–3. Public visitors can browse main site, blogs, articles, and comments without auth", async () => {
    const homeRes = await fetch(`${baseUrl}/index.html`);
    assert.equal(homeRes.status, 200);

    const blogsRes = await fetch(`${baseUrl}/api/blogs`);
    assert.equal(blogsRes.status, 200);
    const blogsData = await blogsRes.json();
    assert.ok(blogsData.items.length >= 3);

    const slug = blogsData.items[0].slug;
    const articleRes = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}`);
    assert.equal(articleRes.status, 200);
    const articleData = await articleRes.json();
    assert.equal(articleData.article.author_email, undefined, "Must NOT expose authorEmail publicly");

    const commentsRes = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}/comments`);
    assert.equal(commentsRes.status, 200);
    const commentsData = await commentsRes.json();
    assert.ok(Array.isArray(commentsData.items));

    const meRes = await fetch(`${baseUrl}/api/auth/me`);
    const meData = await meRes.json();
    assert.equal(meData.authenticated, false);
  });

  it("5. Non-@shapoorji.com email domains are rejected", async () => {
    const res = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email: "attacker@gmail.com" })
    });
    assert.equal(res.status, 400);
  });

  it("CSRF header is enforced on state-changing endpoints", async () => {
    const res = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@shapoorji.com" })
    });
    assert.equal(res.status, 403);
  });

  it("17. Unauthenticated users cannot publish blogs or post comments", async () => {
    const blogRes = await fetch(`${baseUrl}/api/blogs`, {
      method: "POST",
      headers: csrfHeaders
    });
    assert.equal(blogRes.status, 401);

    const list = await (await fetch(`${baseUrl}/api/blogs`)).json();
    const cmtRes = await fetch(`${baseUrl}/api/blogs/${list.items[0].slug}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ content: "Unauthorized comment attempt" })
    });
    assert.equal(cmtRes.status, 401);
  });

  it("4, 7, 9. Valid @shapoorji.com receives hashed OTP (never exposed), cooldown enforced, wrong OTP rejected", async () => {
    const email = "employee.one@shapoorji.com";
    const reqRes = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email })
    });
    assert.equal(reqRes.status, 200);
    const reqBody = await reqRes.json();
    assert.equal(reqBody.otp, undefined, "OTP must NEVER appear in API response");
    assert.equal(reqBody.cooldownSeconds, 60);

    // Resend within 60s blocked
    const resendRes = await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email })
    });
    assert.equal(resendRes.status, 429);

    // DB stores HMAC hash, NOT plaintext OTP
    const otp = extractOtpFromOutbox(ctx.mailer, email);
    const challenge = await ctx.db.getOtpChallenge(email);
    assert.notEqual(challenge.otpHash, otp);
    assert.equal(challenge.otpHash, hashOtp(email, otp, ctx.config.otpSecret));

    // Incorrect OTP rejected
    const badOtp = otp === "000000" ? "111111" : "000000";
    const badRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email, otp: badOtp })
    });
    assert.equal(badRes.status, 400);
  });

  it("8. Expired OTP is rejected", async () => {
    const email = "expired.user@shapoorji.com";
    await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email })
    });
    const otp = extractOtpFromOutbox(ctx.mailer, email);
    const challenge = await ctx.db.getOtpChallenge(email);
    challenge.expiresAt = new Date(Date.now() - 10_000).toISOString();

    const verRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email, otp })
    });
    assert.equal(verRes.status, 400);
  });

  it("6, 10, 12, 13, 14, 15, 16, 11. Full OTP login, 15-day cookie, multi-image auto-publish, threaded comments, owner-only enforcement, logout revocation", async () => {
    const emailA = "author.a@shapoorji.com";
    await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email: emailA })
    });
    const otpA = extractOtpFromOutbox(ctx.mailer, emailA);

    const verA = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email: emailA, otp: otpA })
    });
    assert.equal(verA.status, 200);
    const setCookieA = getSetCookie(verA);
    assert.match(setCookieA, /HttpOnly/i);
    assert.match(setCookieA, /Max-Age=1296000/i, "Session cookie must persist 15 days (1,296,000s)");
    const cookieA = setCookieA.split(";")[0];

    // Reusing OTP must be rejected
    const reuseRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email: emailA, otp: otpA })
    });
    assert.equal(reuseRes.status, 400);

    // Publish blog with 2 photographs (PNG + JPEG)
    const fd = new FormData();
    fd.append("employeeName", "Ananya Sharma");
    fd.append("title", "Automated Curtain Wall Testing Learnings at Site B");
    fd.append("category", "design-engineering");
    fd.append("shortDescription", "Field-tested lessons on water penetration and wind-load mockup validation for facade packages.");
    fd.append("content", "During facade commissioning we ran early mockup validation tests.\n\n- Detected gasket compression gaps before bulk ordering.\n- Improved seal continuity across corner mullions.\n\n<script>alert('xss')</script>Safe content preserved.");
    fd.append("captions", JSON.stringify(["Mockup frame", "Water spray test"]));
    fd.append("images", new Blob([TINY_PNG], { type: "image/png" }), "mockup.png");
    fd.append("images", new Blob([TINY_JPG], { type: "image/jpeg" }), "spray.jpg");

    const pubRes = await fetch(`${baseUrl}/api/blogs`, {
      method: "POST",
      headers: { Cookie: cookieA, ...csrfHeaders },
      body: fd
    });
    assert.equal(pubRes.status, 201);
    const pubData = await pubRes.json();
    assert.equal(pubData.article.status, "PUBLISHED");
    assert.equal(pubData.article.images_stored, 2);
    assert.equal(pubData.confirmationEmailSent, true);

    // Published article is immediately readable WITHOUT authentication & XSS stripped
    const slug = pubData.article.slug;
    const readRes = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}`);
    assert.equal(readRes.status, 200);
    const readData = await readRes.json();
    assert.equal(readData.article.images.length, 2);
    assert.ok(!readData.article.content_html.includes("<script>"), "XSS script tag must be stripped/escaped");

    // Both uploaded images serve properly
    for (const img of readData.article.images) {
      const iRes = await fetch(`${baseUrl}${img.image_url}`);
      assert.equal(iRes.status, 200);
    }

    // Disguised non-image rejected
    const badFd = new FormData();
    badFd.append("employeeName", "Ananya Sharma");
    badFd.append("title", "Disguised File Test Article");
    badFd.append("category", "company-news");
    badFd.append("shortDescription", "Testing server-side magic byte image validation safely.");
    badFd.append("content", "This article body has more than forty characters to pass length validation easily.");
    badFd.append("images", new Blob([Buffer.from("<html>not an image</html>")], { type: "image/png" }), "fake.png");
    const badPubRes = await fetch(`${baseUrl}/api/blogs`, {
      method: "POST",
      headers: { Cookie: cookieA, ...csrfHeaders },
      body: badFd
    });
    assert.equal(badPubRes.status, 400);

    // Employee A posts a comment (duplicate requestId deduplicated)
    const cmtRes = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, ...csrfHeaders },
      body: JSON.stringify({ content: "Great facade mockup summary!", clientRequestId: "dup-check-1" })
    });
    assert.equal(cmtRes.status, 201);
    const cmtA = (await cmtRes.json()).comment;

    const dupRes = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, ...csrfHeaders },
      body: JSON.stringify({ content: "Great facade mockup summary!", clientRequestId: "dup-check-1" })
    });
    assert.equal(dupRes.status, 200);
    assert.equal((await dupRes.json()).duplicate, true);

    // Authenticate Employee B
    const emailB = "reviewer.b@shapoorji.com";
    await fetch(`${baseUrl}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email: emailB })
    });
    const otpB = extractOtpFromOutbox(ctx.mailer, emailB);
    const verB = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...csrfHeaders },
      body: JSON.stringify({ email: emailB, otp: otpB })
    });
    const cookieB = getSetCookie(verB).split(";")[0];

    // Employee B CANNOT edit or delete Employee A's comment (403)
    const hackEdit = await fetch(`${baseUrl}/api/comments/${cmtA.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieB, ...csrfHeaders },
      body: JSON.stringify({ content: "Tampered text" })
    });
    assert.equal(hackEdit.status, 403);

    const hackDel = await fetch(`${baseUrl}/api/comments/${cmtA.id}`, {
      method: "DELETE",
      headers: { Cookie: cookieB, ...csrfHeaders }
    });
    assert.equal(hackDel.status, 403);

    // Employee B replies to Employee A's comment & reports it
    const replyRes = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieB, ...csrfHeaders },
      body: JSON.stringify({ content: "Helpful checklist, thanks Ananya!", parentId: cmtA.id })
    });
    assert.equal(replyRes.status, 201);

    const repRes = await fetch(`${baseUrl}/api/comments/${cmtA.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieB, ...csrfHeaders },
      body: JSON.stringify({ reason: "Test report" })
    });
    assert.equal(repRes.status, 200);

    // Owner A CAN edit own comment
    const ownEdit = await fetch(`${baseUrl}/api/comments/${cmtA.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA, ...csrfHeaders },
      body: JSON.stringify({ content: "Updated facade mockup summary!" })
    });
    assert.equal(ownEdit.status, 200);

    // Public thread shows edited parent + nested reply
    const thread = await (await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}/comments`)).json();
    assert.equal(thread.items.length, 1);
    assert.equal(thread.items[0].content, "Updated facade mockup summary!");
    assert.equal(thread.items[0].replies.length, 1);

    // Owner A deletes parent with reply -> soft-deleted preserving thread
    const softDel = await fetch(`${baseUrl}/api/comments/${cmtA.id}`, {
      method: "DELETE",
      headers: { Cookie: cookieA, ...csrfHeaders }
    });
    assert.equal(softDel.status, 200);
    assert.equal((await softDel.json()).mode, "soft");

    // Logout revokes 15-day session
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookieA, ...csrfHeaders }
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookieA } })).json();
    assert.equal(afterLogoutMe.authenticated, false);

    const afterLogoutPost = await fetch(`${baseUrl}/api/blogs/${encodeURIComponent(slug)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA, ...csrfHeaders },
      body: JSON.stringify({ content: "Should fail after logout" })
    });
    assert.equal(afterLogoutPost.status, 401);

    // Verify private files blocked from static hosting
    const envBlock = await fetch(`${baseUrl}/.env`);
    assert.equal(envBlock.status, 404);
    const rulesBlock = await fetch(`${baseUrl}/firestore.rules`);
    assert.equal(rulesBlock.status, 404);
  });
});
