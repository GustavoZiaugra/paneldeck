import { useCallback, useEffect, useState } from 'react';

export interface HoverHandlers {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export interface ZenRevealState {
  showTop: boolean;
  showSide: boolean;
  showTopZone: boolean;
  showSideZone: boolean;
  showHint: boolean;
  topbarEvents: HoverHandlers;
  sidebarEvents: HoverHandlers;
  topZoneEvents: HoverHandlers;
  sideZoneEvents: HoverHandlers;
  reset: () => void;
}

/**
 * Zen mode auto-reveal controller.
 *
 * Edge zones are only active while their chrome is hidden. Once the top bar or
 * sidebar is revealed, hover on the chrome itself keeps it open and leaving it
 * collapses it again. Keeping the zone mounted over the revealed chrome made
 * every pointer move past the 8px edge strip immediately hide it (flicker).
 */
export function useZenReveal(
  zenMode: boolean,
  autoReveal: boolean,
  overlayOpen: boolean,
): ZenRevealState {
  const [revealTop, setRevealTop] = useState(false);
  const [revealSide, setRevealSide] = useState(false);

  useEffect(() => {
    if (!zenMode || !autoReveal) {
      setRevealTop(false);
      setRevealSide(false);
    }
  }, [zenMode, autoReveal]);

  const reset = useCallback(() => {
    setRevealTop(false);
    setRevealSide(false);
  }, []);

  const showTop = !zenMode || revealTop || overlayOpen;
  const showSide = !zenMode || revealSide || overlayOpen;
  const zonesEnabled = zenMode && autoReveal;

  return {
    showTop,
    showSide,
    showTopZone: zonesEnabled && !showTop,
    showSideZone: zonesEnabled && !showSide,
    showHint: zonesEnabled && revealTop,
    topbarEvents: {
      onMouseEnter: () => {
        if (zonesEnabled) setRevealTop(true);
      },
      onMouseLeave: () => {
        if (zenMode) setRevealTop(false);
      },
    },
    sidebarEvents: {
      onMouseEnter: () => {
        if (zonesEnabled) setRevealSide(true);
      },
      onMouseLeave: () => {
        if (zenMode) setRevealSide(false);
      },
    },
    topZoneEvents: {
      onMouseEnter: () => {
        if (zonesEnabled) setRevealTop(true);
      },
      onMouseLeave: () => {
        // No-op: once revealed, the topbar's own hover owns collapse.
      },
    },
    sideZoneEvents: {
      onMouseEnter: () => {
        if (zonesEnabled) setRevealSide(true);
      },
      onMouseLeave: () => {
        // No-op: once revealed, the sidebar's own hover owns collapse.
      },
    },
    reset,
  };
}
