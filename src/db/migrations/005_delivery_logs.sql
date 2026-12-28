CREATE TABLE IF NOT EXISTS delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES notification_jobs(id),
  attempt INTEGER DEFAULT 0,
  status TEXT NOT NULL,
  error TEXT,
  duration_ms INTEGER,
  attempted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_delivery_logs_stable_pagination ON delivery_logs (job_id, attempt DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_logs_attempted_at
  ON delivery_logs (attempted_at);
