import type { NewUser, UserRepo } from "../../convex/application/ports";
import type { UserId } from "../../convex/domain/ids";
import type { User } from "../../convex/domain/user";

/** In-memory UserRepo for use-case tests. Mirrors the Convex repo's behavior. */
export class InMemoryUserRepo implements UserRepo {
  readonly rows = new Map<UserId, User>();
  private nextId = 1;

  async get(id: UserId) {
    return this.rows.get(id) ?? null;
  }
  async listAll() {
    return [...this.rows.values()];
  }
  async findByTokenIdentifier(tokenIdentifier: string) {
    return [...this.rows.values()].find((u) => u.tokenIdentifier === tokenIdentifier) ?? null;
  }
  async findByEmail(email: string) {
    return [...this.rows.values()].find((u) => u.email === email) ?? null;
  }
  async insert(user: NewUser) {
    const id = `user_${this.nextId++}` as UserId;
    this.rows.set(id, { ...user, id, role: "user", trustedLender: false });
    return id;
  }
  async updateProfile(id: UserId, profile: { name: string; email: string | null }) {
    this.rows.set(id, { ...this.rows.get(id)!, ...profile });
  }
  async setRole(id: UserId, role: User["role"]) {
    this.rows.set(id, { ...this.rows.get(id)!, role });
  }
  async setTrustedLender(id: UserId, trustedLender: boolean) {
    this.rows.set(id, { ...this.rows.get(id)!, trustedLender });
  }
}
