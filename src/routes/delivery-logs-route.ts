import { Router } from "express"
import { inject, injectable } from "tsyringe"
import { DeliveryLogsController } from "../controllers/delivery-logs-controller.js"
import { AuthMiddleware } from "../middlewares/auth_middleware.js"

@injectable()
export class DeliveryLogsRouter {
  public router: Router

  constructor(
    @inject(DeliveryLogsController)
    private delivery_log_controller: DeliveryLogsController,
    @inject(AuthMiddleware)
    private auth_middleware: AuthMiddleware
  ) {
    this.router = Router()
    this.initialize_routes()
  }

  private initialize_routes() {
    this.router.get(
      "/job/:job_id/logs",
      this.auth_middleware.handle,
      this.delivery_log_controller.get_logs_by_job_id
    )
  }
}
