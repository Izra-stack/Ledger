ALTER TABLE users
  ADD COLUMN IF NOT EXISTS firebase_uid TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid
  ON users (firebase_uid)
  WHERE firebase_uid IS NOT NULL;

ALTER TABLE users DROP COLUMN IF EXISTS password_hash;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS staff_invites;
