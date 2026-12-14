-- ============================================================================
-- AFAF EL ASLI — Rollback for Migration 0006 (Phase 7)
-- ============================================================================

BEGIN;

DROP INDEX IF EXISTS idx_audit_logs_action;
ALTER TABLE audit_logs
  DROP COLUMN IF EXISTS correlation_id,
  DROP COLUMN IF EXISTS outcome,
  DROP COLUMN IF EXISTS actor_type;

DROP TABLE IF EXISTS content_page_revisions CASCADE;

ALTER TABLE content_pages
  DROP COLUMN IF EXISTS legal_approved_at,
  DROP COLUMN IF EXISTS requires_legal_approval,
  DROP COLUMN IF EXISTS published_by_staff_id,
  DROP COLUMN IF EXISTS published_at,
  DROP COLUMN IF EXISTS version,
  DROP COLUMN IF EXISTS seo_description,
  DROP COLUMN IF EXISTS seo_title,
  DROP CONSTRAINT IF EXISTS content_pages_status_check,
  ADD CONSTRAINT content_pages_status_check CHECK (status IN ('DRAFT', 'PENDING_LEGAL_REVIEW', 'PUBLISHED'));

DROP TABLE IF EXISTS review_moderation_history CASCADE;

ALTER TABLE reviews
  DROP COLUMN IF EXISTS moderation_reason,
  DROP COLUMN IF EXISTS moderated_at,
  DROP COLUMN IF EXISTS moderated_by_staff_id,
  DROP CONSTRAINT IF EXISTS reviews_moderation_status_check,
  ADD CONSTRAINT reviews_moderation_status_check CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED'));

COMMIT;
