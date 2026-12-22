// One error type for everything the API refuses on purpose. The route wrapper turns it into JSON.
export type ErrorCode = "VALIDATION" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "INTERNAL";

const statuses: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.status = statuses[code];
  }
}

export const invalid = (message: string, details?: unknown) => new AppError("VALIDATION", message, details);
export const unauthenticated = (message = "Sign in first") => new AppError("UNAUTHENTICATED", message);
export const forbidden = (message = "You cannot do that", details?: unknown) => new AppError("FORBIDDEN", message, details);
export const notFound = (message = "Not found") => new AppError("NOT_FOUND", message);
export const conflict = (message: string, details?: unknown) => new AppError("CONFLICT", message, details);
export const rateLimited = (retryAfterSeconds: number) =>
  new AppError("RATE_LIMITED", "Too many requests, try again soon", { retryAfterSeconds });
