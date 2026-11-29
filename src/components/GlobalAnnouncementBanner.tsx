import React, { useState } from 'react';
import { Megaphone, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export const GlobalAnnouncementBanner: React.FC = () => {
  const { announcement } = useFinance();
  const [isDismissed, setIsDismissed] = useState(false);

  if (!announcement || !announcement.enabled || !announcement.message || isDismissed) {
    return null;
  }

  const typeConfig = {
    warning: {
      bg: 'bg-warn/15 border-rule text-warn',
      icon: AlertTriangle,
      iconColor: 'text-warn',
    },
    alert: {
      bg: 'bg-expense/15 border-rule text-expense',
      icon: AlertTriangle,
      iconColor: 'text-expense',
    },
    success: {
      bg: 'bg-income/15 border-rule text-income',
      icon: CheckCircle2,
      iconColor: 'text-income',
    },
    info: {
      bg: 'bg-accent/15 border-accent/30 text-accent',
      icon: Megaphone,
      iconColor: 'text-ink',
    },
  }[announcement.type || 'info'];

  const Icon = typeConfig.icon;

  return (
    <div
      role="banner"
      aria-label="System announcement"
      className={`border-b px-4 py-2 text-xs flex items-center justify-between gap-3 ${typeConfig.bg} transition-all`}
    >
      <div className="flex items-center gap-2.5 max-w-7xl mx-auto w-full">
        <Icon className={`w-4 h-4 shrink-0 ${typeConfig.iconColor}`} />
        <span className="font-medium flex-1">{announcement.message}</span>
        <button
          onClick={() => setIsDismissed(true)}
          className="p-1 hover:opacity-75 transition-opacity cursor-pointer shrink-0"
          title="Dismiss banner"
          aria-label="Dismiss banner"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
