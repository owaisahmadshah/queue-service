import { injectable } from "tsyringe"
import type { PoolClient } from "pg"

import { pool } from "../db/pool.js"
import type { DeadLetterLogResponse } from "../types/dead-letter-logs-type.js"

import type {
  CreateDeliveryLog,
  DeliveryLogResponse,
} from "../types/delivery-logs-type.js"

@injectable()
export class DeliveryLogsRepository {
  async create(data: CreateDeliveryLog): Promise<DeliveryLogResponse> {
    const query = `
      INSERT INTO delivery_logs (job_id, attempt, status, error, duration_ms, attempted_at)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `
    const values = [
      data.job_id,
      data.attempt,
      data.status,
      data.error || null,
      data.duration_ms,
      data.attempted_at,
    ]

    const result = await pool.query(query, values)

    return result.rows[0]
  }

  async get_logs_by_job_id(
    job_id: string,
    user_id: string,
    limit: number = 10,
    cursor: { attempted_at: string; id: string } | null
  ): Promise<DeliveryLogResponse[]> {
    let query = `
      SELECT dl.id, dl.job_id, dl.attempt, dl.status, dl.error, dl.duration_ms, dl.attempted_at
      FROM delivery_logs dl
      JOIN notification_jobs nj ON dl.job_id = nj.id
      WHERE dl.job_id = $1 AND nj.user_id = $2
    `
    const values: any[] = [job_id, user_id]

    if (cursor) {
      query += ` AND (dl.attempted_at < $3 OR (dl.attempted_at = $3 AND dl.id < $4)) `
      values.push(new Date(cursor.attempted_at), cursor.id)
    }

    query += `
      ORDER BY dl.attempted_at DESC, dl.id DESC
      LIMIT $${values.length + 1}
    `

    values.push(limit + 1)

    const result = await pool.query(query, values)

    return result.rows
  }

  async get_log_by_id(
    id: string,
    user_id: string
  ): Promise<DeliveryLogResponse | null> {
    const query = `
      SELECT dl.id, dl.job_id, dl.attempt, dl.status, dl.error, dl.duration_ms, dl.attempted_at
      FROM delivery_logs dl
      JOIN notification_jobs nj ON dl.job_id = nj.id
      WHERE dl.id = $1 AND nj.user_id = $2
    `
    const result = await pool.query(query, [id, user_id])

    return result.rows[0] || null
  }

  async delete_logs_by_job_id(job_id: string, tx?: PoolClient): Promise<void> {
    const query = `
      DELETE FROM delivery_logs
      WHERE job_id = $1
    `

    const executor = tx || pool
    await executor.query(query, [job_id])
  }

  async delete_log_by_id(
    id: string,
    tx?: PoolClient
  ): Promise<DeadLetterLogResponse | null> {
    const query = `
      DELETE FROM dead_letter_logs
      WHERE id = $1
      RETURNING *
    `

    const executor = tx || pool
    const results = await executor.query(query, [id])

    return results.rows[0] || null
  }
}
