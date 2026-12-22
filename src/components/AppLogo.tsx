import React from 'react';

/** WealthTrack logo: green leaf with a navy growth line on a mint tile (same art as the app icon). */
export const AppLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
    <rect width="512" height="512" rx="112" fill="#d1fae5" />
    <g transform="translate(6 -14)">
      <path
        d="M250 398 C150 398 112 280 134 150 C262 150 378 196 378 306 C378 360 322 398 250 398 Z"
        fill="#059669"
      />
      <path d="M160 392 L300 222" stroke="#0f2742" strokeWidth="30" strokeLinecap="round" fill="none" />
    </g>
  </svg>
);
