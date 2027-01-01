import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Check, Clock, Maximize2, X } from 'lucide-react';
import type {
  Account,
  AppInfo,
  DownloadRecord,
  PanelState,
  Reminder,
  Settings,
  Workspace,
  WorkspaceData,
} from '../../shared/types';
import { isAllowedNavigationUrl, normalizeAddressInput } from '../../shared/url';
import { api } from './api';
import { createTranslator, languageToLocale } from './i18n';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { PanelGrid } from './components/PanelGrid';
import { SettingsModal } from './components/SettingsModal';
import { HelpModal } from './components/HelpModal';
import { DownloadsDrawer } from './components/DownloadsDrawer';
import { ExtensionsModal } from './components/ExtensionsModal';
import { RemindersModal } from './components/RemindersModal';
import { SpreadsheetModal } from './components/SpreadsheetModal';
import { AccountDialog, COLORS, WorkspaceDialog } from './components/dialogs';
import { ConfirmDialog, formatDateTime } from './components/ui';

type ModalKind = 'settings' | 'help' | 'extensions' | 'reminders' | 'sheet' | 'downloads' | null;

type DialogState =
  | { kind: 'workspace-new' }
  | { kind: 'workspace-edit'; workspace: Workspace }
  | { kind: 'account-new' }
  | { kind: 'account-edit'; account: Account }
  | {
      kind: 'confirm';
      title: string;
      body: string;
      confirmLabel: string;
      danger?: boolean;
      onConfirm: () => void;
    }
  | null;

const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

