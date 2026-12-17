CREATE TABLE account_refs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reference TEXT NOT NULL UNIQUE DEFAULT (upper(hex(randomblob(6))))
);
INSERT INTO account_refs(user_id) SELECT id FROM users;
CREATE TRIGGER account_ref_create AFTER INSERT ON users BEGIN
  INSERT INTO account_refs(user_id) VALUES(new.id);
END;
CREATE INDEX attendance_by_day_user ON attendance(date,user_id);
UPDATE app_revision SET version=version+1 WHERE id=1;
