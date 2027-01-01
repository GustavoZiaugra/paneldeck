import { build, context } from 'esbuild';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  logLevel: 'info',
};

const server = await createServer({ configFile: path.join(root, 'vite.config.ts') });
await server.listen();
const address = server.httpServer?.address();
const port = typeof address === 'object' && address ? address.port : 5173;
const devUrl = `http://localhost:${port}`;

const mainCtx = await context({
  ...common,
  entryPoints: [path.join(root, 'src/main/index.ts')],
  outfile: path.join(root, 'out/main/index.js'),
});
await mainCtx.watch();

const preloadCtx = await context({
  ...common,
  entryPoints: [path.join(root, 'src/preload/index.ts')],
  outfile: path.join(root, 'out/preload/index.js'),
});
await preloadCtx.watch();

const panelCtx = await context({
  ...common,
  entryPoints: [path.join(root, 'src/preload/panel.ts')],
  outfile: path.join(root, 'out/preload/panel.js'),
});
await panelCtx.watch();

// Wait briefly for initial esbuild output
await new Promise((resolve) => setTimeout(resolve, 800));

const electronBin = path.join(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron.cmd' : 'electron',
);
const child = spawn(electronBin, ['.'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: devUrl },
});

const shutdown = async () => {
  await Promise.allSettled([mainCtx.dispose(), preloadCtx.dispose(), panelCtx.dispose(), server.close()]);
  process.exit(0);
};
child.on('close', shutdown);
process.on('SIGINT', () => {
  child.kill();
  void shutdown();
});
process.on('SIGTERM', () => {
  child.kill();
  void shutdown();
});
