import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { useSwipeNavigation } from './useSwipeNavigation';

function touch(type: string, x: number, y: number, target: EventTarget = document.body) {
  const event = new Event(type, { bubbles: true });
  const point = { clientX: x, clientY: y };
  Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] });
  Object.defineProperty(event, 'changedTouches', { value: [point] });
  target.dispatchEvent(event);
}

function swipe(from: [number, number], to: [number, number], target?: EventTarget) {
  touch('touchstart', from[0], from[1], target);
  touch('touchend', to[0], to[1], target);
}

describe('useSwipeNavigation', () => {
  const onNext = vi.fn();
  const onPrevious = vi.fn();

  beforeEach(() => {
    onNext.mockClear();
    onPrevious.mockClear();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('goes to the next page on a swipe left and the previous page on a swipe right', () => {
    renderHook(() => useSwipeNavigation(onNext, onPrevious));

    swipe([300, 200], [80, 210]);
    expect(onNext).toHaveBeenCalledTimes(1);

    swipe([80, 200], [300, 190]);
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });

  it('ignores short, vertical and slow movements', () => {
    renderHook(() => useSwipeNavigation(onNext, onPrevious));

    swipe([200, 200], [170, 200]); // too short
    swipe([200, 600], [120, 200]); // mostly vertical: a scroll

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0));
    touch('touchstart', 300, 200);
    vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 2));
    touch('touchend', 80, 200); // too slow

    expect(onNext).not.toHaveBeenCalled();
    expect(onPrevious).not.toHaveBeenCalled();
  });

  it('leaves drags on charts and form controls alone', () => {
    renderHook(() => useSwipeNavigation(onNext, onPrevious));

    const chart = document.createElement('div');
    chart.className = 'recharts-wrapper';
    const surface = document.createElement('span');
    chart.appendChild(surface);
    const select = document.createElement('select');
    document.body.append(chart, select);

    swipe([300, 200], [80, 200], surface);
    swipe([300, 200], [80, 200], select);

    expect(onNext).not.toHaveBeenCalled();
  });

  it('stops listening when unmounted', () => {
    const { unmount } = renderHook(() => useSwipeNavigation(onNext, onPrevious));
    unmount();

    swipe([300, 200], [80, 200]);
    expect(onNext).not.toHaveBeenCalled();
  });
});
