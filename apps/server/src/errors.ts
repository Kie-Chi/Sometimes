import type { ContentfulStatusCode } from "hono/utils/http-status";

export type ErrorCode =
  | "INVALID_INPUT"
  | "SITE_FORBIDDEN"
  | "NOT_FOUND"
  | "QUOTA_EXCEEDED"
  | "SEALED"
  | "REJECTED"
  | "RATE_LIMITED";

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  INVALID_INPUT: 400,
  SITE_FORBIDDEN: 403,
  NOT_FOUND: 404,
  QUOTA_EXCEEDED: 409,
  SEALED: 409,
  REJECTED: 422,
  RATE_LIMITED: 429,
};

/** Error with the 03 §4 envelope `{ error: { code, message } }`. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string = code,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
  get status() {
    return STATUS[this.code];
  }
}
