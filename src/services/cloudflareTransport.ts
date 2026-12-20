import type { UserAccount } from '../types/domain';
import { ApiError, registerApiTransport, setAuthToken } from './api';

interface CloudflareAuthResponse {
  token: string;
  expiresAt: string;
  user: { id: string; email: string; displayName: string };
  business: { id: string; name: string; role: string; currency: string; timezone: string };
  businesses?: Array<{ id: string; name: string; role: string }>;
}

function getApiBaseUrl(): string {
  const value = import.meta.env.VITE_CLOUDFLARE_API_URL?.trim();
  if (!value || !/^https:\/\//i.test(value)) {
    throw new ApiError('Cloudflare API URL is not configured for this build.', 503);
  }
  return value.replace(/\/+$/, '');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const token = (await import('./api')).getAuthToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers, cache: 'no-store' });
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
  registerApiTransport(async <T,>(path: string, options: RequestInit, _sessionUser: UserAccount | null) => {
    return request<T>(`/api${path.startsWith('/') ? path : `/${path}`}`, options);
  });
}

export async function cloudflareLogin(email: string, password: string): Promise<CloudflareAuthResponse> {
  const result = await request<CloudflareAuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAuthToken(result.token);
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
  setAuthToken(result.token);
  return result;
}

export async function cloudflareMe<T>(): Promise<T> {
  return request<T>('/api/auth/me');
}

export async function cloudflareLogout(): Promise<void> {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken(null);
  }
}
