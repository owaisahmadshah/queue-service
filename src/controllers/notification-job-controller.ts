import type { Response, Request } from "express"
import { inject, injectable } from "tsyringe"

import { NotificationJobService } from "../services/notification-job-service.js"
import { async_handler } from "../utils/async-handler.js"
import { ApiResponse } from "../utils/api-response.js"
import { ApiError } from "../utils/api-error.js"
import type {
  CreateNotificationJob,
  NoficationJobRequestPagination,
} from "../types/notification-job-type.js"

@injectable()
export class NotificationJobController {
  constructor(
    @inject(NotificationJobService)
    private notification_job_service: NotificationJobService
  ) {}

  create = async_handler(async (req: Request, res: Response) => {
    const notification_job = await this.notification_job_service.create({
      ...(req.validated!.body as Omit<CreateNotificationJob, "status">),
      user_id: req.api_key_metadata?.user_id,
    })
    return res.status(201).json(new ApiResponse(201, notification_job))
  })

  get_job_by_id = async_handler(async (req: Request, res: Response) => {
    if (!req.params.id) {
      throw new ApiError(400, "Job ID is required")
    }

    const job = await this.notification_job_service.get_by_id_for_user(
      String(req.params.id),
      req.user!.id
    )

    if (!job) {
      throw new ApiError(404, "Notification job not found")
    }

    return res.status(200).json(new ApiResponse(200, job))
  })

  get_all_jobs = async_handler(async (req: Request, res: Response) => {
    const user_id = req.user!.id
    const { limit, cursor } = req.validated!
      .query as NoficationJobRequestPagination

    const jobs =
      await this.notification_job_service.get_paginated_jobs_by_user_id(
        user_id,
        limit,
        cursor
      )

    return res.status(200).json(new ApiResponse(200, jobs))
  })

  delete_job = async_handler(async (req: Request, res: Response) => {
    const job_id = req.params.id as string

    await this.notification_job_service.delete_job(job_id, req.user!.id)

    return res.status(204).end()
  })

  get_stats = async_handler(async (req: Request, res: Response) => {
    const stats = await this.notification_job_service.get_stats(req.user!.id)

    return res.status(200).json(new ApiResponse(200, stats))
  })
}
