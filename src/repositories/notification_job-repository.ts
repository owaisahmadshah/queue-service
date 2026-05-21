import { injectable } from "tsyringe"

import type {
  DBNotificationJob,
  NotificationJobResponse,
  NotificationJobStatus,
} from "../types/notification_job-type.js"

import { pool } from "../db/pool.js"
import { DEF_MAX_ATTEMPTS } from "../config/constants.js"

@injectable()
export class NotificationJobRepository {
  async create(data: DBNotificationJob): Promise<NotificationJobResponse> {
    const query = `
      INSERT INTO notification_jobs (
        channel, user_id, payload, priority, status, 
        idempotency_key, request_hash, scheduled_at, max_attempts
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `
    const values = [
      data.channel,
      data.user_id,
      data.payload,
      data.priority,
      data.status,
      data.idempotency_key,
      data.request_hash,
      data.scheduled_at,
      data.max_attempts ?? DEF_MAX_ATTEMPTS,
    ]

    const { rows } = await pool.query(query, values)
    return rows[0]
  }

  // Look up an existing job by the user and their key
  async find_by_idempotency(
    user_id: string,
    key: string
  ): Promise<NotificationJobResponse | null> {
    const query = `
      SELECT * FROM notification_jobs 
      WHERE user_id = $1 AND idempotency_key = $2
      LIMIT 1
    `
    const { rows } = await pool.query(query, [user_id, key])
    return rows[0] || null
  }

  async update_status(
    id: string,
    status: NotificationJobStatus
  ): Promise<NotificationJobResponse | null> {
    const query = `
      UPDATE notification_jobs
      SET status = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING * 
    `
    const { rows } = await pool.query(query, [status, id])
    return rows[0] || null
  }

  async increment_attempts(
    id: string
  ): Promise<NotificationJobResponse | null> {
    const query = `
      UPDATE notification_jobs
      SET attempts = attempts + 1, 
          last_attempted_at = NOW(),
          updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `

    const { rows } = await pool.query(query, [id])

    return rows[0] || null
  }

  async get_by_idempotency(
    key: string
  ): Promise<NotificationJobResponse | null> {
    const query = `
      SELECT * FROM notification_jobs
      WHERE idempotency_key = $1
      LIMIT 1
    `
    const { rows } = await pool.query(query, [key])
    return rows[0] || null
  }

  async get_by_id(id: string): Promise<NotificationJobResponse | null> {
    const query = `
      SELECT * FROM notification_jobs
      WHERE id = $1
    `
    const { rows } = await pool.query(query, [id])
    return rows[0] || null
  }

  async get_paginated_jobs_by_user_id(
    user_id: string,
    limit: number,
    cursor?: { created_at: string; id: string } | null
  ): Promise<NotificationJobResponse[]> {
    let query = `
      SELECT * FROM notification_jobs
      WHERE user_id = $1
      `
    const values: any[] = [user_id]

    if (cursor) {
      query += ` AND (created_at < $2 OR (created_at = $2 AND id < $3)) `
      values.push(new Date(cursor.created_at), cursor.id)
    }

    query += `
      ORDER BY created_at DESC, id DESC
      LIMIT $${values.length + 1}
    `

    values.push(limit + 1)

    const result = await pool.query(query, values)

    return result.rows
  }

  async delete_job(id: string) {
    const query = `
      DELETE FROM notification_jobs
      WHERE id = $1
      RETURNING *
    `

    const { rows } = await pool.query(query, [id])

    const job = rows[0]

    return job || null
  }
}
