/** An error with an HTTP status and a short, user-safe message. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const unauthorized = () => new AppError(401, "unauthorized", "Please log in first.");
export const forbidden = () => new AppError(403, "forbidden", "You don't have access to this.");
export const notFound = (what = "Item") => new AppError(404, "not_found", `${what} not found.`);
export const badRequest = (message: string, code = "bad_request") => new AppError(400, code, message);

/** Thrown by repos when the "one active session per vehicle" index is hit. */
export class ActiveSessionConflict extends Error {
  constructor() {
    super("This vehicle already has an active session.");
  }
}
