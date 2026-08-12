import { randomBytes } from "node:crypto";

import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildApp } from "../src/app.js";

const appOptions = {
  cookieSecret: randomBytes(48).toString("base64url"),
  webOrigins: ["http://localhost:3000"],
  logger: false,
};

class CookieJar {
  readonly #cookies = new Map<string, string>();

  absorb(response: LightMyRequestResponse) {
    const headers = response.headers["set-cookie"];
    const values = Array.isArray(headers) ? headers : headers ? [headers] : [];
    for (const value of values) {
      const pair = value.split(";", 1)[0];
      if (!pair) continue;
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const cookieValue = pair.slice(separator + 1);
      if (cookieValue) this.#cookies.set(name, cookieValue);
      else this.#cookies.delete(name);
    }
  }

  header() {
    return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

async function csrf(jar: CookieJar, instance = app) {
  const response = await instance.inject({ method: "GET", url: "/api/auth/csrf" });
  jar.absorb(response);
  return response.json<{ csrfToken: string }>().csrfToken;
}

let app: Awaited<ReturnType<typeof buildApp>>;

beforeEach(async () => {
  app = await buildApp(appOptions);
});

afterEach(async () => {
  await app.close();
});

describe("authentication flow", () => {
  it("registers a user, creates a session and returns only public fields", async () => {
    const jar = new CookieJar();
    const csrfToken = await csrf(jar);
    const register = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: {
        cookie: jar.header(),
        origin: "http://localhost:3000",
        "x-csrf-token": csrfToken,
      },
      payload: {
        name: "Can Demir",
        email: "CAN@LOCAL.TEST",
        password: "KumSaati.42",
      },
    });
    jar.absorb(register);

    expect(register.statusCode).toBe(201);
    expect(register.json()).toMatchObject({
      user: { name: "Can Demir", email: "can@local.test" },
    });
    expect(register.body).not.toContain("password");

    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: jar.header() },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ user: { name: "THOMAS SARA" } });
  });

  it("rejects missing CSRF proof", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        name: "Thomas Sara",
        email: "inception@local.test",
        password: "smartok",
      },
    });

    expect(response.statusCode).toBe(403);
  });

  it("returns a client error for an empty JSON body", async () => {
    const jar = new CookieJar();
    const csrfToken = await csrf(jar);
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: {
        cookie: jar.header(),
        "content-type": "application/json",
        "x-csrf-token": csrfToken,
      },
      payload: "",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ message: "İstek işlenemedi." });
  });

  it("rejects weak registration data", async () => {
    const jar = new CookieJar();
    const csrfToken = await csrf(jar);
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { cookie: jar.header(), "x-csrf-token": csrfToken },
      payload: { name: "A", email: "wrong", password: "short" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toHaveProperty("errors");
  });

  it("accepts an 8-character password and rejects a 7-character password", async () => {
    const acceptedJar = new CookieJar();
    const acceptedToken = await csrf(acceptedJar);
    const accepted = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { cookie: acceptedJar.header(), "x-csrf-token": acceptedToken },
      payload: {
        name: "Mert Kaya",
        email: "mert@local.test",
        password: "Ab12!xyz",
      },
    });
    expect(accepted.statusCode).toBe(201);

    const rejectedJar = new CookieJar();
    const rejectedToken = await csrf(rejectedJar);
    const rejected = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { cookie: rejectedJar.header(), "x-csrf-token": rejectedToken },
      payload: {
        name: "Selin Kaya",
        email: "selin@local.test",
        password: "Ab1!xyz",
      },
    });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json()).toMatchObject({
      errors: [{ field: "password", message: "Parola en az 8 karakter olmalı." }],
    });
  });

  it("logs in, rejects a wrong password, then logs out", async () => {
    const jar = new CookieJar();
    let csrfToken = await csrf(jar);
    const register = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { cookie: jar.header(), "x-csrf-token": csrfToken },
      payload: {
        name: "Ece Yalın",
        email: "ece@local.test",
        password: "MaviDefter.19",
      },
    });
    jar.absorb(register);

    const wrongPassword = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { cookie: jar.header(), "x-csrf-token": csrfToken },
      payload: { email: "ece@local.test", password: "yanlis-parola" },
    });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual({ message: "E-posta veya parola hatalı." });

    csrfToken = await csrf(jar);
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { cookie: jar.header(), "x-csrf-token": csrfToken },
      payload: {
        email: "ece@local.test",
        password: "MaviDefter.19",
      },
    });
    jar.absorb(login);
    expect(login.statusCode).toBe(200);

    csrfToken = await csrf(jar);
    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie: jar.header(), "x-csrf-token": csrfToken },
    });
    jar.absorb(logout);
    expect(logout.statusCode).toBe(204);

    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: jar.header() },
    });
    expect(me.statusCode).toBe(401);
  });

  it("does not allow an email address to be registered twice", async () => {
    const firstJar = new CookieJar();
    const firstToken = await csrf(firstJar);
    await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { cookie: firstJar.header(), "x-csrf-token": firstToken },
      payload: {
        name: "Arda Acar",
        email: "ortak@local.test",
        password: "KuzeyRuzgari.8",
      },
    });

    const secondJar = new CookieJar();
    const secondToken = await csrf(secondJar);
    const duplicate = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { cookie: secondJar.header(), "x-csrf-token": secondToken },
      payload: {
        name: "Bora Acar",
        email: "ortak@local.test",
        password: "GuneyRuzgari.9",
      },
    });

    expect(duplicate.statusCode).toBe(409);
  });
});
