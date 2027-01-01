/**
 * The ONLY place allowed to use Convex's raw function builders (enforced by
 * eslint.config.mjs). Every exported Convex function is built from one of these,
 * so the auth check runs before the handler and can't be forgotten (PLAN.md §2.1).
 *
 *   publicQuery                      no auth; anonymous-safe data only
 *   identityQuery / identityMutation signed in; the users row may not exist yet
 *                                    (only for users.me / users.store)
 *   authedQuery / authedMutation     signed in + synced users row → ctx.actor
 *   adminQuery / adminMutation       ctx.actor.role === "admin"
 *   internal*                        server-only: scheduler, crons, HTTP actions, CLI
 *   signedHttpAction                 n8n → Convex: Standard Webhooks signature verified
 *                                    before the handler sees the body
 *
 * Every builder also maps DomainError → ConvexError({ code, message, field }),
 * so clients get stable codes and nothing internal leaks.
 */
import type { UserIdentity } from "convex/server";
import { ConvexError, type ObjectType, type PropertyValidators } from "convex/values";
import { DomainError } from "../domain/errors";
import type { Actor } from "../domain/user";
import { verifyWebhook } from "../infrastructure/crypto/webhookSignature";
import {
  env,
  httpAction as rawHttpAction,
  internalAction as rawInternalAction,
  internalMutation as rawInternalMutation,
  internalQuery as rawInternalQuery,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { convexUserReader } from "../infrastructure/repos/convexUserRepo";

// ── Error mapping ────────────────────────────────────────────────────────────
export type ClientErrorData = { code: DomainError["code"]; message: string; field?: string };

async function mapDomainErrors<R>(run: () => Promise<R>): Promise<R> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DomainError) {
      const data: ClientErrorData = { code: error.code, message: error.message };
      if (error.field !== undefined) data.field = error.field;
      throw new ConvexError(data);
    }
    throw error;
  }
}

// ── Identity and actor resolution ────────────────────────────────────────────
async function requireIdentity(ctx: Pick<QueryCtx, "auth">): Promise<UserIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) throw new DomainError("UNAUTHENTICATED", "Please sign in to continue.");
  return identity;
}

async function requireActor(ctx: Pick<QueryCtx, "auth" | "db">): Promise<Actor> {
  const identity = await requireIdentity(ctx);
  const user = await convexUserReader(ctx.db).findByTokenIdentifier(identity.tokenIdentifier);
  if (user === null) {
    throw new DomainError("USER_NOT_SYNCED", "Your account is still being set up. Try again in a moment.");
  }
  return { id: user.id, role: user.role };
}

async function requireAdmin(ctx: Pick<QueryCtx, "auth" | "db">): Promise<Actor> {
  const actor = await requireActor(ctx);
  if (actor.role !== "admin") throw new DomainError("FORBIDDEN", "Only admins can do that.");
  return actor;
}

// ── Builders ──────────────────────────────────────────────────────────
type Definition<Ctx, Args extends PropertyValidators, R> = {
  args: Args;
  handler: (ctx: Ctx, args: ObjectType<Args>) => Promise<R>;
};

export type IdentityQueryCtx = QueryCtx & { identity: UserIdentity };
export type IdentityMutationCtx = MutationCtx & { identity: UserIdentity };
export type AuthedQueryCtx = QueryCtx & { actor: Actor };
export type AuthedMutationCtx = MutationCtx & { actor: Actor };

// Convex can't infer handler args through a generic wrapper, so each builder
// passes the type parameters explicitly: <ArgsValidator, Returns, ReturnValue, [Args]>.

/** Explicitly public. Use only for data that is safe for anonymous visitors. */
export function publicQuery<Args extends PropertyValidators, R>(def: Definition<QueryCtx, Args, R>) {
  return query<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(() => def.handler(ctx, args)),
  });
}

export function identityQuery<Args extends PropertyValidators, R>(def: Definition<IdentityQueryCtx, Args, R>) {
  return query<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) =>
      mapDomainErrors(async () => def.handler({ ...ctx, identity: await requireIdentity(ctx) }, args)),
  });
}

