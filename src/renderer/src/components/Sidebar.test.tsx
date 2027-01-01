// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Account, Workspace, WorkspaceData } from '../../../shared/types';
import type { Translate } from '../i18n';
import { Sidebar } from './Sidebar';

afterEach(cleanup);

const t = ((key: string) => key) as Translate;

const workspace: Workspace = {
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
};

const account: Account = {
  id: 'acc-1',
  workspaceId: 'ws-1',
  name: 'Account 1',
  color: '#38BDF8',
  url: 'https://example.test',
  order: 1,
  open: true,
  zoom: 1,
  desktopMode: false,
};

const data: WorkspaceData = {
  workspaces: [workspace],
  accounts: [account],
  bookmarks: [],
  activeWorkspaceId: 'ws-1',
};

function renderSidebar(overrides: Partial<React.ComponentProps<typeof Sidebar>> = {}) {
  const props: React.ComponentProps<typeof Sidebar> = {
    t,
    data,
    workspace,
    accounts: [account],
    panelStates: {},
    focusedId: account.id,
    collapsed: false,
    onToggleCollapse: vi.fn(),
    onSelectWorkspace: vi.fn(),
    onNewWorkspace: vi.fn(),
    onEditWorkspace: vi.fn(),
    onDuplicateWorkspace: vi.fn(),
    onDeleteWorkspace: vi.fn(),
    onNewAccount: vi.fn(),
    onSelectAccount: vi.fn(),
    onEditAccount: vi.fn(),
    onDuplicateAccount: vi.fn(),
    onDeleteAccount: vi.fn(),
    onClearData: vi.fn(),
    onClearCache: vi.fn(),
    onOpenAll: vi.fn(),
    onCloseAll: vi.fn(),
    ...overrides,
  };
  return { ...render(<Sidebar {...props} />), props };
}

describe('Sidebar context menus', () => {
  it('renders the workspace menu through a portal outside the scroll-clipped list', () => {
    const { props } = renderSidebar();
    const trigger = screen.getByRole('button', { name: 'editWorkspace' });
    fireEvent.click(trigger);

    const duplicate = screen.getByRole('button', { name: /duplicateWorkspace/ });
    const menu = duplicate.closest('.context-menu');
    expect(menu).toBeTruthy();
    expect(menu?.parentElement).toBe(document.body);
    expect(menu?.closest('.workspace-list')).toBeNull();

    fireEvent.click(duplicate);
    expect(props.onDuplicateWorkspace).toHaveBeenCalledWith(workspace);
    expect(screen.queryByRole('button', { name: /duplicateWorkspace/ })).toBeNull();
  });

  it('closes the workspace menu when its trigger is clicked again', () => {
    renderSidebar();
    const trigger = screen.getByRole('button', { name: 'editWorkspace' });
    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: /duplicateWorkspace/ })).toBeInTheDocument();

    fireEvent.mouseDown(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole('button', { name: /duplicateWorkspace/ })).toBeNull();
  });

  it('closes the workspace menu on outside click and Escape', () => {
    renderSidebar();
    const trigger = screen.getByRole('button', { name: 'editWorkspace' });

    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('button', { name: /duplicateWorkspace/ })).toBeNull();

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: /duplicateWorkspace/ })).toBeNull();
  });

  it('disables workspace deletion when only one workspace exists', () => {
    renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'editWorkspace' }));
    expect(screen.getByRole('button', { name: /deleteWorkspace/ })).toBeDisabled();
  });

  it('opens the account menu as a portaled fixed menu and invokes actions', () => {
    const { props } = renderSidebar();
    const trigger = screen.getByRole('button', { name: 'accountActions' });
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 40,
      y: 740,
      top: 740,
      left: 40,
      right: 230,
      bottom: 764,
      width: 190,
      height: 24,
      toJSON: () => ({}),
    });
    fireEvent.click(trigger);

    const menu = screen.getByRole('button', { name: /clearCache/ }).closest('.context-menu') as HTMLElement;
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.position).toBe('fixed');
    expect(menu.style.top).toBe('532px');

    fireEvent.click(screen.getByRole('button', { name: /clearCache/ }));
    expect(props.onClearCache).toHaveBeenCalledWith(account);
    expect(screen.queryByRole('button', { name: /clearCache/ })).toBeNull();
  });
});
