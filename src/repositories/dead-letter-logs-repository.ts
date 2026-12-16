import { injectable } from "tsyringe"

import { pool } from "../db/pool.js"

import type {
  CreateDeadLetterLog,
  DeadLetterLogResponse,
} from "../types/dead-letter-logs-type.js"
import type { PoolClient } from "pg"

@injectable()
export class DeadLetterLogsRepository {
  async create(data: CreateDeadLetterLog): Promise<DeadLetterLogResponse> {
    const query = `
      INSERT INTO dead_letter_logs (original_job_id, channel, payload, failure_reason, final_error)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `
    const values = [
      data.original_job_id,
      data.channel,
      data.payload,
      data.failure_reason,
      data.final_error,
    ]

    const result = await pool.query(query, values)

    return result.rows[0]
  }

  async get_logs_by_original_job_id(
    original_job_id: string
  ): Promise<DeadLetterLogResponse[]> {
    const query = `
      SELECT *
      FROM dead_letter_logs
      WHERE original_job_id = $1
      ORDER BY died_at DESC
    `
    const values = [original_job_id]

    const result = await pool.query(query, values)

    return result.rows
  }

  async get_all_logs(
    user_id: string,
    limit: number,
    cursor: { died_at: string; id: string } | null
  ): Promise<DeadLetterLogResponse[]> {
    const values: any[] = [user_id]
    let query = `
      SELECT dl.*
      FROM dead_letter_logs dl
      JOIN notification_jobs nj ON dl.original_job_id = nj.id
      WHERE nj.user_id = $1 
    `

    if (cursor) {
      values.push(new Date(cursor.died_at), cursor.id)
      query += ` AND (dl.died_at < $2 OR (dl.died_at = $2 AND dl.id < $3))`
    }

    values.push(limit + 1)
    query += ` ORDER BY dl.died_at DESC LIMIT $${values.length}`

    const result = await pool.query(query, values)

    return result.rows
  }

  async get_log_by_id(
    id: string,
    user_id: string
  ): Promise<DeadLetterLogResponse | null> {
    const query = `
      SELECT dl.*
      FROM dead_letter_logs dl
      JOIN notification_jobs nj ON dl.original_job_id = nj.id
      WHERE dl.id = $1 AND nj.user_id = $2
    `

    const results = await pool.query(query, [id, user_id])

    return results.rows[0] || null
  }

  async delete_log_by_id(
    id: string,
    user_id: string
  ): Promise<DeadLetterLogResponse | null> {
    const query = `
      DELETE FROM dead_letter_logs dl
      USING notification_jobs nj
      WHERE dl.original_job_id = nj.id
        AND dl.id = $1
        AND nj.user_id = $2
      RETURNING dl.*
    `
    const results = await pool.query(query, [id, user_id])

    return results.rows[0] || null
  }

  async delete_logs_by_id(
    original_job_id: string,
    tx?: PoolClient
  ): Promise<DeadLetterLogResponse | null> {
    const query = `
    DELETE
    FROM dead_letter_logs
    WHERE original_job_id = $1
    RETURNING *
  `

    const executer = tx || pool

    const results = await executer.query(query, [original_job_id])

    return results.rows[0] || null
  }
}
