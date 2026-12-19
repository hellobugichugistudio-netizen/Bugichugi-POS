import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: ['browser', 'module', 'import', 'default'],
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
      '@firebase/auth/dist/esm/index.js': path.resolve(
        import.meta.dirname,
        'node_modules/@firebase/auth/dist/esm/index.js'
      ),
    },
  },
  test: {
    environment: 'jsdom',
    environmentOptions: {
      jsdom: { customExportConditions: ['browser'] },
    },
    include: ['tests/**/*.test.tsx'],
    exclude: ['tests/security_and_persistence.test.ts', 'node_modules', 'dist'],
  },
});
