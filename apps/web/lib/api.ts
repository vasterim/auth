export interface User {
  id: string;
  name: string;
  email: string;
}

interface AuthResponse {
  user: User;
}

interface ErrorResponse {
  message?: string;
  errors?: Array<{ field: string; message: string }>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, payload: ErrorResponse) {
    super(payload.message ?? "İstek tamamlanamadı.");
    this.name = "ApiError";
    this.status = status;
    this.fields = Object.fromEntries(
      (payload.errors ?? []).map((error) => [error.field, error.message]),
    );
  }
}

async function parseJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T & ErrorResponse;
  if (!response.ok) throw new ApiError(response.status, payload);
  return payload;
}

async function getCsrfToken() {
  const response = await fetch("/api/auth/csrf", {
    cache: "no-store",
    credentials: "same-origin",
  });
  const payload = await parseJson<{ csrfToken: string }>(response);
  return payload.csrfToken;
}

async function postWithCsrf<T>(path: string, body?: unknown): Promise<T> {
  const csrfToken = await getCsrfToken();
  const response = await fetch(path, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      "x-csrf-token": csrfToken,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  if (response.status === 204) return undefined as T;
  return parseJson<T>(response);
}

export async function register(input: { name: string; email: string; password: string }) {
  return postWithCsrf<AuthResponse>("/api/auth/register", input);
}

export async function login(input: { email: string; password: string }) {
  return postWithCsrf<AuthResponse>("/api/auth/login", input);
}

export async function getCurrentUser() {
  const response = await fetch("/api/auth/me", {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (response.status === 401) return null;
  return (await parseJson<AuthResponse>(response)).user;
}

export async function logout() {
  await postWithCsrf<void>("/api/auth/logout");
}
