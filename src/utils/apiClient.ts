// Strictly in-memory session token storage (no localStorage / sessionStorage persistence)
let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function clearAuthToken(): void {
  inMemoryToken = null;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(input, {
    ...init,
    headers,
  });

  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const isAuthPublicEndpoint =
    urlStr.includes('/api/vps/auth/login') ||
    urlStr.includes('/api/vps/auth/setup') ||
    urlStr.includes('/api/vps/auth/challenge') ||
    urlStr.includes('/api/vps/auth/status');

  if (response.status === 401 && !isAuthPublicEndpoint) {
    clearAuthToken();
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
  }

  return response;
}
