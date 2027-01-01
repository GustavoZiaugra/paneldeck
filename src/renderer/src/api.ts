import type { PanelDeckApi } from '../../shared/api';

declare global {
  interface Window {
    panelDeck: PanelDeckApi;
  }
}

export const api: PanelDeckApi = window.panelDeck;
