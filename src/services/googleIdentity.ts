import { ApiError } from './api';
import { cloudflareGoogleNonce } from './cloudflareTransport';

interface GoogleCredentialResponse {
  credential?: string;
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
  renderButton(parent: HTMLElement, options: {
    type?: 'standard' | 'icon';
    theme?: 'outline' | 'filled_blue' | 'filled_black';
    size?: 'large' | 'medium' | 'small';
    text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
    shape?: 'rectangular' | 'pill' | 'circle' | 'square';
    width?: number;
    logo_alignment?: 'left' | 'center';
  }): void;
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
      else {
        googleScriptPromise = null;
        reject(new ApiError('Google Identity Services did not initialize.', 503));
      }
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

/**
 * Mount Google's official sign-in button. Unlike the One Tap prompt API,
 * renderButton opens the account chooser from a direct user click and works
 * when One Tap/FedCM prompts are unavailable or suppressed by the browser.
 */
export function mountGoogleSignInButton(
  container: HTMLElement,
  onCredential: (result: { credential: string; nonce: string }) => void,
  onError: (error: Error) => void,
): () => void {
  let active = true;

  void (async () => {
    try {
      const clientId = getGoogleClientId();
      const { nonce } = await cloudflareGoogleNonce();
      await loadGoogleIdentity();
      if (!active) return;

      const google = window.google?.accounts?.id;
      if (!google) throw new ApiError('Google Identity Services is unavailable.', 503);

      google.initialize({
        client_id: clientId,
        nonce,
        auto_select: false,
        cancel_on_tap_outside: true,
        context: 'signin',
        callback: (response) => {
          if (!active) return;
          if (!response.credential) {
            onError(new ApiError('Google did not return a valid ID token.', 401));
            return;
          }
          onCredential({ credential: response.credential, nonce });
        },
      });

      const width = Math.max(200, Math.min(400, Math.floor(container.getBoundingClientRect().width || 360)));
      google.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width,
      });
    } catch (error) {
      if (active) onError(error instanceof Error ? error : new ApiError('Google sign-in could not be initialized.', 503));
    }
  })();

  return () => {
    active = false;
    container.replaceChildren();
  };
}
