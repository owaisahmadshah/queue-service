import z from "zod"
import type { User } from "./user-type.js"

export const email_provider_type = z.enum(["resend"])

export const create_email_provider = z.object({
  user_id: z.string().uuid().optional(),
  name: z.string().min(1, "Provider name is required").max(100),
  provider: email_provider_type,
  default_from_email: z.string().email("Invalid default_from_email address"),
  api_key: z.string().min(1, "API key is required"),
  is_default: z.boolean().optional(),
})

export const email_provider_id_param_schema = z.object({
  id: z.string().uuid("Invalid provider ID"),
})

export const delete_email_provider = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
})

// Request schemas for validate_request middleware
export const create_email_provider_request_schema = z.object({
  body: create_email_provider,
})

export const set_default_email_provider_request_schema = z.object({
  params: email_provider_id_param_schema,
})

export const delete_email_provider_request_schema = z.object({
  params: email_provider_id_param_schema,
})

export type EmailProviderType = z.infer<typeof email_provider_type>
export type CreateEmailProvider = z.infer<typeof create_email_provider>
export type EmailProviderIdParam = z.infer<
  typeof email_provider_id_param_schema
>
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
