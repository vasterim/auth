import { randomBytes } from "node:crypto";

import { buildApp } from "./app.js";

const app = await buildApp({
  cookieSecret: randomBytes(48).toString("base64url"),
  webOrigins: ["http://localhost:3000"],
});

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "Graceful shutdown started");
  await app.close();
  process.exit(0);
};

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ host: "127.0.0.1", port: 4000 });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
