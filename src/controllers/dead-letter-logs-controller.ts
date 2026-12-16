import { inject, injectable } from "tsyringe"
import type { Request, Response } from "express"

import { DeadLetterLogsService } from "../services/dead-letter-logs-service.js"
import { async_handler } from "../utils/async-handler.js"
import { ApiResponse } from "../utils/api-response.js"

import type {
  DeadLetterLogsPag,
  DeleteLogById,
  GetLogById,
  ReplayLog,
} from "../types/dead-letter-logs-type.js"

@injectable()
export class DeadLetterLogsController {
  constructor(
    @inject(DeadLetterLogsService)
    private dead_letter_logs_service: DeadLetterLogsService
  ) {}

  get_all_logs = async_handler(async (req, res) => {
    const user_id = req.user!.id
    const { limit, cursor } = req.validated!.query as DeadLetterLogsPag

    const logs = await this.dead_letter_logs_service.get_all_logs(
      user_id,
      limit,
      cursor || null
    )

    return res.status(200).json(new ApiResponse(200, logs))
  })

  get_log_by_id = async_handler(async (req: Request, res: Response) => {
    const { id } = req.validated!.params as GetLogById

    const log = await this.dead_letter_logs_service.get_log_by_id(
      id,
      req.user!.id
    )

    return res.status(200).json(new ApiResponse(200, log))
  })

  delete_log_by_id = async_handler(async (req: Request, res: Response) => {
    const { id } = req.validated!.params as DeleteLogById

    await this.dead_letter_logs_service.delete_log_by_job_id(id, req.user!.id)

    return res.status(204).end()
  })

  replay_dead_letter = async_handler(async (req: Request, res: Response) => {
    const { id } = req.validated!.params as ReplayLog

    const replayed_job = await this.dead_letter_logs_service.replay_dead_letter(
      id,
      req.user!.id
    )

    return res.status(201).json(new ApiResponse(201, replayed_job))
  })
}
