import type { UserAccount } from '../types/domain';
import { ApiError, getActiveSessionUser, getAuthToken, registerApiTransport, setAuthToken } from './api';

interface CloudflareAuthResponse {
  token?: string;
  expiresAt: string;
  user: { id: string; email: string; displayName: string; phone?: string; emailVerified?: boolean; createdAt?: string };
  business: { id: string; name: string; role: string; currency: string; timezone: string };
  businesses?: Array<{ id: string; name: string; role: string }>;
  emailVerified?: boolean;
}

function getApiBaseUrl(): string {
  const value = import.meta.env.VITE_CLOUDFLARE_API_URL?.trim();
  // Cloudflare Pages preview proxies /api/* on the same origin. A build-time
  // API URL is optional there, avoiding a broken preview when only the Pages
  // Function's CLOUDFLARE_API_URL runtime binding is configured.
  if (!value) return '';
  if (!/^https:\/\//i.test(value)) {
    throw new ApiError('Cloudflare API URL must use HTTPS.', 503);
  }
  return value.replace(/\/+$/, '');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const token = getAuthToken();
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  const activeUser = getActiveSessionUser();
  let storedWorkspaceId: string | null = null;
  try { if (typeof window !== 'undefined') storedWorkspaceId = window.localStorage.getItem('bugichugi_active_workspace'); } catch { storedWorkspaceId = null; }
  const businessId = activeUser?.tenantId || storedWorkspaceId;
  if (businessId && !headers.has('X-Business-ID')) headers.set('X-Business-ID', businessId);

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers, cache: 'no-store', credentials: 'include' });
  } catch {
    throw new ApiError('Could not connect to the Cloudflare POS API.', 0, true);
  }

  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) {
    throw new ApiError(payload.error || `Cloudflare API request failed (${response.status}).`, response.status);
  }
  return payload;
}

export function registerCloudflareTransport(): void {
  registerApiTransport(async <T,>(path: string, options: RequestInit, sessionUser: UserAccount | null) => {
    const headers = new Headers(options.headers);
    if (sessionUser?.tenantId) headers.set('X-Business-ID', sessionUser.tenantId);
    return request<T>(`/api${path.startsWith('/') ? path : `/${path}`}`, { ...options, headers });
  });
}

export async function cloudflareLogin(email: string, password: string): Promise<CloudflareAuthResponse> {
  const result = await request<CloudflareAuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (result.token) setAuthToken(result.token);
  return result;
}

export async function cloudflareRegister(input: {
  email: string;
  password: string;
  displayName: string;
  businessName: string;
  businessType?: string;
}): Promise<CloudflareAuthResponse> {
  const result = await request<CloudflareAuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (result.token) setAuthToken(result.token);
  return result;
}

export async function cloudflareMe<T>(): Promise<T> {
  return request<T>('/api/auth/me');
}

export async function cloudflareRefreshSession(): Promise<{ ok: boolean; expiresAt: string }> {
  const result = await request<{ ok: boolean; expiresAt: string; token?: string }>('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (result.token) setAuthToken(result.token);
  return { ok: result.ok, expiresAt: result.expiresAt };
}


export async function cloudflareBootstrap(input: {
  bootstrapToken: string;
  email: string;
  password: string;
  displayName: string;
  businessName: string;
  businessType?: string;
  phone?: string;
  address?: string;
}): Promise<CloudflareAuthResponse> {
  const { bootstrapToken, ...body } = input;
  const result = await request<CloudflareAuthResponse>('/api/auth/bootstrap', {
    method: 'POST',
    headers: { Authorization: `Bootstrap ${bootstrapToken}` },
    body: JSON.stringify(body),
  });
  if (result.token) setAuthToken(result.token);
  return result;
}

export async function cloudflareGoogleNonce(): Promise<{ nonce: string; expiresAt: string }> {
  return request<{ nonce: string; expiresAt: string }>('/api/auth/google/nonce', { method: 'POST' });
}

export async function cloudflareGoogleLogin(input: {
  credential: string;
  nonce: string;
  emailHint?: string;
}): Promise<CloudflareAuthResponse> {
  const result = await request<CloudflareAuthResponse>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (result.token) setAuthToken(result.token);
  return result;
}

export async function cloudflareHealth(): Promise<{ ok: boolean; service?: string }> {
  return request<{ ok: boolean; service?: string }>('/api/health');
}

export async function cloudflareSelectWorkspace(businessId: string): Promise<void> {
  await request('/api/workspaces/select', {
    method: 'POST',
    body: JSON.stringify({ businessId }),
  });
}


export async function cloudflareLogout(): Promise<void> {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken(null);
  }
}
