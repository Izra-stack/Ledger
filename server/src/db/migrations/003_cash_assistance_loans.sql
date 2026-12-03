ALTER TABLE cash_assistance
  ADD COLUMN IF NOT EXISTS principal_outstanding_cents BIGINT NOT NULL DEFAULT 0 CHECK (principal_outstanding_cents >= 0),
  ADD COLUMN IF NOT EXISTS interest_due_cents BIGINT NOT NULL DEFAULT 0 CHECK (interest_due_cents >= 0),
  ADD COLUMN IF NOT EXISTS harvest_cycles INTEGER NOT NULL DEFAULT 0 CHECK (harvest_cycles >= 0);

UPDATE cash_assistance
SET principal_outstanding_cents = amount_cents
WHERE principal_outstanding_cents = 0 AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS cash_assistance_harvests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_assistance_id UUID NOT NULL REFERENCES cash_assistance(id) ON DELETE RESTRICT,
  cycle_no INTEGER NOT NULL CHECK (cycle_no > 0),
  principal_cents BIGINT NOT NULL CHECK (principal_cents > 0),
  interest_cents BIGINT NOT NULL CHECK (interest_cents >= 0),
  rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (rate_bps = 500),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cash_assistance_id, cycle_no)
);

CREATE TABLE IF NOT EXISTS cash_assistance_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_assistance_id UUID NOT NULL REFERENCES cash_assistance(id) ON DELETE RESTRICT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  interest_paid_cents BIGINT NOT NULL CHECK (interest_paid_cents >= 0),
  principal_paid_cents BIGINT NOT NULL CHECK (principal_paid_cents >= 0),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (amount_cents = interest_paid_cents + principal_paid_cents)
);

CREATE INDEX IF NOT EXISTS idx_cash_assistance_harvests_loan
  ON cash_assistance_harvests (cash_assistance_id, cycle_no DESC);
CREATE INDEX IF NOT EXISTS idx_cash_assistance_payments_loan
  ON cash_assistance_payments (cash_assistance_id, payment_date DESC, created_at DESC);
