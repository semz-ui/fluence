/**
 * Branded IDs keep the domain independent of Convex while still preventing a
 * ToolId from being passed where a LoanId is expected. Repositories cast
 * between these and Convex `Id<"table">` at the boundary.
 */
declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type UserId = Brand<string, "UserId">;
export type ToolId = Brand<string, "ToolId">;
export type LoanId = Brand<string, "LoanId">;
