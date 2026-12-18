import React from 'react';
import { Ban, Hourglass, LogOut } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { PAGE_BTN_SECONDARY, PAGE_BTN_ICON } from '../lib/ui';

/** Shown instead of the app while an admin has not approved, or has blocked, this account. */
export const AccessGateScreen: React.FC<{ status: 'pending' | 'blocked'; email?: string; onSignOut: () => void }> = ({
  status,
  email,
  onSignOut,
}) => {
  const pending = status === 'pending';
  const Icon = pending ? Hourglass : Ban;
  return (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-panel bg-sheet p-6 text-center space-y-4">
        <AppLogo className="w-12 h-12 mx-auto" />
        <div
          className={`mx-auto w-11 h-11 rounded-full flex items-center justify-center ${
            pending ? 'bg-warn/10 text-warn' : 'bg-expense/10 text-expense'
          }`}
        >
          <Icon className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold">{pending ? 'Waiting for approval' : 'Access blocked'}</h1>
          <p className="text-sm text-ink-soft">
            {pending
              ? 'Your account was created. The app owner needs to approve it before you can start. This page opens automatically once approved.'
              : 'This account can no longer use WealthTrack. Contact the app owner if you think this is a mistake.'}
          </p>
          {email && <p className="text-xs text-ink-soft break-all">{email}</p>}
        </div>
        <button type="button" onClick={onSignOut} className={`${PAGE_BTN_SECONDARY} w-full`}>
          <LogOut className={PAGE_BTN_ICON} />
          Sign out
        </button>
      </div>
    </div>
  );
};
