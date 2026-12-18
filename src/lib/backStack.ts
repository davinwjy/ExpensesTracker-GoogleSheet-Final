import { useEffect, useRef } from 'react';

/**
 * Stack of open popups (modals, sheets, menus, drawers). The Android back button and the
 * browser back gesture close the most recently opened one before the app changes page.
 */
type Entry = { id: number; close: () => void };

const stack: Entry[] = [];
let nextId = 1;

function register(close: () => void): () => void {
  const entry: Entry = { id: nextId++, close };
  stack.push(entry);
  // Give the browser / installed web app a history entry to consume, so its back gesture
  // fires popstate instead of leaving the app.
  try {
    window.history.pushState({ popup: entry.id }, '');
  } catch {
    // ignore
  }
  return () => {
    const i = stack.findIndex((e) => e.id === entry.id);
    if (i !== -1) stack.splice(i, 1);
  };
}

/** Closes the top-most open popup. Returns false when nothing is open. */
export function closeTopPopup(): boolean {
  const top = stack.pop();
  if (!top) return false;
  try {
    top.close();
  } catch (err) {
    console.warn('Popup close failed', err);
  }
  return true;
}

/** While `open` is true, the back button calls `onClose` instead of changing page. */
export function useBackClose(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    return register(() => closeRef.current());
  }, [open]);
}
