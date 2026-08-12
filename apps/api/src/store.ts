import { createHash, randomBytes, randomUUID } from "node:crypto";

export interface PublicUser {
  id: string;
  name: string;
  email: string;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
  createdAt: Date;
}

interface StoredSession {
  userId: string;
  expiresAt: number;
}

function digestToken(token: string) {
  return createHash("sha256").update(token).digest("base64url");
}

export class MemoryAuthStore {
  readonly #usersById = new Map<string, StoredUser>();
  readonly #userIdByEmail = new Map<string, string>();
  readonly #sessions = new Map<string, StoredSession>();

  findUserByEmail(email: string) {
    const userId = this.#userIdByEmail.get(email);
    return userId ? this.#usersById.get(userId) : undefined;
  }

  createUser(input: { name: string; email: string; passwordHash: string }) {
    if (this.#userIdByEmail.has(input.email)) {
      return undefined;
    }

    const user: StoredUser = {
      id: randomUUID(),
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      createdAt: new Date(),
    };

    this.#usersById.set(user.id, user);
    this.#userIdByEmail.set(user.email, user.id);
    return user;
  }

  createSession(userId: string, ttlMs: number) {
    const token = randomBytes(32).toString("base64url");
    this.#sessions.set(digestToken(token), {
      userId,
      expiresAt: Date.now() + ttlMs,
    });
    return token;
  }

  findUserBySessionToken(token: string) {
    const key = digestToken(token);
    const session = this.#sessions.get(key);

    if (!session) return undefined;
    if (session.expiresAt <= Date.now()) {
      this.#sessions.delete(key);
      return undefined;
    }

    return this.#usersById.get(session.userId);
  }

  deleteSession(token: string) {
    this.#sessions.delete(digestToken(token));
  }

  deleteExpiredSessions() {
    const now = Date.now();
    for (const [key, session] of this.#sessions) {
      if (session.expiresAt <= now) this.#sessions.delete(key);
    }
  }
}

export function toPublicUser(user: StoredUser): PublicUser {
  return { id: user.id, name: user.name, email: user.email };
}
