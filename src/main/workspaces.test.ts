import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getPath: () => `/tmp/paneldeck-vitest-${process.pid}`,
    getLocale: () => 'en-US',
    getPreferredSystemLanguages: () => ['en-US'],
  },
}));

import { mergeImportedWorkspaces, normalizeWorkspaceData } from './workspaces';

function legacyData() {
  return {
    workspaces: [
      {
        id: 'ws-1',
        name: 'Main',
        color: '#E3B341',
        icon: 'layout-grid',
        order: 1,
        layout: 'grid',
        defaultUrl: 'https://example.test',
        ratios: { col: 50, row: 50 },
        free: {},
        activeAccountId: 'acc-1',
      },
    ],
    accounts: [
      {
        id: 'acc-1',
        workspaceId: 'ws-1',
        name: 'Account 1',
        color: '#38BDF8',
        url: 'https://example.test',
        order: 1,
        open: true,
        zoom: 1,
      },
    ],
    bookmarks: [],
    activeWorkspaceId: 'ws-1',
  };
}

describe('workspace data normalization', () => {
  it('migrates legacy accounts without desktopMode to false', () => {
    const data = normalizeWorkspaceData(legacyData());
    expect(data.accounts[0]).toMatchObject({ id: 'acc-1', desktopMode: false });
  });

  it('preserves desktopMode per account when loading saved workspaces', () => {
    const raw = legacyData();
    raw.accounts[0] = { ...raw.accounts[0], desktopMode: true } as (typeof raw.accounts)[number];
    const data = normalizeWorkspaceData(raw);
    expect(data.accounts[0].desktopMode).toBe(true);
  });

  it('normalizes malformed desktopMode values to false', () => {
    const raw = legacyData() as ReturnType<typeof legacyData> & {
      accounts: Array<Record<string, unknown>>;
    };
    raw.accounts[0].desktopMode = 'yes';
    const data = normalizeWorkspaceData(raw);
    expect(data.accounts[0].desktopMode).toBe(false);
  });
});

describe('mergeImportedWorkspaces', () => {
  it('keeps desktopMode on imported accounts with fresh IDs', () => {
    const current = normalizeWorkspaceData(legacyData());
    const imported = legacyData();
    imported.accounts[0] = { ...imported.accounts[0], desktopMode: true } as (typeof imported.accounts)[number];

    const merged = mergeImportedWorkspaces(current, imported);
    const importedAccount = merged.accounts.find((a) => a.id !== 'acc-1');
    expect(importedAccount).toBeDefined();
    expect(importedAccount?.desktopMode).toBe(true);
    expect(importedAccount?.open).toBe(false);
    expect(merged.accounts.find((a) => a.id === 'acc-1')?.desktopMode).toBe(false);
  });
});
