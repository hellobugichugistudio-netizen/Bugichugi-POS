export interface FirebaseRuntimeEnvironment {
  VITE_FIREBASE_ENV?: string;
  VERCEL_ENV?: string;
}

/**
 * Vercel preview deployments must never connect to the production Firebase project.
 * Local development stays on the production config unless explicitly run with
 * VITE_FIREBASE_ENV=staging; Vercel production remains on the production config.
 */
export function isStagingFirebaseEnvironment(env: FirebaseRuntimeEnvironment): boolean {
  return env.VITE_FIREBASE_ENV === 'staging' || env.VERCEL_ENV === 'preview';
}
