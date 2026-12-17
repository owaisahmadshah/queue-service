export interface PostgresError extends Error {
  code: string
  detail?: string
  constraint?: string
  table?: string
}

export function is_postgres_error(error: unknown): error is PostgresError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as Record<string, unknown>).code === "string"
  )
}
