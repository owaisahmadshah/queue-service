export const welcome_email_template = (email: string) => ({
  subject: "Welcome to Queue Service",
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #111827;">Welcome to Queue Service</h2>
      <p>Hello <strong>${email}</strong>,</p>
      <p>Your account is ready. Once you verify your email address, you can configure your email provider and generate API keys to start dispatching notifications.</p>
      <p style="color: #6b7280; font-size: 13px; margin-top: 24px;">If you did not create this account, you can safely ignore this email.</p>
    </div>
  `,
})

export const verification_otp_template = (otp: string) => ({
  subject: "Your Verification Code",
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #111827;">Verify Your Account</h2>
      <p>Use the one-time verification code below to confirm your email address:</p>
      <div style="background: #f3f4f6; padding: 14px 20px; border-radius: 6px; font-size: 24px; font-weight: bold; letter-spacing: 4px; text-align: center; margin: 20px 0;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 13px;">This code expires in <strong>5 minutes</strong>. Do not share it with anyone.</p>
    </div>
  `,
})

export const password_reset_otp_template = (otp: string) => ({
  subject: "Your Password Reset Code",
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1f2937;">
      <h2 style="color: #111827;">Password Reset Request</h2>
      <p>We received a request to reset your password. Use the one-time code below to proceed:</p>
      <div style="background: #f3f4f6; padding: 14px 20px; border-radius: 6px; font-size: 24px; font-weight: bold; letter-spacing: 4px; text-align: center; margin: 20px 0;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 13px;">This code expires in <strong>5 minutes</strong>. If you did not request a password reset, please ignore this email.</p>
    </div>
  `,
})
