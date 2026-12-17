import React, { useRef } from 'react';

/**
 * The bar at the top of a mobile bottom sheet. Drag it down to close the sheet:
 * the sheet follows the finger, and on release either closes (dragged far or
 * flicked) or eases back into place.
 *
 * Closing reuses the sheet's own backdrop click, so whatever the sheet does when
 * you tap outside it (including asking to discard changes) also happens here.
 * Must be a direct child of the sheet panel, whose previous sibling is the backdrop.
 */
const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';

export const SheetGrabber: React.FC<{ className?: string }> = ({ className = '' }) => {
  const drag = useRef<{
    id: number;
    startY: number;
    lastY: number;
    lastT: number;
    velocity: number;
    panel: HTMLElement;
    backdrop: HTMLElement | null;
  } | null>(null);

  const findBackdrop = (panel: HTMLElement) =>
    Array.from(panel.parentElement?.children || []).find(
      (el) => el !== panel && el instanceof HTMLElement && el.classList.contains('fixed') && el.classList.contains('inset-0')
    ) as HTMLElement | undefined;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const panel = e.currentTarget.parentElement;
    if (!panel) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Not capturable (e.g. pointer already gone); moves still arrive while over the bar.
    }
    const backdrop = findBackdrop(panel) || null;
    // Stop the opening animation so inline transforms take over.
    panel.style.animation = 'none';
    panel.style.transition = 'none';
    if (backdrop) {
      backdrop.style.animation = 'none';
      backdrop.style.transition = 'none';
    }
    drag.current = {
      id: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastT: e.timeStamp,
      velocity: 0,
      panel,
      backdrop,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const raw = e.clientY - d.startY;
    // Down follows the finger; up only gives a little (rubber band).
    const dy = raw > 0 ? raw : raw / 6;
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.velocity = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    d.panel.style.transform = `translate3d(0, ${dy}px, 0)`;
    if (d.backdrop) {
      const h = d.panel.getBoundingClientRect().height || 1;
      d.backdrop.style.opacity = String(Math.max(0.2, 1 - Math.max(0, dy) / h));
    }
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const dy = e.clientY - d.startY;
    const h = d.panel.getBoundingClientRect().height || 1;
    const shouldClose = dy > Math.min(140, h * 0.3) || (dy > 24 && d.velocity > 0.5);

    const settleBack = () => {
      d.panel.style.transition = `transform 300ms ${EASE_OUT}`;
      d.panel.style.transform = '';
      if (d.backdrop) {
        d.backdrop.style.transition = `opacity 300ms ${EASE_OUT}`;
        d.backdrop.style.opacity = '';
      }
    };

    if (!shouldClose) {
      settleBack();
      return;
    }
    // Close the same way a tap outside the sheet does; the exit animation
    // continues the slide from where the finger let go.
    d.backdrop?.click();
    requestAnimationFrame(() => {
      // Still open (e.g. "discard changes?" was cancelled): ease back.
      if (d.panel.isConnected && !d.panel.closest('.wt-exiting')) settleBack();
    });
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      aria-hidden="true"
      className={`sm:hidden flex justify-center pt-2 pb-2 -mb-1 shrink-0 touch-none cursor-grab active:cursor-grabbing select-none ${className}`}
    >
      <div className="w-10 h-1 rounded-full bg-ink/20" />
    </div>
  );
};
