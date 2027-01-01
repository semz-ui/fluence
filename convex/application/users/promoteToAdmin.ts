import { notFound } from "../../domain/errors";
import type { UserId } from "../../domain/ids";
import type { UserRepo } from "../ports";

/**
 * Grants the admin role. Exposed ONLY as an internal function, run by an
 * operator from the CLI or dashboard, never from the client (PLAN.md §2.2):
 *
 *   npx convex run presentation/users:promoteToAdmin '{"email":"you@example.com"}'
 *
 * The user must have signed in once so their row exists.
 */
export async function promoteToAdmin(deps: { users: UserRepo }, email: string): Promise<UserId> {
  const user = await deps.users.findByEmail(email.trim().toLowerCase());
  if (user === null) notFound("user (they need to sign in once first)");
  if (user.role !== "admin") await deps.users.setRole(user.id, "admin");
  return user.id;
}
