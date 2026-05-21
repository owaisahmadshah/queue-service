import { injectable } from "tsyringe"

import { pool } from "../db/pool.js"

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
    limit: number = 10,
    cursor: { attempted_at: string; id: string } | null
  ): Promise<DeliveryLogResponse[]> {
    let query = `
      SELECT id, job_id, attempt, status, error, duration_ms, attempted_at
      FROM delivery_logs
      WHERE job_id = $1
    `
    const values: any[] = [job_id]

    if (cursor) {
      query += ` AND (attempted_at < $2 OR (attempted_at = $2 AND id < $3)) `
      values.push(new Date(cursor.attempted_at), cursor.id)
    }

    query += `
      ORDER BY attempted_at DESC, id DESC
      LIMIT $${values.length + 1}
    `

    values.push(limit + 1)

    const result = await pool.query(query, values)

    return result.rows
  }

  async get_log_by_id(id: string): Promise<DeliveryLogResponse | null> {
    const query = `
      SELECT id, job_id, attempt, status, error, duration_ms, attempted_at
      FROM delivery_logs
      WHERE id = $1
    `
    const values = [id]

    const result = await pool.query(query, values)

    return result.rows[0] || null
  }
}
