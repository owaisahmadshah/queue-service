import type { NotificationJobStatus } from "./notification_job-type.js"

export interface CreateDeliveryLog {
  job_id: string
  attempt: number
  status: NotificationJobStatus
  error?: string
  duration_ms: number
  attempted_at: Date
}

export type DeliveryLogResponse = CreateDeliveryLog & {
  id: string
}
