import React, { useEffect, useState } from 'react';
import { FolderOpen, Puzzle, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import type { ExtensionInfo } from '../../../shared/types';
import type { Translate } from '../i18n';
import { api } from '../api';
import { ConfirmDialog, Modal } from './ui';

export function ExtensionsModal(props: {
  t: Translate;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const { t } = props;
  const [items, setItems] = useState<ExtensionInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<ExtensionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    try {
      setItems(await api.extensions.list());
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void refresh();
    return api.extensions.onChanged((list) => setItems(list));
  }, []);

  const install = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.extensions.install();
      if (!result.ok && result.error) {
        const key = `extensionError_${result.error}`;
        const translated = t(key);
        setError(translated === key ? t('extensionError_unknown') : translated);
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t('extensionsTitle')} onClose={props.onClose} width={720}>
      <p className="settings-intro">{t('extensionsSupport')}</p>
      <p className="warning-banner">
        <TriangleAlert size={15} /> {t('extensionSecurityWarning')}
      </p>

      <div className="extension-toolbar">
        <button className="btn primary" disabled={busy} onClick={() => void install()}>
          <Puzzle size={15} /> {t('extensionAdd')}
        </button>
        <button className="btn" onClick={() => void api.extensions.openFolder()}>
          <FolderOpen size={15} /> {t('extensionOpenFolder')}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}

      <div className="extension-list">
        {items.length === 0 && <p className="muted center">{t('extensionEmpty')}</p>}
        {items.map((item) => {
          const status = !item.enabled
            ? item.error
              ? 'error'
              : 'disabled'
            : item.error
              ? 'error'
              : item.loadedSessions > 0
                ? 'active'
                : 'inactive';
          const sessionsText =
            item.totalSessions === 0
              ? t('extensionReadyForAccounts')
              : t('extensionSessions', { loaded: item.loadedSessions, total: item.totalSessions });
          return (
            <div className="extension-item" key={item.id}>
              <div className="extension-icon">
                <Puzzle size={20} />
              </div>
              <div className="extension-info">
                <div className="extension-title-row">
                  <strong>{item.name}</strong>
                  <span className="mono muted">{item.version}</span>
                  <span className={`chip ${status}`}>
                    {status === 'active'
                      ? t('extensionStatusActive')
                      : status === 'disabled'
                        ? t('extensionStatusDisabled')
                        : status === 'error'
                          ? t('extensionStatusError')
                          : t('extensionEnable', { name: item.name }).split(' ')[0]}
                  </span>
                </div>
                {item.description && <p className="muted small">{item.description}</p>}
                <span className="muted small">{sessionsText}</span>
                {item.error && <p className="error-text small">{item.error}</p>}
              </div>
              <div className="extension-actions">
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  aria-label={t('extensionEnable', { name: item.name })}
                  className={`toggle ${item.enabled ? 'on' : ''}`}
                  onClick={async () => {
                    await api.extensions.setEnabled(item.id, !item.enabled);
                    await refresh();
                  }}
                >
                  <span className="toggle-thumb" />
                </button>
                <button
                  className="icon-btn"
                  title={t('extensionReload')}
                  aria-label={t('extensionReload')}
                  onClick={async () => {
                    await api.extensions.reload(item.id);
                    await refresh();
                    props.onToast(t('extensionReloaded'));
                  }}
                >
                  <RefreshCw size={16} />
                </button>
                <button
                  className="icon-btn danger"
                  title={t('extensionRemove')}
                  aria-label={t('extensionRemove')}
                  onClick={() => setPendingRemove(item)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="field-hint">{t('extensionFolderHint')}</p>
      {pendingRemove && (
        <ConfirmDialog
          title={t('extensionRemoveTitle')}
          body={t('extensionRemoveBody', { name: pendingRemove.name })}
          confirmLabel={t('extensionRemove')}
          cancelLabel={t('cancel')}
          danger
          onCancel={() => setPendingRemove(null)}
          onConfirm={async () => {
            const target = pendingRemove;
            setPendingRemove(null);
            await api.extensions.remove(target.id);
            await refresh();
            props.onToast(t('extensionRemoved'));
          }}
        />
      )}
    </Modal>
  );
}
