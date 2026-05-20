import z from "zod"
import type { CursorPaginatedResponse } from "./cursor-pag-type.js"

export const channel_schema = z.enum(["email", "webhook", "in_app"])
export const notification_job_status_schema = z.enum([
  "pending",
  "processing",
  "completed",
  "failed",
  "dead",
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

export interface NotificationJobResponse extends DBNotificationJob {
  id: string
  attempts: number
  last_attempted_at: Date | null
  created_at: Date
  updated_at: Date
}

export type NotificationJobListWithCursorBasedPaginationResponse =
  CursorPaginatedResponse<NotificationJobResponse>

// For Api
export const create_notification_job_request_schema = z.object({
  body: create_notification_job_schema,
})
