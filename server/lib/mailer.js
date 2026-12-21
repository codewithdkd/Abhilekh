"use strict";

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    });
  } catch {
    return String(iso || "");
  }
}

function createMailer(db, config) {
  async function recordAndSend({ blogId = null, type, to, subject, body }) {
    let deliveryStatus = "LOGGED";
    let errorMessage = null;

    if (config.mailMode === "webhook" && config.mailWebhookUrl) {
      try {
        const headers = { "Content-Type": "application/json" };
        if (config.mailWebhookSecret) {
          headers["X-Webhook-Secret"] = config.mailWebhookSecret;
        }
        const res = await fetch(config.mailWebhookUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({ to, subject, body, blog_id: blogId, notification_type: type }),
          signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) {
          deliveryStatus = "FAILED";
          errorMessage = `Mail webhook responded HTTP ${res.status}`;
        } else {
          deliveryStatus = "SENT";
        }
      } catch (err) {
        deliveryStatus = "FAILED";
        errorMessage = err.message;
      }
    }

    db.prepare(
      `INSERT INTO email_notification_logs
        (blog_id, notification_type, recipient_email, subject, body, delivery_status, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(blogId, type, String(to || "").toLowerCase(), subject, body, deliveryStatus, errorMessage);

    return { deliveryStatus, errorMessage };
  }

  return {
    sendSubmissionAck({ to, blogId, title, submittedAt }) {
      const subject = "Your Abhilekh blog has been submitted for approval.";
      const body = [
        "Dear Employee,",
        "",
        "Your blog has been successfully received by the Abhilekh publishing system and forwarded for administrator approval.",
        "",
        "Submission details:",
        `Blog ID: ${blogId}`,
        `Blog Title: ${title}`,
        `Submission Date: ${formatDate(submittedAt)}`,
        "Current Status: Pending Approval",
        "",
        "You will receive another notification once the administrator makes a decision.",
        "",
        "Regards,",
        "Abhilekh Team"
      ].join("\n");
      return recordAndSend({ blogId, type: "SUBMISSION_ACK", to, subject, body });
    },

    sendAdminApprovalRequest({ blogId, title, authorName, authorEmail, excerpt, imageCount, submittedAt }) {
      const to = config.adminEmail;
      if (!to) return Promise.resolve({ deliveryStatus: "FAILED", errorMessage: "ADMIN_EMAIL not configured" });
      const subject = `[Approval Required] ${blogId}: ${title}`;
      const body = [
        "Dear Abhilekh Administrator,",
        "",
        "A new blog submission is awaiting your review.",
        "",
        `Blog ID: ${blogId}`,
        `Article Title: ${title}`,
        `Author Name: ${authorName}`,
        `Author Email: ${authorEmail}`,
        `Submission Date: ${formatDate(submittedAt)}`,
        `Photographs Attached: ${imageCount}`,
        "",
        "Preview:",
        excerpt,
        "",
        "To approve, reply with:",
        `APPROVE: ${blogId}`,
        "",
        "To reject, reply with:",
        `REJECT: ${blogId}`,
        "",
        "Regards,",
        "Abhilekh Publishing System"
      ].join("\n");
      return recordAndSend({ blogId, type: "ADMIN_APPROVAL_REQUEST", to, subject, body });
    },

    sendApprovalAck({ to, blogId, title, publishedAt, slug }) {
      const subject = "Your Abhilekh blog has been published.";
      const url = `${config.siteBaseUrl}/learning/blogs/${encodeURIComponent(slug)}`;
      const body = [
        "Dear Employee,",
        "",
        "Your submitted blog has been approved and successfully published on Abhilekh.",
        "",
        `Blog ID: ${blogId}`,
        `Article Title: ${title}`,
        `Publication Date: ${formatDate(publishedAt)}`,
        "",
        "View your article:",
        url,
        "",
        "Thank you for contributing to Abhilekh.",
        "",
        "Regards,",
        "Abhilekh Team"
      ].join("\n");
      return recordAndSend({ blogId, type: "APPROVAL_ACK", to, subject, body });
    },

    sendRejectionAck({ to, blogId, title, reason }) {
      const subject = "Update regarding your Abhilekh blog submission.";
      const lines = [
        "Dear Employee,",
        "",
        "Thank you for submitting your article to Abhilekh. After review, this submission was not approved for publication.",
        "",
        `Blog ID: ${blogId}`,
        `Article Title: ${title}`,
        "Status: Rejected"
      ];
      if (reason) lines.push(`Reason: ${reason}`);
      lines.push("", "If you have questions or wish to submit a revised version, please reply to the shared mailbox.", "", "Regards,", "Abhilekh Team");
      return recordAndSend({ blogId, type: "REJECTION_ACK", to, subject, body: lines.join("\n") });
    },

    sendErrorAck({ to, subject: originalSubject, reason }) {
      if (!to) return Promise.resolve({ deliveryStatus: "LOGGED", errorMessage: null });
      const subject = "Action required: Your Abhilekh blog submission could not be processed.";
      const body = [
        "Dear Employee,",
        "",
        "We could not process your recent email submission to Abhilekh.",
        "",
        `Original Subject: ${originalSubject || "(none)"}`,
        `Reason: ${reason}`,
        "",
        `Please review the submission guidelines and send a new email to ${config.sharedMailboxEmail} with subject starting with "BLOG: ".`,
        "",
        "Regards,",
        "Abhilekh Team"
      ].join("\n");
      return recordAndSend({ blogId: null, type: "ERROR_ACK", to, subject, body });
    }
  };
}

module.exports = { createMailer };
