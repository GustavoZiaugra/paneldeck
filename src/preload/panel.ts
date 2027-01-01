import { contextBridge, ipcRenderer } from 'electron';
import type { LiteConfig } from '../shared/types';

const DEFAULT_LITE: LiteConfig = {
  reduceMotion: false,
  fpsCap: 0,
  hiddenFpsCap: 0,
  resolution: 1,
};

function readLiteConfig(): LiteConfig {
  try {
    const value = ipcRenderer.sendSync('panels:lite-config') as Partial<LiteConfig> | null;
    if (value && typeof value === 'object') {
      return {
        reduceMotion: Boolean(value.reduceMotion),
        fpsCap: Number(value.fpsCap) || 0,
        hiddenFpsCap: Number(value.hiddenFpsCap) || 0,
        resolution: Number(value.resolution) || 1,
      };
    }
  } catch {
    /* use defaults */
  }
  return DEFAULT_LITE;
}

const lite = readLiteConfig();

const notifyInteraction = () => {
  try {
    ipcRenderer.send('panels:interacted');
  } catch {
    /* ignore */
  }
};

window.addEventListener('pointerdown', notifyInteraction, true);
window.addEventListener('keydown', notifyInteraction, true);
window.addEventListener('focus', notifyInteraction, true);
window.addEventListener('wheel', notifyInteraction, { capture: true, passive: true });

if (lite.reduceMotion || lite.fpsCap > 0 || lite.hiddenFpsCap > 0 || lite.resolution < 1) {
  try {
    contextBridge.executeInMainWorld({
      func: (cfg: LiteConfig) => {
        const state = window as unknown as Record<string, unknown>;
        if (state.__oidLiteApplied) return;
        state.__oidLiteApplied = true;

        if (cfg.reduceMotion) {
          const style = document.createElement('style');
          style.setAttribute('data-oid-lite', '');
          style.textContent =
            '*,*::before,*::after{animation-duration:0.01ms !important;animation-delay:0s !important;animation-iteration-count:1 !important;transition-duration:0s !important;transition-delay:0s !important;scroll-behavior:auto !important;backdrop-filter:none !important;}';
          const attach = () => {
            const root = document.head || document.documentElement;
            if (!root) return false;
            if (!style.isConnected) root.appendChild(style);
            return true;
          };
          if (!attach()) {
            const observer = new MutationObserver(() => {
              if (attach()) observer.disconnect();
            });
            observer.observe(document, { childList: true, subtree: true });
          }
          document.addEventListener('DOMContentLoaded', () => {
            attach();
          });
        }

        if (cfg.fpsCap > 0 || cfg.hiddenFpsCap > 0) {
          const nativeRaf = window.requestAnimationFrame.bind(window);
          type Callback = FrameRequestCallback;
          const queue = new Map<number, Callback>();
          let nextId = 0;
          let scheduled = false;
          let lastRun = 0;
          const schedule = () => {
            if (scheduled) return;
            scheduled = true;
            nativeRaf(tick);
          };
          const tick = (timestamp: number) => {
            scheduled = false;
            const hidden =
              Boolean((window as unknown as { __oidPanelHidden?: boolean }).__oidPanelHidden) ||
              document.visibilityState === 'hidden';
            const cap = hidden && cfg.hiddenFpsCap > 0 ? cfg.hiddenFpsCap : cfg.fpsCap;
            if (cap > 0 && lastRun > 0 && timestamp - lastRun < 1000 / cap - 0.5) {
              schedule();
              return;
            }
            lastRun = timestamp;
            const callbacks = [...queue.values()];
            queue.clear();
            for (const callback of callbacks) {
              try {
                callback(timestamp);
              } catch (error) {
                setTimeout(() => {
                  throw error;
                });
              }
            }
            if (queue.size > 0) schedule();
          };
          window.requestAnimationFrame = (callback: Callback) => {
            const id = ++nextId;
            queue.set(id, callback);
            schedule();
            return id;
          };
          window.cancelAnimationFrame = (id: number) => {
            queue.delete(id);
          };
        }

        if (cfg.resolution < 1) {
          const descriptor =
            Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') ??
            Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio');
          const originalGetter = descriptor?.get ? descriptor.get.bind(window) : null;
          const originalRatio = window.devicePixelRatio || 1;
          Object.defineProperty(window, 'devicePixelRatio', {
            configurable: true,
            get: () => (originalGetter ? Number(originalGetter()) : originalRatio) * cfg.resolution,
          });
          const canvasProto = HTMLCanvasElement.prototype;
          const originalGetContext = canvasProto.getContext;
          canvasProto.getContext = function (
            this: HTMLCanvasElement,
            type: string,
            options?: unknown,
          ) {
            if (
              typeof type === 'string' &&
              type.toLowerCase().startsWith('webgl') &&
              (options === undefined || typeof options === 'object')
            ) {
              const patched = { ...(options as Record<string, unknown> | undefined), antialias: false };
              return originalGetContext.call(this, type as 'webgl', patched as WebGLContextAttributes);
            }
            return originalGetContext.apply(this, arguments as never);
          } as typeof canvasProto.getContext;
        }
      },
      args: [lite],
    });
  } catch (error) {
    console.warn('[paneldeck] lite mode failed', error);
  }
}
