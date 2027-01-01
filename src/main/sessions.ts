import { app, session, Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AppLogger } from './store';
import { isLoopbackOrHttps } from '../shared/url';

const SESSION_COOKIE_DAYS = 30;
const SESSION_COOKIE_SECONDS = SESSION_COOKIE_DAYS * 24 * 60 * 60;

// Permissions that browser panels may use without prompting. Everything else is denied.
const ALLOWED_REQUEST_PERMISSIONS = new Set([
  'fullscreen',
  'pointerLock',
  'clipboard-sanitized-write',
  'notifications',
  'storage-access',
]);
const ALLOWED_CHECK_PERMISSIONS = new Set([
  'fullscreen',
  'pointerLock',
  'clipboard-sanitized-write',
  'notifications',
  'storage-access',
]);
const DENIED_CHECK_PERMISSIONS = new Set([
  'openExternal',
  'geolocation',
  'media',
  'midi',
  'midiSysex',
  'clipboard-read',
  'display-capture',
  'window-management',
  'local-fonts',
  'speaker-selection',
  'hid',
  'serial',
  'usb',
  'fileSystem',
]);

function platformToken(): string {
  if (process.platform === 'darwin') return 'Macintosh; Intel Mac OS X 10_15_7';
  if (process.platform === 'linux') return 'X11; Linux x86_64';
  return 'Windows NT 10.0; Win64; x64';
}

function chromeMajor(): string {
  return (process.versions.chrome ?? '140.0.0.0').split('.')[0];
}

