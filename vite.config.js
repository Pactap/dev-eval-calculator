import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { APP_VERSION } from './src/version.js';

// Relative base on build so the app works from a GitHub Pages project subpath
// (https://<user>.github.io/<repo>/); root base in dev to keep HMR simple.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [react(), {
    name: 'release-version',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: APP_VERSION }) });
    },
  }],
  server: {
    port: 3000,
    // Windows can lock concurrent test downloads while the dev server watches them.
    watch: { ignored: ['**/.e2e/**'] },
    open: true,
  },
}));
