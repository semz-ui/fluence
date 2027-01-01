import type { UserId } from "../../domain/ids";
import type { UserRepo } from "../ports";

export interface IdentityProfile {
  tokenIdentifier: string;
  name?: string;
  email?: string;
}

/**
 * Creates the user's row on first sign-in, or refreshes name/email from Clerk.
 * Idempotent: calling it repeatedly never creates a second row.
 * Never changes role or trusted status. Those are admin decisions.
 */
export async function syncUser(deps: { users: UserRepo }, identity: IdentityProfile): Promise<UserId> {
  const name = identity.name?.trim() || "Neighbor";
  const email = identity.email?.trim().toLowerCase() || null;

  const existing = await deps.users.findByTokenIdentifier(identity.tokenIdentifier);
  if (existing === null) {
    return deps.users.insert({ tokenIdentifier: identity.tokenIdentifier, name, email });
  }
  if (existing.name !== name || existing.email !== email) {
    await deps.users.updateProfile(existing.id, { name, email });
  }
  return existing.id;
}
