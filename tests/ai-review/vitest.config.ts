import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig({
  root,
  // The owned test directory has no env files; never load project credentials.
  envDir: path.join(root, 'tests/ai-review'),
  resolve: { alias: { '@config': path.join(root, 'client/src/config'), '@stores': path.join(root, 'client/src/stores') } },
  esbuild: { jsx: 'automatic' },
  // Avoid Vite's default localhost DNS probe under the offline network guard.
  server: { host: '127.0.0.1', hmr: false },
  test: { include: ['tests/ai-review/*.test.ts', 'tests/ai-review/*.test.tsx'], environment: 'node', fileParallelism: false, minWorkers: 1, maxWorkers: 1 },
});
