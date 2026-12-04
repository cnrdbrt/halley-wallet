// Thin client for /admin/*. The session token lives in sessionStorage: it dies with the tab and is
// never sent anywhere but the API as a bearer header (so there is no cookie to ride for CSRF).
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
const KEY = 'halley.admin.token';

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public field?: string) {
    super(message);
  }
}

export const getToken = () => sessionStorage.getItem(KEY);
export const setToken = (t: string | null) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY));

let onUnauthenticated: () => void = () => undefined;
export const setOnUnauthenticated = (fn: () => void) => (onUnauthenticated = fn);

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && token && !path.startsWith('/admin/auth/login')) {
    setToken(null);
    onUnauthenticated();
  }
  if (!res.ok) {
    const err = ((await res.json().catch(() => null)) as { error?: { code: string; message: string; field?: string } } | null)?.error;
    throw new ApiError(err?.code ?? `HTTP_${res.status}`, err?.message ?? 'Something went wrong', res.status, err?.field);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const get = <T>(path: string) => api<T>('GET', path);
export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong — is the API running?');

export type Role = 'OWNER' | 'OPS' | 'SUPPORT' | 'COMPLIANCE' | 'READONLY';
export interface Admin { id: string; email: string; role: Role }
export const can = (admin: Admin | null | undefined, ...roles: Role[]) => !!admin && roles.includes(admin.role);
