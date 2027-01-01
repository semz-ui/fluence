import type { ToolReader, ToolRepo } from "../../application/ports";
import type { ToolId, UserId } from "../../domain/ids";
import type { Tool } from "../../domain/tool";
import type { Doc, Id } from "../../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../../_generated/server";

/**
 * Upper bound for list reads. A neighborhood board stays far below this;
 * the bound keeps a runaway table from turning one query into a huge read.
 * Pagination is the production answer (see README → Production).
 */
export const MAX_LIST = 500;

export function toTool(doc: Doc<"tools">): Tool {
  return {
    id: doc._id as string as ToolId,
    ownerId: doc.ownerId as string as UserId,
    name: doc.name,
    category: doc.category,
    condition: doc.condition,
    description: doc.description,
    isListed: doc.isListed,
  };
}

const toDocId = (id: ToolId) => id as string as Id<"tools">;
const toUserDocId = (id: UserId) => id as string as Id<"users">;

export function convexToolReader(db: DatabaseReader): ToolReader {
  return {
    async get(id) {
      const doc = await db.get("tools", toDocId(id));
      return doc && doc.deletedAt === undefined ? toTool(doc) : null;
    },
    async getForHistory(id) {
      const doc = await db.get("tools", toDocId(id));
      return doc && toTool(doc);
    },
    async listByOwner(ownerId) {
      const docs = await db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", toUserDocId(ownerId)))
        .take(MAX_LIST);
      // Deleted tools are rare per owner, so dropping them here is cheap.
      return docs.filter((doc) => doc.deletedAt === undefined).map(toTool);
    },
    async listListed(category) {
      const docs = await db
        .query("tools")
        .withIndex("by_isListed_and_category", (q) =>
          category === undefined ? q.eq("isListed", true) : q.eq("isListed", true).eq("category", category),
        )
        .take(MAX_LIST);
      return docs.map(toTool);
    },
  };
}

export function convexToolRepo(db: DatabaseWriter): ToolRepo {
  return {
    ...convexToolReader(db),
    async insert(ownerId, input, at) {
      const id = await db.insert("tools", {
        ownerId: toUserDocId(ownerId),
        ...input,
        isListed: true,
        createdAt: at,
      });
      return id as string as ToolId;
    },
    async update(id, input) {
      await db.patch("tools", toDocId(id), input);
    },
    async softDelete(id, at) {
      await db.patch("tools", toDocId(id), { isListed: false, deletedAt: at });
    },
  };
}
