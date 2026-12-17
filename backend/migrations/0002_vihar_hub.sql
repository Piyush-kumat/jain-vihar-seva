CREATE TABLE account_passwords (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  salt TEXT NOT NULL, verifier TEXT NOT NULL, iterations INTEGER NOT NULL,
  last_sign_in TEXT NOT NULL
);
CREATE TABLE app_sessions (
  digest TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON app_sessions(user_id);
CREATE INDEX sessions_expiry ON app_sessions(expires);
CREATE TABLE request_limits (
  bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX limits_expiry ON request_limits(expires);
ALTER TABLE routes ADD COLUMN pins TEXT CHECK(pins IS NULL OR json_valid(pins));
CREATE UNIQUE INDEX active_trip_name ON vihars(sangh_id,start_date,lower(trim(title))) WHERE approval_status='approved';
INSERT INTO sanghs (id,name,city,state,status)
VALUES ('SANGH001','Shrirampur Jain Sangh','Shrirampur','Maharashtra','approved')
ON CONFLICT(name,city) DO NOTHING;
CREATE TABLE app_revision (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL);
INSERT INTO app_revision VALUES(1,1);
CREATE TRIGGER rev_users_insert AFTER insert ON users BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_users_update AFTER update ON users BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_users_delete AFTER delete ON users BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_vihars_insert AFTER insert ON vihars BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_vihars_update AFTER update ON vihars BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_vihars_delete AFTER delete ON vihars BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_routes_insert AFTER insert ON routes BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_routes_update AFTER update ON routes BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_routes_delete AFTER delete ON routes BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_sanghs_insert AFTER insert ON sanghs BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_sanghs_update AFTER update ON sanghs BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_sanghs_delete AFTER delete ON sanghs BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_registrations_insert AFTER insert ON registrations BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_registrations_update AFTER update ON registrations BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_registrations_delete AFTER delete ON registrations BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_attendance_insert AFTER insert ON attendance BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_attendance_update AFTER update ON attendance BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_attendance_delete AFTER delete ON attendance BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_saints_insert AFTER insert ON saints BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_saints_update AFTER update ON saints BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_saints_delete AFTER delete ON saints BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_notifications_insert AFTER insert ON notifications BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_notifications_update AFTER update ON notifications BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
CREATE TRIGGER rev_notifications_delete AFTER delete ON notifications BEGIN UPDATE app_revision SET version=version+1 WHERE id=1; END;
