-- ============================================================================
-- AFAF EL ASLI — SQLite 3.40 Mirror for Migration 0006 (Phase 7)
-- ============================================================================
PRAGMA foreign_keys = ON;

ALTER TABLE reviews ADD COLUMN moderated_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL;
ALTER TABLE reviews ADD COLUMN moderated_at TEXT;
ALTER TABLE reviews ADD COLUMN moderation_reason TEXT;

CREATE TABLE review_moderation_history (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  moderator_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_review_mod_hist_review ON review_moderation_history(review_id, created_at ASC);

ALTER TABLE content_pages ADD COLUMN seo_title TEXT;
ALTER TABLE content_pages ADD COLUMN seo_description TEXT;
ALTER TABLE content_pages ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE content_pages ADD COLUMN published_at TEXT;
ALTER TABLE content_pages ADD COLUMN published_by_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL;
ALTER TABLE content_pages ADD COLUMN requires_legal_approval INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_pages ADD COLUMN legal_approved_at TEXT;

CREATE TABLE content_page_revisions (
  id TEXT PRIMARY KEY,
  content_page_id TEXT NOT NULL REFERENCES content_pages(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  seo_title TEXT,
  seo_description TEXT,
  status TEXT NOT NULL,
  editor_staff_id TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (content_page_id, version)
);
CREATE INDEX idx_cms_revisions_page ON content_page_revisions(content_page_id, version DESC);

ALTER TABLE audit_logs ADD COLUMN actor_type TEXT NOT NULL DEFAULT 'STAFF';
ALTER TABLE audit_logs ADD COLUMN outcome TEXT NOT NULL DEFAULT 'SUCCESS';
ALTER TABLE audit_logs ADD COLUMN correlation_id TEXT;
CREATE INDEX idx_audit_logs_action ON audit_logs(action, created_at DESC);
