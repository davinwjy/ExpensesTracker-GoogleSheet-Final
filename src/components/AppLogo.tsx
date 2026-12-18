import React from 'react';

/** WealthTrack logo: white wallet with a silver coin on a sea-blue tile (same art as the app icon). */
export const AppLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
    <rect width="512" height="512" rx="112" fill="#0369a1" />
    <g transform="translate(-11 19)">
      <circle cx="300" cy="166" r="52" fill="#e4e4e7" />
      <path d="M300 140 V192" stroke="#0369a1" strokeWidth="14" strokeLinecap="round" />
      <rect x="124" y="170" width="264" height="190" rx="40" fill="#ffffff" />
      <path d="M124 226 H388" stroke="#cfe6f5" strokeWidth="16" />
      <rect x="300" y="244" width="110" height="70" rx="35" fill="#0369a1" />
      <circle cx="336" cy="279" r="14" fill="#ffffff" />
    </g>
  </svg>
);
