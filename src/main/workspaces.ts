import crypto from 'node:crypto';
import type {
  Account,
  Bookmark,
  FreeRect,
  Workspace,
  WorkspaceData,
} from '../shared/types';
import { LAYOUTS } from '../shared/types';
import { DEFAULT_HOME_URL, getSettings } from './settings';
import { JsonStore } from './store';

export const PALETTE = [
  '#E3B341',
  '#38BDF8',
  '#34D399',
  '#F472B6',
  '#A78BFA',
  '#FB923C',
  '#F87171',
  '#22D3EE',
];

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function defaultAccount(index: number, workspaceId: string, url = ''): Account {
  return {
    id: newId('acc'),
    workspaceId,
    name: `Account ${index}`,
    color: PALETTE[(index - 1) % PALETTE.length],
    url,
    order: index,
    open: true,
    zoom: 1,
    desktopMode: false,
  };
}

function defaultWorkspaceData(): WorkspaceData {
  const settings = getSettings();
  const workspaceId = newId('ws');
  const home = settings.homeUrl || DEFAULT_HOME_URL;
  const workspace: Workspace = {
    id: workspaceId,
    name: 'Main',
    color: PALETTE[0],
    icon: 'layout-grid',
    order: 1,
    layout: settings.defaultLayout,
    defaultUrl: home,
    ratios: { col: 50, row: 50 },
    free: {},
    activeAccountId: null,
  };
  const accounts = [1, 2, 3, 4].map((i) => defaultAccount(i, workspaceId));
  workspace.activeAccountId = accounts[0].id;
  return {
    workspaces: [workspace],
    accounts,
    bookmarks: [],
    activeWorkspaceId: workspaceId,
  };
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function normalizeFreeRect(raw: unknown): FreeRect | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Partial<FreeRect>;
  const nums = [input.x, input.y, input.w, input.h].map((n) =>
    typeof n === 'number' && Number.isFinite(n) ? n : NaN,
  );
  if (nums.some(Number.isNaN)) return null;
  const [x, y, w, h] = nums;
  return {
    x: clamp01(x),
    y: clamp01(y),
    w: Math.min(1 - clamp01(x), Math.max(0.1, w)),
    h: Math.min(1 - clamp01(y), Math.max(0.1, h)),
  };
}

export function normalizeWorkspaceData(raw: unknown): WorkspaceData {
  const settings = getSettings();
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<WorkspaceData>;
  const fallback = defaultWorkspaceData();
  const rawWorkspaces = Array.isArray(input.workspaces) ? input.workspaces : [];
  const rawAccounts = Array.isArray(input.accounts) ? input.accounts : [];
  const rawBookmarks = Array.isArray(input.bookmarks) ? input.bookmarks : [];

  const workspaces: Workspace[] = rawWorkspaces
    .filter((w) => w && typeof w === 'object' && typeof (w as Workspace).id === 'string')
    .map((w, index) => {
      const inputW = w as Partial<Workspace>;
      const layout = LAYOUTS.includes(inputW.layout as never)
        ? (inputW.layout as Workspace['layout'])
        : settings.defaultLayout;
      const free: Record<string, FreeRect> = {};
      if (inputW.free && typeof inputW.free === 'object') {
        for (const [key, value] of Object.entries(inputW.free)) {
          const rect = normalizeFreeRect(value);
          if (rect) free[key] = rect;
        }
      }
      const ratiosInput = inputW.ratios ?? { col: 50, row: 50 };
      return {
        id: inputW.id as string,
        name: asString(inputW.name, `Workspace ${index + 1}`) || `Workspace ${index + 1}`,
        color: asString(inputW.color, PALETTE[index % PALETTE.length]),
        icon: asString(inputW.icon, 'layout-grid') || 'layout-grid',
        order: typeof inputW.order === 'number' ? inputW.order : index + 1,
        layout,
        defaultUrl: asString(inputW.defaultUrl, settings.homeUrl || DEFAULT_HOME_URL),
        ratios: {
          col: Math.min(80, Math.max(20, Number(ratiosInput.col) || 50)),
          row: Math.min(80, Math.max(20, Number(ratiosInput.row) || 50)),
        },
        free,
        activeAccountId: typeof inputW.activeAccountId === 'string' ? inputW.activeAccountId : null,
      };
    });

  const workspaceList = workspaces.length > 0 ? workspaces : fallback.workspaces;
  const workspaceIds = new Set(workspaceList.map((w) => w.id));

  const accounts: Account[] = rawAccounts
    .filter(
      (a) =>
        a &&
        typeof a === 'object' &&
        typeof (a as Account).id === 'string' &&
        workspaceIds.has((a as Account).workspaceId),
    )
    .map((a, index) => {
      const inputA = a as Partial<Account>;
      return {
        id: inputA.id as string,
        workspaceId: inputA.workspaceId as string,
        name: asString(inputA.name, `Account ${index + 1}`) || `Account ${index + 1}`,
        color: asString(inputA.color, PALETTE[index % PALETTE.length]),
        url: asString(inputA.url, ''),
        order: typeof inputA.order === 'number' ? inputA.order : index + 1,
        open: Boolean(inputA.open),
        zoom: Math.min(2, Math.max(0.5, Number(inputA.zoom) || 1)),
        desktopMode: inputA.desktopMode === true,
      };
    });

  // Deduplicate IDs and drop orphan references.
  const seen = new Set<string>();
  const uniqueAccounts = accounts.filter((account) => {
    if (seen.has(account.id)) return false;
    seen.add(account.id);
    return true;
  });
  for (const workspace of workspaceList) {
    if (workspace.activeAccountId && !uniqueAccounts.some((a) => a.id === workspace.activeAccountId && a.workspaceId === workspace.id)) {
      workspace.activeAccountId = uniqueAccounts.find((a) => a.workspaceId === workspace.id)?.id ?? null;
    }
    for (const key of Object.keys(workspace.free)) {
      if (!seen.has(key)) delete workspace.free[key];
    }
  }

  const bookmarks: Bookmark[] = rawBookmarks
    .filter((b) => b && typeof b === 'object' && typeof (b as Bookmark).url === 'string')
    .map((b, index) => {
      const inputB = b as Partial<Bookmark>;
      return {
        id: asString(inputB.id, newId('bm')),
        title: asString(inputB.title, inputB.url as string),
        url: inputB.url as string,
        createdAt: typeof inputB.createdAt === 'number' ? inputB.createdAt : Date.now() + index,
      };
    });

  const activeWorkspaceId =
    typeof input.activeWorkspaceId === 'string' && workspaceIds.has(input.activeWorkspaceId)
      ? input.activeWorkspaceId
      : workspaceList[0].id;

  return {
    workspaces: workspaceList,
    accounts: uniqueAccounts,
    bookmarks,
    activeWorkspaceId,
  };
}

