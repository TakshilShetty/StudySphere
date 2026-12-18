/**
 * The single place the client talks to the API.
 *
 * The session token is held in memory and mirrored to localStorage so a reload
 * keeps the user signed in. Nothing secret is stored: the token is a bearer
 * credential the server validates on every request, and the client never
 * decides its own role — `role` always comes from GET /api/auth/me.
 */

const TOKEN_KEY = 'studysphere.token';

let token: string | null = null;
try {
  token = localStorage.getItem(TOKEN_KEY);
} catch {
  token = null; // private browsing with storage disabled
}

export function getToken() {
  return token;
}

export function setToken(value: string | null) {
  token = value;
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: the session simply does not survive a reload */
  }
}

/** An API failure carrying the server's status, message and field errors. */
export class ApiError extends Error {
  status: number;
  errors?: Record<string, string>;
  payload?: unknown;

  constructor(message: string, status: number, errors?: Record<string, string>, payload?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.payload = payload;
  }

  /** True when the browser could not reach the server at all. */
  get isOffline() {
    return this.status === 0;
  }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown; raw?: boolean };

async function call<T>(path: string, options: Options = {}): Promise<T> {
  const { body, raw, headers, ...rest } = options;
  const init: RequestInit = { ...rest, headers: { Accept: 'application/json', ...(headers as Record<string, string>) } };

  if (body instanceof FormData) {
    init.body = body; // the browser sets the multipart boundary itself
  } else if (body !== undefined) {
    init.headers = { ...(init.headers as Record<string, string>), 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  if (token) init.headers = { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` };

  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError('Could not reach StudySphere. Check your connection and try again.', 0);
  }

  if (raw) {
    if (!response.ok) throw new ApiError('That file could not be opened.', response.status);
    return response as unknown as T;
  }

  let payload: any = null;
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    payload = await response.json().catch(() => null);
  }

  if (!response.ok) {
    // A 401 means the session is gone; clear it so the UI redirects to sign-in.
    if (response.status === 401) setToken(null);
    throw new ApiError(
      payload?.message || `Request failed (${response.status})`,
      response.status,
      payload?.errors,
      payload
    );
  }

  return (payload?.data ?? payload) as T;
}

export const api = {
  get: <T>(path: string, options?: Options) => call<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Options) => call<T>(path, { ...options, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, options?: Options) => call<T>(path, { ...options, method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown, options?: Options) => call<T>(path, { ...options, method: 'PUT', body }),
  delete: <T>(path: string, options?: Options) => call<T>(path, { ...options, method: 'DELETE' }),
};

/**
 * Fetches a protected file as a blob URL, so a PDF can be previewed in an
 * iframe even when downloads require a signed-in session. Remember to revoke
 * the URL when the preview closes.
 */
export async function fetchFileUrl(materialId: string, mode: 'preview' | 'download' = 'preview') {
  const response = await call<Response>(`/materials/${materialId}/${mode}`, { raw: true });
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/** Triggers a browser download without losing the Authorization header. */
export async function downloadMaterial(materialId: string, filename: string) {
  const url = await fetchFileUrl(materialId, 'download');
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'material';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before releasing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
