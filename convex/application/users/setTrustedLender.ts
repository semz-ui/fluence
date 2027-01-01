import { authorize, notFound } from "../../domain/errors";
import type { UserId } from "../../domain/ids";
import { canSetTrustedLender, type Actor } from "../../domain/user";
import type { UserRepo } from "../ports";

/** Admin marks (or unmarks) a lender as "Trusted Lender". */
export async function setTrustedLender(
  deps: { users: UserRepo },
  actor: Actor,
  input: { userId: UserId; trusted: boolean },
): Promise<void> {
  authorize(canSetTrustedLender(actor), "Only admins can change Trusted Lender status.");
  const user = (await deps.users.get(input.userId)) ?? notFound("user");
  if (user.trustedLender !== input.trusted) await deps.users.setTrustedLender(user.id, input.trusted);
}
