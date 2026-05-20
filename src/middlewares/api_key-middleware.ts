import { inject, injectable } from "tsyringe"
import type { Request, Response, NextFunction } from "express"

import { ApiError } from "../utils/api-error.js"
import { ApiKeyService } from "../services/api_key-service.js"

@injectable()
export class ApiKeyMiddleware {
  constructor(@inject(ApiKeyService) private api_key_service: ApiKeyService) {}

  handle = async (req: Request, _: Response, next: NextFunction) => {
    try {
      const api_key = req.headers["x-api-key"] as string

      if (!api_key) {
        return next(new ApiError(401, "Unauthorized: API Key is missing"))
      }

      const key_record = await this.api_key_service.validate(api_key)

      if (!key_record || key_record.revoked_at) {
        return next(new ApiError(403, "Forbidden: Invalid or revoked API Key"))
      }

      req.api_key_metadata = {
        id: key_record.id,
        user_id: key_record.user_id,
      }

      next()
    } catch (error) {
      next(error)
    }
  }
}