function newLocalId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [data, setDataState] = useState<WorkspaceData | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [panelStates, setPanelStates] = useState<Record<string, PanelState>>({});
  const [mountedIds, setMountedIds] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<{ message: string; key: number } | null>(null);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [alerts, setAlerts] = useState<Reminder[]>([]);
  const [reminderFocusId, setReminderFocusId] = useState<string | null>(null);
  const [urlFocusSignal, setUrlFocusSignal] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zenRevealTop, setZenRevealTop] = useState(false);
  const [zenRevealSide, setZenRevealSide] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const dataRef = useRef<WorkspaceData | null>(null);
  const settingsRef = useRef<Settings | null>(null);
  const focusedRef = useRef<string | null>(null);
  const mountedRef = useRef<Set<string>>(new Set());
  const saveTimer = useRef<number | null>(null);
  const revealTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const lastPersistedUrl = useRef<Map<string, string>>(new Map());
  const zenRevealTopRef = useRef(false);
  const zenRevealSideRef = useRef(false);

  dataRef.current = data;
  settingsRef.current = settings;
  focusedRef.current = focusedId;
  zenRevealTopRef.current = zenRevealTop;
  zenRevealSideRef.current = zenRevealSide;

  const t = useMemo(() => createTranslator(settings?.language ?? 'system'), [settings?.language]);
  const locale = useMemo(() => languageToLocale(settings?.language ?? 'system'), [settings?.language]);

  const activeWorkspace = useMemo(
    () => data?.workspaces.find((w) => w.id === data.activeWorkspaceId) ?? data?.workspaces[0] ?? null,
    [data],
  );
  const workspaceAccounts = useMemo(
    () => (data && activeWorkspace ? data.accounts.filter((a) => a.workspaceId === activeWorkspace.id) : []),
    [data, activeWorkspace],
  );
  const focusedAccount = useMemo(
    () => data?.accounts.find((a) => a.id === focusedId) ?? null,
    [data, focusedId],
  );

  const showToast = useCallback((message: string) => {
    setToast({ message, key: Date.now() });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // --- persistence helpers -------------------------------------------------
  const persistData = useCallback((next: WorkspaceData) => {
    dataRef.current = next;
    setDataState(next);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void api.workspace.save(next).then((saved) => {
        // keep local reference fresh, but don't clobber newer local edits
        if (dataRef.current === next) {
          dataRef.current = saved;
          setDataState(saved);
        }
      });
    }, 250);
  }, []);

  const updateData = useCallback(
    (mutator: (current: WorkspaceData) => WorkspaceData) => {
      const current = dataRef.current;
      if (!current) return;
      persistData(mutator(current));
    },
    [persistData],
  );

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = await api.settings.set(patch);
      settingsRef.current = next;
      setSettings(next);
    },
    [],
  );

  // --- boot ---------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [loadedSettings, loadedData, info, states, dlList] = await Promise.all([
          api.settings.get(),
          api.workspace.get(),
          api.app.info(),
          api.panels.getStates(),
          api.downloads.list(),
        ]);
        if (cancelled) return;
        settingsRef.current = loadedSettings;
        dataRef.current = loadedData;
        setSettings(loadedSettings);
        setDataState(loadedData);
        setAppInfo(info);
        setDownloads(dlList);
        const stateMap: Record<string, PanelState> = {};
        const mounted = new Set<string>();
        for (const state of states) {
          stateMap[state.id] = state;
          mounted.add(state.id);
        }
        setPanelStates(stateMap);
        mountedRef.current = mounted;
        setMountedIds(new Set(mounted));
        const ws = loadedData.workspaces.find((w) => w.id === loadedData.activeWorkspaceId) ?? loadedData.workspaces[0];
        const preferred = ws?.activeAccountId && loadedData.accounts.some((a) => a.id === ws.activeAccountId)
          ? ws.activeAccountId
          : loadedData.accounts.find((a) => a.workspaceId === ws?.id && a.open)?.id ?? null;
        setFocusedId(preferred);
        focusedRef.current = preferred;
      } catch (error) {
        if (!cancelled) setBootError(String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // --- IPC subscriptions ---------------------------------------------------
  useEffect(() => {
    const offState = api.panels.onState(({ id, state }) => {
      setPanelStates((current) => {
        if (state === null) {
          const next = { ...current };
          delete next[id];
          return next;
        }
        return { ...current, [id]: state };
      });
      if (state === null) {
        mountedRef.current.delete(id);
        setMountedIds(new Set(mountedRef.current));
      } else if (!state.loading && state.url && isAllowedNavigationUrl(state.url)) {
        const currentData = dataRef.current;
        const account = currentData?.accounts.find((a) => a.id === id);
        if (account && account.url !== state.url && lastPersistedUrl.current.get(id) !== state.url) {
          lastPersistedUrl.current.set(id, state.url);
          updateData((d) => ({
            ...d,
            accounts: d.accounts.map((a) => (a.id === id ? { ...a, url: state.url } : a)),
          }));
        }
      }
    });
    const offFocused = api.panels.onFocused((id) => {
      const currentData = dataRef.current;
      const account = currentData?.accounts.find((a) => a.id === id);
      if (!account) return;
      focusedRef.current = id;
      setFocusedId(id);
      if (account.workspaceId === currentData?.activeWorkspaceId) {
        updateData((d) => ({
          ...d,
          workspaces: d.workspaces.map((w) => (w.id === d.activeWorkspaceId ? { ...w, activeAccountId: id } : w)),
        }));
      }
    });
    const offSettings = api.settings.onChanged((next) => {
      settingsRef.current = next;
      setSettings(next);
    });
    const offMax = api.windowControls.onMaximizedChanged(setIsMaximized);
    const offDownloads = api.downloads.onUpdated(setDownloads);
    const offAlert = api.reminders.onAlert((reminder) => {
      setAlerts((current) => [...current.filter((r) => r.id !== reminder.id), reminder]);
    });
    const offReminderFocus = api.reminders.onFocus((id) => {
      setReminderFocusId(id);
      setModal('reminders');
    });
    const offUpdate = api.updates.onEvent((state) => {
      if (state.status === 'downloaded') {
        const tNow = createTranslator(settingsRef.current?.language ?? 'system');
        showToast(tNow('updateReadyToast'));
      }
    });
    const offOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', offOnline);
    window.addEventListener('offline', offOnline);
    return () => {
      offState();
      offFocused();
      offSettings();
      offMax();
      offDownloads();
      offAlert();
      offReminderFocus();
      offUpdate();
      window.removeEventListener('online', offOnline);
      window.removeEventListener('offline', offOnline);
    };
  }, [showToast, updateData]);

  // --- apply theme / language attributes ----------------------------------
  useEffect(() => {
    if (!settings) return;
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = locale;
  }, [settings, locale]);

  // --- overlay panels while DOM dialogs are visible -----------------------
  const overlayOpen = Boolean(modal || dialog || alerts.length > 0);
  useEffect(() => {
    api.panels.setOverlay(overlayOpen);
  }, [overlayOpen]);

  // --- ensure open accounts of active workspace are mounted ---------------
  useEffect(() => {
    if (!data || !activeWorkspace || !settings) return;
    const current = dataRef.current ?? data;
    const ws = current.workspaces.find((w) => w.id === current.activeWorkspaceId) ?? activeWorkspace;
    if (!ws) return;
    for (const account of current.accounts) {
      if (account.workspaceId !== ws.id || !account.open) continue;
      if (mountedRef.current.has(account.id)) continue;
      mountedRef.current.add(account.id);
      const url = isAllowedNavigationUrl(account.url)
        ? account.url
        : isAllowedNavigationUrl(ws.defaultUrl)
          ? ws.defaultUrl
          : settingsRef.current?.homeUrl ?? 'https://duckduckgo.com/';
      void api.panels.mount({ id: account.id, url, zoom: account.zoom || 1 });
    }
    setMountedIds(new Set(mountedRef.current));
  }, [data?.activeWorkspaceId, data?.accounts, activeWorkspace, settings]);

  // --- helper operations --------------------------------------------------
  const unmountAccount = useCallback((id: string) => {
    mountedRef.current.delete(id);
    setMountedIds(new Set(mountedRef.current));
    void api.panels.unmount(id);
  }, []);

  const focusAccount = useCallback(
    (id: string, focusWebContents = true) => {
      const current = dataRef.current;
      const account = current?.accounts.find((a) => a.id === id);
      if (!account) return;
      focusedRef.current = id;
      setFocusedId(id);
      if (!account.open) {
        updateData((d) => ({
          ...d,
          accounts: d.accounts.map((a) => (a.id === id ? { ...a, open: true } : a)),
        }));
      }
      updateData((d) => ({
        ...d,
        workspaces: d.workspaces.map((w) =>
          w.id === account.workspaceId ? { ...w, activeAccountId: id } : w,
        ),
      }));
      void api.panels.focus(id, focusWebContents);
    },
    [updateData],
  );

  const selectWorkspace = useCallback(
    (workspaceId: string) => {
      const current = dataRef.current;
      if (!current) return;
      const ws = current.workspaces.find((w) => w.id === workspaceId);
      if (!ws || current.activeWorkspaceId === workspaceId) return;
      const next = { ...current, activeWorkspaceId: workspaceId };
      dataRef.current = next;
      setDataState(next);
      persistData(next);
      const wsAccounts = current.accounts.filter((a) => a.workspaceId === workspaceId);
      const target =
        (ws.activeAccountId && wsAccounts.find((a) => a.id === ws.activeAccountId && a.open)) ||
        wsAccounts.find((a) => a.open) ||
        null;
      const targetId = target?.id ?? null;
      focusedRef.current = targetId;
      setFocusedId(targetId);
      if (targetId) {
        if (!target!.open) {
          updateData((d) => ({
            ...d,
            accounts: d.accounts.map((a) => (a.id === targetId ? { ...a, open: true } : a)),
          }));
        }
      }
    },
    [persistData, updateData],
  );

  const closePanel = useCallback(
    (accountId: string) => {
      updateData((d) => ({
        ...d,
        accounts: d.accounts.map((a) => (a.id === accountId ? { ...a, open: false } : a)),
      }));
      unmountAccount(accountId);
      if (focusedRef.current === accountId) {
        const current = dataRef.current;
        const account = current?.accounts.find((a) => a.id === accountId);
        const nextOpen = current?.accounts.find(
          (a) => a.workspaceId === account?.workspaceId && a.open && a.id !== accountId,
        );
        const nextId = nextOpen?.id ?? null;
        focusedRef.current = nextId;
        setFocusedId(nextId);
        if (nextId) void api.panels.focus(nextId, false);
      }
    },
    [unmountAccount, updateData],
  );

  const handleNavigate = useCallback((id: string | null, raw: string) => {
    if (!id) return;
    const url = normalizeAddressInput(raw);
    if (!url || !isAllowedNavigationUrl(url)) return;
    void api.panels.navigate(id, url);
  }, []);

  const goHome = useCallback(
    (accountId: string) => {
      const current = dataRef.current;
      const account = current?.accounts.find((a) => a.id === accountId);
      const ws = current?.workspaces.find((w) => w.id === account?.workspaceId);
      const target = ws?.defaultUrl || settingsRef.current?.homeUrl || 'https://duckduckgo.com/';
      handleNavigate(accountId, target);
    },
    [handleNavigate],
  );

  const openInAll = useCallback(
    (raw: string) => {
      const url = normalizeAddressInput(raw);
      if (!url || !isAllowedNavigationUrl(url)) return;
      const current = dataRef.current;
      if (!current) return;
      const wsId = current.activeWorkspaceId;
      for (const account of current.accounts) {
        if (account.workspaceId === wsId && account.open) {
          void api.panels.navigate(account.id, url);
        }
      }
    },
    [],
  );

  const toggleFavorite = useCallback(() => {
    const current = dataRef.current;
    const id = focusedRef.current;
    const state = id ? panelStates[id] : undefined;
    const account = current?.accounts.find((a) => a.id === id);
    const url = state?.url || account?.url;
    if (!current || !url) return;
    const existing = current.bookmarks.find((b) => b.url === url);
    if (existing) {
      updateData((d) => ({ ...d, bookmarks: d.bookmarks.filter((b) => b.id !== existing.id) }));
      showToast(t('toastFavoriteRemoved'));
    } else {
      updateData((d) => ({
        ...d,
        bookmarks: [
          ...d.bookmarks,
          { id: newLocalId('bm'), title: state?.title || url, url, createdAt: Date.now() },
        ],
      }));
      showToast(t('toastFavoriteAdded'));
    }
  }, [panelStates, showToast, t, updateData]);

  // --- workspace / account CRUD -------------------------------------------
  const createWorkspace = useCallback(
    (values: { name: string; color: string; icon: string; defaultUrl: string }) => {
      const current = dataRef.current;
      if (!current) return;
      const id = newLocalId('ws');
      const workspace: Workspace = {
        id,
        name: values.name,
        color: values.color,
        icon: values.icon,
        order: Math.max(0, ...current.workspaces.map((w) => w.order)) + 1,
        layout: settingsRef.current?.defaultLayout ?? 'grid',
        defaultUrl: values.defaultUrl,
        ratios: { col: 50, row: 50 },
        free: {},
        activeAccountId: null,
      };
      const next = { ...current, workspaces: [...current.workspaces, workspace], activeWorkspaceId: id };
      dataRef.current = next;
      setDataState(next);
      persistData(next);
      focusedRef.current = null;
      setFocusedId(null);
    },
    [persistData],
  );

  const editWorkspace = useCallback(
    (workspaceId: string, values: { name: string; color: string; icon: string; defaultUrl: string }) => {
      updateData((d) => ({
        ...d,
        workspaces: d.workspaces.map((w) => (w.id === workspaceId ? { ...w, ...values } : w)),
      }));
    },
    [updateData],
  );

  const duplicateWorkspace = useCallback(
    (workspace: Workspace) => {
      const current = dataRef.current;
      if (!current) return;
      const newWorkspaceId = newLocalId('ws');
      const idMap = new Map<string, string>();
      const copies: Account[] = current.accounts
        .filter((a) => a.workspaceId === workspace.id)
        .map((account) => {
          const newAccountId = newLocalId('acc');
          idMap.set(account.id, newAccountId);
          return { ...account, id: newAccountId, workspaceId: newWorkspaceId, open: false };
        });
      const free: Workspace['free'] = {};
      for (const [key, rect] of Object.entries(workspace.free)) {
        const mapped = idMap.get(key);
        if (mapped) free[mapped] = { ...rect };
      }
      const copy: Workspace = {
        ...workspace,
        id: newWorkspaceId,
        name: t('copyName', { name: workspace.name }),
        order: Math.max(0, ...current.workspaces.map((w) => w.order)) + 1,
        free,
        activeAccountId: copies[0]?.id ?? null,
      };
      persistData({
        ...current,
        workspaces: [...current.workspaces, copy],
        accounts: [...current.accounts, ...copies],
        activeWorkspaceId: newWorkspaceId,
      });
      focusedRef.current = null;
      setFocusedId(null);
    },
    [persistData, t],
  );

  const deleteWorkspace = useCallback(
    (workspace: Workspace) => {
      const current = dataRef.current;
      if (!current || current.workspaces.length <= 1) {
        showToast(t('cantDeleteLast'));
        return;
      }
      const removedAccounts = current.accounts.filter((a) => a.workspaceId === workspace.id);
      for (const account of removedAccounts) {
        if (mountedRef.current.has(account.id)) {
          mountedRef.current.delete(account.id);
          void api.panels.unmount(account.id);
        }
      }
      const remaining = current.workspaces.filter((w) => w.id !== workspace.id);
      const nextActive =
        current.activeWorkspaceId === workspace.id ? remaining[0].id : current.activeWorkspaceId;
      const next: WorkspaceData = {
        ...current,
        workspaces: remaining,
        accounts: current.accounts.filter((a) => a.workspaceId !== workspace.id),
        activeWorkspaceId: nextActive,
      };
      persistData(next);
      setMountedIds(new Set(mountedRef.current));
      if (current.activeWorkspaceId === workspace.id) {
        const ws = remaining[0];
        const target = next.accounts.find((a) => a.workspaceId === ws.id && a.open) ?? null;
        focusedRef.current = target?.id ?? null;
        setFocusedId(target?.id ?? null);
      }
    },
    [persistData, showToast, t],
  );

  const addAccount = useCallback(
    (values: { name: string; color: string; url: string; workspaceId: string; zoom: number }) => {
      const current = dataRef.current;
      if (!current) return;
      const workspace = current.workspaces.find((w) => w.id === values.workspaceId);
      const count = current.accounts.filter((a) => a.workspaceId === values.workspaceId).length;
      const account: Account = {
        id: newLocalId('acc'),
        workspaceId: values.workspaceId,
        name: values.name,
        color: values.color,
        url: values.url || workspace?.defaultUrl || '',
        order: count + 1,
        open: true,
        zoom: values.zoom || 1,
      };
      const next: WorkspaceData = {
        ...current,
        accounts: [...current.accounts, account],
        workspaces: current.workspaces.map((w) =>
          w.id === values.workspaceId ? { ...w, activeAccountId: account.id } : w,
        ),
      };
      persistData(next);
      focusedRef.current = account.id;
      setFocusedId(account.id);
    },
    [persistData],
  );

  const editAccount = useCallback(
    (
      accountId: string,
      values: { name: string; color: string; url: string; workspaceId: string; zoom: number },
    ) => {
      const current = dataRef.current;
      const previous = current?.accounts.find((a) => a.id === accountId);
      if (!current || !previous) return;
      const moved = previous.workspaceId !== values.workspaceId;
      if (moved && mountedRef.current.has(accountId)) {
        unmountAccount(accountId);
      }
      updateData((d) => ({
        ...d,
        accounts: d.accounts.map((a) =>
          a.id === accountId ? { ...a, ...values, open: moved ? true : a.open } : a,
        ),
        workspaces: d.workspaces.map((w) => {
          if (w.id === previous.workspaceId && w.activeAccountId === accountId) {
            return { ...w, activeAccountId: null };
          }
          if (w.id === values.workspaceId) return { ...w, activeAccountId: accountId };
          return w;
        }),
      }));
      if (!moved) {
        if (previous.zoom !== values.zoom) void api.panels.setZoom(accountId, values.zoom);
        if (previous.url !== values.url && values.url) {
          const url = normalizeAddressInput(values.url);
          if (url && isAllowedNavigationUrl(url)) void api.panels.navigate(accountId, url);
        }
      } else {
        focusedRef.current = values.workspaceId === dataRef.current?.activeWorkspaceId ? accountId : focusedRef.current;
      }
    },
    [unmountAccount, updateData],
  );

  const duplicateAccount = useCallback(
    (account: Account) => {
      const current = dataRef.current;
      if (!current) return;
      const copy: Account = {
        ...account,
        id: newLocalId('acc'),
        name: t('copyName', { name: account.name }),
        order: Math.max(0, ...current.accounts.filter((a) => a.workspaceId === account.workspaceId).map((a) => a.order)) + 1,
        open: true,
      };
      updateData((d) => ({
        ...d,
        accounts: [...d.accounts, copy],
        workspaces: d.workspaces.map((w) => (w.id === copy.workspaceId ? { ...w, activeAccountId: copy.id } : w)),
      }));
      focusedRef.current = copy.id;
      setFocusedId(copy.id);
    },
    [t, updateData],
  );

  const deleteAccount = useCallback(
    (account: Account) => {
      if (mountedRef.current.has(account.id)) unmountAccount(account.id);
      updateData((d) => ({
        ...d,
        accounts: d.accounts.filter((a) => a.id !== account.id),
        workspaces: d.workspaces.map((w) =>
          w.id === account.workspaceId && w.activeAccountId === account.id ? { ...w, activeAccountId: null } : w,
        ),
      }));
      if (focusedRef.current === account.id) {
        const current = dataRef.current;
        const nextOpen = current?.accounts.find(
          (a) => a.workspaceId === account.workspaceId && a.open && a.id !== account.id,
        );
        const nextId = nextOpen?.id ?? null;
        focusedRef.current = nextId;
        setFocusedId(nextId);
      }
    },
    [unmountAccount, updateData],
  );

  const clearAccountData = useCallback(
    async (account: Account) => {
      try {
        await api.panels.clearSession(account.id);
        showToast(t('toastDataCleared'));
        if (mountedRef.current.has(account.id)) void api.panels.reload(account.id, true);
        else goHome(account.id);
      } catch {
        /* ignore */
      }
    },
    [goHome, showToast, t],
  );

  const clearAccountCache = useCallback(
    async (account: Account) => {
      try {
        await api.panels.clearCache(account.id);
        showToast(t('toastCacheCleared'));
      } catch {
        /* ignore */
      }
    },
    [showToast, t],
  );

  // --- dialog / toast helpers ---------------------------------------------
  const askConfirm = useCallback((options: Omit<Extract<DialogState, { kind: 'confirm' }>, 'kind'>) => {
    setDialog({ kind: 'confirm', ...options });
  }, []);

  // --- shortcuts ----------------------------------------------------------
  useEffect(() => {
    const off = api.app.onShortcut((action) => {
      const current = dataRef.current;
      const ws = current?.workspaces.find((w) => w.id === current.activeWorkspaceId);
      if (!current || !ws) return;
      const openAccounts = current.accounts
        .filter((a) => a.workspaceId === ws.id && a.open)
        .sort((a, b) => a.order - b.order);
      const focused = focusedRef.current;

      if (action.startsWith('select-panel:')) {
        const index = Number(action.split(':')[1]) - 1;
        const target = openAccounts[index];
        if (target) focusAccount(target.id, true);
        return;
      }
      switch (action) {
        case 'next-panel':
        case 'prev-panel': {
          if (openAccounts.length === 0) return;
          const index = openAccounts.findIndex((a) => a.id === focused);
          const delta = action === 'next-panel' ? 1 : -1;
          const next = openAccounts[(index + delta + openAccounts.length) % openAccounts.length];
          if (next) focusAccount(next.id, true);
          break;
        }
        case 'reload':
        case 'hard-reload':
          if (focused) void api.panels.reload(focused, action === 'hard-reload');
          break;
        case 'focus-url':
          setUrlFocusSignal((n) => n + 1);
          break;
        case 'open-settings':
          setModal('settings');
          break;
        case 'open-help':
          setModal('help');
          break;
        case 'toggle-zen':
          void updateSettings({ zenMode: !(settingsRef.current?.zenMode ?? false) });
          break;
        case 'new-account':
          setDialog({ kind: 'account-new' });
          break;
        case 'new-workspace':
          setDialog({ kind: 'workspace-new' });
          break;
        case 'toggle-mute':
          if (focused) {
            const muted = Boolean(panelStates[focused]?.muted);
            void api.panels.setMuted(focused, !muted);
          }
          break;
        case 'toggle-mute-all': {
          const allMuted = openAccounts.length > 0 && openAccounts.every((a) => panelStates[a.id]?.muted);
          void api.panels.setMutedAll(!allMuted);
          break;
        }
        case 'toggle-sidebar':
          void updateSettings({ sidebarCollapsed: !(settingsRef.current?.sidebarCollapsed ?? false) });
          break;
        case 'toggle-downloads':
          setModal((m) => (m === 'downloads' ? null : 'downloads'));
          break;
        case 'zoom-in':
        case 'zoom-out':
        case 'zoom-reset':
          if (focused) {
            const account = current.accounts.find((a) => a.id === focused);
            const zoom = panelStates[focused]?.zoom ?? account?.zoom ?? 1;
            let target = 1;
            if (action === 'zoom-in') target = ZOOMS.find((z) => z > zoom + 0.001) ?? ZOOMS[ZOOMS.length - 1];
            else if (action === 'zoom-out') target = [...ZOOMS].reverse().find((z) => z < zoom - 0.001) ?? ZOOMS[0];
            updateData((d) => ({
              ...d,
              accounts: d.accounts.map((a) => (a.id === focused ? { ...a, zoom: target } : a)),
            }));
            void api.panels.setZoom(focused, target);
          }
          break;
        case 'toggle-fullscreen':
          setIsFullscreen((value) => !value);
          api.windowControls.toggleFullscreen();
          break;
        default:
          break;
      }
    });
    return off;
  }, [focusAccount, panelStates, updateData, updateSettings]);

  // --- zen hover reveal ---------------------------------------------------
  useEffect(() => {
    if (!settings?.zenMode) {
      setZenRevealTop(false);
      setZenRevealSide(false);
    }
  }, [settings?.zenMode]);

  const reveal = useCallback((zone: 'top' | 'side') => {
    if (!settingsRef.current?.zenMode || !settingsRef.current.zenAutoReveal) return;
    if (zone === 'top') setZenRevealTop(true);
    else setZenRevealSide(true);
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    revealTimer.current = window.setTimeout(() => {
      if (!zenRevealTopRef.current && !zenRevealSideRef.current) return;
      // Only collapse when the pointer is no longer over the revealed chrome.
    }, 100);
  }, []);

  // --- alert handlers -----------------------------------------------------
  const goToReminderAccount = useCallback(
    (accountId: string) => {
      const current = dataRef.current;
      const account = current?.accounts.find((a) => a.id === accountId);
      if (!account || !current) return;
      if (account.workspaceId !== current.activeWorkspaceId) {
        selectWorkspace(account.workspaceId);
        window.setTimeout(() => focusAccount(accountId, true), 60);
      } else {
        focusAccount(accountId, true);
      }
      setAlerts((list) => list.filter((r) => r.accountId !== accountId));
      setModal(null);
    },
    [focusAccount, selectWorkspace],
  );

  // --- render -------------------------------------------------------------
  if (bootError) {
    return (
      <div className="boot-screen">
        <h2>{t('appName')}</h2>
        <p>{bootError}</p>
        <button className="btn primary" onClick={() => location.reload()}>
          {t('tryAgain')}
        </button>
      </div>
    );
  }

  if (!settings || !data || !activeWorkspace) {
    return (
      <div className="boot-screen">
        <div className="spinner large" />
        <p>{t('appName')}</p>
      </div>
    );
  }

  const openAccounts = workspaceAccounts.filter((a) => a.open);
  const focusedState = focusedId ? panelStates[focusedId] : undefined;
  const allMuted = openAccounts.length > 0 && openAccounts.every((a) => panelStates[a.id]?.muted);
  const zen = settings.zenMode;
  const showChromeTop = !zen || zenRevealTop || Boolean(modal || dialog || alerts.length > 0);
  const showChromeSide = !zen || zenRevealSide || Boolean(modal || dialog || alerts.length > 0);
  const focusedUrl = focusedState?.url ?? focusedAccount?.url ?? '';
  const isFavorite = data.bookmarks.some((b) => b.url === focusedUrl && focusedUrl !== '');

  const toggleZen = () => {
    void updateSettings({ zenMode: !settings.zenMode });
    setZenRevealTop(false);
    setZenRevealSide(false);
  };

  const platform = appInfo?.platform ?? 'win32';

  return (
    <div
      className={`app ${zen ? 'zen' : ''} platform-${platform} ${
        settings.sidebarCollapsed ? 'sidebar-collapsed' : ''
      }`}
    >
      <Sidebar
        t={t}
        data={data}
        workspace={activeWorkspace}
        accounts={workspaceAccounts.slice().sort((a, b) => a.order - b.order)}
        panelStates={panelStates}
        focusedId={focusedId}
        collapsed={settings.sidebarCollapsed}
        onToggleCollapse={() => void updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
        onSelectWorkspace={selectWorkspace}
        onNewWorkspace={() => setDialog({ kind: 'workspace-new' })}
        onEditWorkspace={(workspace) => setDialog({ kind: 'workspace-edit', workspace })}
        onDuplicateWorkspace={duplicateWorkspace}
        onDeleteWorkspace={(workspace) =>
          askConfirm({
            title: t('deleteWorkspaceConfirmTitle'),
            body: t('deleteWorkspaceConfirmBody'),
            confirmLabel: t('deleteWorkspace'),
            danger: true,
            onConfirm: () => deleteWorkspace(workspace),
          })
        }
        onNewAccount={() => setDialog({ kind: 'account-new' })}
        onSelectAccount={(id) => focusAccount(id, true)}
        onEditAccount={(account) => setDialog({ kind: 'account-edit', account })}
        onDuplicateAccount={duplicateAccount}
        onDeleteAccount={(account) =>
          askConfirm({
            title: t('deleteAccountConfirmTitle'),
            body: t('deleteAccountConfirmBody'),
            confirmLabel: t('deleteAccount'),
            danger: true,
            onConfirm: () => deleteAccount(account),
          })
        }
        onClearData={(account) =>
          askConfirm({
            title: t('clearDataConfirmTitle'),
            body: t('clearDataConfirmBody'),
            confirmLabel: t('clearData'),
            danger: true,
            onConfirm: () => void clearAccountData(account),
          })
        }
        onClearCache={(account) => void clearAccountCache(account)}
        onOpenAll={() => {
          updateData((d) => ({
            ...d,
            accounts: d.accounts.map((a) => (a.workspaceId === activeWorkspace.id ? { ...a, open: true } : a)),
          }));
        }}
        onCloseAll={() => {
          for (const account of openAccounts) unmountAccount(account.id);
          updateData((d) => ({
            ...d,
            accounts: d.accounts.map((a) => (a.workspaceId === activeWorkspace.id ? { ...a, open: false } : a)),
          }));
          focusedRef.current = null;
          setFocusedId(null);
        }}
        hidden={zen && !showChromeSide}
      />

      <div className="main">
        <div className={zen && !showChromeTop ? 'topbar-wrap zen-hidden' : 'topbar-wrap'}>
          <TopBar
            t={t}
            workspace={activeWorkspace}
            account={focusedAccount}
            state={focusedState}
            isFavorite={isFavorite}
            isFullscreen={isFullscreen}
            isMaximized={isMaximized}
            online={online}
            activeCount={openAccounts.length}
            allMuted={allMuted}
            platform={appInfo?.platform ?? 'win32'}
            zenMode={zen}
            urlFocusSignal={urlFocusSignal}
            onBack={() => focusedId && void api.panels.back(focusedId)}
            onForward={() => focusedId && void api.panels.forward(focusedId)}
            onReload={() =>
              focusedId && (focusedState?.loading ? void api.panels.stop(focusedId) : void api.panels.reload(focusedId))
            }
            onHome={() => focusedId && goHome(focusedId)}
            onNavigate={(raw) => handleNavigate(focusedId, raw)}
            onOpenInAll={openInAll}
            onToggleFavorite={toggleFavorite}
            onLayoutChange={(layout) =>
              updateData((d) => ({
                ...d,
                workspaces: d.workspaces.map((w) => (w.id === activeWorkspace.id ? { ...w, layout } : w)),
              }))
            }
            onZoomChange={(zoom) => {
              if (!focusedId) return;
              updateData((d) => ({
                ...d,
                accounts: d.accounts.map((a) => (a.id === focusedId ? { ...a, zoom } : a)),
              }));
              void api.panels.setZoom(focusedId, zoom);
            }}
            onToggleMute={() => {
              if (focusedId) void api.panels.setMuted(focusedId, !focusedState?.muted);
            }}
            onToggleMuteAll={() => void api.panels.setMutedAll(!allMuted)}
            onToggleFullscreen={() => {
              setIsFullscreen((v) => !v);
              api.windowControls.toggleFullscreen();
            }}
            onToggleZen={toggleZen}
            onMinimize={() => api.windowControls.minimize()}
            onToggleMaximize={() => api.windowControls.toggleMaximize()}
            onClose={() => api.windowControls.close()}
            onOpenDownloads={() => setModal('downloads')}
            onOpenExtensions={() => setModal('extensions')}
            onOpenReminders={() => {
              setReminderFocusId(null);
              setModal('reminders');
            }}
            onOpenSheet={() => setModal('sheet')}
            onOpenSettings={() => setModal('settings')}
            onOpenHelp={() => setModal('help')}
            onFocusPanel={() => focusedId && focusAccount(focusedId, true)}
            dragging={false}
          />
        </div>

        <PanelGrid
          t={t}
          workspace={activeWorkspace}
          accounts={workspaceAccounts}
          allAccounts={data.accounts}
          panelStates={panelStates}
          mountedIds={mountedIds}
          focusedId={focusedId}
          onFocus={(id) => {
            if (focusedRef.current !== id) {
              focusedRef.current = id;
              setFocusedId(id);
              void api.panels.focus(id, false);
              updateData((d) => ({
                ...d,
                workspaces: d.workspaces.map((w) =>
                  w.id === activeWorkspace.id ? { ...w, activeAccountId: id } : w,
                ),
              }));
            }
          }}
          onClosePanel={closePanel}
          onAddAccount={() => setDialog({ kind: 'account-new' })}
          onReload={(id) => void api.panels.reload(id)}
          onHome={goHome}
          onOpenInWorkspace={() => undefined}
          onToggleDesktopMode={(id, enabled) => void api.panels.setDesktopMode(id, enabled)}
          onMaximizeToggle={(id) => {
            focusAccount(id, true);
            updateData((d) => ({
              ...d,
              workspaces: d.workspaces.map((w) =>
                w.id === activeWorkspace.id
                  ? { ...w, layout: w.layout === 'single' ? 'grid' : 'single', activeAccountId: id }
                  : w,
              ),
            }));
          }}
          onUpdateFree={(free) =>
            updateData((d) => ({
              ...d,
              workspaces: d.workspaces.map((w) => (w.id === activeWorkspace.id ? { ...w, free } : w)),
            }))
          }
          onUpdateRatios={(ratios) =>
            updateData((d) => ({
              ...d,
              workspaces: d.workspaces.map((w) => (w.id === activeWorkspace.id ? { ...w, ratios } : w)),
            }))
          }
        />
      </div>

      {zen && settings.zenAutoReveal && (
        <>
          <div
            className="zen-zone top"
            onMouseEnter={() => {
              setZenRevealTop(true);
              reveal('top');
            }}
            onMouseLeave={() => setZenRevealTop(false)}
          />
          <div
            className="zen-zone side"
            onMouseEnter={() => {
              setZenRevealSide(true);
              reveal('side');
            }}
            onMouseLeave={() => setZenRevealSide(false)}
          />
          {zenRevealTop && <div className="zen-hint top">{t('zenHint')}</div>}
        </>
      )}

      {modal === 'settings' && (
        <SettingsModal
          t={t}
          settings={settings}
          appInfo={appInfo}
          onClose={() => setModal(null)}
          onChange={(patch) => void updateSettings(patch)}
          onOpenExtensions={() => setModal('extensions')}
          onExport={async () => {
            const result = await api.workspace.exportData();
            if (result.ok && !result.canceled) showToast(t('toastWorkspacesExported'));
            else if (!result.ok) showToast(t('toastExportFailed'));
          }}
          onImport={async () => {
            const result = await api.workspace.importData();
            if (result.ok && result.data) {
              dataRef.current = result.data;
              setDataState(result.data);
              showToast(t('toastWorkspacesImported'));
            } else if (!result.ok) showToast(t('toastInvalidFile'));
          }}
        />
      )}
      {modal === 'help' && <HelpModal t={t} platform={appInfo?.platform ?? 'win32'} onClose={() => setModal(null)} />}
      {modal === 'extensions' && (
        <ExtensionsModal t={t} onClose={() => setModal(null)} onToast={showToast} />
      )}
      {modal === 'reminders' && (
        <RemindersModal
          t={t}
          locale={locale}
          accounts={data.accounts}
          focusReminderId={reminderFocusId}
          onClose={() => {
            setModal(null);
            setReminderFocusId(null);
          }}
          onGoToAccount={goToReminderAccount}
        />
      )}
      {modal === 'sheet' && <SpreadsheetModal t={t} onClose={() => setModal(null)} />}
      {modal === 'downloads' && (
        <DownloadsDrawer
          t={t}
          items={downloads}
          onClose={() => setModal(null)}
          onCancel={(id) => void api.downloads.cancel(id)}
          onOpenFolder={(id) => void api.downloads.openFolder(id)}
          onClearFinished={() => void api.downloads.clearFinished()}
        />
      )}

      {dialog?.kind === 'workspace-new' && (
        <WorkspaceDialog
          t={t}
          defaultUrl={settings.homeUrl}
          onCancel={() => setDialog(null)}
          onSave={(values) => {
            setDialog(null);
            createWorkspace(values);
          }}
        />
      )}
      {dialog?.kind === 'workspace-edit' && (
        <WorkspaceDialog
          t={t}
          initial={dialog.workspace}
          defaultUrl={settings.homeUrl}
          onCancel={() => setDialog(null)}
          onSave={(values) => {
            setDialog(null);
            editWorkspace(dialog.workspace.id, values);
          }}
        />
      )}
      {dialog?.kind === 'account-new' && (
        <AccountDialog
          t={t}
          workspaces={data.workspaces}
          defaultUrl={activeWorkspace.defaultUrl || settings.homeUrl}
          onCancel={() => setDialog(null)}
          onSave={(values) => {
            setDialog(null);
            addAccount(values);
          }}
        />
      )}
      {dialog?.kind === 'account-edit' && (
        <AccountDialog
          t={t}
          initial={dialog.account}
          workspaces={data.workspaces}
          defaultUrl={activeWorkspace.defaultUrl || settings.homeUrl}
          onCancel={() => setDialog(null)}
          onSave={(values) => {
            setDialog(null);
            editAccount(dialog.account.id, values);
          }}
        />
      )}
      {dialog?.kind === 'confirm' && (
        <ConfirmDialog
          title={dialog.title}
          body={dialog.body}
          confirmLabel={dialog.confirmLabel}
          cancelLabel={t('cancel')}
          danger={dialog.danger}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            const action = dialog.onConfirm;
            setDialog(null);
            action();
          }}
        />
      )}

      {alerts.length > 0 && (
        <div className="alert-stack">
          {alerts.map((reminder) => {
            const account = data.accounts.find((a) => a.id === reminder.accountId);
            return (
              <div key={reminder.id} className={`alert-card priority-${reminder.priority}`}>
                <div className="alert-head">
                  <span className="alert-icon">
                    <BellRing size={18} />
                  </span>
                  <div className="alert-title">
                    <strong>{reminder.title}</strong>
                    <span className="muted small">
                      {formatDateTime(reminder.nextAt, locale)}
                      {account ? ` · ${account.name}` : ''}
                    </span>
                  </div>
                  <button
                    className="icon-btn small"
                    aria-label={t('close')}
                    onClick={() => setAlerts((list) => list.filter((r) => r.id !== reminder.id))}
                  >
                    <X size={15} />
                  </button>
                </div>
                {reminder.notes && <p className="alert-notes">{reminder.notes}</p>}
                <div className="alert-actions">
                  {account && (
                    <button
                      className="btn primary small"
                      onClick={() => {
                        goToReminderAccount(account.id);
                        setAlerts((list) => list.filter((r) => r.id !== reminder.id));
                      }}
                    >
                      <Maximize2 size={14} /> {t('gotoAccount')}
                    </button>
                  )}
                  <button
                    className="btn small"
                    onClick={async () => {
                      setAlerts((list) => list.filter((r) => r.id !== reminder.id));
                      await api.reminders.snooze(reminder.id, 5);
                    }}
                  >
                    <Clock size={14} /> {t('snooze5')}
                  </button>
                  <button
                    className="btn small"
                    onClick={async () => {
                      setAlerts((list) => list.filter((r) => r.id !== reminder.id));
                      await api.reminders.complete(reminder.id);
                    }}
                  >
                    <Check size={14} /> {t('complete')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toast && (
        <div className="toast" key={toast.key} role="status">
          {toast.message}
        </div>
      )}
    </div>
  );
}
