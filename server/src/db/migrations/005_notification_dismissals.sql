CREATE TABLE IF NOT EXISTS notification_dismissals (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_key VARCHAR(150) NOT NULL,
  dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, notification_key)
);