export function chromeUserAgent(): string {
  const major = chromeMajor();
  return `Mozilla/5.0 (${platformToken()}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

function platformName(): string {
  if (process.platform === 'darwin') return 'macOS';
  if (process.platform === 'linux') return 'Linux';
  return 'Windows';
}

function platformVersion(): string {
  if (process.platform === 'darwin') return '15.0.0';
  if (process.platform === 'linux') return '6.8.0';
  return '10.0.0';
}

function acceptLanguages(): string {
  const locale = app.getLocale() || 'en-US';
  const preferred = app.getPreferredSystemLanguages?.() ?? [];
  return [locale, ...preferred.filter((lang) => lang !== locale)].join(',');
}

function chromeBrands(major: string): Array<{ brand: string; version: string }> {
  const greaseVersions = ['8', '99', '24'];
  const grease = greaseVersions[Number(major) % greaseVersions.length] ?? '99';
  return [
    { brand: 'Not)A;Brand', version: grease },
    { brand: 'Chromium', version: major },
    { brand: 'Google Chrome', version: major },
  ];
}

function brandsHeader(brands: Array<{ brand: string; version: string }>): string {
  return brands.map((b) => `"${b.brand}";v="${b.version}"`).join(', ');
}

function fullVersionList(): Array<{ brand: string; version: string }> {
  const full = process.versions.chrome ?? '140.0.0.0';
  const major = full.split('.')[0];
  return [
    { brand: 'Not)A;Brand', version: '99.0.0.0' },
    { brand: 'Chromium', version: full },
    { brand: 'Google Chrome', version: full },
  ];
}

export class SessionManager {
  private sessions = new Map<string, Session>();
  private readyPromises = new Map<string, Promise<Session>>();
  private hooks: Array<(ses: Session, accountId: string) => Promise<void> | void> = [];
  private acceptChByOrigin = new Map<string, Set<string>>();
  private identityExtensionLoaded = new Set<string>();

  constructor(private logger: AppLogger) {}

  partitionOf(accountId: string): string {
    return `persist:${accountId}`;
  }

  onCreate(hook: (ses: Session, accountId: string) => Promise<void> | void): void {
    this.hooks.push(hook);
  }

  allSessions(): Map<string, Session> {
    return this.sessions;
  }

  has(accountId: string): boolean {
    return this.sessions.has(accountId);
  }

  get(accountId: string): Session {
    const existing = this.sessions.get(accountId);
    if (existing) return existing;

    const ses = session.fromPartition(this.partitionOf(accountId));
    ses.setUserAgent(chromeUserAgent(), acceptLanguages());
    this.attachRequestHeaders(ses);
    this.attachPermissions(ses, accountId);
    ses.setSpellCheckerEnabled(false);
    this.persistSessionCookies(ses, accountId);
    this.sessions.set(accountId, ses);
    this.logger.info('SESSION', `[account=${accountId}] partition=${this.partitionOf(accountId)}`);

    const ready = (async () => {
      await this.loadIdentityExtension(ses, accountId);
      for (const hook of this.hooks) {
        try {
          await hook(ses, accountId);
        } catch (error) {
          this.logger.error('SESSION', `[account=${accountId}] session hook failed: ${String(error)}`);
        }
      }
      return ses;
    })();
    this.readyPromises.set(accountId, ready);
    return ses;
  }

  async ready(accountId: string): Promise<Session> {
    const ses = this.get(accountId);
    const pending = this.readyPromises.get(accountId);
    if (pending) {
      await Promise.race([
        pending.catch(() => undefined),
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 4000);
          timer.unref?.();
        }),
      ]);
    }
    return ses;
  }

  private attachRequestHeaders(ses: Session): void {
    const major = chromeMajor();
    const baseHints: Record<string, string> = {
      'sec-ch-ua': brandsHeader(chromeBrands(major)),
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': `"${platformName()}"`,
    };
    const full = process.versions.chrome ?? '140.0.0.0';
    const highEntropy: Record<string, string> = {
      'sec-ch-ua-arch': process.arch === 'arm64' ? '"arm"' : '"x86"',
      'sec-ch-ua-bitness': '"64"',
      'sec-ch-ua-full-version-list': brandsHeader(fullVersionList()),
      'sec-ch-ua-full-version': `"${full}"`,
      'sec-ch-ua-model': '""',
      'sec-ch-ua-platform-version': `"${platformVersion()}"`,
      'sec-ch-ua-wow64': '?0',
    };

    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = { ...details.requestHeaders };
      if (isLoopbackOrHttps(details.url)) {
        const existing = new Set(Object.keys(headers).map((k) => k.toLowerCase()));
        for (const [name, value] of Object.entries(baseHints)) {
          if (!existing.has(name)) headers[name] = value;
        }
        try {
          const origin = new URL(details.url).origin;
          const requested = this.acceptChByOrigin.get(origin);
          if (requested) {
            for (const hint of requested) {
              if (!existing.has(hint) && highEntropy[hint]) headers[hint] = highEntropy[hint];
            }
          }
        } catch {
          /* ignore malformed url */
        }
      }
      callback({ requestHeaders: headers });
    });

    ses.webRequest.onHeadersReceived((details, callback) => {
      if (isLoopbackOrHttps(details.url)) {
        try {
          const origin = new URL(details.url).origin;
          for (const [key, values] of Object.entries(details.responseHeaders ?? {})) {
            if (key.toLowerCase() !== 'accept-ch') continue;
            const hints = (values ?? [])
              .join(',')
              .split(',')
              .map((v) => v.trim().toLowerCase())
              .filter(Boolean);
            if (hints.length > 0) {
              const existing = this.acceptChByOrigin.get(origin) ?? new Set<string>();
              for (const hint of hints) existing.add(hint);
              this.acceptChByOrigin.set(origin, existing);
            }
          }
        } catch {
          /* ignore */
        }
      }
      callback({});
    });
  }

  private attachPermissions(ses: Session, accountId: string): void {
    const allow = (permission: string, requestingUrl?: string): boolean => {
      if (ALLOWED_REQUEST_PERMISSIONS.has(permission)) {
        if (permission === 'storage-access') {
          return /^https:/i.test(requestingUrl ?? '');
        }
        return true;
      }
      return false;
    };

    ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
      const allowed = allow(permission, details.requestingUrl);
      this.logger.info('PERMISSION', `[account=${accountId}] request ${permission} -> ${allowed ? 'allow' : 'deny'}`);
      callback(allowed);
    });

    ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
      if (DENIED_CHECK_PERMISSIONS.has(permission)) return false;
      if (ALLOWED_CHECK_PERMISSIONS.has(permission)) {
        if (permission === 'storage-access') return /^https:/i.test(requestingOrigin ?? '');
        return true;
      }
      return false;
    });
  }

  private persistSessionCookies(ses: Session, accountId: string): void {
    ses.cookies.on('changed', (_event, cookie, _cause, removed) => {
      if (removed || !cookie.session || !cookie.domain) return;
      const domain = cookie.domain.replace(/^\./, '');
      const url = `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path ?? '/'}`;
      ses.cookies
        .set({
          url,
          name: cookie.name,
          value: cookie.value,
          ...(cookie.hostOnly === false ? { domain: cookie.domain } : {}),
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          sameSite: cookie.sameSite,
          expirationDate: Math.floor(Date.now() / 1000) + SESSION_COOKIE_SECONDS,
        })
        .catch((error) => {
          this.logger.warn('SESSION', `[account=${accountId}] failed to persist session cookie ${cookie.name}@${domain}: ${String(error)}`);
        });
    });
  }

  private async loadIdentityExtension(ses: Session, accountId: string): Promise<void> {
    const candidates = app.isPackaged
      ? [path.join(process.resourcesPath, 'extensions', 'chrome-identity')]
      : [
          path.join(app.getAppPath(), 'resources', 'extensions', 'chrome-identity'),
          path.join(process.cwd(), 'resources', 'extensions', 'chrome-identity'),
        ];
    const location = candidates.find((candidate) => fs.existsSync(path.join(candidate, 'manifest.json')));
    if (!location) {
      this.logger.warn('SESSION', 'chrome-identity extension resources not found');
      return;
    }
    const extensionsApi = (ses as unknown as { extensions?: { getAllExtensions(): Array<{ name?: string }>; loadExtension(p: string, opts?: { allowFileAccess?: boolean }): Promise<unknown> } }).extensions;
    if (!extensionsApi) return;
    if (extensionsApi.getAllExtensions().some((ext) => ext.name === 'Chrome Identity Helper')) return;
    try {
      await extensionsApi.loadExtension(location, { allowFileAccess: false });
      this.identityExtensionLoaded.add(accountId);
    } catch (error) {
      this.logger.warn('SESSION', `[account=${accountId}] identity extension failed: ${String(error)}`);
    }
  }

  async flushAll(): Promise<void> {
    await Promise.all(
      [...this.sessions.entries()].map(async ([accountId, ses]) => {
        try {
          await ses.cookies.flushStore();
        } catch (error) {
          this.logger.warn('SESSION', `[account=${accountId}] cookie flush failed: ${String(error)}`);
        }
      }),
    );
  }

  async clear(accountId: string): Promise<void> {
    const ses = await this.ready(accountId);
    await Promise.all([
      ses.clearStorageData(),
      ses.clearCache(),
      ses.clearAuthCache(),
    ]);
    await ses.closeAllConnections();
    this.logger.info('SESSION', `session data cleared for ${accountId}`);
  }

  async clearCache(accountId: string): Promise<void> {
    const ses = await this.ready(accountId);
    await ses.clearCache();
    await ses.closeAllConnections();
    this.logger.info('SESSION', `cache cleared for ${accountId}`);
  }
}
