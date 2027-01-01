import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  views: [] as Array<{
    webContents: {
      id: number;
      on: ReturnType<typeof vi.fn>;
      listeners: Map<string, (...args: unknown[]) => void>;
      emit: (event: string, ...args: unknown[]) => void;
      setZoomFactor: ReturnType<typeof vi.fn>;
      disableDeviceEmulation: ReturnType<typeof vi.fn>;
      enableDeviceEmulation: ReturnType<typeof vi.fn>;
      loadURL: ReturnType<typeof vi.fn>;
      [key: string]: unknown;
    };
    setVisible: ReturnType<typeof vi.fn>;
    setBounds: ReturnType<typeof vi.fn>;
    setBackgroundColor: ReturnType<typeof vi.fn>;
  }>,
  ipcOn: vi.fn(),
}));

vi.mock('electron', () => {
  class MockWebContents {
    id = 42;
    listeners = new Map<string, (...args: unknown[]) => void>();
    navigationHistory = { canGoBack: () => false, canGoForward: () => false };
    on = vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      this.listeners.set(event, listener);
    });
    setWindowOpenHandler = vi.fn();
    loadURL = vi.fn(() => Promise.resolve());
    isDestroyed = vi.fn(() => false);
    isFocused = vi.fn(() => false);
    focus = vi.fn();
    disableDeviceEmulation = vi.fn();
    enableDeviceEmulation = vi.fn();
    setZoomFactor = vi.fn();
    getURL = vi.fn(() => '');
    stop = vi.fn();
    reload = vi.fn();
    reloadIgnoringCache = vi.fn();
    emit(event: string, ...args: unknown[]) {
      this.listeners.get(event)?.(...args);
    }
  }
  class MockWebContentsView {
    webContents = new MockWebContents();
    setBackgroundColor = vi.fn();
    setVisible = vi.fn();
    setBounds = vi.fn();
    constructor() {
      mocks.views.push(this as unknown as (typeof mocks.views)[number]);
    }
  }
  return {
    WebContentsView: MockWebContentsView,
    BrowserWindow: class {},
    Menu: { buildFromTemplate: vi.fn(() => ({ popup: vi.fn() })) },
    ipcMain: { on: mocks.ipcOn },
  };
});

vi.mock('./settings', () => ({
  getSettings: () => ({ backgroundActivity: 'efficient' }),
  liteConfigOf: () => ({ reduceMotion: false, fpsCap: 0, hiddenFpsCap: 0, resolution: 1 }),
}));

import type { SessionManager } from './sessions';
import type { AppLogger } from './store';
import { PanelManager } from './panels';

const logger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
} as unknown as AppLogger;

const sessions = {
  get: () => ({}),
  partitionOf: (id: string) => `persist:${id}`,
} as unknown as SessionManager;

function createManager() {
  const win = {
    contentView: { addChildView: vi.fn(), removeChildView: vi.fn() },
    webContents: { send: vi.fn() },
    isDestroyed: () => false,
  };
  const manager = new PanelManager(win as never, sessions, logger);
  return { manager, win };
}

describe('PanelManager desktop mode', () => {
  beforeEach(() => {
    mocks.views.length = 0;
    mocks.ipcOn.mockClear();
  });

  it('mounts with saved desktopMode state and applies zoom without device emulation', () => {
    const { manager, win } = createManager();
    manager.mount({ id: 'acc-1', url: 'https://example.test', zoom: 1, desktopMode: true });
    const view = mocks.views[0];
    const wc = view.webContents;

    expect(win.webContents.send).toHaveBeenCalledWith(
      'panels:state',
      expect.objectContaining({
        id: 'acc-1',
        state: expect.objectContaining({ desktopMode: true, zoom: 1 }),
      }),
    );
    expect(wc.loadURL).toHaveBeenCalledWith('https://example.test');

    manager.setBounds([{ id: 'acc-1', x: 0, y: 0, width: 640, height: 400 }]);
    // Electron 45 segfaults when disableDeviceEmulation() is called on a fresh
    // WebContentsView during startup; desktop mode now uses page zoom only.
    expect(wc.disableDeviceEmulation).not.toHaveBeenCalled();
    expect(wc.enableDeviceEmulation).not.toHaveBeenCalled();
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(0.5);
  });

  it('reapplies desktop viewport on navigation and after navigation changes', () => {
    const { manager } = createManager();
    manager.mount({ id: 'acc-1', url: 'https://example.test', zoom: 1, desktopMode: true });
    const wc = mocks.views[0].webContents;
    manager.setBounds([{ id: 'acc-1', x: 0, y: 0, width: 640, height: 400 }]);
    wc.setZoomFactor.mockClear();

    wc.emit('did-navigate', {}, 'https://twitch.tv/example');
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(0.5);

    wc.setZoomFactor.mockClear();
    wc.emit('did-finish-load');
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(0.5);
    expect(wc.enableDeviceEmulation).not.toHaveBeenCalled();
  });

  it('switches between desktop fit zoom and regular configured zoom', () => {
    const { manager } = createManager();
    manager.mount({ id: 'acc-1', url: 'https://example.test', zoom: 1, desktopMode: true });
    const wc = mocks.views[0].webContents;
    manager.setBounds([{ id: 'acc-1', x: 0, y: 0, width: 640, height: 400 }]);
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(0.5);

    manager.setZoom('acc-1', 1.5);
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(0.75);

    manager.setDesktopMode('acc-1', false);
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(1.5);
    expect(wc.disableDeviceEmulation).not.toHaveBeenCalled();

    manager.setDesktopMode('acc-1', true);
    expect(wc.setZoomFactor).toHaveBeenLastCalledWith(0.75);
    expect(wc.disableDeviceEmulation).not.toHaveBeenCalled();
    expect(wc.enableDeviceEmulation).not.toHaveBeenCalled();
  });

  it('never touches device emulation APIs through the full viewport lifecycle', () => {
    const { manager } = createManager();
    manager.mount({ id: 'acc-1', url: 'https://example.test', zoom: 1, desktopMode: true });
    const wc = mocks.views[0].webContents;
    manager.setBounds([{ id: 'acc-1', x: 0, y: 0, width: 640, height: 400 }]);
    wc.emit('did-navigate', {}, 'https://twitch.tv/example');
    wc.emit('did-finish-load');
    manager.setZoom('acc-1', 1.5);
    manager.setDesktopMode('acc-1', false);
    manager.setDesktopMode('acc-1', true);

    expect(wc.disableDeviceEmulation).not.toHaveBeenCalled();
    expect(wc.enableDeviceEmulation).not.toHaveBeenCalled();
  });

  it('emits desktopMode changes to the renderer', () => {
    const { manager, win } = createManager();
    manager.mount({ id: 'acc-1', url: 'https://example.test', zoom: 1, desktopMode: false });
    win.webContents.send.mockClear();

    manager.setDesktopMode('acc-1', true);
    expect(win.webContents.send).toHaveBeenLastCalledWith(
      'panels:state',
      expect.objectContaining({
        id: 'acc-1',
        state: expect.objectContaining({ desktopMode: true }),
      }),
    );
  });
});
