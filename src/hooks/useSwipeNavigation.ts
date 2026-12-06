import { useEffect, useRef } from 'react';

const MIN_DISTANCE = 60; // px the finger must travel horizontally
const MAX_DURATION = 600; // ms; slower drags are treated as scrolling or reading

/**
 * Whether a touch started somewhere that needs horizontal drags for itself:
 * charts (dragging moves the tooltip), sideways-scrolling areas and form controls.
 */
function startsInDragArea(target: EventTarget | null): boolean {
  let element = target instanceof Element ? target : null;
  while (element && element !== document.body) {
    if (
      element.classList.contains('recharts-wrapper') ||
      element.matches('input, select, textarea, [data-no-swipe]')
    ) {
      return true;
    }
    if (element.scrollWidth > element.clientWidth + 1) {
      const overflowX = window.getComputedStyle(element).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return true;
      }
    }
    element = element.parentElement;
  }
  return false;
}

/**
 * Swipe left for the next page and right for the previous one on touch screens.
 */
export function useSwipeNavigation(onNext: () => void, onPrevious: () => void): void {
  const handlers = useRef({ onNext, onPrevious });
  useEffect(() => {
    handlers.current = { onNext, onPrevious };
  });

  useEffect(() => {
    let start: { x: number; y: number; time: number } | null = null;

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || startsInDragArea(event.target)) {
        start = null;
        return;
      }
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.changedTouches[0];
      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;
      const duration = Date.now() - start.time;
      start = null;

      // Must be quick, long enough, and clearly more sideways than up-and-down
      if (
        duration > MAX_DURATION ||
        Math.abs(deltaX) < MIN_DISTANCE ||
        Math.abs(deltaX) < Math.abs(deltaY) * 1.5
      ) {
        return;
      }

      if (deltaX < 0) {
        handlers.current.onNext();
      } else {
        handlers.current.onPrevious();
      }
    };

    const handleTouchCancel = () => {
      start = null;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []);
}
