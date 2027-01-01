import { ConvexError } from "convex/values";

export interface UserError {
  code: string;
  message: string;
  /** Form field the error belongs to, for inline messages. */
  field?: string;
}

const FALLBACK: UserError = {
  code: "UNKNOWN",
  message: "Something went wrong on our side. Please try again.",
};

/**
 * Turns anything a Convex call throws into a message safe to show.
 * Domain errors arrive as ConvexError({ code, message, field }) from the
 * builders; anything else is shown as a generic message (and is already
 * redacted by Convex in production).
 */
export function toUserError(error: unknown): UserError {
  if (error instanceof ConvexError && typeof error.data === "object" && error.data !== null) {
    const data = error.data as Partial<UserError>;
    if (typeof data.code === "string" && typeof data.message === "string") {
      return { code: data.code, message: data.message, field: data.field };
    }
  }
  return FALLBACK;
}
