import z from "zod"

import type { CursorPaginatedResponse } from "./cursor-pagination-type.js"
import type { EmailJobPayload, WebhookJobPayload } from "./payload-type.js"

export const channel_schema = z.enum(["email", "webhook"])
export const notification_job_status_schema = z.enum([
  "pending",
  "processing",
  "completed",
  "failed",
  "dead",
  "cancelled",
])

const jsonb_schema = z.record(z.string(), z.any())

export const create_notification_job_schema = z.object({
  channel: channel_schema,
  user_id: z.string().uuid().optional(),
  payload: jsonb_schema,
  priority: z.number().int().default(0),
  status: notification_job_status_schema.optional().default("pending"),
  idempotency_key: z.string().min(1),
  scheduled_at: z.date().optional().nullable(),
  max_attempts: z.number().int().optional(),
})

export const notification_jobs_pagination_schema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),

  cursor: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || val === "undefined" || val === "null") return null

      try {
        const parsed = JSON.parse(val)

        return z
          .object({
            created_at: z.string().datetime(), // ISO date string
            id: z.string().uuid(),
          })
          .parse(parsed)
      } catch {
        return null
      }
    }),
})

export const get_notification_jobs_request_schema = z.object({
  query: notification_jobs_pagination_schema,
})

export type NotificationJobChannel = z.infer<typeof channel_schema>
export type NotificationJobStatus = z.infer<
  typeof notification_job_status_schema
>

// This is what the API receives
export type CreateNotificationJob = z.infer<
  typeof create_notification_job_schema
>

// This is what goes into your Repository methods
export type DBNotificationJob = Omit<CreateNotificationJob, "user_id"> & {
  request_hash: string
  user_id: string // Required in DB
}

export type NoficationJobRequestPagination = z.infer<
  typeof notification_jobs_pagination_schema
>

export interface NotificationJobResponse extends Omit<
  DBNotificationJob,
  "payload"
> {
  id: string
  attempts: number
  last_attempted_at: Date | null
  created_at: Date
  updated_at: Date
  payload: WebhookJobPayload | EmailJobPayload
}

export type PaginatedNotificationJobs = CursorPaginatedResponse<
  NotificationJobResponse,
  { created_at: string | null; id: string }
>

export type Stats = {
  summary: {
    total_proccessed_jobs: number
    total_success: number
    total_failed: number
    success_rate: number
  }
  backlog: {
    pending: number
    processing: number
    dead_letter_queues: number
  }
  live_queue_stats: {
    email_queue: {
      waiting: number
      active: number
      delayed: number
    }
  }
  channel_break_down: {
    email: {
      success: number
      failed: number
      success_rate_percent: number
    }
  }
}

// For Api
export const create_notification_job_request_schema = z.object({
  body: create_notification_job_schema,
})
