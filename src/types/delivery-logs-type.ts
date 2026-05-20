import { z } from "zod"

import type { CursorPaginatedResponse } from "./cursor-pag-type.js"
import type { NotificationJobStatus } from "./notification_job-type.js"

export const delivery_log_pagination_schema = z.object({
  limit: z
    .preprocess(
      (val) => (typeof val === "string" ? parseInt(val, 10) : val),
      z.number().int()
    )
    .default(10),

  cursor: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || val === "null" || val === "undefined") return null

      try {
        const parsed = JSON.parse(val)

        return z
          .object({
            attempted_at: z.number().int(),
            id: z.string().uuid(),
          })
          .parse(parsed)
      } catch {
        return null
      }
    }),
})

export const delivery_log_pagination_request_schema = z.object({
  query: delivery_log_pagination_schema,
})

export type DeliveryLogLogPagination = z.infer<
  typeof delivery_log_pagination_schema
>

export interface CreateDeliveryLog {
  job_id: string
  attempt: number
  status: NotificationJobStatus
  error?: string
  duration_ms: number
  attempted_at: Date
}

export interface DeliveryLogResponse extends CreateDeliveryLog {
  id: string
}

export interface PaginatedDeliveryLogs extends CursorPaginatedResponse<
  DeliveryLogResponse,
  { attempt: number; id: string }
> {}
