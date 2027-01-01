import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CloudDownload,
  Eye,
  EyeOff,
  FileSpreadsheet,
  HelpCircle,
  Home,
  Maximize2,
  Minus,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Square,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Account, PanelState, Workspace } from '../../../shared/types';
import { LAYOUTS, type LayoutKind } from '../../../shared/types';
import type { Translate } from '../i18n';
import { WorkspaceIcon } from './Sidebar';

const ZOOM_LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

export function TopBar(props: {
  t: Translate;
  workspace: Workspace;
  account: Account | null;
  state: PanelState | undefined;
  isFavorite: boolean;
  isFullscreen: boolean;
  isMaximized: boolean;
  online: boolean;
  activeCount: number;
  allMuted: boolean;
  platform: string;
  zenMode: boolean;
  urlFocusSignal: number;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onHome: () => void;
  onNavigate: (raw: string) => void;
  onOpenInAll: (raw: string) => void;
  onToggleFavorite: () => void;
  onLayoutChange: (layout: LayoutKind) => void;
  onZoomChange: (zoom: number) => void;
  onToggleMute: () => void;
  onToggleMuteAll: () => void;
  onToggleFullscreen: () => void;
  onToggleZen: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onOpenDownloads: () => void;
  onOpenExtensions: () => void;
  onOpenReminders: () => void;
  onOpenSheet: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onFocusPanel: () => void;
  dragging: boolean;
}) {
  const { t, workspace, account, state } = props;
  const [address, setAddress] = useState('');
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setAddress(state?.url ?? account?.url ?? workspace.defaultUrl ?? '');
  }, [editing, state?.url, account?.url, workspace.defaultUrl, account?.id]);

  useEffect(() => {
    if (props.urlFocusSignal > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [props.urlFocusSignal]);

  const submit = (all: boolean) => {
    const value = address.trim();
    if (!value) return;
    if (all) props.onOpenInAll(value);
    else props.onNavigate(value);
    setEditing(false);
    inputRef.current?.blur();
  };

  const zoomValue = state?.zoom ?? account?.zoom ?? 1;

  return (
    <header className="topbar" data-dragging={props.dragging ? 'true' : 'false'}>
      <div className="titlebar">
        <div className="brand">
          <span className="brand-mark">
            <WorkspaceIcon name={workspace.icon} size={14} />
          </span>
          <span className="brand-name">{workspace.name}</span>
        </div>
        <div className={`net-pill ${props.online ? 'online' : 'offline'}`}>
          <span className="status-dot" />
          {props.online ? t('online') : t('offline')}
        </div>
        <div className="titlebar-spacer" />
        <div className="titlebar-actions">
          <button className="icon-btn" title={t('remindersTitle')} aria-label={t('remindersTitle')} onClick={props.onOpenReminders}>
            <BellRing size={16} />
          </button>
          <button className="icon-btn" title={t('sheetTitle')} aria-label={t('sheetTitle')} onClick={props.onOpenSheet}>
            <FileSpreadsheet size={16} />
          </button>
          <button className="icon-btn" title={t('extensionsTitle')} aria-label={t('extensionsTitle')} onClick={props.onOpenExtensions}>
            <Puzzle size={16} />
          </button>
          <button className="icon-btn" title={t('downloadsTitle')} aria-label={t('downloadsTitle')} onClick={props.onOpenDownloads}>
            <CloudDownload size={16} />
          </button>
          <button className="icon-btn" title={t('settings')} aria-label={t('settings')} onClick={props.onOpenSettings}>
            <Settings size={16} />
          </button>
          <button className="icon-btn" title={t('help')} aria-label={t('help')} onClick={props.onOpenHelp}>
            <HelpCircle size={16} />
          </button>
          <span className="titlebar-sep" />
          <button
            className="icon-btn"
            title={t('fullscreen')}
            aria-label={t('fullscreen')}
            onClick={props.onToggleFullscreen}
          >
            <Maximize2 size={15} />
          </button>
          {props.platform !== 'darwin' && (
            <>
              <button className="icon-btn" title={t('minimize')} aria-label={t('minimize')} onClick={props.onMinimize}>
                <Minus size={15} />
              </button>
              <button
                className="icon-btn"
                title={props.isMaximized ? t('restore') : t('maximize')}
                aria-label={props.isMaximized ? t('restore') : t('maximize')}
                onClick={props.onToggleMaximize}
              >
                {props.isMaximized ? <Square size={13} /> : <Square size={14} />}
              </button>
              <button className="icon-btn close" title={t('closeWindow')} aria-label={t('closeWindow')} onClick={props.onClose}>
                <X size={16} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="toolbar">
        <div className="nav-group">
          <button className="icon-btn" title={t('back')} aria-label={t('back')} disabled={!state?.canGoBack} onClick={props.onBack}>
            <ArrowLeft size={17} />
          </button>
          <button
            className="icon-btn"
            title={t('forward')}
            aria-label={t('forward')}
            disabled={!state?.canGoForward}
            onClick={props.onForward}
          >
            <ArrowRight size={17} />
          </button>
          <button
            className="icon-btn"
            title={state?.loading ? t('stop') : t('reload')}
            aria-label={state?.loading ? t('stop') : t('reload')}
            onClick={props.onReload}
          >
            {state?.loading ? <X size={17} /> : <RefreshCw size={17} />}
          </button>
          <button className="icon-btn" title={t('home')} aria-label={t('home')} onClick={props.onHome}>
            <Home size={17} />
          </button>
        </div>

        <form
          className="address-bar"
          onSubmit={(event) => {
            event.preventDefault();
            submit(false);
          }}
        >
          <Search size={15} className="address-icon" />
          <input
            ref={inputRef}
            value={address}
            spellCheck={false}
            placeholder={t('openUrlPlaceholder')}
            aria-label={t('openUrlPlaceholder')}
            onFocus={(event) => {
              setEditing(true);
              event.currentTarget.select();
            }}
            onBlur={() => setEditing(false)}
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setEditing(false);
                setAddress(state?.url ?? '');
                inputRef.current?.blur();
              }
            }}
          />
          <button type="button" className="address-action" title={t('openInAll')} onClick={() => submit(true)}>
            {t('openInAll')}
          </button>
          <button
            type="button"
            className={`icon-btn small ${props.isFavorite ? 'active-star' : ''}`}
            title={props.isFavorite ? t('removeFavorite') : t('addFavorite')}
            aria-label={props.isFavorite ? t('removeFavorite') : t('addFavorite')}
            onClick={props.onToggleFavorite}
          >
            <Star size={15} fill={props.isFavorite ? 'currentColor' : 'none'} />
          </button>
        </form>

        <div className="toolbar-group">
          <label className="select-wrap" title={t('layouts')}>
            <select
              className="select"
              aria-label={t('layouts')}
              value={workspace.layout}
              onChange={(event) => props.onLayoutChange(event.target.value as LayoutKind)}
            >
              {LAYOUTS.map((layout) => (
                <option key={layout} value={layout}>
                  {t(
                    layout === 'grid'
                      ? 'layoutGrid'
                      : layout === 'single'
                        ? 'layoutSingle'
                        : layout === 'cols'
                          ? 'layoutCols'
                          : layout === 'rows'
                            ? 'layoutRows'
                            : 'layoutFree',
                  )}
                </option>
              ))}
            </select>
          </label>

          <label className="select-wrap" title={t('zoom')}>
            <select
              className="select narrow"
              aria-label={t('zoom')}
              value={ZOOM_LEVELS.includes(zoomValue) ? zoomValue : 1}
              onChange={(event) => props.onZoomChange(Number(event.target.value))}
            >
              {ZOOM_LEVELS.map((zoom) => (
                <option key={zoom} value={zoom}>
                  {Math.round(zoom * 100)}%
                </option>
              ))}
            </select>
          </label>

          <button
            className="icon-btn"
            title={state?.muted ? t('unmuteActive') : t('muteActive')}
            aria-label={state?.muted ? t('unmuteActive') : t('muteActive')}
            onClick={props.onToggleMute}
          >
            {state?.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <button
            className={`icon-btn ${props.allMuted ? 'active-toggle' : ''}`}
            title={props.allMuted ? t('unmuteAll') : t('muteAll')}
            aria-label={props.allMuted ? t('unmuteAll') : t('muteAll')}
            onClick={props.onToggleMuteAll}
          >
            {props.allMuted ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            className={`icon-btn ${props.zenMode ? 'active-toggle' : ''}`}
            title={props.zenMode ? t('zenExit') : t('zenEnter')}
            aria-label={props.zenMode ? t('zenExit') : t('zenEnter')}
            onClick={props.onToggleZen}
          >
            {props.zenMode ? <Eye size={17} /> : <EyeOff size={17} />}
          </button>
        </div>

        <div className="toolbar-status" title={t('activeAccount')}>
          <span className="active-dot" />
          <strong>{props.activeCount}</strong> {t('active')}
        </div>
      </div>
    </header>
  );
}
