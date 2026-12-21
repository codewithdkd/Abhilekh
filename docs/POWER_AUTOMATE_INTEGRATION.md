# Abhilekh — Power Automate & Outlook Shared Mailbox Integration Guide

> **Important Status Notice:** The backend webhooks, validation, moderation workflow, and acknowledgement templates are **implemented and tested locally**. The live Microsoft Outlook / Power Automate connection is **not yet connected** and must be configured and tested against your company tenant before claiming end-to-end Outlook publishing is live.

---

## 1. Free-Tier Connector Caveat (Read Before Building Flows)

In Microsoft Power Automate:
- **Trigger (`When a new email arrives in a shared mailbox (V2)`)** — Standard connector (available in Microsoft 365 plans).
- **Action (`HTTP`)** — **Premium connector** (NOT included in free/seeded M365 Power Automate licenses!).

### Low-Cost / Free Options If You Do Not Have Power Automate Premium
1. **Recommended Free Alternative:** Run a small scheduled **Microsoft Graph API** poller (free M365 app registration with `Mail.Read` + `Mail.Send` on the single shared mailbox `deepak.kumar8@shapoorji.com` via Exchange Application Access Policy) inside the same Node.js backend, OR on an Azure Functions free consumption plan / GitHub Actions cron! It polls unread messages, posts to `handleEmailSubmit` / `handleModeration`, and sends replies via Graph with **\$0 Power Automate Premium license cost**.
2. **Power Automate with Premium (if your org already has M365/PA Premium):** Use the exact HTTP webhook contract documented below.
3. **Azure Logic Apps (Consumption plan):** Pay-per-execution (often within pennies/free monthly grant) includes built-in HTTP actions and Office 365 Outlook connectors without per-user Power Automate Premium seats.

---

## 2. Authentication

Every webhook request from Power Automate (or any relay poller) **must** include the shared secret configured in `.env` (`BLOG_WEBHOOK_SECRET`):

```http
X-Webhook-Secret: <BLOG_WEBHOOK_SECRET>
Content-Type: application/json
```

*(Alternatively: `Authorization: Bearer <BLOG_WEBHOOK_SECRET>`. Verified via constant-time `crypto.timingSafeEqual`.)*

Never expose `BLOG_WEBHOOK_SECRET` in frontend JavaScript or public repositories.

---

## 3. Flow 1 — Employee Blog Submission (`POST /api/blogs/email-submit`)

- **Trigger:** When a new email arrives in shared mailbox `deepak.kumar8@shapoorji.com` (V2) with **Subject Filter** `BLOG:` (case-insensitive).
- **Include Attachments:** Yes (`Get Attachment (V2)` if using Outlook connector).
- **Idempotency Key:** Pass Outlook's immutable `internetMessageId` or `messageId` as `submission_reference`.

### Request Payload
```json
{
  "sender_email": "arjun.mehta@shapoorji.com",
  "author_name": "Arjun Mehta",
  "subject": "BLOG: Completion of HVAC Installation at New Hospital",
  "category": "Project Achievements",
  "content": "<p>We are pleased to announce...</p>",
  "submission_reference": "<outlook-message-id-here>",
  "attachments": [
    {
      "filename": "Project-01.jpg",
      "mime_type": "image/jpeg",
      "content_base64": "<base64-bytes>",
      "caption": "Optional caption"
    }
  ]
}
```

### Success Response (`201 Created`)
```json
{
  "success": true,
  "blog_id": "BLOG-1001",
  "status": "PENDING_APPROVAL",
  "images_stored": 1,
  "message": "Blog submitted successfully"
}
```

