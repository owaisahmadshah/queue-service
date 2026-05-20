import { injectable } from "tsyringe"

import { pool } from "../db/pool.js"

import type {
  TCreateDeliveryLog,
  TDeliveryLogResponse,
} from "../types/delivery-logs-type.js"

@injectable()
export class DeliveryLogsRepository {
  async create(data: TCreateDeliveryLog): Promise<TDeliveryLogResponse> {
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

  async get_logs_by_job_id(job_id: string): Promise<TDeliveryLogResponse[]> {
    const query = `
      SELECT *
      FROM delivery_logs
      WHERE job_id = $1
      ORDER BY attempted_at DESC
    `
    const values = [job_id]

    const result = await pool.query(query, values)

    return result.rows
  }
}
