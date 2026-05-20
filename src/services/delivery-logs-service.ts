import { inject, injectable } from "tsyringe"
import { DeliveryLogsRepository } from "../repositories/delivery-logs-repository.js"

@injectable()
export class DeliveryLogsService {
  constructor(
    @inject(DeliveryLogsRepository)
    private deliver_log_repository: DeliveryLogsRepository
  ) {}

  async create_log(data: Parameters<DeliveryLogsRepository["create"]>[0]) {
    return await this.deliver_log_repository.create(data)
  }

  async get_logs_by_job_id(job_id: string) {
    return await this.deliver_log_repository.get_logs_by_job_id(job_id)
  }
}
