import { defineConfig } from 'vitest/config';

// Vitest's bundled Vite does not know node:sqlite (added in Node 22) as a builtin
// and tries to resolve a bare "sqlite" package. Replace it with a tiny shim that
// asks Node for the real builtin at runtime.
const VIRTUAL_ID = '\0campus-flow-node-sqlite';

export default defineConfig({
  plugins: [
    {
      name: 'campus-flow-node-sqlite',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'node:sqlite' || id === 'sqlite') return VIRTUAL_ID;
        return null;
      },
      load(id) {
        if (id !== VIRTUAL_ID) return null;
        return [
          "const sqlite = process.getBuiltinModule('node:sqlite');",
          'export const DatabaseSync = sqlite.DatabaseSync;',
          'export const StatementSync = sqlite.StatementSync;',
          'export default sqlite;',
        ].join('\n');
      },
    },
  ],
  test: {
    environment: 'node',
    pool: 'forks',
  },
});
