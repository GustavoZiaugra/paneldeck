import { describe, expect, it } from 'vitest';
import { DESKTOP_WIDTH, viewportZoomFactor } from './viewport';

describe('viewportZoomFactor', () => {
  it('uses the configured zoom outside desktop mode', () => {
    expect(viewportZoomFactor({ desktopMode: false, zoom: 1.25, width: 640 })).toBe(1.25);
    expect(viewportZoomFactor({ desktopMode: false, zoom: 0.5, width: 1920 })).toBe(0.5);
  });

  it('falls back to 100% for invalid zoom values', () => {
    expect(viewportZoomFactor({ desktopMode: false, zoom: 0, width: 800 })).toBe(1);
    expect(viewportZoomFactor({ desktopMode: false, zoom: Number.NaN, width: 800 })).toBe(1);
  });

  it('fits a 1280px desktop layout into a narrow panel with page zoom', () => {
    const factor = viewportZoomFactor({ desktopMode: true, zoom: 1, width: 640 });
    expect(factor).toBe(0.5);
    expect(640 / (factor ?? 1)).toBe(DESKTOP_WIDTH);
  });

  it('keeps desktop layout when the panel is already wider than 1280px', () => {
    expect(viewportZoomFactor({ desktopMode: true, zoom: 1, width: 1920 })).toBe(1);
  });

  it('applies zoom above 100% on top of the desktop fit scale', () => {
    expect(viewportZoomFactor({ desktopMode: true, zoom: 1.5, width: 640 })).toBe(0.75);
    expect(viewportZoomFactor({ desktopMode: true, zoom: 2, width: 1920 })).toBe(2);
  });

  it('ignores zoom below 100% in desktop mode so the desktop width is preserved', () => {
    expect(viewportZoomFactor({ desktopMode: true, zoom: 0.5, width: 640 })).toBe(0.5);
  });

  it('waits for real bounds before applying desktop mode', () => {
    expect(viewportZoomFactor({ desktopMode: true, zoom: 1, width: 0 })).toBeNull();
  });
});
