export const DESKTOP_WIDTH = 1280;

export interface ViewportOptions {
  desktopMode: boolean;
  zoom: number;
  width: number;
}

/**
 * Compute the webContents zoom factor for a panel.
 *
 * Desktop mode forces a desktop-width CSS layout by scaling with normal page
 * zoom instead of DevTools device emulation. Device emulation with scale != 1
 * misroutes pointer events inside iframes (e.g. embedded Twitch players).
 * Returns null when desktop mode has no usable width yet.
 */
export function viewportZoomFactor({ desktopMode, zoom, width }: ViewportOptions): number | null {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  if (!desktopMode) return safeZoom;
  if (!Number.isFinite(width) || width <= 0) return null;
  const fitScale = Math.min(1, width / DESKTOP_WIDTH);
  const factor = fitScale * Math.max(1, safeZoom);
  return Math.max(0.1, Math.min(5, factor));
}
