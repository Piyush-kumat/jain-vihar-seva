-- Group photo for a Vihar, added by an admin after (or during) the event.
-- Bytes live in D1 because R2 is not enabled on this account yet; the column
-- set keeps the same shape a bucket key would use.
CREATE TABLE IF NOT EXISTS vihar_photos (
  vihar_id TEXT PRIMARY KEY REFERENCES vihars(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  uploaded_at TEXT NOT NULL
);
UPDATE app_revision SET version=version+1 WHERE id=1;
CREATE TRIGGER rev_vihar_photos_insert AFTER insert ON vihar_photos BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_vihar_photos_update AFTER update ON vihar_photos BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_vihar_photos_delete AFTER delete ON vihar_photos BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;