-- ============================================================================
-- AFAF EL ASLI — Migration 0006: Phase 7 Admin Back-Office, Review Moderation,
-- Bilingual CMS Revisions & Enhanced Append-Only Audit Log
-- ============================================================================

BEGIN;

-- 1. Extend reviews with full moderation statuses & moderator audit columns
ALTER TABLE reviews
  DROP CONSTRAINT IF EXISTS reviews_moderation_status_check,
  ADD CONSTRAINT reviews_moderation_status_check CHECK (
    moderation_status IN ('PENDING', 'APPROVED', 'REJECTED', 'HIDDEN', 'FLAGGED')
  ),
  ADD COLUMN moderated_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  ADD COLUMN moderated_at TIMESTAMPTZ,
  ADD COLUMN moderation_reason TEXT;

-- 2. Immutable review moderation history
CREATE TABLE review_moderation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  from_status VARCHAR(20),
  to_status VARCHAR(20) NOT NULL,
  moderator_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_review_mod_hist_review ON review_moderation_history(review_id, created_at ASC);

-- 3. Extend content_pages with SEO, versioning, controlled publishing & legal approval gate
ALTER TABLE content_pages
  DROP CONSTRAINT IF EXISTS content_pages_status_check,
  ADD CONSTRAINT content_pages_status_check CHECK (
    status IN ('DRAFT', 'IN_REVIEW', 'PENDING_LEGAL_REVIEW', 'PUBLISHED', 'ARCHIVED')
  ),
  ADD COLUMN seo_title VARCHAR(200),
  ADD COLUMN seo_description TEXT,
  ADD COLUMN version INT NOT NULL DEFAULT 1 CHECK (version > 0),
  ADD COLUMN published_at TIMESTAMPTZ,
  ADD COLUMN published_by_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  ADD COLUMN requires_legal_approval BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN legal_approved_at TIMESTAMPTZ;

-- 4. Immutable CMS revision history
CREATE TABLE content_page_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_page_id UUID NOT NULL REFERENCES content_pages(id) ON DELETE CASCADE,
  version INT NOT NULL CHECK (version > 0),
  title VARCHAR(200) NOT NULL,
  body_markdown TEXT NOT NULL,
  seo_title VARCHAR(200),
  seo_description TEXT,
  status VARCHAR(24) NOT NULL,
  editor_staff_id UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (content_page_id, version)
);
CREATE INDEX idx_cms_revisions_page ON content_page_revisions(content_page_id, version DESC);

-- 5. Extend audit_logs with actor_type, outcome & correlation_id (append-only)
ALTER TABLE audit_logs
  ADD COLUMN actor_type VARCHAR(16) NOT NULL DEFAULT 'STAFF',
  ADD COLUMN outcome VARCHAR(16) NOT NULL DEFAULT 'SUCCESS' CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILED')),
  ADD COLUMN correlation_id VARCHAR(64);
CREATE INDEX idx_audit_logs_action ON audit_logs(action, created_at DESC);

COMMIT;
