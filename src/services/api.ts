import type { UserAccount } from '../types/domain';

// Session token stored strictly in JS memory (never localStorage or sessionStorage)
let inMemoryToken: string | null = null;
let activeSessionUser: UserAccount | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setActiveSessionUser(user: UserAccount | null): void {
  activeSessionUser = user;
}

export function getActiveSessionUser(): UserAccount | null {
  return activeSessionUser;
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function isRetryableApiError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.isNetworkError || error.status === 408 || error.status === 425 || error.status === 429 || error.status >= 500;
}

export type ApiTransportDelegate = <T>(
  path: string,
  options: RequestInit,
  sessionUser: UserAccount | null
) => Promise<T>;

let transportDelegate: ApiTransportDelegate | null = null;

export function registerApiTransport(delegate: ApiTransportDelegate): void {
  transportDelegate = delegate;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!transportDelegate) {
    throw new ApiError('API transport is not initialized.', 503, true);
  }
  return transportDelegate<T>(path, options, activeSessionUser);
}
