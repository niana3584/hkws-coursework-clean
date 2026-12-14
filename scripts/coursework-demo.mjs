import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const action = process.argv[2] || 'dev';
const env = { ...process.env, VITE_COURSEWORK_DEMO: 'true' };
if (action === 'build') {
  const result = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-b'], { stdio: 'inherit', env });
  if (result.status !== 0) process.exit(result.status || 1);
}
const vite = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js');
const args = action === 'build' ? ['build'] : [];
const result = spawnSync(process.execPath, [vite, ...args, ...process.argv.slice(3)], { stdio: 'inherit', env });
process.exit(result.status || 0);
