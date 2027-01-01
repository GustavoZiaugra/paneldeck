import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronBin = path.join(
  root,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron.cmd' : 'electron',
);
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'paneldeck-smoke-'));

const child = spawn(electronBin, ['.', '--no-sandbox', '--disable-gpu'], {
  cwd: root,
  env: {
    ...process.env,
    PANELDECK_SMOKE_USER_DATA: userData,
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
let finished = false;
const timeout = setTimeout(() => {
  fail(new Error('Timed out waiting for a panel to mount'));
}, 30_000);
timeout.unref?.();

function cleanup() {
  clearTimeout(timeout);
  try {
    fs.rmSync(userData, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

function fail(error) {
  if (finished) return;
  finished = true;
  console.error(`Smoke test failed: ${error.message}`);
  if (output) console.error(output);
  try {
    child.kill('SIGKILL');
  } catch {
    /* ignore */
  }
  cleanup();
  process.exit(1);
}

function attach(stream, target) {
  stream.on('data', (chunk) => {
    const text = chunk.toString();
    output += text;
    target.write(text);
  });
}

attach(child.stdout, process.stdout);
attach(child.stderr, process.stderr);

child.on('exit', (code, signal) => {
  if (finished) return;
  finished = true;
  clearTimeout(timeout);
  console.error(`Smoke test failed: Electron exited before mounting a panel (code=${code}, signal=${signal})`);
  if (output) console.error(output);
  cleanup();
  process.exit(1);
});

child.on('error', (error) => fail(error));

// The startup crash happened inside PanelManager.mount(), before this log line.
const onData = (chunk) => {
  const text = chunk.toString();
  if (!text.includes('[PANEL]') || !text.includes('mounted')) return;
  child.stdout.off('data', onData);
  setTimeout(() => {
    if (finished) return;
    if (child.exitCode !== null) {
      fail(new Error(`Electron exited after mounting a panel (code=${child.exitCode})`));
      return;
    }
    finished = true;
    clearTimeout(timeout);
    console.log('\nSmoke test passed: app stayed running after mounting panels.');
    child.kill('SIGTERM');
    const force = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
      cleanup();
      process.exit(0);
    }, 2_000);
    force.unref?.();
    child.once('exit', () => {
      clearTimeout(force);
      cleanup();
      process.exit(0);
    });
  }, 750);
};
child.stdout.on('data', onData);
