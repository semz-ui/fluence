/**
 * Domain errors. The presentation layer maps these to ConvexError({ code, message, field })
 * so clients get a stable, safe code. Any other thrown Error reaches production
 * clients as a generic "Server Error" with no details.
 */
export type DomainErrorCode =
  | "UNAUTHENTICATED"
  | "USER_NOT_SYNCED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "INVALID_TRANSITION";

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    /** The input field the error is about, for inline form errors. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function forbidden(message = "You don't have permission to do that."): never {
  throw new DomainError("FORBIDDEN", message);
}

export function notFound(entity: string): never {
  throw new DomainError("NOT_FOUND", `That ${entity} doesn't exist or was removed.`);
}

export function invalid(message: string, field?: string): never {
  throw new DomainError("VALIDATION", message, field);
}

export function conflict(message: string): never {
  throw new DomainError("CONFLICT", message);
}

/** Throws FORBIDDEN unless `allowed` is true. Keeps policy checks to one line. */
export function authorize(allowed: boolean, message?: string): void {
  if (!allowed) forbidden(message);
}
