import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  GripHorizontal,
  Home,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import type { Account, FreeRect, PanelState, Workspace } from '../../../shared/types';
import type { Translate } from '../i18n';
import { api } from '../api';

interface DragState {
  id: string;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  rect: FreeRect;
  containerWidth: number;
  containerHeight: number;
}

function defaultRect(index: number): FreeRect {
  const col = index % 2;
  const row = Math.floor(index / 2) % 2;
  return { x: col * 0.5 + 0.01, y: row * 0.5 + 0.01, w: 0.48, h: 0.48 };
}

export function PanelGrid(props: {
  t: Translate;
  workspace: Workspace;
  accounts: Account[];
  allAccounts: Account[];
  panelStates: Record<string, PanelState>;
  mountedIds: Set<string>;
  focusedId: string | null;
  hidden?: boolean;
  onFocus: (id: string) => void;
  onClosePanel: (id: string) => void;
  onAddAccount: () => void;
  onReload: (id: string) => void;
  onHome: (id: string) => void;
  onOpenInWorkspace: (id: string) => void;
  onToggleDesktopMode: (id: string, enabled: boolean) => void;
  onMaximizeToggle: (id: string) => void;
  onUpdateFree: (free: Record<string, FreeRect>) => void;
  onUpdateRatios: (ratios: { col: number; row: number }) => void;
}) {
  const { workspace, accounts, panelStates, mountedIds, focusedId, t } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const boundsFrame = useRef<number | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [liveRect, setLiveRect] = useState<{ id: string; rect: FreeRect } | null>(null);

  const openAccounts = useMemo(() => accounts.filter((a) => a.open), [accounts]);

  const visibleAccounts = useMemo(() => {
    if (workspace.layout === 'single') {
      const focused = openAccounts.find((a) => a.id === focusedId) ?? openAccounts[0];
      return focused ? [focused] : [];
    }
    return openAccounts;
  }, [openAccounts, workspace.layout, focusedId]);

  const visibleKey = visibleAccounts.map((a) => a.id).join(',');
  const mountedKey = visibleAccounts
    .filter((a) => mountedIds.has(a.id))
    .map((a) => a.id)
    .join(',');

  const sendBounds = useCallback(() => {
    if (boundsFrame.current !== null) return;
    boundsFrame.current = requestAnimationFrame(() => {
      boundsFrame.current = null;
      const container = containerRef.current;
      if (!container) return;
      const items: Array<{ id: string; x: number; y: number; width: number; height: number }> = [];
      container.querySelectorAll<HTMLElement>('[data-panel-viewport]').forEach((el) => {
        const id = el.dataset.panelViewport as string;
        const rect = el.getBoundingClientRect();
        items.push({
          id,
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      });
      api.panels.setBounds(items);
    });
  }, []);

  useEffect(() => {
    api.panels.setVisible(visibleKey ? visibleKey.split(',') : []);
    sendBounds();
  }, [visibleKey, sendBounds]);

  // A panel becomes "mounted" one render after mount() is requested; attributes
  // on its viewport placeholder only exist after that render, so report bounds
  // again whenever the set of mounted visible panels changes.
  useEffect(() => {
    sendBounds();
  }, [mountedKey, sendBounds]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => sendBounds());
    observer.observe(container);
    container.querySelectorAll<HTMLElement>('[data-panel-viewport]').forEach((el) => observer.observe(el));
    window.addEventListener('resize', sendBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sendBounds);
    };
  }, [sendBounds, visibleKey, mountedKey, props.hidden]);

  useLayoutEffect(() => {
    sendBounds();
  }, [sendBounds, visibleKey, mountedKey, workspace.layout, workspace.ratios.col, workspace.ratios.row, props.hidden]);

  useEffect(() => {
    return () => {
      if (boundsFrame.current !== null) cancelAnimationFrame(boundsFrame.current);
    };
  }, []);

  // Free layout dragging
  useEffect(() => {
    if (!drag) return;
    const onMove = (event: PointerEvent) => {
      const dx = (event.clientX - drag.startX) / drag.containerWidth;
      const dy = (event.clientY - drag.startY) / drag.containerHeight;
      let rect: FreeRect;
      if (drag.mode === 'move') {
        rect = {
          ...drag.rect,
          x: Math.min(1 - drag.rect.w, Math.max(0, drag.rect.x + dx)),
          y: Math.min(1 - drag.rect.h, Math.max(0, drag.rect.y + dy)),
        };
      } else {
        rect = {
          ...drag.rect,
          w: Math.min(1 - drag.rect.x, Math.max(0.12, drag.rect.w + dx)),
          h: Math.min(1 - drag.rect.y, Math.max(0.12, drag.rect.h + dy)),
        };
      }
      setLiveRect({ id: drag.id, rect });
    };
    const onUp = () => {
      setLiveRect((current) => {
        if (current && current.id === drag.id) {
          props.onUpdateFree({ ...workspace.free, [current.id]: current.rect });
        }
        return null;
      });
      setDrag(null);
      setTimeout(sendBounds, 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [drag, workspace.free, props]);

  useEffect(() => {
    setTimeout(sendBounds, 0);
  }, [liveRect, sendBounds]);

  const beginDrag = (event: React.PointerEvent, id: string, mode: 'move' | 'resize') => {
    if (workspace.layout !== 'free') return;
    event.preventDefault();
    event.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    const index = openAccounts.findIndex((a) => a.id === id);
    const rect = liveRect?.id === id ? liveRect.rect : workspace.free[id] ?? defaultRect(Math.max(0, index));
    setDrag({
      id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      rect,
      containerWidth: bounds.width,
      containerHeight: bounds.height,
    });
  };

  const renderPanel = (account: Account, style?: React.CSSProperties) => {
    const state = panelStates[account.id];
    const mounted = mountedIds.has(account.id);
    const isFocused = focusedId === account.id;
    const crashed = Boolean(state?.crashed);
    const hasError = state?.errorCode !== null && state?.errorCode !== undefined;
    const showShield = crashed || hasError;
    const title = state?.title || account.name;
    return (
      <section
        key={account.id}
        className={`panel-card ${isFocused ? 'focused' : ''}`}
        style={style}
        onPointerDown={() => props.onFocus(account.id)}
      >
        <header
          className={`panel-head ${workspace.layout === 'free' ? 'draggable' : ''}`}
          onPointerDown={(event) => {
            if (workspace.layout === 'free' && (event.target as HTMLElement).closest('button')) return;
            if (workspace.layout === 'free') beginDrag(event, account.id, 'move');
          }}
        >
          {workspace.layout === 'free' && <GripHorizontal size={14} className="grip" />}
          <span className="panel-dot" style={{ backgroundColor: account.color }} />
          <span className="panel-name">{account.name}</span>
          <span className="panel-title" title={state?.url ?? account.url}>
            {title}
          </span>
          {state?.audible && !state?.muted && <span className="audible-dot" title={t('diagAudible')} />}
          <div className="panel-actions">
            {state?.loading && <span className="spinner" />}
            <button
              className="icon-btn tiny"
              title={t('home')}
              aria-label={t('home')}
              onClick={(event) => {
                event.stopPropagation();
                props.onHome(account.id);
              }}
            >
              <Home size={13} />
            </button>
            <button
              className={`icon-btn tiny ${state?.desktopMode ? 'active-toggle' : ''}`}
              title={state?.desktopMode ? t('desktopModeOff') : t('desktopModeOn')}
              aria-label={state?.desktopMode ? t('desktopModeOff') : t('desktopModeOn')}
              onClick={(event) => {
                event.stopPropagation();
                props.onToggleDesktopMode(account.id, !state?.desktopMode);
              }}
            >
              <Monitor size={13} />
            </button>
            <button
              className="icon-btn tiny"
              title={workspace.layout === 'single' ? t('restorePanel') : t('maximizePanel')}
              aria-label={workspace.layout === 'single' ? t('restorePanel') : t('maximizePanel')}
              onClick={(event) => {
                event.stopPropagation();
                props.onMaximizeToggle(account.id);
              }}
            >
              {workspace.layout === 'single' ? <RotateCcw size={13} /> : <Square size={12} />}
            </button>
            <button
              className="icon-btn tiny"
              title={t('closePanel')}
              aria-label={t('closePanel')}
              onClick={(event) => {
                event.stopPropagation();
                props.onClosePanel(account.id);
              }}
            >
              <X size={14} />
            </button>
          </div>
        </header>
        <div className="panel-viewport" data-panel-viewport={mounted ? account.id : undefined}>
          {!mounted && <div className="panel-placeholder">…</div>}
          {showShield && (
            <div className="panel-shield">
              {crashed ? (
                <>
                  <AlertTriangle size={26} />
                  <strong>{t('pageCrashed')}</strong>
                  <p>{t('pageCrashedBody')}</p>
                </>
              ) : (
                <>
                  <AlertTriangle size={26} />
                  <strong>{t('pageError')}</strong>
                  <p className="mono">{state?.errorDescription ?? `Error ${state?.errorCode}`}</p>
                </>
              )}
              <button
                className="btn primary"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onReload(account.id);
                }}
              >
                <RefreshCw size={14} /> {t('tryAgain')}
              </button>
            </div>
          )}
        </div>
        {workspace.layout === 'free' && (
          <div
            className="resize-handle"
            title="Resize"
            onPointerDown={(event) => beginDrag(event, account.id, 'resize')}
          />
        )}
      </section>
    );
  };

  if (openAccounts.length === 0) {
    return (
      <div className={`panel-area ${props.hidden ? 'hidden-area' : ''}`} ref={containerRef}>
        <div className="empty-state">
          <div className="empty-art">
            <Square size={32} />
          </div>
          <h3>{t('emptyTitle')}</h3>
          <p>{t('emptyBody')}</p>
          <button className="btn primary" onClick={props.onAddAccount}>
            <Plus size={16} /> {t('emptyAddAccount')}
          </button>
        </div>
      </div>
    );
  }

  if (workspace.layout === 'free') {
    const sorted = visibleAccounts;
    return (
      <div className={`panel-area free-area ${props.hidden ? 'hidden-area' : ''}`} ref={containerRef}>
        {sorted.map((account, index) => {
          const rect = liveRect?.id === account.id ? liveRect.rect : workspace.free[account.id] ?? defaultRect(index);
          return renderPanel(account, {
            position: 'absolute',
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${rect.w * 100}%`,
            height: `${rect.h * 100}%`,
          });
        })}
      </div>
    );
  }

  if (workspace.layout === 'cols') {
    const columnCount = Math.min(2, visibleAccounts.length);
    const columns: Account[][] = Array.from({ length: columnCount }, () => []);
    visibleAccounts.forEach((account, index) => columns[index % columnCount].push(account));
    const firstWidth = columnCount === 1 ? 100 : workspace.ratios.col;
    return (
      <div className={`panel-area cols-container ${props.hidden ? 'hidden-area' : ''}`} ref={containerRef}>
        {columns.map((column, colIndex) => (
          <div
            key={colIndex}
            className="layout-strip"
            style={{ width: `${colIndex === 0 ? firstWidth : (100 - firstWidth) / Math.max(1, columnCount - 1)}%` }}
          >
            {column.map((account) => renderPanel(account))}
          </div>
        ))}
      </div>
    );
  }

  if (workspace.layout === 'rows') {
    const rowCount = Math.min(2, visibleAccounts.length);
    const rows: Account[][] = Array.from({ length: rowCount }, () => []);
    visibleAccounts.forEach((account, index) => rows[index % rowCount].push(account));
    const firstHeight = rowCount === 1 ? 100 : workspace.ratios.row;
    return (
      <div className={`panel-area rows-container ${props.hidden ? 'hidden-area' : ''}`} ref={containerRef}>
        {rows.map((row, rowIndex) => (
          <div
            key={rowIndex}
            className="layout-strip horizontal"
            style={{ height: `${rowIndex === 0 ? firstHeight : 100 - firstHeight}%` }}
          >
            {row.map((account) => renderPanel(account))}
          </div>
        ))}
      </div>
    );
  }

  // grid + single
  return (
    <div className={`panel-area ${props.hidden ? 'hidden-area' : ''}`} ref={containerRef}>
      <div
        className="panel-grid"
        data-count={visibleAccounts.length > 9 ? 'many' : String(visibleAccounts.length)}
      >
        {visibleAccounts.map((account) => renderPanel(account))}
      </div>
    </div>
  );
}
