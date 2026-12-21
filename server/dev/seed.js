"use strict";

/**
 * Developer-only seed script for local testing & UI inspection.
 * Refuses to run in production (NODE_ENV=production or ENABLE_DEV_TOOLS !== "true").
 */
const fs = require("node:fs");
const path = require("node:path");
const { getConfig } = require("../lib/config");
const { createApp } = require("../app");

const config = getConfig({
  NODE_ENV: process.env.NODE_ENV || "development",
  ENABLE_DEV_TOOLS: "true",
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || "deepak.kumar8@shapoorji.com",
  BLOG_WEBHOOK_SECRET: process.env.BLOG_WEBHOOK_SECRET || "dev-local-webhook-secret-change-in-production"
});

if (config.isProd || !config.enableDevTools) {
  console.error("Refusing to run dev seed script in production mode.");
  process.exit(1);
}

function imgAsBase64(filename, mimeType) {
  const p = path.join(config.rootDir, "img", filename);
  return {
    filename,
    mime_type: mimeType,
    content_base64: fs.readFileSync(p).toString("base64"),
    caption: `Site photograph — ${filename.replace(/\.[^.]+$/, "")}`
  };
}

async function run() {
  const { server, db } = createApp(config);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const headers = {
    "Content-Type": "application/json",
    "X-Webhook-Secret": config.webhookSecret
  };

  // Seed authorised dev senders
  const senders = [
    ["deepak.kumar8@shapoorji.com", "Deepak Kumar"],
    ["arjun.mehta@shapoorji.com", "Arjun Mehta"],
    ["priya.nair@shapoorji.com", "Priya Nair"],
    ["rohan.kulkarni@shapoorji.com", "Rohan Kulkarni"]
  ];
  for (const [email, employee_name] of senders) {
    db.prepare(
      `INSERT INTO authorised_blog_senders (email, employee_name, is_active)
       VALUES (?, ?, 1)
       ON CONFLICT(email) DO UPDATE SET employee_name = excluded.employee_name, is_active = 1`
    ).run(email, employee_name);
  }

  const samples = [
    {
      sender_email: "arjun.mehta@shapoorji.com",
      author_name: "Arjun Mehta",
      category: "Project Achievements",
      subject: "BLOG: Completion of Roof Truss Erection at Guwahati Integrated Terminal",
      submission_reference: "dev-seed-001",
      approve: true,
      content: `<p>We are pleased to share the successful completion of the primary roof truss erection works at the New Integrated Terminal Building, Guwahati (LGBI).</p>
<p>Drawing inspiration from Assam's natural bamboo geometry and origami folds, the structural steel erection team coordinated heavy cranes across tightly sequenced airside zones while maintaining zero lost-time safety incidents.</p>
<ul><li>Completed ahead of the monsoon schedule milestone</li><li>100% NDT inspection clearance across primary splices</li><li>Integrated BIM clash resolution reduced site rework</li></ul>
<p>Thank you to the engineering, safety, and site execution teams for setting a new benchmark for aviation infrastructure.</p>`,
      attachments: [
        imgAsBase64("Guwahati Airport.jpg", "image/jpeg"),
        imgAsBase64("Aviation header.jpg", "image/jpeg")
      ]
    },
    {
      sender_email: "priya.nair@shapoorji.com",
      author_name: "Priya Nair",
      category: "Technology & Innovation",
      subject: "BLOG: Standardizing BIM Clash Detection Workflows on Design & Build Bids",
      submission_reference: "dev-seed-002",
      approve: true,
      content: `Over the past quarter, the Design & Build coordination group piloted a unified federated BIM checklist across hospital and airport packages.\n\nBy aligning naming conventions and tolerance matrices early during schematic design, mechanical-electrical-plumbing (MEP) coordination cycles dropped significantly and RFI turnaround improved across regional design offices.\n\nTeams looking to adopt the updated template can share suggestions through the Abhilekh feedback form.`,
      attachments: [imgAsBase64("Commercial.jpg", "image/jpeg")]
    },
    {
      sender_email: "rohan.kulkarni@shapoorji.com",
      author_name: "Rohan Kulkarni",
      category: "Project Updates",
      subject: "BLOG: Sustainable Facade Glazing Progress at Port Blair Terminal",
      submission_reference: "dev-seed-003",
      approve: true,
      content: `High-performance insulated glazing panels engineered for coastal humidity and cyclonic wind loads are being installed across the shell-shaped terminal at Veer Savarkar International Airport.\n\nDaylight optimization studies ensured generous natural illumination inside passenger concourses while minimizing HVAC cooling demand.`,
      attachments: [imgAsBase64("Veer savarkar airport.jpg", "image/jpeg")]
    },
    {
      sender_email: "priya.nair@shapoorji.com",
      author_name: "Priya Nair",
      category: "Employee Stories",
      subject: "BLOG: Field Notes from Designing High-Altitude Airport Infrastructure in Leh",
      submission_reference: "dev-seed-004",
      approve: true,
      content: `Working on terminal infrastructure in Ladakh presents unique structural, thermal, and logistics considerations.\n\nIn this story, our engineering team reflects on material selection for extreme freeze-thaw cycles, solar passive heating strategies, and close coordination with local site crews.`,
      attachments: [imgAsBase64("leh airport.jpeg", "image/jpeg")]
    },
    {
      sender_email: "arjun.mehta@shapoorji.com",
      author_name: "Arjun Mehta",
      category: "Company News",
      subject: "BLOG: Abhilekh Repository Crosses Next Milestone in Knowledge Standardization",
      submission_reference: "dev-seed-005",
      approve: false, // Intentionally left PENDING_APPROVAL to verify public API hides it!
      content: `This sample article intentionally stays in PENDING_APPROVAL status for developer workflow testing and must never appear publicly.`,
      attachments: [imgAsBase64("Institutional.jpg", "image/jpeg")]
    }
  ];

  for (const s of samples) {
    const res = await fetch(`${base}/api/blogs/email-submit`, {
      method: "POST",
      headers,
      body: JSON.stringify(s)
    });
    const data = await res.json();
    console.log("Seed submit:", s.subject, "->", res.status, data.blog_id || data.error);
    if (res.status === 201 && s.approve) {
      const appRes = await fetch(`${base}/api/blogs/email-approve`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          blog_id: data.blog_id,
          admin_email: config.adminEmail,
          approval_reference: `dev-approve-${s.submission_reference}`
        })
      });
      const appData = await appRes.json();
      console.log("  Approved:", data.blog_id, "->", appRes.status, appData.status || appData.error);
    }
  }

  server.close();
  db.close();
  console.log("Dev seed complete (4 published, 1 pending approval).");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
