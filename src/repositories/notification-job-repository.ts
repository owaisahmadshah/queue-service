import { injectable } from "tsyringe"

import type {
  DBNotificationJob,
  NotificationJobResponse,
  NotificationJobStatus,
  Stats,
} from "../types/notification-job-type.js"

import { pool } from "../db/pool.js"
import { DEF_MAX_ATTEMPTS } from "../config/constants.js"
import type { PoolClient } from "pg"

@injectable()
export class NotificationJobRepository {
  async create(
    data: DBNotificationJob,
    tx?: PoolClient
  ): Promise<NotificationJobResponse> {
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

    const executer = tx || pool

    const { rows } = await executer.query(query, values)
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

  async delete_job(id: string, user_id: string, tx?: PoolClient) {
    const query = `
      DELETE FROM notification_jobs
      WHERE id = $1 AND user_id = $2
      RETURNING *
    `

    const executer = tx || pool
    const { rows } = await executer.query(query, [id, user_id])
    return rows[0] || null
  }

  async get_stats(user_id: string): Promise<Stats> {
    const query = `
      SELECT
        json_build_object(
          'total_proccessed_jobs', COUNT(nj.id) FILTER (WHERE nj.status = 'completed' OR dll.id IS NOT NULL),
          'total_success', COUNT(nj.id) FILTER (WHERE nj.status = 'completed'),
          'total_failed', COUNT(dll.id),
          'success_rate', COALESCE(
            ROUND(
              (COUNT(nj.id) FILTER (WHERE nj.status = 'completed') * 100.0) / 
              NULLIF(COUNT(nj.id) FILTER (WHERE nj.status = 'completed' OR dll.id IS NOT NULL), 0),
              2
            ),
            100.00
          )
        ) AS summary,

        json_build_object(
          'pending', COUNT(nj.id) FILTER (WHERE nj.status = 'pending'),
          'processing', COUNT(nj.id) FILTER (WHERE nj.status = 'processing'),
          'dead_letter_queues', COUNT(dll.id)
        ) AS backlog,

        json_build_object(
          'email_queue', json_build_object(
            'waiting', COUNT(nj.id) FILTER (WHERE nj.channel = 'email' AND nj.status = 'pending' AND (nj.scheduled_at IS NULL OR nj.scheduled_at <= NOW())),
            'active', COUNT(nj.id) FILTER (WHERE nj.channel = 'email' AND nj.status = 'processing'),
            'delayed', COUNT(nj.id) FILTER (WHERE nj.channel = 'email' AND (nj.status = 'failed' OR (nj.status = 'pending' AND nj.scheduled_at > NOW())))
          )
        ) AS live_queue_stats,

        json_build_object(
          'email', json_build_object(
            'success', COUNT(nj.id) FILTER (WHERE nj.channel = 'email' AND nj.status = 'completed'),
            'failed', COUNT(dll.id) FILTER (WHERE dll.channel = 'email'),
            'success_rate_percent', COALESCE(
              ROUND(
                (COUNT(nj.id) FILTER (WHERE nj.channel = 'email' AND nj.status = 'completed') * 100.0) /
                NULLIF(COUNT(nj.id) FILTER (WHERE nj.channel = 'email' AND nj.status = 'completed') + COUNT(dll.id) FILTER (WHERE dll.channel = 'email'), 0),
                2
              ),
              100.00
            )
          )
        ) AS channel_break_down
      FROM notification_jobs nj
      LEFT JOIN dead_letter_logs dll ON nj.id = dll.original_job_id
      WHERE nj.user_id = $1;
    `

    const results = await pool.query(query, [user_id])

    return results.rows[0] as Stats
  }

  async get_by_id_for_user(
    id: string,
    user_id: string
  ): Promise<NotificationJobResponse | null> {
    const query = `
      SELECT * FROM notification_jobs
      WHERE id = $1 AND user_id = $2
    `
    const { rows } = await pool.query(query, [id, user_id])
    return rows[0] || null
  }

  async cancel_if_not_processing(id: string, user_id: string) {
    const query = `
      UPDATE notification_jobs
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = $1 AND user_id = $2 AND status != 'processing'
      RETURNING *
    `
    const { rows } = await pool.query(query, [id, user_id])
    return rows[0] || null
  }

  async claim_for_processing(
    id: string
  ): Promise<NotificationJobResponse | null> {
    const query = `
      UPDATE notification_jobs
      SET status = 'processing',
          attempts = attempts + 1,
          last_attempted_at = NOW(),
          updated_at = NOW()
      WHERE id = $1 AND status IN ('pending', 'failed')
      RETURNING *
    `
    const { rows } = await pool.query(query, [id])
    return rows[0] || null
  }
}
