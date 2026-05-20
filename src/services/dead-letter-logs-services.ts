import { inject, injectable } from "tsyringe"

import { DeadLetterLogsRepository } from "../repositories/dead-letter-logs-repository.js"
import { NotificationJobService } from "./notification_job-service.js"

@injectable()
export class DeadLetterLogsService {
  constructor(
    @inject(DeadLetterLogsRepository)
    private dead_letter_log_repository: DeadLetterLogsRepository,
    @inject(NotificationJobService)
    private notification_service: NotificationJobService
  ) {}

  async move_to_dead_letter_log(id: string, reason: string) {
    const job = await this.notification_service.get_by_id(id)

    if (!job) {
      throw new Error(`Job with id ${id} not found`)
    }

    return await this.dead_letter_log_repository.create({
      failure_reason: reason,
      original_job_id: id,
      channel: "email",
      payload: job.payload,
      final_error: reason,
    })
  }

  async get_logs_by_original_job_id(original_job_id: string) {
    return await this.dead_letter_log_repository.get_logs_by_original_job_id(
      original_job_id
    )
  }
}
