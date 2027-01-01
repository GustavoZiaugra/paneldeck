import { build } from 'esbuild';
import { rmSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'out');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(path.join(outDir, 'main'), { recursive: true });
mkdirSync(path.join(outDir, 'preload'), { recursive: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: false,
  external: ['electron'],
  logLevel: 'info',
};

await Promise.all([
  build({
    ...common,
    entryPoints: [path.join(root, 'src/main/index.ts')],
    outfile: path.join(outDir, 'main/index.js'),
  }),
  build({
    ...common,
    entryPoints: [path.join(root, 'src/preload/index.ts')],
    outfile: path.join(outDir, 'preload/index.js'),
  }),
  build({
    ...common,
    entryPoints: [path.join(root, 'src/preload/panel.ts')],
    outfile: path.join(outDir, 'preload/panel.js'),
  }),
]);

const viteBin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'vite.cmd' : 'vite');
execFileSync(viteBin, ['build'], { cwd: root, stdio: 'inherit' });

console.log('\nBuild complete -> out/');
