import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  Flame,
  Gamepad2,
  LayoutGrid,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  Zap,
  PanelLeft,
  Home,
} from 'lucide-react';
import type { Account, PanelState, Workspace, WorkspaceData } from '../../../shared/types';
import type { Translate } from '../i18n';

const ICONS = ['layout-grid', 'gamepad-2', 'sparkles', 'star', 'shield', 'flame', 'zap'] as const;
export type WorkspaceIconName = (typeof ICONS)[number];

export function WorkspaceIcon({ name, size = 15 }: { name: string; size?: number }) {
  switch (name) {
    case 'gamepad-2':
      return <Gamepad2 size={size} />;
    case 'sparkles':
      return <Sparkles size={size} />;
    case 'star':
      return <Star size={size} />;
    case 'shield':
      return <Shield size={size} />;
    case 'flame':
      return <Flame size={size} />;
    case 'zap':
      return <Zap size={size} />;
    default:
      return <LayoutGrid size={size} />;
  }
}

export { ICONS as WORKSPACE_ICONS };

function accountStatus(
  account: Account,
  state: PanelState | undefined,
): 'closed' | 'loading' | 'online' | 'error' | 'crashed' {
  if (!account.open) return 'closed';
  if (!state) return 'loading';
  if (state.crashed) return 'crashed';
  if (state.errorCode !== null && state.errorCode !== undefined) return 'error';
  if (state.loading) return 'loading';
  return 'online';
}

