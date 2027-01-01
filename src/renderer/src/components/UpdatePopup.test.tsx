// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState } from '../../../shared/types';
import type { Translate } from '../i18n';
import { UpdatePopup, shouldShowUpdatePopup, updatePopupKey } from './UpdatePopup';

afterEach(cleanup);

const t = ((key: string, vars?: Record<string, string | number>) =>
  vars ? `${key}:${JSON.stringify(vars)}` : key) as Translate;

describe('update popup visibility', () => {
  it('shows for available, downloading, downloaded, installing and versioned errors', () => {
    expect(shouldShowUpdatePopup({ status: 'available', version: '0.1.4' }, null)).toBe(true);
    expect(shouldShowUpdatePopup({ status: 'downloading', version: '0.1.4', percent: 30 }, null)).toBe(true);
    expect(shouldShowUpdatePopup({ status: 'downloaded', version: '0.1.4', percent: 100 }, null)).toBe(true);
    expect(shouldShowUpdatePopup({ status: 'installing', version: '0.1.4' }, null)).toBe(true);
    expect(shouldShowUpdatePopup({ status: 'error', version: '0.1.4', error: 'boom' }, null)).toBe(true);
  });

  it('hides idle/checking/unversioned errors and dismissed states', () => {
    expect(shouldShowUpdatePopup(null, null)).toBe(false);
    expect(shouldShowUpdatePopup({ status: 'idle' }, null)).toBe(false);
    expect(shouldShowUpdatePopup({ status: 'checking' }, null)).toBe(false);
    expect(shouldShowUpdatePopup({ status: 'not-available' }, null)).toBe(false);
    expect(shouldShowUpdatePopup({ status: 'error', error: 'network' }, null)).toBe(false);
    expect(shouldShowUpdatePopup({ status: 'downloaded', version: '0.1.4' }, '0.1.4:downloaded')).toBe(false);
  });

  it('uses one dismissal key for available/downloading and notifies again when ready', () => {
    const available = updatePopupKey({ status: 'available', version: '0.1.4' });
    const downloading = updatePopupKey({ status: 'downloading', version: '0.1.4', percent: 50 });
    const downloaded = updatePopupKey({ status: 'downloaded', version: '0.1.4', percent: 100 });
    expect(available).toBe(downloading);
    expect(downloaded).not.toBe(available);
    expect(shouldShowUpdatePopup({ status: 'downloading', version: '0.1.4' }, available)).toBe(false);
    expect(shouldShowUpdatePopup({ status: 'downloaded', version: '0.1.4' }, available)).toBe(true);
  });
});

describe('UpdatePopup', () => {
  it('shows progress while downloading and lets the user dismiss it', () => {
    const onDismiss = vi.fn();
    render(
      <UpdatePopup
        t={t}
        state={{ status: 'downloading', version: '0.1.4', percent: 37 }}
        onInstall={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/updateDownloadingBody/)).toHaveTextContent('"percent":37');
    expect(document.querySelector('.progress-bar')).toHaveStyle({ width: '37%' });
    expect(screen.queryByRole('button', { name: /installUpdate/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'updateLater' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('offers restart and install when the update is ready', () => {
    const onInstall = vi.fn();
    const onDismiss = vi.fn();
    render(
      <UpdatePopup
        t={t}
        state={{ status: 'downloaded', version: '0.1.4', percent: 100 }}
        onInstall={onInstall}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText(/updateReadyBody/)).toHaveTextContent('"version":"0.1.4"');
    fireEvent.click(screen.getByRole('button', { name: /installUpdate/ }));
    expect(onInstall).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'updateLater' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('shows installing state without dismiss actions', () => {
    render(
      <UpdatePopup
        t={t}
        state={{ status: 'installing', version: '0.1.4' }}
        onInstall={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByText('updateInstallingTitle')).toBeInTheDocument();
    expect(screen.getByText(/updateInstallingBody/)).toHaveTextContent('"version":"0.1.4"');
    expect(screen.queryByRole('button', { name: 'updateLater' })).toBeNull();
    expect(screen.queryByRole('button', { name: /installUpdate/ })).toBeNull();
  });

  it('shows installer errors and closes', () => {
    const onDismiss = vi.fn();
    render(
      <UpdatePopup
        t={t}
        state={{ status: 'error', version: '0.1.4', error: 'EACCES' }}
        onInstall={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText('updateErrorTitle')).toBeInTheDocument();
    expect(screen.getByText(/updateInstallFailedBody/)).toHaveTextContent('"error":"EACCES"');
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
