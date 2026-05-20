import z from "zod"

export const create_user_schema = z.object({
  email: z.string().min(1, "Email required"),
  password: z.string().min(8, "Password must contain at least 8 characters"),
})

export const sign_user_schema = create_user_schema

export const update_password_schema = z.object({
  id: z.string().optional(),
  old_password: z
    .string()
    .min(8, "Password must contain at least 8 characters"),
  new_password: z
    .string()
    .min(8, "Password must contain at least 8 characters"),
})

export const reset_password_schema = z.object({
  email: z.string().min(1, "Email required"),
  input_otp: z.string().min(6, "OTP must contain at least 6 characters"),
  new_password: z
    .string()
    .min(8, "Password must contain at least 8 characters"),
})

export const forgot_password_schema = z.object({
  email: z.string().min(1, "Email required"),
})

export const resend_verification_otp_schema = z.object({
  email: z.string().min(1, "Email required"),
})

export const verify_otp_schema = z.object({
  email: z.string().min(1, "Email required"),
  input_otp: z.string().min(6, "OTP must contain at least 6 characters"),
})

export type TCreateUser = z.infer<typeof create_user_schema>
export type TSignInUser = z.infer<typeof sign_user_schema>
export type TUpdatePassword = z.infer<typeof update_password_schema>
export type TResetPassword = z.infer<typeof reset_password_schema>
export type TForgotPassword = z.infer<typeof forgot_password_schema>
export type TResendVerificationOtp = z.infer<
  typeof resend_verification_otp_schema
>
export type TVerifyOtp = z.infer<typeof verify_otp_schema>

export type TUser = {
  id: string
  email: string
  created_at: string
}

// For API routes
export const create_user_request_schema = z.object({
  body: create_user_schema,
})

export const sign_in_user_request_schema = z.object({
  body: sign_user_schema,
})

export const update_password_request_schema = z.object({
  body: update_password_schema,
})

export const reset_password_request_schema = z.object({
  body: reset_password_schema,
})

export const forgot_password_request_schema = z.object({
  body: forgot_password_schema,
})

export const resend_verification_otp_request_schema = z.object({
  body: resend_verification_otp_schema,
})

export const verify_otp_request_schema = z.object({
  body: verify_otp_schema,
})
