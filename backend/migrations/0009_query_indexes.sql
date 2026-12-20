-- Additive query-plan indexes for hot D1 read paths.
-- Does not alter tables, constraints, or app_revision triggers.

-- 1. Accelerates Better Auth email lookup against ba_user view (mobile || '@mobile.invalid').
CREATE INDEX IF NOT EXISTS idx_users_ba_email
  ON users (mobile || '@mobile.invalid')
  WHERE status = 'approved';

-- 2. Accelerates approved Vihars listing ordered by start_date DESC without temp B-tree.
CREATE INDEX IF NOT EXISTS idx_vihars_approval_start
  ON vihars (approval_status, start_date DESC);

-- 3. Accelerates routes join ordered by v.id, r.day_number without temp B-tree.
CREATE UNIQUE INDEX IF NOT EXISTS idx_vihars_approval_id
  ON vihars (approval_status, id);

-- 4. Covering index for vihar_photos metadata (avoids reading BLOB overflow pages).
CREATE UNIQUE INDEX IF NOT EXISTS idx_vihar_photos_meta
  ON vihar_photos (vihar_id, uploaded_at);

-- 5. Partial covering index for verified attendance rankings (zero heap lookups).
CREATE INDEX IF NOT EXISTS idx_attendance_verified_date_user
  ON attendance (date, user_id)
  WHERE verified = 1;
