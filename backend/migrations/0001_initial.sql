-- Jain Vihar Seva — initial Cloudflare D1 schema
-- Migration: 0001_initial
--
-- Mirrors the Expo demo entities in src/data/seed.js and the collection list
-- in README.md. IDs are TEXT so the app's existing USER001 / VIHAR001 style
-- identifiers and UUIDs both work. No demo rows are inserted by this migration.
--
-- D1 enforces foreign keys by default (equivalent to PRAGMA foreign_keys = ON),
-- so no PRAGMA statement is required or included.
--
-- Seed coverage:
--   SEED_USERS         -> users
--   SANGHS             -> sanghs
--   SAINTS             -> saints
--   SEED_VIHARS        -> vihars (+ embedded routeSegments -> routes)
--   SEED_REGISTRATIONS -> registrations
--   SEED_ATTENDANCE    -> attendance
--   SEED_ANNOUNCEMENTS -> notifications (announcements are the in-app feed)
--   SEED_GALLERY       -> gallery
--   auditLog           -> audit_logs
--   counters           -> not persisted (client-side demo ID counter only)
--
-- App roles (src/theme.js ROLES) map to the snake_case values below:
--   Super Admin       -> super_admin
--   State Admin       -> state_admin
--   City Coordinator  -> city_coordinator
--   Sangh Coordinator -> sangh_coordinator
--   Vihar Sevak       -> vihar_sevak
--   General User      -> general_user

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  mobile      TEXT NOT NULL UNIQUE
              CHECK (mobile GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  city        TEXT NOT NULL CHECK (length(trim(city)) > 0),
  state       TEXT NOT NULL DEFAULT 'Maharashtra' CHECK (length(trim(state)) > 0),
  role        TEXT NOT NULL DEFAULT 'vihar_sevak'
              CHECK (role IN (
                'super_admin',
                'state_admin',
                'city_coordinator',
                'sangh_coordinator',
                'vihar_sevak',
                'general_user'
              )),
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
  sevak_id    TEXT UNIQUE
              CHECK (
                sevak_id IS NULL OR (
                  sevak_id GLOB 'JVS-[A-Z][A-Z]-[0-9]*'
                  AND length(sevak_id) >= 11
                  AND substr(sevak_id, 8) NOT GLOB '*[^0-9]*'
                )
              ),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_users_role ON users (role);
CREATE INDEX idx_users_status ON users (status);

-- ---------------------------------------------------------------------------
-- sanghs
-- ---------------------------------------------------------------------------
CREATE TABLE sanghs (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  city        TEXT NOT NULL CHECK (length(trim(city)) > 0),
  state       TEXT NOT NULL DEFAULT 'Maharashtra' CHECK (length(trim(state)) > 0),
  coordinator TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (name, city)
);

CREATE INDEX idx_sanghs_status ON sanghs (status);

-- ---------------------------------------------------------------------------
-- saints (approved Sadhu-Sadhviji profiles)
-- order_name holds the seed "order" field; ORDER is avoided as a column name.
-- ---------------------------------------------------------------------------
CREATE TABLE saints (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  order_name  TEXT,
  city        TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected')),
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_saints_status ON saints (status);

-- ---------------------------------------------------------------------------
-- vihars
-- A Vihar may only be active/completed once approved; pending and rejected
-- records stay planned or cancelled.
-- ---------------------------------------------------------------------------
CREATE TABLE vihars (
  id              TEXT PRIMARY KEY NOT NULL,
  sangh_id        TEXT NOT NULL REFERENCES sanghs (id) ON DELETE RESTRICT,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  start_city      TEXT NOT NULL CHECK (length(trim(start_city)) > 0),
  destination     TEXT NOT NULL CHECK (length(trim(destination)) > 0),
  start_date      TEXT NOT NULL
                  CHECK (
                    start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
                    AND date(start_date) IS NOT NULL
                    AND date(start_date) = start_date
                  ),
  end_date        TEXT NOT NULL
                  CHECK (
                    end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
                    AND date(end_date) IS NOT NULL
                    AND date(end_date) = end_date
                  ),
  status          TEXT NOT NULL DEFAULT 'planned'
                  CHECK (status IN ('planned', 'active', 'completed', 'cancelled')),
  approval_status TEXT NOT NULL DEFAULT 'pending'
                  CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  distance_km     REAL NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  schedule        TEXT NOT NULL DEFAULT '',
  route_note      TEXT NOT NULL DEFAULT '',
  created_by      TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (end_date >= start_date),
  CHECK (approval_status = 'approved' OR status IN ('planned', 'cancelled'))
);

CREATE INDEX idx_vihars_sangh ON vihars (sangh_id);
CREATE INDEX idx_vihars_status ON vihars (status);
CREATE INDEX idx_vihars_approval ON vihars (approval_status);
CREATE INDEX idx_vihars_dates ON vihars (start_date, end_date);

-- ---------------------------------------------------------------------------
-- routes (day-wise route segments, from vihar.routeSegments)
-- ---------------------------------------------------------------------------
CREATE TABLE routes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  vihar_id    TEXT NOT NULL REFERENCES vihars (id) ON DELETE CASCADE,
  day_number  INTEGER NOT NULL CHECK (day_number > 0),
  from_city   TEXT NOT NULL CHECK (length(trim(from_city)) > 0),
  to_city     TEXT NOT NULL CHECK (length(trim(to_city)) > 0),
  distance_km REAL NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (vihar_id, day_number)
);

-- ---------------------------------------------------------------------------
-- registrations
-- One registration per Sevak per Vihar (the UNIQUE pair is also the parent
-- key used by attendance below).
-- ---------------------------------------------------------------------------
CREATE TABLE registrations (
  id          TEXT PRIMARY KEY NOT NULL,
  vihar_id    TEXT NOT NULL REFERENCES vihars (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (vihar_id, user_id)
);

CREATE INDEX idx_registrations_user ON registrations (user_id);

-- ---------------------------------------------------------------------------
-- attendance
-- One check-in per Sevak per Vihar per day. The composite foreign key makes
-- "only registered Sevaks can check in" a database rule, not just app logic.
-- verified/punctual are SQLite booleans (0 or 1).
-- ---------------------------------------------------------------------------
CREATE TABLE attendance (
  id          TEXT PRIMARY KEY NOT NULL,
  vihar_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  date        TEXT NOT NULL
              CHECK (
                date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
                AND date(date) IS NOT NULL
                AND date(date) = date
              ),
  verified    INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  punctual    INTEGER NOT NULL DEFAULT 0 CHECK (punctual IN (0, 1)),
  verified_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  verified_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (vihar_id, user_id, date),
  FOREIGN KEY (vihar_id, user_id)
    REFERENCES registrations (vihar_id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_attendance_vihar_date ON attendance (vihar_id, date);
CREATE INDEX idx_attendance_user_date ON attendance (user_id, date);

-- ---------------------------------------------------------------------------
-- notifications (in-app announcements / notification feed)
-- is_public = 0 until an admin publishes the item; the public feed filters on
-- is_public = 1.
-- ---------------------------------------------------------------------------
CREATE TABLE notifications (
  id          TEXT PRIMARY KEY NOT NULL,
  title       TEXT NOT NULL CHECK (length(trim(title)) > 0),
  body        TEXT NOT NULL CHECK (length(trim(body)) > 0),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  is_public   INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
  created_by  TEXT REFERENCES users (id) ON DELETE SET NULL,
  audience    TEXT NOT NULL DEFAULT 'All Users',
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_notifications_feed ON notifications (is_public, created_at DESC);

-- ---------------------------------------------------------------------------
-- gallery (approved Vihar photographs; emoji/color are pilot placeholders)
-- ---------------------------------------------------------------------------
CREATE TABLE gallery (
  id          TEXT PRIMARY KEY NOT NULL,
  title       TEXT NOT NULL CHECK (length(trim(title)) > 0),
  city        TEXT NOT NULL CHECK (length(trim(city)) > 0),
  date        TEXT NOT NULL
              CHECK (
                date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
                AND date(date) IS NOT NULL
                AND date(date) = date
              ),
  emoji       TEXT,
  color       TEXT
              CHECK (color IS NULL OR color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'),
  image_url   TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected')),
  uploaded_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_gallery_status_date ON gallery (status, date DESC);

-- ---------------------------------------------------------------------------
-- audit_logs (admin/coordinator action trail)
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    TEXT REFERENCES users (id) ON DELETE SET NULL,
  action      TEXT NOT NULL CHECK (length(trim(action)) > 0),
  entity_type TEXT,
  entity_id   TEXT,
  details     TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_audit_logs_created ON audit_logs (created_at DESC);
