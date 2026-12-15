import type { Request, Response } from "express"
import { inject, injectable } from "tsyringe"

import { EmailProviderService } from "../services/email-provider-service.js"
import { async_handler } from "../utils/async-handler.js"
import { ApiResponse } from "../utils/api-response.js"
import type {
  CreateEmailProvider,
  EmailProviderIdParam,
} from "../types/email-provider-type.js"

@injectable()
export class EmailProviderController {
  constructor(
    @inject(EmailProviderService)
    private email_provider_service: EmailProviderService
  ) {}

  create = async_handler(async (req: Request, res: Response) => {
    const provider = await this.email_provider_service.create({
      ...(req.validated!.body as CreateEmailProvider),
      user_id: req.user!.id,
    })

    return res
      .status(201)
      .json(
        new ApiResponse(201, provider, "Email provider created successfully")
      )
  })

  list = async_handler(async (req: Request, res: Response) => {
    const providers = await this.email_provider_service.list_by_user_id(
      req.user!.id
    )

    return res.status(200).json(new ApiResponse(200, providers))
  })

  set_default = async_handler(async (req: Request, res: Response) => {
    const { id } = req.validated!.params as EmailProviderIdParam

    const updated_provider = await this.email_provider_service.set_default(
      req.user!.id,
      id
    )

    return res
      .status(200)
      .json(
        new ApiResponse(
          200,
          updated_provider,
          "Default email provider updated successfully"
        )
      )
  })

  delete = async_handler(async (req: Request, res: Response) => {
    const { id } = req.validated!.params as EmailProviderIdParam

    await this.email_provider_service.delete({
      id,
      user_id: req.user!.id,
    })

    return res.status(204).end()
  })
}
