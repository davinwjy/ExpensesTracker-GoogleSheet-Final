import React, { useEffect, useState } from 'react';
import { Megaphone, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessService, SystemConfig } from '../lib/accessService';

const DISMISS_KEY = 'wealthtrack_dismissed_announcement';

/** Announcement set by an admin in the Admin Console (Firestore system/config), shown to every user. */
export const GlobalAnnouncementBanner: React.FC = () => {
  const { user, isFirebase } = useAuth();
  const [ann, setAnn] = useState<SystemConfig['announcement'] | null>(null);
  const [dismissedId, setDismissedId] = useState<string>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (!isFirebase || !user?.id) {
      setAnn(null);
      return;
    }
    return accessService.watchConfig(
      (cfg) => setAnn(cfg.announcement),
      () => setAnn(null)
    );
  }, [isFirebase, user?.id]);

  if (!ann || !ann.enabled || !ann.message.trim()) return null;
  const annKey = ann.id || ann.updatedAt;
  if (annKey && dismissedId === annKey) return null;

  const typeConfig = {
    warning: { bg: 'bg-warn/15 text-warn', icon: AlertTriangle },
    alert: { bg: 'bg-expense/15 text-expense', icon: AlertTriangle },
    success: { bg: 'bg-income/15 text-income', icon: CheckCircle2 },
    info: { bg: 'bg-hero text-on-hero', icon: Megaphone },
  }[ann.type || 'info'];
  const Icon = typeConfig.icon;

  const dismiss = () => {
    setDismissedId(annKey);
    try {
      localStorage.setItem(DISMISS_KEY, annKey);
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="status"
      aria-label="Announcement"
      className={`border-b border-rule px-4 py-2 text-xs flex items-center justify-between gap-3 ${typeConfig.bg}`}
    >
      <div className="flex items-center gap-2.5 max-w-7xl mx-auto w-full">
        <Icon className="w-4 h-4 shrink-0" />
        <span className="font-medium flex-1 whitespace-pre-line">{ann.message}</span>
        <button
          onClick={dismiss}
          className="p-1 hover:opacity-75 transition-opacity cursor-pointer shrink-0"
          title="Dismiss"
          aria-label="Dismiss announcement"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
