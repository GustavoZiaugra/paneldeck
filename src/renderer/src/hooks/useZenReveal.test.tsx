// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useZenReveal } from './useZenReveal';

describe('useZenReveal', () => {
  it('keeps chrome visible when zen mode is off', () => {
    const { result } = renderHook(() => useZenReveal(false, true, false));
    expect(result.current.showTop).toBe(true);
    expect(result.current.showSide).toBe(true);
    expect(result.current.showTopZone).toBe(false);
    expect(result.current.showSideZone).toBe(false);
  });

  it('reveals the top bar from the top edge and keeps it open off the edge strip', () => {
    const { result } = renderHook(() => useZenReveal(true, true, false));
    expect(result.current.showTop).toBe(false);
    expect(result.current.showTopZone).toBe(true);

    act(() => result.current.topZoneEvents.onMouseEnter());
    expect(result.current.showTop).toBe(true);
    expect(result.current.showHint).toBe(true);
    expect(result.current.showTopZone).toBe(false);

    // Leaving the unmounted edge zone must not collapse the revealed topbar.
    act(() => result.current.topZoneEvents.onMouseLeave());
    expect(result.current.showTop).toBe(true);

    act(() => result.current.topbarEvents.onMouseLeave());
    expect(result.current.showTop).toBe(false);
    expect(result.current.showTopZone).toBe(true);
    expect(result.current.showHint).toBe(false);
  });

  it('reveals the sidebar from the side edge and collapses it on leave', () => {
    const { result } = renderHook(() => useZenReveal(true, true, false));
    expect(result.current.showSideZone).toBe(true);

    act(() => result.current.sideZoneEvents.onMouseEnter());
    expect(result.current.showSide).toBe(true);
    expect(result.current.showSideZone).toBe(false);

    act(() => result.current.sideZoneEvents.onMouseLeave());
    expect(result.current.showSide).toBe(true);

    act(() => result.current.sidebarEvents.onMouseLeave());
    expect(result.current.showSide).toBe(false);
    expect(result.current.showSideZone).toBe(true);
  });

  it('keeps top bar and sidebar visible while a modal/dialog overlay is open', () => {
    const { result, rerender } = renderHook(
      ({ overlay }: { overlay: boolean }) => useZenReveal(true, true, overlay),
      { initialProps: { overlay: false } },
    );
    expect(result.current.showTop).toBe(false);
    expect(result.current.showSide).toBe(false);

    rerender({ overlay: true });
    expect(result.current.showTop).toBe(true);
    expect(result.current.showSide).toBe(true);
    expect(result.current.showTopZone).toBe(false);
    expect(result.current.showSideZone).toBe(false);

    // Pointer leaves the visible chrome while the modal is open; closing the
    // modal should hide chrome again because reveal state was cleared.
    act(() => result.current.topbarEvents.onMouseLeave());
    act(() => result.current.sidebarEvents.onMouseLeave());
    rerender({ overlay: false });
    expect(result.current.showTop).toBe(false);
    expect(result.current.showSide).toBe(false);
  });

  it('disables edge zones when auto-reveal is off', () => {
    const { result } = renderHook(() => useZenReveal(true, false, false));
    expect(result.current.showTop).toBe(false);
    expect(result.current.showSide).toBe(false);
    expect(result.current.showTopZone).toBe(false);
    expect(result.current.showSideZone).toBe(false);

    act(() => result.current.topZoneEvents.onMouseEnter());
    act(() => result.current.sideZoneEvents.onMouseEnter());
    expect(result.current.showTop).toBe(false);
    expect(result.current.showSide).toBe(false);
  });

  it('resets reveal state when zen mode is turned off', () => {
    const { result, rerender } = renderHook(
      ({ zen }: { zen: boolean }) => useZenReveal(zen, true, false),
      { initialProps: { zen: true } },
    );
    act(() => result.current.topZoneEvents.onMouseEnter());
    act(() => result.current.sideZoneEvents.onMouseEnter());
    expect(result.current.showHint).toBe(true);

    rerender({ zen: false });
    expect(result.current.showHint).toBe(false);
    rerender({ zen: true });
    expect(result.current.showTop).toBe(false);
    expect(result.current.showSide).toBe(false);
  });
});
