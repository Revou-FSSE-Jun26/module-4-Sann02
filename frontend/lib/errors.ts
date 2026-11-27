/** Typed error thrown by apiClient for every non-2xx response. */
export class ApiError extends Error {
  statusCode: number;
  message: string;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.message = message;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
