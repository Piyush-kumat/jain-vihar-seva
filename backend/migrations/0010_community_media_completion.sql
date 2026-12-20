-- Community avatars, saint photos, saint categories (sadhu/sadhvi),
-- and explicit admin Vihar completion metadata.

CREATE TABLE IF NOT EXISTS user_photos (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  uploaded_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_photos_meta
  ON user_photos (user_id, uploaded_at);

CREATE TRIGGER IF NOT EXISTS rev_user_photos_insert AFTER INSERT ON user_photos
BEGIN UPDATE app_revision SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER IF NOT EXISTS rev_user_photos_update AFTER UPDATE ON user_photos
BEGIN UPDATE app_revision SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER IF NOT EXISTS rev_user_photos_delete AFTER DELETE ON user_photos
BEGIN UPDATE app_revision SET version = version + 1 WHERE id = 1; END;

CREATE TABLE IF NOT EXISTS saint_photos (
  saint_id TEXT PRIMARY KEY REFERENCES saints(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  uploaded_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_saint_photos_meta
  ON saint_photos (saint_id, uploaded_at);

CREATE TRIGGER IF NOT EXISTS rev_saint_photos_insert AFTER INSERT ON saint_photos
BEGIN UPDATE app_revision SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER IF NOT EXISTS rev_saint_photos_update AFTER UPDATE ON saint_photos
BEGIN UPDATE app_revision SET version = version + 1 WHERE id = 1; END;

CREATE TRIGGER IF NOT EXISTS rev_saint_photos_delete AFTER DELETE ON saint_photos
BEGIN UPDATE app_revision SET version = version + 1 WHERE id = 1; END;

ALTER TABLE saints ADD COLUMN category TEXT NOT NULL DEFAULT 'sadhu' CHECK (category IN ('sadhu', 'sadhvi'));

ALTER TABLE vihars ADD COLUMN completed_at TEXT;
ALTER TABLE vihars ADD COLUMN completed_by TEXT REFERENCES users(id) ON DELETE SET NULL;

UPDATE app_revision SET version = version + 1 WHERE id = 1;
