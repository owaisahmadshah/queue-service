import type { TNotificationJobStatus } from "./notification_job-type.js"

export type TCreateDeliveryLog = {
  job_id: string
  attempt: number
  status: TNotificationJobStatus
  error?: string
  duration_ms: number
  attempted_at: Date
}

export type TDeliveryLogResponse = TCreateDeliveryLog & {
  id: string
}
