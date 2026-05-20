import { inject, injectable } from "tsyringe"
import type { Response, Request } from "express"

import { DeliveryLogsService } from "../services/delivery-logs-service.js"
import { async_handler } from "../utils/async-handler.js"
import { ApiError } from "../utils/api-error.js"
import { ApiResponse } from "../utils/api-response.js"
import type { DeliveryLogLogPagination } from "../types/delivery-logs-type.js"

@injectable()
export class DeliveryLogsController {
  constructor(
    @inject(DeliveryLogsService)
    private deliveryLogsService: DeliveryLogsService
  ) {}

  get_logs_by_job_id = async_handler(async (req: Request, res: Response) => {
    const { job_id } = req.params

    if (!job_id) {
      throw new ApiError(400, "Job ID is required")
    }

    const raw_limit = req.query.limit
    const raw_cursor = req.query.cursor as string | undefined | null

    const limit = typeof raw_limit === "string" ? parseInt(raw_limit, 10) : 10

    let cursor: { attempted_at: number; id: string } | null = null

    if (raw_cursor && raw_cursor !== "null" && raw_cursor !== "undefined") {
      try {
        const parsed = JSON.parse(raw_cursor)
        cursor = {
          attempted_at: Number(parsed.attempted_at),
          id: String(parsed.id),
        }
      } catch (e) {
        cursor = null
      }
    }

    const logs = await this.deliveryLogsService.get_logs_by_job_id(
      job_id as string,
      limit,
      cursor
    )

    return res.status(200).json(new ApiResponse(200, logs))
  })
}
