import { randomBytes, timingSafeEqual } from "node:crypto";

import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import argon2 from "argon2";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { ZodError } from "zod";

import { loginSchema, registerSchema } from "./schemas.js";
import { MemoryAuthStore, toPublicUser } from "./store.js";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_MAX_AGE_SECONDS = SESSION_TTL_MS / 1000;
const CSRF_MAX_AGE_SECONDS = 15 * 60;

export interface BuildAppOptions {
  cookieSecret: string;
  webOrigins: string[];
  logger?: boolean;
  store?: MemoryAuthStore;
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function validationResponse(error: ZodError) {
  return {
    message: "Lütfen işaretli alanları kontrol edin.",
    errors: error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  };
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const store = options.store ?? new MemoryAuthStore();
  const sessionCookieName = "auth_session";
  const csrfCookieName = "auth_csrf";
  const cookieBase = {
    path: "/",
    httpOnly: true,
    secure: "auto" as const,
    sameSite: "strict" as const,
  };

  const app = Fastify({
    bodyLimit: 16 * 1024,
    trustProxy: false,
    logger:
      options.logger === false
        ? false
        : {
            level: "info",
            redact: {
              paths: [
                "req.headers.authorization",
                "req.headers.cookie",
                "res.headers.set-cookie",
              ],
              censor: "[REDACTED]",
            },
          },
  });

  await app.register(cookie, { secret: options.cookieSecret });
  await app.register(cors, {
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
    origin(origin, callback) {
      callback(null, !origin || options.webOrigins.includes(origin));
    },
  });
  await app.register(helmet, {
    contentSecurityPolicy: false,
    global: true,
  });
  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: "1 minute",
  });

  const dummyPasswordHash = await argon2.hash(
    randomBytes(32).toString("base64url"),
    {
      type: argon2.argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    },
  );

  function setSessionCookie(reply: FastifyReply, token: string) {
    reply.setCookie(sessionCookieName, token, {
      ...cookieBase,
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  }

  function clearSessionCookie(reply: FastifyReply) {
    reply.clearCookie(sessionCookieName, cookieBase);
  }

  function revokeCurrentSession(request: FastifyRequest) {
    const token = request.cookies[sessionCookieName];
    if (token) store.deleteSession(token);
  }

  function issueSession(request: FastifyRequest, reply: FastifyReply, userId: string) {
    revokeCurrentSession(request);
    setSessionCookie(reply, store.createSession(userId, SESSION_TTL_MS));
  }

  async function verifyCsrf(request: FastifyRequest, reply: FastifyReply) {
    const requestOrigin = request.headers.origin;
    if (requestOrigin && !options.webOrigins.includes(requestOrigin)) {
      return reply.code(403).send({ message: "İstek doğrulanamadı." });
    }

    const header = request.headers["x-csrf-token"];
    const signedCookie = request.cookies[csrfCookieName];
    if (typeof header !== "string" || !signedCookie) {
      return reply.code(403).send({ message: "Güvenlik doğrulaması eksik." });
    }

    const unsignedCookie = request.unsignCookie(signedCookie);
    if (
      !unsignedCookie.valid ||
      !unsignedCookie.value ||
      !safeEqual(header, unsignedCookie.value)
    ) {
      return reply.code(403).send({ message: "Güvenlik doğrulaması geçersiz." });
    }
  }

  app.addHook("onSend", async (request, reply) => {
    if (request.url.startsWith("/api/auth/")) {
      void reply.header("cache-control", "no-store");
    }
  });

  app.get("/health", () => ({ status: "ok" }));

  app.get(
    "/api/auth/csrf",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (_request, reply) => {
      const csrfToken = randomBytes(32).toString("base64url");
      reply.setCookie(csrfCookieName, csrfToken, {
        ...cookieBase,
        maxAge: CSRF_MAX_AGE_SECONDS,
        signed: true,
      });
      return { csrfToken };
    },
  );

  app.post(
    "/api/auth/register",
    {
      preHandler: verifyCsrf,
      config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = registerSchema.parse(request.body);

      if (store.findUserByEmail(input.email)) {
        return reply.code(409).send({ message: "Bu e-posta zaten kullanımda." });
      }

      const passwordHash = await argon2.hash(input.password, {
        type: argon2.argon2id,
        memoryCost: 19_456,
        timeCost: 2,
        parallelism: 1,
      });
      const user = store.createUser({
        name: input.name,
        email: input.email,
        passwordHash,
      });

      if (!user) {
        return reply.code(409).send({ message: "Bu e-posta zaten kullanımda." });
      }

      issueSession(request, reply, user.id);
      return reply.code(201).send({ user: toPublicUser(user) });
    },
  );

  app.post(
    "/api/auth/login",
    {
      preHandler: verifyCsrf,
      config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = loginSchema.parse(request.body);
      const user = store.findUserByEmail(input.email);
      const passwordMatches = await argon2.verify(
        user?.passwordHash ?? dummyPasswordHash,
        input.password,
      );

      if (!user || !passwordMatches) {
        return reply.code(401).send({ message: "E-posta veya parola hatalı." });
      }

      issueSession(request, reply, user.id);
      return { user: toPublicUser(user) };
    },
  );

  app.get("/api/auth/me", async (request, reply) => {
    const token = request.cookies[sessionCookieName];
    const user = token ? store.findUserBySessionToken(token) : undefined;

    if (!user) {
      clearSessionCookie(reply);
      return reply.code(401).send({ message: "Oturum bulunamadı." });
    }

    return { user: toPublicUser(user) };
  });

  app.post(
    "/api/auth/logout",
    { preHandler: verifyCsrf },
    async (request, reply) => {
      revokeCurrentSession(request);
      clearSessionCookie(reply);
      reply.clearCookie(csrfCookieName, cookieBase);
      return reply.code(204).send();
    },
  );

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({ message: "Kaynak bulunamadı." });
  });

  app.setErrorHandler(async (error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send(validationResponse(error));
    }

    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode === 429) {
      return reply
        .code(429)
        .send({ message: "Çok fazla deneme yaptınız. Lütfen biraz bekleyin." });
    }

    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({ message: "İstek işlenemedi." });
    }

    request.log.error({ err: error }, "Unhandled request error");
    return reply.code(500).send({ message: "Beklenmeyen bir hata oluştu." });
  });

  const cleanupTimer = setInterval(() => {
    store.deleteExpiredSessions();
  }, 15 * 60 * 1000);
  cleanupTimer.unref();
  app.addHook("onClose", () => clearInterval(cleanupTimer));

  return app;
}
