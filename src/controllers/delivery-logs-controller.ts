import { inject, injectable } from "tsyringe"
import type { Response, Request } from "express"

import { DeliveryLogsService } from "../services/delivery-logs-service.js"
import { async_handler } from "../utils/async-handler.js"
import { ApiError } from "../utils/api-error.js"
import { ApiResponse } from "../utils/api-response.js"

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

    const logs = await this.deliveryLogsService.get_logs_by_job_id(
      job_id as string
    )

    return res.status(200).json(new ApiResponse(200, logs))
  })
}
