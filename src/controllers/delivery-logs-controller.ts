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
    const job_id = req.params.job_id as string

    const { limit, cursor } = req.validated!.query as DeliveryLogLogPagination

    const logs = await this.deliveryLogsService.get_logs_by_job_id(
      job_id as string,
      req.user!.id,
      limit,
      cursor
    )

    return res.status(200).json(new ApiResponse(200, logs))
  })

  get_logs_by_id = async_handler(async (req: Request, res: Response) => {
    const id = req.params.id as string

    const log = await this.deliveryLogsService.get_log_by_id(id, req.user!.id)

    return res.status(200).json(new ApiResponse(200, log))
  })
}
