import React, { useSyncExternalStore } from 'react';

/**
 * Profile avatar: initials (default) or a simple man / woman illustration.
 * The user picks the style themselves; it is never guessed from the name.
 */

export type AvatarStyle = 'initials' | 'man' | 'woman';

const STORAGE_PREFIX = 'wealthtrack_avatar_style_';
const CHANGE_EVENT = 'wealthtrack-avatar-change';

function storageKey(userId?: string) {
  return `${STORAGE_PREFIX}${userId || 'guest'}`;
}

export function getAvatarStyle(userId?: string): AvatarStyle {
  try {
    const v = localStorage.getItem(storageKey(userId));
    return v === 'man' || v === 'woman' ? v : 'initials';
  } catch {
    return 'initials';
  }
}

type RemoteSaver = (userId: string, style: AvatarStyle) => void;
let remoteSaver: RemoteSaver | null = null;

/** Registered by the app when the account can store settings (Firebase). */
export function setAvatarRemoteSaver(saver: RemoteSaver | null): void {
  remoteSaver = saver;
}

/** Applies a style loaded from the account without writing it back. */
export function applyAvatarStyleFromAccount(userId: string, style: string): void {
  const clean: AvatarStyle = style === 'man' || style === 'woman' ? style : 'initials';
  if (getAvatarStyle(userId) === clean) return;
  setLocalAvatarStyle(userId, clean);
}

export function setAvatarStyle(userId: string | undefined, style: AvatarStyle): void {
  setLocalAvatarStyle(userId, style);
  if (userId && remoteSaver) remoteSaver(userId, style);
}

function setLocalAvatarStyle(userId: string | undefined, style: AvatarStyle): void {
  try {
    if (style === 'initials') localStorage.removeItem(storageKey(userId));
    else localStorage.setItem(storageKey(userId), style);
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useAvatarStyle(userId?: string): AvatarStyle {
  return useSyncExternalStore(subscribe, () => getAvatarStyle(userId), () => 'initials');
}

const SKIN = '#F1C7A1';
const HAIR = '#3A2A22';

const ManFigure: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
    <rect width="40" height="40" className="fill-accent/20" />
    {/* shoulders */}
    <path d="M6 40c0-7.5 6.3-12 14-12s14 4.5 14 12z" className="fill-accent" />
    <path d="M16.5 28.6 20 33l3.5-4.4c-1.1-.4-2.3-.6-3.5-.6s-2.4.2-3.5.6z" fill="#fff" opacity=".85" />
    {/* neck + head */}
    <rect x="17" y="22" width="6" height="7" rx="2.5" fill={SKIN} />
    <ellipse cx="20" cy="17" rx="7" ry="7.8" fill={SKIN} />
    {/* short hair */}
    <path
      d="M12.8 16.2c-.4-5.1 3-8.6 7.4-8.6 4.6 0 7.6 3.1 7.1 8.4-.9-2.2-2.4-3.6-4.4-4.2-1.9 1.4-5 2-8 1.6-.9.7-1.6 1.6-2.1 2.8z"
      fill={HAIR}
    />
  </svg>
);

const WomanFigure: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-full h-full" aria-hidden="true">
    <rect width="40" height="40" className="fill-accent/20" />
    {/* long hair behind */}
    <path d="M11.3 17.5c0-6.2 3.9-10 8.7-10s8.7 3.8 8.7 10v11.5H11.3z" fill={HAIR} />
    {/* shoulders */}
    <path d="M6 40c0-7.5 6.3-12 14-12s14 4.5 14 12z" className="fill-accent" />
    {/* neck + head */}
    <rect x="17" y="22" width="6" height="7" rx="2.5" fill={SKIN} />
    <ellipse cx="20" cy="17.3" rx="6.6" ry="7.5" fill={SKIN} />
    {/* bangs */}
    <path d="M13.4 16.4c.3-4.6 3-7.4 6.6-7.4 3.8 0 6.5 2.9 6.6 7.4-2.6-.5-5.3-2-7-4.3-1.2 2.2-3.4 3.7-6.2 4.3z" fill={HAIR} />
  </svg>
);

// Bright two-tone gradients; white text stays readable on all of them in light and dark mode.
const INITIALS_GRADIENTS: Array<[string, string]> = [
  ['#2F9E8F', '#1F6F8B'], // teal → ocean
  ['#6366F1', '#8B5CF6'], // indigo → violet
  ['#F59E0B', '#EA580C'], // amber → orange
  ['#EC4899', '#E11D48'], // pink → rose
  ['#0EA5E9', '#2563EB'], // sky → blue
  ['#22A06B', '#15803D'], // green
];

/** Same initials always get the same colors. */
function initialsGradient(initials: string): string {
  let hash = 0;
  for (const ch of initials.toUpperCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [from, to] = INITIALS_GRADIENTS[hash % INITIALS_GRADIENTS.length];
  return `linear-gradient(135deg, ${from}, ${to})`;
}

interface UserAvatarProps {
  userId?: string;
  initials: string;
  /** Size and shape, e.g. "w-9 h-9 rounded-control". */
  className?: string;
  /** Font size / weight for the initials variant. Its colors come from the initials. */
  initialsClassName?: string;
  /** Force a style (used by the picker previews). */
  styleOverride?: AvatarStyle;
  title?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  userId,
  initials,
  className = 'w-8 h-8 rounded-full',
  initialsClassName = 'font-semibold text-xs',
  styleOverride,
  title,
}) => {
  const saved = useAvatarStyle(userId);
  const style = styleOverride || saved;

  if (style === 'initials') {
    return (
      <div
        className={`${className} ${initialsClassName} flex items-center justify-center shrink-0 text-white tracking-wide`}
        style={{ backgroundImage: initialsGradient(initials) }}
        title={title}
      >
        {initials}
      </div>
    );
  }
  return (
    <div className={`${className} overflow-hidden shrink-0`} title={title}>
      {style === 'man' ? <ManFigure /> : <WomanFigure />}
    </div>
  );
};

const OPTIONS: Array<{ value: AvatarStyle; label: string }> = [
  { value: 'man', label: 'Man' },
  { value: 'woman', label: 'Woman' },
  { value: 'initials', label: 'Initials' },
];

/** Three tappable choices; saves immediately. */
export const AvatarPicker: React.FC<{ userId?: string; initials: string; onPicked?: () => void }> = ({
  userId,
  initials,
  onPicked,
}) => {
  const current = useAvatarStyle(userId);
  return (
    <div role="radiogroup" aria-label="Profile picture" className="flex gap-2">
      {OPTIONS.map((opt) => {
        const active = current === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              setAvatarStyle(userId, opt.value);
              onPicked?.();
            }}
            className={`flex-1 flex flex-col items-center gap-1 py-2 rounded-control border text-[11px] font-medium cursor-pointer transition-colors ${
              active ? 'border-accent bg-accent/10 text-ink' : 'border-rule text-ink-soft hover:bg-ink/5'
            }`}
          >
            <UserAvatar
              userId={userId}
              initials={initials}
              styleOverride={opt.value}
              className="w-9 h-9 rounded-full"
              initialsClassName="font-semibold text-[11px]"
            />
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
