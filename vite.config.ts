import { defineConfig } from 'vite';

/**
 * `npm run build` makes the production site in dist/.
 * `npm run build:artifact` makes a relative-path, unminified build for
 * hosting under a sub-path (such as a Claude artifact), where the published
 * code should stay readable.
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'artifact' ? './' : '/',
  build: {
    target: 'es2022',
    sourcemap: mode !== 'artifact',
    minify: mode !== 'artifact',
    outDir: mode === 'artifact' ? 'dist-artifact' : 'dist',
    // three.js alone is ~600 kB minified; that's expected, so raise the warning.
    chunkSizeWarningLimit: 900,
  },
}));
