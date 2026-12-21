"use strict";

/**
 * Administrator CLI to manage authorised_blog_senders safely (no public web route).
 * Usage:
 *   node server/scripts/manage-sender.js list
 *   node server/scripts/manage-sender.js add user@shapoorji.com "Full Name"
 *   node server/scripts/manage-sender.js deactivate user@shapoorji.com
 */
const { getConfig } = require("../lib/config");
const { openDatabase } = require("../lib/db");
const { normalizeEmail, isAllowedDomain } = require("../lib/security");

const config = getConfig();
const db = openDatabase(config.databasePath);
const [action, rawEmail, ...nameParts] = process.argv.slice(2);

if (!action || action === "list") {
  const rows = db.prepare("SELECT email, employee_name, is_active, created_at FROM authorised_blog_senders ORDER BY email").all();
  console.table(rows);
} else if (action === "add") {
  const email = normalizeEmail(rawEmail);
  if (!email) {
    console.error("Error: Valid email required.");
    process.exit(1);
  }
  if (!isAllowedDomain(email, config.allowedEmailDomain)) {
    console.error(`Error: Email must end with @${config.allowedEmailDomain}`);
    process.exit(1);
  }
  const name = nameParts.join(" ").trim();
  db.prepare(
    `INSERT INTO authorised_blog_senders (email, employee_name, is_active)
     VALUES (?, ?, 1)
     ON CONFLICT(email) DO UPDATE SET employee_name = excluded.employee_name, is_active = 1`
  ).run(email, name);
  console.log(`Authorized sender added/activated: ${email} (${name || "no display name"})`);
} else if (action === "deactivate") {
  const email = normalizeEmail(rawEmail);
  if (!email) {
    console.error("Error: Valid email required.");
    process.exit(1);
  }
  const res = db.prepare("UPDATE authorised_blog_senders SET is_active = 0 WHERE email = ?").run(email);
  console.log(res.changes ? `Deactivated: ${email}` : `Sender not found: ${email}`);
} else {
  console.error("Usage: list | add <email> [name] | deactivate <email>");
  process.exit(1);
}

db.close();
