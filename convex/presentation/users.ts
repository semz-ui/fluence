import { v } from "convex/values";
import { promoteToAdmin as promoteToAdminUseCase } from "../application/users/promoteToAdmin";
import { syncUser } from "../application/users/syncUser";
import type { Id } from "../_generated/dataModel";
import { makeDeps, makeReadDeps } from "../lib/container";
import { identityMutation, identityQuery, internalMutation } from "./_builders";
import { toMeDTO } from "./mappers";

/**
 * Called by the client right after sign-in (components/providers/UserSync.tsx).
 * Creates or refreshes the caller's own row. Role/trust are never set here.
 */
export const store = identityMutation({
  args: {},
  handler: async (ctx): Promise<Id<"users">> => {
    const id = await syncUser(makeDeps(ctx), {
      tokenIdentifier: ctx.identity.tokenIdentifier,
      name: ctx.identity.name,
      email: ctx.identity.email,
    });
    return id as string as Id<"users">; // domain ID → Convex ID at the boundary
  },
});

/** The caller's own profile, or null while their row is still being created. */
export const me = identityQuery({
  args: {},
  handler: async (ctx) => {
    const user = await makeReadDeps(ctx).users.findByTokenIdentifier(ctx.identity.tokenIdentifier);
    return user && toMeDTO(user);
  },
});

/** Operator-only (CLI/dashboard): npx convex run presentation/users:promoteToAdmin '{"email":"…"}' */
export const promoteToAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => promoteToAdminUseCase(makeDeps(ctx), email),
});
