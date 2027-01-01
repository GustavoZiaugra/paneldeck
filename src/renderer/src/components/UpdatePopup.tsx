import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { UpdateState } from '../../../shared/types';
import type { Translate } from '../i18n';
import { Modal } from './ui';

export function updatePopupKey(state: UpdateState | null): string | null {
  if (!state || !state.version) return null;
  if (state.status === 'available' || state.status === 'downloading') {
    return `${state.version}:progress`;
  }
  if (state.status === 'downloaded' || state.status === 'installing' || state.status === 'error') {
    return `${state.version}:${state.status}`;
  }
  return null;
}

export function shouldShowUpdatePopup(state: UpdateState | null, dismissedKey: string | null): boolean {
  const key = updatePopupKey(state);
  return key !== null && key !== dismissedKey;
}

export function UpdatePopup(props: {
  t: Translate;
  state: UpdateState;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  const { t, state } = props;
  const version = state.version ?? '';
  const installing = state.status === 'installing';
  const downloaded = state.status === 'downloaded';
  const downloading = state.status === 'downloading';
  const failed = state.status === 'error';

  let title = t('updateAvailableTitle');
  let message = t('updateAvailableBody', { version });
  if (downloading) {
    title = t('updateAvailableTitle');
    message = t('updateDownloadingBody', { version, percent: state.percent ?? 0 });
  } else if (downloaded) {
    title = t('updateReadyTitle');
    message = t('updateReadyBody', { version });
  } else if (installing) {
    title = t('updateInstallingTitle');
    message = t('updateInstallingBody', { version });
  } else if (failed) {
    title = t('updateErrorTitle');
    message = t('updateInstallFailedBody', { error: state.error ?? '' });
  }

  return (
    <Modal
      title={title}
      onClose={installing ? () => undefined : props.onDismiss}
      width={460}
      className="update-popup"
      footer={
        <>
          {!installing && !failed && (
            <button className="btn" onClick={props.onDismiss}>
              {t('updateLater')}
            </button>
          )}
          {downloaded && (
            <button className="btn primary" onClick={props.onInstall}>
              <RefreshCw size={15} /> {t('installUpdate')}
            </button>
          )}
          {failed && (
            <button className="btn primary" onClick={props.onDismiss}>
              {t('close')}
            </button>
          )}
        </>
      }
    >
      <div className="update-popup-body">
        <p className="update-popup-message">{message}</p>
        {(downloading || installing) && (
          <div className="progress">
            <div
              className={`progress-bar ${installing ? 'indeterminate' : ''}`}
              style={installing ? undefined : { width: `${state.percent ?? 0}%` }}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