export function identityMutation<Args extends PropertyValidators, R>(def: Definition<IdentityMutationCtx, Args, R>) {
  return mutation<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) =>
      mapDomainErrors(async () => def.handler({ ...ctx, identity: await requireIdentity(ctx) }, args)),
  });
}

export function authedQuery<Args extends PropertyValidators, R>(def: Definition<AuthedQueryCtx, Args, R>) {
  return query<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(async () => def.handler({ ...ctx, actor: await requireActor(ctx) }, args)),
  });
}

export function authedMutation<Args extends PropertyValidators, R>(def: Definition<AuthedMutationCtx, Args, R>) {
  return mutation<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(async () => def.handler({ ...ctx, actor: await requireActor(ctx) }, args)),
  });
}

export function adminQuery<Args extends PropertyValidators, R>(def: Definition<AuthedQueryCtx, Args, R>) {
  return query<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(async () => def.handler({ ...ctx, actor: await requireAdmin(ctx) }, args)),
  });
}

export function adminMutation<Args extends PropertyValidators, R>(def: Definition<AuthedMutationCtx, Args, R>) {
  return mutation<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(async () => def.handler({ ...ctx, actor: await requireAdmin(ctx) }, args)),
  });
}

// Server-only builders. Not callable from clients, so no auth check; they still map errors.
export function internalQuery<Args extends PropertyValidators, R>(def: Definition<QueryCtx, Args, R>) {
  return rawInternalQuery<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(() => def.handler(ctx, args)),
  });
}

export function internalMutation<Args extends PropertyValidators, R>(def: Definition<MutationCtx, Args, R>) {
  return rawInternalMutation<Args, void, Promise<R>, [ObjectType<Args>]>({
    args: def.args,
    handler: (ctx, args) => mapDomainErrors(() => def.handler(ctx, args)),
  });
}

export { rawInternalAction as internalAction };

// ── Signed HTTP endpoints (n8n → Convex) ──────────────────────────────────────

/** Bodies here are tiny JSON objects; anything bigger is rejected before hashing. */
export const MAX_BODY_BYTES = 16 * 1024;

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export interface SignedRequest {
  webhookId: string;
  rawBody: string;
  body: unknown;
}

/**
 * Verifies the Standard Webhooks signature with CONVEX_INBOUND_SECRET (and the
 * previous secret during a rotation) BEFORE the handler runs. Errors say what
 * class of problem it was, never why a signature failed or anything internal.
 *
 *   503 not configured · 413 too big · 401 bad/missing/stale signature
 *   400 not JSON · 500 unexpected (logged, generic message)
 */
export function signedHttpAction(handler: (ctx: ActionCtx, req: SignedRequest) => Promise<Response>) {
  return rawHttpAction(async (ctx, request) => {
    const secrets = [env.CONVEX_INBOUND_SECRET, env.CONVEX_INBOUND_SECRET_PREVIOUS].filter((s): s is string => !!s);
    if (secrets.length === 0) return json(503, { error: "Automation endpoint not configured" });

    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > MAX_BODY_BYTES) return json(413, { error: "Payload too large" });
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) return json(413, { error: "Payload too large" });

    let verified;
    try {
      verified = await verifyWebhook({
        secrets,
        headers: {
          id: request.headers.get("webhook-id"),
          timestamp: request.headers.get("webhook-timestamp"),
          signature: request.headers.get("webhook-signature"),
        },
        body: rawBody,
        nowSeconds: Date.now() / 1000,
      });
    } catch (error) {
      console.error("Webhook verification misconfigured", error);
      return json(503, { error: "Automation endpoint not configured" });
    }
    if (!verified.ok) return json(401, { error: "Invalid signature" });

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json(400, { error: "Body must be JSON" });
    }

    try {
      return await handler(ctx, { webhookId: verified.webhookId, rawBody, body });
    } catch (error) {
      console.error("Signed endpoint failed", error);
      return json(500, { error: "Internal error" });
    }
  });
}
