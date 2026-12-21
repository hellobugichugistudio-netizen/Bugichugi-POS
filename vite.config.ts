import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const ROOT_DIR = process.cwd();

export default defineConfig(() => {
  // Cloudflare Pages previews use the clean D1 backend. Vercel remains on the
  // established Firebase production/preview backend until a production cutover is approved.
  const backendProvider = process.env.VITE_POS_BACKEND || (process.env.VERCEL_ENV ? 'firebase' : 'cloudflare');
  const authContextModule = path.resolve(ROOT_DIR, backendProvider === 'firebase' ? 'src/context/AuthContext.firebase.tsx' : 'src/context/AuthContext.tsx');
  const authPagesModule = path.resolve(ROOT_DIR, backendProvider === 'firebase' ? 'src/pages/auth/AuthPages.firebase.tsx' : 'src/pages/auth/AuthPages.tsx');
  return {
    define: {
      'import.meta.env.VERCEL_ENV': JSON.stringify(process.env.VERCEL_ENV ?? ''),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/firebase')) return 'vendor-firebase';
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            if (id.includes('node_modules/react')) return 'vendor-react';
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: [
        { find: /^(?:\.\.?\/)*context\/AuthContext$/, replacement: authContextModule },
        { find: /^(?:\.\.?\/)*pages\/auth\/AuthPages$/, replacement: authPagesModule },
        {
          find: '@',
          replacement: path.resolve(ROOT_DIR, '.'),
        },
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