### Common Error Responses
| HTTP Status | Cause | Backend Behavior |
|---|---|---|
| `401` | Invalid or missing `X-Webhook-Secret` | Rejected immediately |
| `403` | Domain != `@shapoorji.com` OR sender not active in `authorised_blog_senders` | Sends/logs `ERROR_ACK`, saves nothing |
| `400` | Missing `BLOG:` prefix, empty body (<10 chars), invalid MIME/magic bytes, or oversized attachment | Sends/logs `ERROR_ACK`, saves nothing |
| `409` | Duplicate `submission_reference` | Returns existing `blog_id` & `status`; no duplicate created |
| `429` | Rate limit exceeded | Retry with exponential backoff |

---

## 4. Flow 2 — Admin Approval (`POST /api/blogs/email-approve`)

- **Trigger:** When a new email arrives in `deepak.kumar8@shapoorji.com` from `ADMIN_EMAIL` containing `APPROVE: BLOG-` in the subject or first line.
- **Important:** Pass the raw email body (or subject) in `command_text` so the backend strips quoted reply threads (`>`, `On ... wrote:`, `--- Original Message ---`) and ignores stale commands in email history.

### Request Payload
```json
{
  "admin_email": "deepak.kumar8@shapoorji.com",
  "command_text": "APPROVE: BLOG-1001\n\nOn Mon, Dec 21 wrote:\n> old thread",
  "approval_reference": "<outlook-reply-message-id>"
}
```

*(Alternatively pass `"blog_id": "BLOG-1001"` directly when pre-parsed.)*

### Success Response (`200 OK`)
```json
{
  "success": true,
  "blog_id": "BLOG-1001",
  "status": "PUBLISHED",
  "action": "APPROVED",
  "published_url": "https://codewithdkd.github.io/Abhilekh/learning/blogs/completion-of-hvac-installation-blog-1001",
  "message": "Blog approved and published."
}
```

### Error Responses
- `403`: `admin_email` does not match configured `ADMIN_EMAIL`.
- `400`: Missing or malformed command (or command appeared only inside quoted reply history).
- `404`: `blog_id` not found.
- `409`: Replay blocked (duplicate `approval_reference` or article is no longer `PENDING_APPROVAL`).

---

## 5. Flow 3 — Admin Rejection (`POST /api/blogs/email-reject`)

### Request Payload
```json
{
  "admin_email": "deepak.kumar8@shapoorji.com",
  "command_text": "REJECT: BLOG-1001",
  "rejection_reason": "Please attach high-resolution site photos and resubmit.",
  "approval_reference": "<outlook-reply-message-id>"
}
```

### Success Response (`200 OK`)
```json
{
  "success": true,
  "blog_id": "BLOG-1001",
  "status": "REJECTED",
  "action": "REJECTED",
  "published_url": null,
  "message": "Blog rejected."
}
```

---

## 6. Outbound Acknowledgement Emails (`MAIL_MODE`)

By default (`MAIL_MODE=log`), every acknowledgement (`SUBMISSION_ACK`, `ADMIN_APPROVAL_REQUEST`, `APPROVAL_ACK`, `REJECTION_ACK`, `ERROR_ACK`) is persisted to `email_notification_logs`.

To deliver them via Outlook automatically:
1. Set `MAIL_MODE=webhook`
2. Set `MAIL_WEBHOOK_URL` to your outbound email relay (Power Automate HTTP trigger, Logic App, or Microsoft Graph sender microservice)
3. Set `MAIL_WEBHOOK_SECRET`

Outbound JSON payload sent to `MAIL_WEBHOOK_URL`:
```json
{
  "to": "arjun.mehta@shapoorji.com",
  "subject": "Your Abhilekh blog has been submitted for approval.",
  "body": "Dear Employee,\n\nYour blog has been successfully received...",
  "blog_id": "BLOG-1001",
  "notification_type": "SUBMISSION_ACK"
}
```

---

## 7. Managing Authorised Senders (Administrator CLI)

Public users **cannot** register themselves. Use the safe CLI on the server host:

```bash
node server/scripts/manage-sender.js list
node server/scripts/manage-sender.js add arjun.mehta@shapoorji.com "Arjun Mehta"
node server/scripts/manage-sender.js deactivate arjun.mehta@shapoorji.com
```
