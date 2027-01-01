import React from 'react';
import type { Translate } from '../i18n';
import { Modal } from './ui';

const MOD = { darwin: '⌘', default: 'Ctrl' } as const;

const SHORTCUTS: Array<[key: string, labelKey: string]> = [
  ['1–9', 'shSelect'],
  ['Ctrl+Tab', 'shNextPanel'],
  ['Ctrl+Shift+Tab', 'shPrevPanel'],
  ['Ctrl+Shift+N', 'shNewAccount'],
  ['Ctrl+R', 'shReload'],
  ['Ctrl+Shift+R', 'shHardReload'],
  ['Ctrl+L', 'shUrl'],
  ['Ctrl+M', 'shMute'],
  ['Ctrl+Shift+M', 'shMuteAll'],
  ['Ctrl+B', 'shSidebar'],
  ['Ctrl+Shift+J', 'shDownloads'],
  ['Ctrl+J', 'shDownloads'],
  ['Ctrl+Shift+Z', 'shZen'],
  ['Ctrl+ + / − / 0', 'shZoom'],
  ['F11 / Ctrl+Shift+F', 'shFullscreen'],
  ['Ctrl+,', 'shSettings'],
  ['F1', 'shHelp'],
];

export function HelpModal(props: {
  t: Translate;
  platform: string;
  onClose: () => void;
}) {
  const { t } = props;
  const mod = props.platform === 'darwin' ? MOD.darwin : MOD.default;
  return (
    <Modal title={t('helpTitle')} onClose={props.onClose} width={560}>
      <p className="settings-intro">{t('settingsIntro_general')}</p>
      <div className="shortcut-list">
        {SHORTCUTS.map(([key, labelKey]) => (
          <div className="shortcut-row" key={labelKey + key}>
            <span>{t(labelKey)}</span>
            <kbd>{key.replaceAll('Ctrl', mod)}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
