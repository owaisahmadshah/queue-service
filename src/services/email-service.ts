import { injectable } from "tsyringe"
import { createTransport, type Transporter } from "nodemailer"

import { env } from "../config/env.js"
import logger from "../utils/logger.js"

@injectable()
export class EmailService {
  public transporter: Transporter

  constructor() {
    this.transporter = createTransport({
      service: "gmail",
      port: 587,
      secure: false,
      auth: {
        user: env.NODE_MAILER_USER,
        pass: env.NODE_MAILER_PASSWORD,
      },
      tls: {
        rejectUnauthorized: true,
      },
    })
  }

  public async send_email(
    to: string,
    subject: string,
    html: string,
    from?: string
  ): Promise<void> {
    const info = await this.transporter.sendMail({
      from: from || "Queue Service",
      to: to,
      subject: subject,
      html: html,
    })

    logger.info(`Email sent successfully to ${to}: ${info.messageId}`)
  }
}
