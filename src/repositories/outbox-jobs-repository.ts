import { injectable } from "tsyringe"
import type { PoolClient } from "pg"

import { pool } from "../db/pool.js"
import type { NotificationJobResponse } from "../types/notification-job-type.js"

export interface ClaimedOutboxJob extends Pick<
  NotificationJobResponse,
  "id" | "channel" | "payload" | "priority" | "max_attempts" | "scheduled_at"
> {
  outbox_id: string
}

@injectable()
export class OutboxRepository {
  async create(job_id: string, tx?: PoolClient): Promise<void> {
    const query = `
      INSERT INTO outbox_jobs (job_id)
      VALUES ($1)
    `
    const executor = tx || pool
    await executor.query(query, [job_id])
  }

  async claim_pending(
    limit: number,
    tx: PoolClient
  ): Promise<ClaimedOutboxJob[]> {
    const query = `
      WITH claimed AS (
        SELECT id, job_id
        FROM outbox_jobs
        WHERE status = 'pending'
        ORDER BY created_at ASC
        LIMIT $1
        FOR UPDATE SKIP LOCKED
      )
      SELECT
        c.id AS outbox_id,
        j.id,
        j.channel,
        j.payload,
        j.priority,
        j.max_attempts,
        j.scheduled_at
      FROM claimed c
      JOIN notification_jobs j ON j.id = c.job_id
    `
    const { rows } = await tx.query(query, [limit])
    return rows
  }

  async mark_processed(outbox_ids: string[], tx: PoolClient): Promise<void> {
    const query = `
      UPDATE outbox_jobs
      SET status = 'processed'
      WHERE id = ANY($1::uuid[])
    `
    await tx.query(query, [outbox_ids])
  }

  async delete_processed_older_than(hours: number): Promise<number> {
    const query = `
      DELETE FROM outbox_jobs
      WHERE status = 'processed'
        AND created_at < NOW() - ($1 * INTERVAL '1 hour')
    `
    const result = await pool.query(query, [hours])
    return result.rowCount ?? 0
  }
}
