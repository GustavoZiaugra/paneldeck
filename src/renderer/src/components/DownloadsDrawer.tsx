import React from 'react';
import { Ban, CheckCircle2, CloudDownload, FolderOpen, Trash2, X, AlertTriangle } from 'lucide-react';
import type { DownloadRecord } from '../../../shared/types';
import type { Translate } from '../i18n';
import { formatBytes } from './ui';

export function DownloadsDrawer(props: {
  t: Translate;
  items: DownloadRecord[];
  onClose: () => void;
  onCancel: (id: string) => void;
  onOpenFolder: (id?: string) => void;
  onClearFinished: () => void;
}) {
  const { t, items } = props;
  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <aside className="drawer" aria-label={t('downloadsTitle')}>
        <header className="drawer-header">
          <h2>
            <CloudDownload size={18} /> {t('downloadsTitle')}
          </h2>
          <div className="drawer-actions">
            <button className="btn small" onClick={props.onClearFinished}>
              <Trash2 size={14} /> {t('clearFinished')}
            </button>
            <button className="icon-btn" onClick={props.onClose} aria-label={t('close')}>
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="drawer-body">
          {items.length === 0 && <p className="muted center">{t('noDownloads')}</p>}
          {items
            .slice()
            .sort((a, b) => b.startedAt - a.startedAt)
            .map((item) => {
              const percent =
                item.totalBytes > 0 ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)) : 0;
              return (
                <div className={`download-item ${item.state}`} key={item.id}>
                  <div className="download-top">
                    <span className="download-icon">
                      {item.state === 'completed' ? (
                        <CheckCircle2 size={18} />
                      ) : item.state === 'progressing' ? (
                        <CloudDownload size={18} />
                      ) : (
                        <AlertTriangle size={18} />
                      )}
                    </span>
                    <div className="download-text">
                      <strong title={item.filename}>{item.filename}</strong>
                      <span className="muted small ellipsis" title={item.url}>
                        {item.state === 'progressing'
                          ? `${formatBytes(item.receivedBytes)} / ${item.totalBytes ? formatBytes(item.totalBytes) : '?'}`
                          : item.state === 'completed'
                            ? t('downloadCompleted')
                            : item.state === 'cancelled'
                              ? t('downloadCancelled')
                              : t('downloadFailed')}
                      </span>
                    </div>
                    <div className="download-buttons">
                      {item.state === 'progressing' && (
                        <button
                          className="icon-btn small"
                          title={t('cancelDownload')}
                          aria-label={t('cancelDownload')}
                          onClick={() => props.onCancel(item.id)}
                        >
                          <Ban size={15} />
                        </button>
                      )}
                      {item.state !== 'progressing' && item.state !== 'cancelled' && (
                        <button
                          className="icon-btn small"
                          title={t('openFolder')}
                          aria-label={t('openFolder')}
                          onClick={() => props.onOpenFolder(item.id)}
                        >
                          <FolderOpen size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                  {item.state === 'progressing' && (
                    <div className="progress">
                      <div className="progress-bar" style={{ width: `${percent}%` }} />
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </aside>
    </div>
  );
}
