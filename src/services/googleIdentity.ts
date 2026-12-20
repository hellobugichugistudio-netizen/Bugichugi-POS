import { ApiError } from './api';
import { cloudflareGoogleNonce } from './cloudflareTransport';

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

interface GooglePromptNotification {
  isNotDisplayed(): boolean;
  isSkippedMoment(): boolean;
  isDismissedMoment(): boolean;
  getNotDisplayedReason?(): string;
  getSkippedReason?(): string;
}

interface GoogleIdentityApi {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    context?: 'signin' | 'signup' | 'use';
  }): void;
  prompt(callback?: (notification: GooglePromptNotification) => void): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

let googleScriptPromise: Promise<void> | null = null;

function getGoogleClientId(): string {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if (!clientId) throw new ApiError('Google sign-in is not configured for this staging preview.', 503);
  return clientId;
}

function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;
  googleScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity="true"]');
    const script = existing || document.createElement('script');
    const cleanup = () => {
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const onLoad = () => {
      cleanup();
      if (window.google?.accounts?.id) resolve();
      else reject(new ApiError('Google Identity Services did not initialize.', 503));
    };
    const onError = () => {
      cleanup();
      googleScriptPromise = null;
      reject(new ApiError('Could not load Google Identity Services.', 503, true));
    };
    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
    if (!existing) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = 'true';
      document.head.appendChild(script);
    }
  });
  return googleScriptPromise;
}

export async function requestGoogleCredential(): Promise<{ credential: string; nonce: string }> {
  const clientId = getGoogleClientId();
  const { nonce } = await cloudflareGoogleNonce();
  await loadGoogleIdentity();
  const google = window.google?.accounts?.id;
  if (!google) throw new ApiError('Google Identity Services is unavailable.', 503);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => finish(new ApiError('Google sign-in timed out. Please try again.', 408)), 60000);
    const finish = (error?: Error, value?: { credential: string; nonce: string }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (error) reject(error);
      else if (value) resolve(value);
      else reject(new ApiError('Google sign-in did not return a credential.', 401));
    };

    google.initialize({
      client_id: clientId,
      nonce,
      auto_select: false,
      cancel_on_tap_outside: true,
      context: 'signin',
      callback: (response) => {
        if (!response.credential) {
          finish(new ApiError('Google did not return a valid ID token.', 401));
          return;
        }
        finish(undefined, { credential: response.credential, nonce });
      },
    });
    google.prompt((notification) => {
      if (notification.isNotDisplayed() || notification.isSkippedMoment() || notification.isDismissedMoment()) {
        const reason = notification.getNotDisplayedReason?.() || notification.getSkippedReason?.() || 'prompt dismissed';
        finish(new ApiError(`Google sign-in prompt unavailable: ${reason}.`, 401));
      }
    });
  });
}
