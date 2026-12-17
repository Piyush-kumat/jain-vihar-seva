-- Read-only identity projections. The internal email alias never receives mail.
CREATE VIEW ba_user AS SELECT id,name,mobile || '@mobile.invalid' AS email,
  0 AS emailVerified,NULL AS image,created_at AS createdAt,created_at AS updatedAt
  FROM users WHERE status='approved';
CREATE VIEW ba_account AS SELECT user_id AS id,user_id AS userId,user_id AS accountId,
  'credential' AS providerId, NULL AS accessToken,NULL AS refreshToken,NULL AS idToken,
  NULL AS accessTokenExpiresAt,NULL AS refreshTokenExpiresAt,NULL AS scope,
  CASE WHEN iterations=0 THEN verifier ELSE 'legacy:' || iterations || ':' || salt || ':' || verifier END AS password,
  last_sign_in AS createdAt,last_sign_in AS updatedAt FROM account_passwords;
CREATE TABLE ba_session (
  id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expiresAt TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, ipAddress TEXT, userAgent TEXT
);
CREATE INDEX ba_session_user ON ba_session(userId);
CREATE INDEX ba_session_expiry ON ba_session(expiresAt);
CREATE TABLE verification (
  id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL,
  expiresAt TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
);
CREATE INDEX verification_identifier ON verification(identifier);
