/**
 * Closing animation for popups, bottom sheets and toasts.
 *
 * React removes a popup from the page the moment it closes, so there is nothing
 * left to animate. This watches for removed elements marked `data-exit`, puts the
 * removed element back on the page for a moment with the class `wt-exiting`
 * (which plays the opening animation in reverse, see index.css), then removes it.
 * It works however the popup was closed: X, Done, Save, tap outside, drag, Back.
 *
 * The returned copy is inert: it can't be clicked or focused and screen readers skip it.
 */

const EXIT_MS = 240;
const scrollMemo = new WeakMap<Element, number>();
let installed = false;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function playExit(el: HTMLElement): void {
  if (el.dataset.exiting) return;
  el.dataset.exiting = 'true';
  el.classList.add('wt-exiting');
  el.removeAttribute('role');
  el.setAttribute('aria-hidden', 'true');
  el.inert = true;
  el.style.pointerEvents = 'none';
  // Below any popup opening at the same time (those use z-50 and up).
  el.style.zIndex = '40';
  // Let the exit animation replace inline animation overrides (e.g. after a drag).
  el.querySelectorAll<HTMLElement>('.animate-in').forEach((child) => {
    child.style.animation = '';
    child.style.transition = '';
  });

  document.body.appendChild(el);

  // Elements lose their scroll position while detached; put it back.
  el.querySelectorAll('*').forEach((child) => {
    const top = scrollMemo.get(child);
    if (top) (child as HTMLElement).scrollTop = top;
  });

  window.setTimeout(() => el.remove(), EXIT_MS + 60);
}

export function installExitAnimations(): void {
  if (installed || typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  installed = true;

  // Remember scroll positions inside popups so the closing copy doesn't jump to the top.
  document.addEventListener(
    'scroll',
    (e) => {
      const target = e.target;
      if (target instanceof Element && target.closest('[data-exit]')) {
        scrollMemo.set(target, target.scrollTop);
      }
    },
    true
  );

  const observer = new MutationObserver((records) => {
    if (prefersReducedMotion()) return;
    for (const record of records) {
      record.removedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement) || node.dataset.exiting) return;
        if (node.hasAttribute('data-exit')) {
          playExit(node);
        } else {
          node.querySelectorAll<HTMLElement>('[data-exit]').forEach(playExit);
        }
      });
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
