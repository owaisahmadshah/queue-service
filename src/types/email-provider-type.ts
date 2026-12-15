import z from "zod"
import type { User } from "./user-type.js"

export const email_provider_type = z.enum(["resend"])

export const create_email_provider = z.object({
  user_id: z.string().optional(),
  name: z.string(),
  provider: email_provider_type,
  default_from_email: z.string(),
  api_key: z.string(),
  is_default: z.boolean().optional(),
})

export const delete_email_provider = z.object({
  id: z.string(),
  user_id: z.string().optional(),
})

export type EmailProviderType = z.infer<typeof email_provider_type>
export type CreateEmailProvider = z.infer<typeof create_email_provider>
export type DBEmailProvider = Omit<CreateEmailProvider, "api_key"> & {
  encrypted_api_key: string
  key_preview: string
}
export type DeleteEmailProvider = z.infer<typeof delete_email_provider>

export interface EmailProvider {
  id: string
  user: User
  name: string
  provider: EmailProviderType
  default_from_email: string
  key_preview: string
  is_default: boolean
  created_at: Date
  updated_at: Date
}

export interface EmailProviderResponse extends Omit<EmailProvider, "user"> {
  user_id: string
}
