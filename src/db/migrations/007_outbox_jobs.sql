CREATE TABLE IF NOT EXISTS outbox_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES notification_jobs(id) ON DELETE CASCADE,
  status outbox_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_outbox_jobs_pending 
ON outbox_jobs (created_at ASC) 
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_outbox_jobs_published_created_at
  ON outbox_jobs (created_at)
  WHERE status = 'processed';
