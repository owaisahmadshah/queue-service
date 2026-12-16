import { inject, injectable } from "tsyringe"
import { DeliveryLogsRepository } from "../repositories/delivery-logs-repository.js"
import type { PaginatedDeliveryLogs } from "../types/delivery-logs-type.js"
import type { PoolClient } from "pg"
import { ApiError } from "../utils/api-error.js"

@injectable()
export class DeliveryLogsService {
  constructor(
    @inject(DeliveryLogsRepository)
    private deliver_log_repository: DeliveryLogsRepository
  ) {}

  async create_log(data: Parameters<DeliveryLogsRepository["create"]>[0]) {
    return await this.deliver_log_repository.create(data)
  }

  async get_logs_by_job_id(
    job_id: string,
    user_id: string,
    limit: number = 10,
    cursor: { attempted_at: string; id: string } | null
  ): Promise<PaginatedDeliveryLogs> {
    const logs = await this.deliver_log_repository.get_logs_by_job_id(
      job_id,
      user_id,
      limit,
      cursor
    )

    const has_more = logs.length > limit

    const sliced_logs = has_more ? logs.slice(0, limit) : logs

    const next_cursor =
      has_more && sliced_logs.length > 0
        ? { attempt: sliced_logs.at(-1)!.attempt, id: sliced_logs.at(-1)!.id }
        : null

    return {
      data: sliced_logs,
      next_cursor,
      has_more,
    }
  }

  async get_log_by_id(id: string, user_id: string) {
    const log = await this.deliver_log_repository.get_log_by_id(id, user_id)

    if (!log) {
      throw new ApiError(404, "Delivery log not found")
    }

    return log
  }

  async delete_logs_by_job_id(job_id: string, tx?: PoolClient): Promise<void> {
    await this.deliver_log_repository.delete_logs_by_job_id(job_id, tx)
  }
}