let store: JsonStore<WorkspaceData> | null = null;

export function workspaceStore(): JsonStore<WorkspaceData> {
  if (!store) {
    store = new JsonStore<WorkspaceData>('workspaces.json', defaultWorkspaceData, normalizeWorkspaceData);
  }
  return store;
}

export function getWorkspaceData(): WorkspaceData {
  return workspaceStore().get();
}

export function saveWorkspaceData(data: WorkspaceData): WorkspaceData {
  return workspaceStore().set(normalizeWorkspaceData(data));
}

/** Merge imported workspaces into current data, giving every imported entity a fresh ID. */
export function mergeImportedWorkspaces(current: WorkspaceData, importedRaw: unknown): WorkspaceData {
  const imported = normalizeWorkspaceData(importedRaw);
  const idMap = new Map<string, string>();
  const accounts: Account[] = [...current.accounts];
  const workspaces: Workspace[] = [...current.workspaces];

  for (const workspace of imported.workspaces) {
    const newWorkspaceId = newId('ws');
    idMap.set(workspace.id, newWorkspaceId);
    workspaces.push({
      ...workspace,
      id: newWorkspaceId,
      name: `${workspace.name} (imported)`,
      order: workspaces.length + 1,
      free: {},
      activeAccountId: null,
    });
  }

  // Map account IDs before working on activeAccountId and free rectangles.
  const accountMap = new Map<string, string>();
  const createdAccounts: Account[] = [];
  for (const account of imported.accounts) {
    const targetWorkspaceId = idMap.get(account.workspaceId);
    if (!targetWorkspaceId) continue;
    const newAccountId = newId('acc');
    accountMap.set(account.id, newAccountId);
    createdAccounts.push({
      ...account,
      id: newAccountId,
      workspaceId: targetWorkspaceId,
      open: false,
    });
  }
  accounts.push(...createdAccounts);

  for (const workspace of imported.workspaces) {
    const target = workspaces.find((w) => w.id === idMap.get(workspace.id));
    if (!target) continue;
    const free: Record<string, FreeRect> = {};
    for (const [accountId, rect] of Object.entries(workspace.free)) {
      const mappedAccount = accountMap.get(accountId);
      if (mappedAccount) free[mappedAccount] = rect;
    }
    target.free = free;
    target.activeAccountId = workspace.activeAccountId
      ? accountMap.get(workspace.activeAccountId) ?? null
      : null;
  }

  const bookmarks = [...current.bookmarks];
  for (const bookmark of imported.bookmarks) {
    if (!bookmarks.some((b) => b.url === bookmark.url)) {
      bookmarks.push({ ...bookmark, id: newId('bm') });
    }
  }

  return normalizeWorkspaceData({
    workspaces,
    accounts,
    bookmarks,
    activeWorkspaceId: current.activeWorkspaceId,
  });
}
