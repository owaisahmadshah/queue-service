declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string
        email: string
      }
      api_key_metadata?: {
        id: string
        user_id: string
      }
      validated?: {
        body?: unknown
        query?: unknown
        params?: unknown
      }
    }
  }
}

export {}
