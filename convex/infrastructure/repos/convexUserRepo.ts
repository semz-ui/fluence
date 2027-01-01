import type { NewUser, UserReader, UserRepo } from "../../application/ports";
import type { UserId } from "../../domain/ids";
import type { Role, User } from "../../domain/user";
import type { Doc, Id } from "../../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../../_generated/server";
import { MAX_LIST } from "./convexToolRepo";

export function toUser(doc: Doc<"users">): User {
  return {
    id: doc._id as string as UserId,
    tokenIdentifier: doc.tokenIdentifier,
    name: doc.name,
    email: doc.email,
    role: doc.role,
    trustedLender: doc.trustedLender,
  };
}

const toDocId = (id: UserId) => id as string as Id<"users">;

export function convexUserReader(db: DatabaseReader): UserReader {
  return {
    async get(id) {
      const doc = await db.get("users", toDocId(id));
      return doc && toUser(doc);
    },
    async findByTokenIdentifier(tokenIdentifier) {
      const doc = await db
        .query("users")
        .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", tokenIdentifier))
        .unique();
      return doc && toUser(doc);
    },
    async findByEmail(email) {
      const doc = await db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      return doc && toUser(doc);
    },
    async listAll() {
      const docs = await db.query("users").order("desc").take(MAX_LIST);
      return docs.map(toUser);
    },
  };
}

export function convexUserRepo(db: DatabaseWriter): UserRepo {
  return {
    ...convexUserReader(db),
    async insert(user: NewUser) {
      const id = await db.insert("users", { ...user, role: "user", trustedLender: false });
      return id as string as UserId;
    },
    async updateProfile(id, profile) {
      await db.patch("users", toDocId(id), profile);
    },
    async setRole(id, role: Role) {
      await db.patch("users", toDocId(id), { role });
    },
    async setTrustedLender(id, trusted) {
      await db.patch("users", toDocId(id), { trustedLender: trusted });
    },
  };
}
