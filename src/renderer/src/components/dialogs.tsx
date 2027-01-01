import React, { useState } from 'react';
import type { Account, Workspace } from '../../../shared/types';
import type { Translate } from '../i18n';
import { ColorSwatches, Field, Modal } from './ui';
import { WORKSPACE_ICONS, WorkspaceIcon } from './Sidebar';

export const COLORS = ['#E3B341', '#38BDF8', '#34D399', '#F472B6', '#A78BFA', '#FB923C', '#F87171', '#22D3EE'];

export function WorkspaceDialog(props: {
  t: Translate;
  initial?: Workspace | null;
  defaultUrl: string;
  onCancel: () => void;
  onSave: (values: { name: string; color: string; icon: string; defaultUrl: string }) => void;
}) {
  const { t } = props;
  const [name, setName] = useState(props.initial?.name ?? '');
  const [color, setColor] = useState(props.initial?.color ?? COLORS[0]);
  const [icon, setIcon] = useState(props.initial?.icon ?? 'layout-grid');
  const [defaultUrl, setDefaultUrl] = useState(props.initial?.defaultUrl ?? props.defaultUrl);

  const submit = () => {
    if (!name.trim()) return;
    props.onSave({ name: name.trim(), color, icon, defaultUrl: defaultUrl.trim() || props.defaultUrl });
  };

  return (
    <Modal
      title={props.initial ? t('editWorkspaceTitle') : t('newWorkspace')}
      onClose={props.onCancel}
      width={460}
      footer={
        <>
          <button className="btn" onClick={props.onCancel}>
            {t('cancel')}
          </button>
          <button className="btn primary" onClick={submit} disabled={!name.trim()}>
            {t('save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('workspaceName')}>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('workspaceNameDefault', { index: 1 })}
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        </Field>
        <Field label={t('workspaceColor')}>
          <ColorSwatches colors={COLORS} value={color} onChange={setColor} />
        </Field>
        <Field label={t('workspaceIcon')}>
          <div className="icon-picker">
            {WORKSPACE_ICONS.map((name) => (
              <button
                key={name}
                type="button"
                className={`icon-pick ${icon === name ? 'selected' : ''}`}
                style={icon === name ? { borderColor: color, color } : undefined}
                onClick={() => setIcon(name)}
                aria-label={name}
              >
                <WorkspaceIcon name={name} size={18} />
              </button>
            ))}
          </div>
        </Field>
        <Field label={t('workspaceUrl')}>
          <input
            className="input"
            value={defaultUrl}
            onChange={(e) => setDefaultUrl(e.target.value)}
            placeholder="https://example.com"
          />
        </Field>
      </div>
    </Modal>
  );
}

export function AccountDialog(props: {
  t: Translate;
  initial?: Account | null;
  workspaces: Workspace[];
  defaultUrl: string;
  onCancel: () => void;
  onSave: (values: { name: string; color: string; url: string; workspaceId: string; zoom: number }) => void;
}) {
  const { t } = props;
  const [name, setName] = useState(props.initial?.name ?? '');
  const [color, setColor] = useState(props.initial?.color ?? COLORS[1]);
  const [url, setUrl] = useState(props.initial?.url ?? '');
  const [workspaceId, setWorkspaceId] = useState(props.initial?.workspaceId ?? props.workspaces[0]?.id ?? '');
  const [zoom, setZoom] = useState(props.initial?.zoom ?? 1);

  const submit = () => {
    if (!name.trim() || !workspaceId) return;
    props.onSave({ name: name.trim(), color, url: url.trim(), workspaceId, zoom });
  };

  return (
    <Modal
      title={props.initial ? t('editAccountTitle') : t('newAccount')}
      onClose={props.onCancel}
      width={460}
      footer={
        <>
          <button className="btn" onClick={props.onCancel}>
            {t('cancel')}
          </button>
          <button className="btn primary" onClick={submit} disabled={!name.trim()}>
            {t('save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('accountName')}>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('accountNameDefault', { index: 1 })}
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        </Field>
        <Field label={t('accountColor')}>
          <ColorSwatches colors={COLORS} value={color} onChange={setColor} />
        </Field>
        <Field label={t('accountUrl')}>
          <input
            className="input"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={props.defaultUrl}
          />
        </Field>
        {props.initial && props.workspaces.length > 1 && (
          <Field label={t('moveToWorkspace')}>
            <select className="input" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
              {props.workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('zoom')}>
          <select className="input" value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
            {[0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((value) => (
              <option key={value} value={value}>
                {Math.round(value * 100)}%
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
}
