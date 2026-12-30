import React, { useId } from 'react';

/**
 * WealthTrack logo: a leaf with a growth line on a soft tile. Same art as the app icon, drawn
 * with the theme's gradients (mint to sky on the tile, emerald to teal on the leaf).
 */
export const AppLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => {
  // Gradient ids must be unique: the logo can appear more than once on a page
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#86e8bd" />
          <stop offset="0.52" stopColor="#9fdcf8" />
          <stop offset="1" stopColor="#b9bffb" />
        </linearGradient>
        <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#10b981" />
          <stop offset="1" stopColor="#0e7490" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${id}-tile)`} />
      <g transform="translate(6 -14)">
        <path
          d="M250 398 C150 398 112 280 134 150 C262 150 378 196 378 306 C378 360 322 398 250 398 Z"
          fill={`url(#${id}-leaf)`}
        />
        <path d="M160 392 L300 222" stroke="#0f2742" strokeWidth="30" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
};
