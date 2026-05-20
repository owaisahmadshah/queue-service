import { injectable } from "tsyringe"

import { pool } from "../db/pool.js"

import type {
  TCreateDeadLetterLog,
  TDeadLetterLogResponse,
} from "../types/dead-letter-logs-types.js"

@injectable()
export class DeadLetterLogsRepository {
  async create(data: TCreateDeadLetterLog): Promise<TDeadLetterLogResponse> {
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
  ): Promise<TDeadLetterLogResponse[]> {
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
}
