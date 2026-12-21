"use strict";

const { escapeHtml } = require("./security");

/**
 * Resend HTTP API mailer for OTP verification & blog publication confirmation emails.
 * Never logs OTP plaintext outside explicit MAIL_MODE=test capture array for automated tests.
 */
class ResendMailer {
  constructor(config, db) {
    this.config = config;
    this.db = db;
    this.testOutbox = [];
  }

  async sendEmail({ to, subject, html, text, type, referenceId = null, sensitive = false }) {
    const mode = this.config.mailMode;
    let status = "SENT";
    let providerMessageId = null;
    let errorMessage = null;

    if (mode === "test") {
      this.testOutbox.push({ to, subject, html, text, type, referenceId, sentAt: new Date().toISOString() });
      providerMessageId = `test_${Date.now()}`;
    } else if (mode === "resend") {
      if (!this.config.resendApiKey) {
        status = "FAILED";
        errorMessage = "RESEND_API_KEY is not configured";
      } else {
        try {
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${this.config.resendApiKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              from: this.config.resendFromEmail,
              to: [to],
              subject,
              html,
              text
            }),
            signal: AbortSignal.timeout(10000)
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            status = "FAILED";
            errorMessage = body?.message || `Resend HTTP ${res.status}`;
          } else {
            providerMessageId = body?.id || null;
          }
        } catch (err) {
          status = "FAILED";
          errorMessage = err instanceof Error ? err.message : "Resend request failed";
        }
      }
    } else {
      status = "DISABLED";
      errorMessage = "Email provider disabled (set RESEND_API_KEY and MAIL_MODE=resend)";
    }

    // Audit log — strictly NEVER stores OTP code or full email HTML containing secrets
    await this.db.logEmail({
      type,
      recipientEmail: to,
      subject: sensitive ? "Abhilekh Verification Code" : subject,
      referenceId,
      status,
      provider: mode,
      providerMessageId,
      errorMessage
    });

    return { ok: status === "SENT", status, providerMessageId, errorMessage };
  }

  async sendOtpEmail({ to, otp, expiryMinutes = 5 }) {
    const safeEmail = escapeHtml(to);
    const subject = "Your Abhilekh Verification Code";
    const text = [
      "Abhilekh — Blogs & Updates Verification",
      "",
      `Your one-time verification code is: ${otp}`,
      "",
      `This code expires in ${expiryMinutes} minutes and can only be used once.`,
      "If you did not request this verification code, you can safely ignore this email.",
      "",
      "— Abhilekh, Design & Build · Shapoorji Pallonji"
    ].join("\n");

    const html = `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a; border: 1px solid #dce4ec; border-radius: 12px; overflow: hidden;">
        <div style="background: #0f2430; color: #ffffff; padding: 20px 24px;">
          <div style="font-size: 18px; font-weight: 800; letter-spacing: 0.04em;">ABHILEKH</div>
          <div style="font-size: 12px; color: #b8c7d4;">Design &amp; Build · Blogs &amp; Updates Verification</div>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 12px;">Hello,</p>
          <p style="margin: 0 0 18px; color: #475569; line-height: 1.55;">
            Use the one-time verification code below to verify <strong>${safeEmail}</strong> and continue contributing on Abhilekh:
          </p>
          <div style="background: #e8f3fa; border: 1px solid #bfdbfe; border-radius: 10px; padding: 18px; text-align: center; margin-bottom: 18px;">
            <span style="font-size: 30px; font-weight: 800; letter-spacing: 0.28em; color: #004773; font-family: monospace;">${otp}</span>
          </div>
          <p style="margin: 0 0 8px; font-size: 13px; color: #64748b;">
            This code expires in <strong>${expiryMinutes} minutes</strong> and can only be used once. Do not share it with anyone.
          </p>
          <p style="margin: 0; font-size: 13px; color: #64748b;">
            If you did not request this code, you can safely ignore this email.
          </p>
        </div>
      </div>
    `;

    return this.sendEmail({
      to,
      subject,
      html,
      text,
      type: "OTP_VERIFICATION",
      sensitive: true
    });
  }

  async sendPublishConfirmation({ to, employeeName, blogId, title, articleUrl, category }) {
    const safeName = escapeHtml(employeeName || "Contributor");
    const safeTitle = escapeHtml(title);
    const safeCategory = escapeHtml(category);
    const safeUrl = escapeHtml(articleUrl);
    const subject = `Published: ${title} (${blogId})`;
    const text = [
      `Hello ${employeeName || "Contributor"},`,
      "",
      `Your article "${title}" (${blogId}) has been published on Abhilekh Blogs & Updates.`,
      `Category: ${category}`,
      `Read it here: ${articleUrl}`,
      "",
      "— Abhilekh, Design & Build · Shapoorji Pallonji"
    ].join("\n");

    const html = `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; border: 1px solid #dce4ec; border-radius: 12px; overflow: hidden;">
        <div style="background: #0072b7; color: #ffffff; padding: 20px 24px;">
          <div style="font-size: 18px; font-weight: 800;">Article Published</div>
          <div style="font-size: 12px; opacity: 0.9;">Abhilekh · Blogs &amp; Updates (${escapeHtml(blogId)})</div>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 12px;">Hello ${safeName},</p>
          <p style="margin: 0 0 16px; color: #475569; line-height: 1.55;">
            Thank you for contributing to Abhilekh! Your article is now live in the public Blogs &amp; Updates archive.
          </p>
          <div style="background: #f4f7fa; border: 1px solid #dce4ec; border-radius: 8px; padding: 14px 16px; margin-bottom: 18px;">
            <div style="font-weight: 700; margin-bottom: 4px;">${safeTitle}</div>
            <div style="font-size: 13px; color: #64748b;">Category: ${safeCategory} · ID: ${escapeHtml(blogId)}</div>
          </div>
          <a href="${safeUrl}" style="display: inline-block; background: #0072b7; color: #ffffff; text-decoration: none; font-weight: 600; padding: 10px 18px; border-radius: 6px;">View Published Article</a>
        </div>
      </div>
    `;

    return this.sendEmail({
      to,
      subject,
      html,
      text,
      type: "BLOG_PUBLISHED",
      referenceId: blogId
    });
  }
}

module.exports = { ResendMailer };
