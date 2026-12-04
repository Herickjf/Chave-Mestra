export type StoredItem = {
  id: string;
  iv: string;
  ciphertext: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type Me = {
  userId: string;
  email: string;
  kdfSalt: string;
  kdfIterations: number;
  wrappedVaultKey: string;
  wrappedVaultIv: string;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public retryAfter?: number,
  ) {
    super(code);
  }
}

let sessionGeneration = 0;
const expiredListeners = new Set<() => void>();
export function advanceSessionGeneration() {
  sessionGeneration += 1;
}
export function onSessionExpired(listener: () => void) {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

function retryAfterSeconds(value: string | null) {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : undefined;
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const generation = sessionGeneration;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'vaultzero' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (
        response.status === 401 &&
        generation === sessionGeneration &&
        !['/auth/login', '/auth/prelogin', '/auth/register', '/auth/logout'].includes(path)
      ) {
        expiredListeners.forEach((listener) => listener());
      }
      throw new ApiError(
        response.status,
        data.error ?? 'unknown_error',
        retryAfterSeconds(response.headers?.get('Retry-After') ?? null),
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, controller.signal.aborted ? 'request_timeout' : 'network_error');
  } finally {
    clearTimeout(timeout);
  }
}
