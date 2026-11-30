// Test-only module hooks: resolve the "@/..." alias to src/, and swap modules
// that need a browser/Next runtime for small stubs. Used by `npm test`.
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(import.meta.dirname, '..');
const STUBS = {
  '@/lib/shopAuth': 'tests/stubs/shopAuth.mjs',
  '@/lib/api': 'tests/stubs/api.mjs',
};

registerHooks({
  resolve(specifier, context, next) {
    if (STUBS[specifier]) return { url: pathToFileURL(path.join(root, STUBS[specifier])).href, shortCircuit: true };
    if (specifier.startsWith('@/')) {
      const base = path.join(root, 'src', specifier.slice(2));
      const file = fs.existsSync(base) ? base : `${base}.js`;
      return { url: pathToFileURL(file).href, format: 'module', shortCircuit: true };
    }
    return next(specifier, context);
  },
});
