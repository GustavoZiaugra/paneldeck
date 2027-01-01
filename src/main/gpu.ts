import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AppLogger } from './store';

const execFileAsync = promisify(execFile);
const REG_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
const HIGH_PERFORMANCE_VALUE = 'GpuPreference=2;';
const TIMEOUT_MS = 5000;

async function reg(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('reg.exe', args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: TIMEOUT_MS,
  });
  return stdout;
}

/**
 * Register PanelDeck under Windows "Graphics settings" as high performance so
 * laptops with hybrid graphics use the dedicated GPU for the panel views.
 */
export async function syncGpuPreference(
  enabled: boolean,
  exePath: string,
  logger: AppLogger,
): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  try {
    let current: string | null = null;
    try {
      const stdout = await reg(['query', REG_KEY, '/v', exePath]);
      current = stdout.match(/REG_SZ\s+([^\r\n]+)/i)?.[1]?.trim() ?? null;
    } catch {
      current = null;
    }
    if (enabled) {
      if (current === HIGH_PERFORMANCE_VALUE) return true;
      await reg(['add', REG_KEY, '/v', exePath, '/t', 'REG_SZ', '/d', HIGH_PERFORMANCE_VALUE, '/f']);
      logger.info('gpu', `high performance GPU preference set (${exePath})`);
    } else if (current !== null) {
      await reg(['delete', REG_KEY, '/v', exePath, '/f']);
      logger.info('gpu', `GPU preference removed (${exePath})`);
    }
    return true;
  } catch (error) {
    logger.warn('gpu', `failed to update Windows GPU preference: ${String(error)}`);
    return false;
  }
}