export function Sidebar(props: {
  t: Translate;
  data: WorkspaceData;
  workspace: Workspace;
  accounts: Account[];
  panelStates: Record<string, PanelState>;
  focusedId: string | null;
  collapsed: boolean;
  hidden?: boolean;
  onToggleCollapse: () => void;
  onSelectWorkspace: (id: string) => void;
  onNewWorkspace: () => void;
  onEditWorkspace: (workspace: Workspace) => void;
  onDuplicateWorkspace: (workspace: Workspace) => void;
  onDeleteWorkspace: (workspace: Workspace) => void;
  onNewAccount: () => void;
  onSelectAccount: (id: string) => void;
  onEditAccount: (account: Account) => void;
  onDuplicateAccount: (account: Account) => void;
  onDeleteAccount: (account: Account) => void;
  onClearData: (account: Account) => void;
  onClearCache: (account: Account) => void;
  onOpenAll: () => void;
  onCloseAll: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const { t, data, workspace, accounts, panelStates, focusedId, collapsed } = props;
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [wsMenuFor, setWsMenuFor] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuFor && !wsMenuFor) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuFor(null);
        setWsMenuFor(null);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuFor, wsMenuFor]);

  const openCount = accounts.filter((a) => a.open).length;

  if (props.hidden) return null;

  if (collapsed) {
    return (
      <aside
        className={`sidebar collapsed ${props.hidden ? 'zen-hidden' : ''}`}
        aria-label={t('workspaces')}
        onMouseEnter={props.onMouseEnter}
        onMouseLeave={props.onMouseLeave}
      >
        <button className="icon-btn sidebar-expand" onClick={props.onToggleCollapse} title={t('expand')}>
          <ChevronRight size={18} />
        </button>
        <div className="ws-rail">
          {data.workspaces.map((ws) => (
            <button
              key={ws.id}
              className={`ws-rail-item ${ws.id === workspace.id ? 'active' : ''}`}
              style={{ color: ws.color, borderColor: ws.id === workspace.id ? ws.color : 'transparent' }}
              title={ws.name}
              onClick={() => props.onSelectWorkspace(ws.id)}
            >
              <WorkspaceIcon name={ws.icon} />
            </button>
          ))}
          <button className="ws-rail-item add" title={t('newWorkspace')} onClick={props.onNewWorkspace}>
            <Plus size={16} />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="sidebar"
      aria-label={t('workspaces')}
      onMouseEnter={props.onMouseEnter}
      onMouseLeave={props.onMouseLeave}
    >
      <div className="sidebar-head">
        <span className="sidebar-title">{t('workspaces')}</span>
        <div className="sidebar-head-actions">
          <button className="icon-btn" onClick={props.onNewWorkspace} title={t('newWorkspace')} aria-label={t('newWorkspace')}>
            <Plus size={16} />
          </button>
          <button className="icon-btn" onClick={props.onToggleCollapse} title={t('collapse')} aria-label={t('collapse')}>
            <ChevronLeft size={16} />
          </button>
        </div>
      </div>

      <div className="workspace-list">
        {data.workspaces
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((ws) => {
            const wsAccounts = data.accounts.filter((a) => a.workspaceId === ws.id);
            const isActive = ws.id === workspace.id;
            return (
              <div key={ws.id} className={`workspace-item ${isActive ? 'active' : ''}`}>
                <button
                  className="workspace-main"
                  onClick={() => props.onSelectWorkspace(ws.id)}
                  title={ws.name}
                >
                  <span className="workspace-icon" style={{ color: ws.color }}>
                    <WorkspaceIcon name={ws.icon} />
                  </span>
                  <span className="workspace-text">
                    <span className="workspace-name">{ws.name}</span>
                    <span className="workspace-meta">
                      {t('openAccountSummary', { open: wsAccounts.filter((a) => a.open).length, total: wsAccounts.length })}
                    </span>
                  </span>
                </button>
                <button
                  className="icon-btn small ws-more"
                  aria-label={t('editWorkspace')}
                  onClick={(event) => {
                    event.stopPropagation();
                    setWsMenuFor(wsMenuFor === ws.id ? null : ws.id);
                    setMenuFor(null);
                  }}
                >
                  <MoreVertical size={14} />
                </button>
                {wsMenuFor === ws.id && (
                  <div className="context-menu ws-menu" ref={menuRef} onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => {
                        setWsMenuFor(null);
                        props.onEditWorkspace(ws);
                      }}
                    >
                      <Pencil size={14} /> {t('editWorkspace')}
                    </button>
                    <button
                      onClick={() => {
                        setWsMenuFor(null);
                        props.onDuplicateWorkspace(ws);
                      }}
                    >
                      <Copy size={14} /> {t('duplicateWorkspace')}
                    </button>
                    <button
                      className="danger-text"
                      disabled={data.workspaces.length <= 1}
                      onClick={() => {
                        setWsMenuFor(null);
                        props.onDeleteWorkspace(ws);
                      }}
                    >
                      <Trash2 size={14} /> {t('deleteWorkspace')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
      </div>

      <div className="sidebar-divider" />

      <div className="sidebar-head accounts-head">
        <span className="sidebar-title">
          {t('accounts')} <span className="count-pill">{accounts.length}</span>
        </span>
        <div className="sidebar-head-actions">
          <button className="icon-btn" onClick={props.onNewAccount} title={t('newAccount')} aria-label={t('newAccount')}>
            <UserPlus size={16} />
          </button>
        </div>
      </div>

      {(accounts.length > 0 || openCount > 0) && (
        <div className="account-bulk">
          <button className="link-btn" onClick={props.onOpenAll}>
            {t('openAll')}
          </button>
          <span className="dot-sep">·</span>
          <button className="link-btn" onClick={props.onCloseAll}>
            {t('closeAll')}
          </button>
        </div>
      )}

      <div className="account-list">
        {accounts.length === 0 && <p className="sidebar-empty">{t('emptyBody')}</p>}
        {accounts.map((account) => {
          const state = panelStates[account.id];
          const status = accountStatus(account, state);
          const selected = focusedId === account.id;
          return (
            <div key={account.id} className={`account-item ${selected ? 'selected' : ''}`}>
              <button
                className="account-main"
                onClick={() => props.onSelectAccount(account.id)}
                title={account.name}
              >
                <span className="account-avatar" style={{ backgroundColor: account.color }}>
                  {account.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="account-text">
                  <span className="account-name">{account.name}</span>
                  <span className="account-sub">
                    <span className={`status-dot ${status}`} />
                    {t(
                      status === 'online'
                        ? 'statusOnline'
                        : status === 'loading'
                          ? 'statusLoading'
                          : status === 'error'
                            ? 'statusError'
                            : status === 'crashed'
                              ? 'statusCrashed'
                              : 'statusClosed',
                    )}
                  </span>
                </span>
              </button>
              <button
                className="icon-btn small account-more"
                aria-label={t('accountActions')}
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuFor(menuFor === account.id ? null : account.id);
                  setWsMenuFor(null);
                }}
              >
                <MoreVertical size={14} />
              </button>
              {menuFor === account.id && (
                <div className="context-menu account-menu" ref={menuRef} onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => {
                      setMenuFor(null);
                      props.onEditAccount(account);
                    }}
                  >
                    <Pencil size={14} /> {t('editAccount')}
                  </button>
                  <button
                    onClick={() => {
                      setMenuFor(null);
                      props.onDuplicateAccount(account);
                    }}
                  >
                    <Copy size={14} /> {t('duplicateAccount')}
                  </button>
                  <button
                    onClick={() => {
                      setMenuFor(null);
                      props.onClearCache(account);
                    }}
                  >
                    <RefreshCw size={14} /> {t('clearCache')}
                  </button>
                  <button
                    onClick={() => {
                      setMenuFor(null);
                      props.onClearData(account);
                    }}
                  >
                    <Eraser size={14} /> {t('clearData')}
                  </button>
                  <button
                    onClick={() => {
                      setMenuFor(null);
                      props.onSelectAccount(account.id);
                    }}
                  >
                    <Home size={14} /> {t('goHome')}
                  </button>
                  <button
                    className="danger-text"
                    onClick={() => {
                      setMenuFor(null);
                      props.onDeleteAccount(account);
                    }}
                  >
                    <Trash2 size={14} /> {t('deleteAccount')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <PanelLeft size={14} />
        <span>{t('appName')}</span>
      </div>
    </aside>
  );
}
