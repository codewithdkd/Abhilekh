-- ============================================================================
-- Migration 001: Abhilekh Blogs & Updates Module
-- Tables: blog_categories, authorised_blog_senders, blog_id_sequence,
--         blogs, blog_images, blog_approval_logs, email_notification_logs
-- ============================================================================

CREATE TABLE IF NOT EXISTS blog_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS authorised_blog_senders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  employee_name TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS blog_id_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_value INTEGER NOT NULL DEFAULT 1001
);

INSERT OR IGNORE INTO blog_id_sequence (id, next_value) VALUES (1, 1001);

CREATE TABLE IF NOT EXISTS blogs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blog_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  content TEXT NOT NULL,
  content_html TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL COLLATE NOCASE,
  category TEXT NOT NULL DEFAULT 'Announcements',
  cover_image_url TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'PUBLISHED', 'REJECTED')),
  submission_reference TEXT UNIQUE,
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS blog_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blog_id TEXT NOT NULL,
  image_url TEXT NOT NULL,
  thumbnail_url TEXT,
  storage_key TEXT NOT NULL,
  image_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size >= 0),
  image_caption TEXT NOT NULL DEFAULT '',
  alt_text TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (blog_id) REFERENCES blogs(blog_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS blog_approval_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blog_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('APPROVED', 'REJECTED')),
  admin_email TEXT NOT NULL COLLATE NOCASE,
  remarks TEXT NOT NULL DEFAULT '',
  approval_reference TEXT UNIQUE,
  action_timestamp TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (blog_id) REFERENCES blogs(blog_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS email_notification_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blog_id TEXT,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN ('SUBMISSION_ACK', 'ADMIN_APPROVAL_REQUEST', 'APPROVAL_ACK', 'REJECTION_ACK', 'ERROR_ACK')),
  recipient_email TEXT NOT NULL COLLATE NOCASE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'LOGGED'
    CHECK (delivery_status IN ('LOGGED', 'SENT', 'FAILED')),
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Indexes for fast public queries & moderation audits
CREATE INDEX IF NOT EXISTS idx_blogs_status_published_at ON blogs(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_blogs_category_status ON blogs(category, status);
CREATE INDEX IF NOT EXISTS idx_blogs_author_email ON blogs(author_email);
CREATE INDEX IF NOT EXISTS idx_blog_images_blog_order ON blog_images(blog_id, display_order);
CREATE INDEX IF NOT EXISTS idx_blog_approval_logs_blog_id ON blog_approval_logs(blog_id);
CREATE INDEX IF NOT EXISTS idx_senders_active_email ON authorised_blog_senders(is_active, email);

-- Seed initial 8 manageable corporate blog categories
INSERT OR IGNORE INTO blog_categories (name, slug, description, display_order) VALUES
  ('Company News', 'company-news', 'Official Shapoorji Pallonji updates, milestones, and organizational news.', 1),
  ('Project Updates', 'project-updates', 'Construction progress, execution highlights, and site milestones.', 2),
  ('Project Achievements', 'project-achievements', 'Awards, completions, records, and notable project successes.', 3),
  ('Employee Stories', 'employee-stories', 'Spotlights, journeys, and perspectives from our engineering teams.', 4),
  ('Events & Celebrations', 'events-celebrations', 'Team events, safety days, inaugurations, and celebrations.', 5),
  ('Technology & Innovation', 'technology-innovation', 'BIM, digital engineering, automation, and sustainable practices.', 6),
  ('Industry Insights', 'industry-insights', 'Trends, codes, standards, and Design & Build viewpoints.', 7),
  ('Announcements', 'announcements', 'General notices, policy updates, and portal announcements.', 8);
