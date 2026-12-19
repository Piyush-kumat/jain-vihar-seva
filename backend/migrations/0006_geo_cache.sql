-- Server-side geocode and route cache for /maps/* Worker proxy endpoints.
-- Additive migration: does not touch existing tables or app_revision triggers.
CREATE TABLE IF NOT EXISTS geo_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_geo_cache_expires ON geo_cache(expires_at);
