import React, { useEffect, useState } from 'react';
import {
  Download,
  FolderOpen,
  Info,
  LayoutGrid,
  Monitor,
  Puzzle,
  Settings2,
  SlidersHorizontal,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import type { AppInfo, PanelDiagnostic, Settings, UpdateState } from '../../../shared/types';
import { LAYOUTS } from '../../../shared/types';
import type { Translate } from '../i18n';
import { api } from '../api';
import { Field, Modal, Toggle } from './ui';

type Section = 'general' | 'navigation' | 'downloads' | 'extensions' | 'updates' | 'diagnostics' | 'about';

export function SettingsModal(props: {
  t: Translate;
  settings: Settings;
  appInfo: AppInfo | null;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
  onOpenExtensions: () => void;
  onExport: () => void;
  onImport: () => void;
}) {
  const { t, settings } = props;
  const [section, setSection] = useState<Section>('general');
  const [diagnostics, setDiagnostics] = useState<PanelDiagnostic[]>([]);
  const [loadingDiag, setLoadingDiag] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);

  const loadDiagnostics = async () => {
    setLoadingDiag(true);
    try {
      setDiagnostics(await api.panels.getDiagnostics());
    } finally {
      setLoadingDiag(false);
    }
  };

  useEffect(() => {
    if (section === 'diagnostics') void loadDiagnostics();
  }, [section]);

  useEffect(() => {
    void api.updates.status().then(setUpdateState);
    return api.updates.onEvent(setUpdateState);
  }, []);

  const describeUpdate = (state: UpdateState | null): string => {
    if (!state) return '';
    switch (state.status) {
      case 'unsupported':
        if (state.reason === 'development') return t('updUnsupportedDev');
        if (state.reason === 'macos-requires-signed-build') return t('updUnsupportedMac');
        if (state.reason === 'appimage-only') return t('updUnsupportedAppImage');
        return t('updUnsupported');
      case 'checking':
        return t('updChecking');
      case 'available':
        return t('updAvailable', { version: state.version ?? '' });
      case 'downloading':
        return t('updDownloading', { percent: state.percent ?? 0 });
      case 'downloaded':
        return t('updDownloaded', { version: state.version ?? '' });
      case 'installing':
        return t('updInstalling');
      case 'not-available':
        return t('updNotAvailable');
      case 'error':
        return t('updError', { error: state.error ?? '' });
      default:
        return t('updIdle');
    }
  };

  const sections: Array<{ id: Section; label: string; icon: React.ReactNode; intro: string }> = [
    { id: 'general', label: t('secGeneral'), icon: <Settings2 size={16} />, intro: t('settingsIntro_general') },
    { id: 'navigation', label: t('secNavigation'), icon: <SlidersHorizontal size={16} />, intro: t('settingsIntro_navigation') },
    { id: 'downloads', label: t('secDownloads'), icon: <Download size={16} />, intro: t('settingsIntro_downloads') },
    { id: 'extensions', label: t('secExtensions'), icon: <Puzzle size={16} />, intro: t('settingsIntro_extensions') },
    { id: 'updates', label: t('secUpdates'), icon: <RefreshCw size={16} />, intro: t('settingsIntro_updates') },
    { id: 'diagnostics', label: t('secDiagnostics'), icon: <Stethoscope size={16} />, intro: t('settingsIntro_diagnostics') },
    { id: 'about', label: t('secAbout'), icon: <Info size={16} />, intro: t('settingsIntro_about') },
  ];
  const current = sections.find((item) => item.id === section) ?? sections[0];

  return (
    <Modal title={t('settingsTitle')} onClose={props.onClose} width={860} className="settings-modal">
      <div className="settings-layout">
        <nav className="settings-nav">
          {sections.map((item) => (
            <button
              key={item.id}
              className={`settings-nav-item ${section === item.id ? 'active' : ''}`}
              onClick={() => setSection(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
          <div className="settings-saved">{t('settingsSavedAutomatically')}</div>
        </nav>

        <div className="settings-content">
          <p className="settings-intro">{current.intro}</p>

          {section === 'general' && (
            <>
              <h3 className="section-title">{t('settingsAppearance')}</h3>
              <Field label={t('theme')}>
                <div className="segmented">
                  <button
                    className={settings.theme === 'dark' ? 'active' : ''}
                    onClick={() => props.onChange({ theme: 'dark' })}
                  >
                    {t('themeDark')}
                  </button>
                  <button
                    className={settings.theme === 'light' ? 'active' : ''}
                    onClick={() => props.onChange({ theme: 'light' })}
                  >
                    {t('themeLight')}
                  </button>
                </div>
              </Field>
              <Field label={t('language')}>
                <select
                  className="input"
                  value={settings.language}
                  onChange={(event) => props.onChange({ language: event.target.value as Settings['language'] })}
                >
                  <option value="system">{t('languageSystem')}</option>
                  <option value="en-US">English (US)</option>
                  <option value="pt-BR">Português (Brasil)</option>
                  <option value="es-ES">Español</option>
                </select>
              </Field>

              <h3 className="section-title">{t('settingsStartup')}</h3>
              <Toggle
                label={t('launchOnStartup')}
                checked={settings.launchOnStartup}
                onChange={(value) => props.onChange({ launchOnStartup: value })}
              />
              <Toggle
                label={t('restoreSession')}
                checked={settings.restoreSession}
                onChange={(value) => props.onChange({ restoreSession: value })}
              />
              <Toggle
                label={t('highPerformanceGpu')}
                hint={t('highPerformanceGpuHint')}
                checked={settings.highPerformanceGpu}
                onChange={(value) => props.onChange({ highPerformanceGpu: value })}
              />
              <Field label={t('backgroundActivity')} hint={t('backgroundActivityHint')}>
                <select
                  className="input"
                  value={settings.backgroundActivity}
                  onChange={(event) => props.onChange({ backgroundActivity: event.target.value as Settings['backgroundActivity'] })}
                >
                  <option value="all">{t('backgroundActivityAll')}</option>
                  <option value="balanced">{t('backgroundActivityBalanced')}</option>
                  <option value="efficient">{t('backgroundActivityEfficient')}</option>
                </select>
              </Field>

              <h3 className="section-title">{t('settingsLite')}</h3>
              <p className="field-hint">{t('liteHint')}</p>
              <Toggle
                label={t('liteReduceMotion')}
                hint={t('liteReduceMotionHint')}
                checked={settings.liteReduceMotion}
                onChange={(value) => props.onChange({ liteReduceMotion: value })}
              />
              <Field label={t('liteFpsCap')} hint={t('liteFpsCapHint')}>
                <select
                  className="input"
                  value={settings.liteFpsCap}
                  onChange={(event) => props.onChange({ liteFpsCap: Number(event.target.value) })}
                >
                  <option value={0}>{t('liteFpsCapOff')}</option>
                  <option value={30}>30 fps</option>
                  <option value={20}>20 fps</option>
                  <option value={10}>10 fps</option>
                </select>
              </Field>
              <Field label={t('liteHiddenFpsCap')} hint={t('liteHiddenFpsCapHint')}>
                <select
                  className="input"
                  value={settings.liteHiddenFpsCap}
                  onChange={(event) => props.onChange({ liteHiddenFpsCap: Number(event.target.value) })}
                >
                  <option value={0}>{t('liteFpsCapOff')}</option>
                  <option value={30}>30 fps</option>
                  <option value={20}>20 fps</option>
                  <option value={10}>10 fps</option>
                </select>
              </Field>
              <Field label={t('liteResolution')} hint={t('liteResolutionHint')}>
                <select
                  className="input"
                  value={settings.liteResolution}
                  onChange={(event) => props.onChange({ liteResolution: Number(event.target.value) })}
                >
                  <option value={1}>{t('liteResolutionNormal')}</option>
                  <option value={0.75}>{t('liteResolutionReduced')}</option>
                  <option value={0.5}>{t('liteResolutionMinimum')}</option>
                </select>
              </Field>
            </>
          )}

          {section === 'navigation' && (
            <>
              <h3 className="section-title">{t('settingsFocus')}</h3>
              <Field label={t('homeUrl')}>
                <input
                  className="input"
                  value={settings.homeUrl}
                  onChange={(event) => props.onChange({ homeUrl: event.target.value })}
                  onBlur={(event) => {
                    const value = event.target.value.trim();
                    if (value && !/^https?:\/\//i.test(value)) props.onChange({ homeUrl: `https://${value}` });
                  }}
                />
              </Field>
              <Field label={t('defaultZoom')}>
                <select
                  className="input"
                  value={settings.defaultZoom}
                  onChange={(event) => props.onChange({ defaultZoom: Number(event.target.value) })}
                >
                  {[0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((zoom) => (
                    <option key={zoom} value={zoom}>
                      {Math.round(zoom * 100)}%
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('defaultLayout')}>
                <select
                  className="input"
                  value={settings.defaultLayout}
                  onChange={(event) => props.onChange({ defaultLayout: event.target.value as Settings['defaultLayout'] })}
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
              </Field>
              <Toggle
                label={t('zenMode')}
                hint={t('zenModeHint')}
                checked={settings.zenMode}
                onChange={(value) => props.onChange({ zenMode: value })}
              />
              <Toggle
                label={t('zenAutoReveal')}
                hint={t('zenAutoRevealHint')}
                checked={settings.zenAutoReveal}
                onChange={(value) => props.onChange({ zenAutoReveal: value })}
              />
              <Toggle
                label={t('developerDiagnostics')}
                hint={t('developerDiagnosticsHint')}
                checked={settings.developerDiagnostics}
                onChange={(value) => props.onChange({ developerDiagnostics: value })}
              />
              <div className="button-row">
                <button className="btn" onClick={props.onExport}>
                  {t('exportConfig')}
                </button>
                <button className="btn" onClick={props.onImport}>
                  {t('importConfig')}
                </button>
              </div>
            </>
          )}

          {section === 'downloads' && (
            <>
              <h3 className="section-title">{t('secDownloads')}</h3>
              <Field label={t('downloadsDir')} hint={settings.downloadsDir || t('defaultFolder')}>
                <div className="inline-field">
                  <button
                    className="btn"
                    onClick={async () => {
                      const result = await api.settings.pickDownloadsDir();
                      if (result.ok && result.path) props.onChange({ downloadsDir: result.path });
                    }}
                  >
                    <FolderOpen size={15} /> {t('chooseFolder')}
                  </button>
                  {settings.downloadsDir && (
                    <button className="btn" onClick={() => props.onChange({ downloadsDir: '' })}>
                      {t('defaultFolder')}
                    </button>
                  )}
                </div>
              </Field>
              <Toggle
                label={t('askDownloadDir')}
                checked={settings.askDownloadDir}
                onChange={(value) => props.onChange({ askDownloadDir: value })}
              />
            </>
          )}

          {section === 'extensions' && (
            <div className="extensions-promo">
              <Puzzle size={36} />
              <p>{t('extensionsSupport')}</p>
              <p className="muted">{t('extensionSecurityWarning')}</p>
              <button className="btn primary" onClick={props.onOpenExtensions}>
                <Puzzle size={15} /> {t('extensionsTitle')}
              </button>
            </div>
          )}

          {section === 'updates' && (
            <div className="update-panel">
              <p className="muted small">
                {t('currentVersion')}: <strong className="mono">{props.appInfo?.version ?? '0.0.0'}</strong>
              </p>
              <p className="update-status">{describeUpdate(updateState)}</p>
              {updateState?.status === 'downloading' && (
                <div className="progress">
                  <div className="progress-bar" style={{ width: `${updateState.percent ?? 0}%` }} />
                </div>
              )}
              <div className="button-row">
                {updateState?.status === 'downloaded' ? (
                  <button className="btn primary" onClick={() => api.updates.install()}>
                    <RefreshCw size={15} /> {t('installUpdate')}
                  </button>
                ) : (
                  <button
                    className="btn primary"
                    disabled={
                      !updateState ||
                      updateState.status === 'unsupported' ||
                      updateState.status === 'checking' ||
                      updateState.status === 'downloading' ||
                      updateState.status === 'installing' ||
                      updateState.status === 'available'
                    }
                    onClick={() => void api.updates.check().then(setUpdateState)}
                  >
                    <RefreshCw size={15} /> {t('checkUpdates')}
                  </button>
                )}
              </div>
            </div>
          )}

          {section === 'diagnostics' && (
            <>
              <div className="diag-head">
                <p className="field-hint">
                  {t('developerDiagnosticsHint')}{' '}
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={settings.developerDiagnostics}
                      onChange={(event) => props.onChange({ developerDiagnostics: event.target.checked })}
                    />
                    {t('developerDiagnostics')}
                  </label>
                </p>
                <button className="btn" onClick={() => void loadDiagnostics()} disabled={loadingDiag}>
                  {t('refresh')}
                </button>
              </div>
              {diagnostics.length === 0 && <p className="muted">{t('diagNoPanels')}</p>}
              {diagnostics.length > 0 && (
                <div className="table-wrap">
                  <table className="diag-table">
                    <thead>
                      <tr>
                        <th>{t('diagAccount')}</th>
                        <th>{t('diagUrl')}</th>
                        <th>{t('diagBounds')}</th>
                        <th>{t('diagZoom')}</th>
                        <th>{t('diagAudio')}</th>
                        <th>{t('diagAction')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diagnostics.map((diag) => (
                        <tr key={diag.id}>
                          <td className="mono">{diag.id.slice(-8)}</td>
                          <td className="ellipsis" title={diag.url}>
                            {diag.url || '—'}
                          </td>
                          <td className="mono">
                            {diag.bounds ? `${diag.bounds.width}×${diag.bounds.height}` : '—'}
                          </td>
                          <td>{Math.round(diag.state.zoom * 100)}%</td>
                          <td>
                            {diag.state.muted ? t('diagMuted') : diag.state.audible ? t('diagAudible') : '—'}
                            {' · '}
                            {diag.visible ? t('diagVisible') : t('diagHidden')}
                          </td>
                          <td>
                            <button className="link-btn" onClick={() => void api.panels.openDevTools(diag.id)}>
                              {t('openDevTools')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {section === 'about' && (
            <div className="about-panel">
              <div className="about-logo">
                <LayoutGrid size={28} />
              </div>
              <h3>PanelDeck</h3>
              <p className="muted">{t('aboutBody')}</p>
              <div className="about-grid">
                <span>{t('version')}</span>
                <span className="mono">{props.appInfo?.version ?? '0.1.0'}</span>
                <span>Electron</span>
                <span className="mono">{props.appInfo?.versions.electron ?? '—'}</span>
                <span>Chromium</span>
                <span className="mono">{props.appInfo?.versions.chrome ?? '—'}</span>
                <span>Node.js</span>
                <span className="mono">{props.appInfo?.versions.node ?? '—'}</span>
                <span>License</span>
                <span className="mono">MIT</span>
              </div>
              <p className="muted small">
                Open-source multi-session browser with workspaces. Independent project, not affiliated
                with any third-party products or trademarks.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
