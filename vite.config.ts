import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages serves this project at https://<user>.github.io/evenly-research-survey/,
// so production builds need that sub-path as their base. `npm run preview` serves the built files, so it uses the same base. The dev server and tests keep "/".
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/evenly-research-survey/' : '/',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'apps-script/**/*.test.mjs'],
  },
}));
