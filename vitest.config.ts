import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Browser-only glue (WebGL, Web Audio, DOM wiring) is exercised by
      // running the app; the logic it calls is covered by unit tests.
      exclude: [
        'src/**/*.test.ts',
        'src/main.ts',
        'src/app/App.ts',
        'src/render/Stage.ts',
        'src/audio/AudioEngine.ts',
        'src/audio/DemoPerformer.ts',
        'src/audio/OfflinePreview.ts',
        'src/ui/Hud.ts',
        'src/ui/Toasts.ts',
        'src/sculpture/Sparks.ts',
      ],
      thresholds: { lines: 90, functions: 90, branches: 80, statements: 90 },
    },
  },
});
