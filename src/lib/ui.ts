/**
 * Shared look for the action buttons at the top of each page
 * (Transactions, Accounts, Investments, Budgeting), so they all have the
 * same height, shape, type and colors in light and dark mode.
 *
 * - PAGE_BTN_PRIMARY: the page's main action, one per page, always on the right.
 * - PAGE_BTN_SECONDARY: every other action.
 */
const PAGE_BTN_BASE =
  'inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-4 rounded-full text-[13px] font-semibold whitespace-nowrap min-w-0 ' +
  'transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

export const PAGE_BTN_PRIMARY = `${PAGE_BTN_BASE} bg-ink text-paper hover:bg-ink/85`;

export const PAGE_BTN_SECONDARY = `${PAGE_BTN_BASE} bg-sheet text-ink border border-rule hover:bg-ink/[0.06]`;

/** Icon inside a page button. */
export const PAGE_BTN_ICON = 'w-4 h-4 shrink-0';

/** Row holding the buttons: equal columns on phones, right-aligned on wider screens. */
export const PAGE_ACTIONS = 'grid gap-2 min-w-0 sm:flex sm:justify-end';
