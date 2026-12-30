import React, { useMemo, useState } from 'react';
import { formatIdr, hideDigits } from '../lib/formatters';
import { netWorthSeries, type NetWorthPoint } from '../lib/netWorthHistory';
import type { Account, Transaction } from '../types';

const RANGES = [
  { id: '30', label: '30D', days: 30 },
  { id: '90', label: '90D', days: 90 },
  { id: '365', label: '1Y', days: 365 },
] as const;

const WIDTH = 320;
const HEIGHT = 96;
const PAD = 6;

const shortDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

interface Props {
  history: NetWorthPoint[];
  transactions: Transaction[];
  accounts: Account[];
  isPrivacyMode: boolean;
}

/**
 * Dashboard card content: how net worth moved over the chosen period. Recorded days are drawn
 * as a solid line; days before recording began are estimated from transactions and dotted.
 */
export const NetWorthTrend: React.FC<Props> = ({ history, transactions, accounts, isPrivacyMode }) => {
  const [rangeId, setRangeId] = useState<(typeof RANGES)[number]['id']>('30');
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[0];

  const series = useMemo(() => {
    const liabilities = new Set(
      accounts.filter((a) => a.type === 'credit_card' || a.type === 'paylater').map((a) => a.id)
    );
    return netWorthSeries(history, transactions, liabilities, range.days);
  }, [history, transactions, accounts, range.days]);

  const first = series[0];
  const last = series[series.length - 1];
  const hasTrend = series.length >= 2 && !!first && !!last;
  const change = hasTrend ? last.netWorth - first.netWorth : 0;
  const changePercent = hasTrend && first.netWorth !== 0 ? (change / Math.abs(first.netWorth)) * 100 : 0;
  const estimatedCount = series.filter((p) => p.estimated).length;

  // Line geometry: x by position in the series, y scaled between the lowest and highest value
  const { solidPath, dottedPath, areaPath, lastPoint } = useMemo(() => {
    if (!hasTrend) return { solidPath: '', dottedPath: '', areaPath: '', lastPoint: null as null | { x: number; y: number } };
    const values = series.map((p) => p.netWorth);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const points = series.map((p, i) => ({
      x: PAD + (i / (series.length - 1)) * (WIDTH - PAD * 2),
      y: PAD + (1 - (p.netWorth - min) / span) * (HEIGHT - PAD * 2),
      estimated: !!p.estimated,
    }));
    const toPath = (list: typeof points) => list.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
    // The dotted part runs up to and including the first recorded point, so the two lines meet
    const firstRecorded = points.findIndex((pt) => !pt.estimated);
    const cut = firstRecorded < 0 ? points.length - 1 : firstRecorded;
    const end = points[points.length - 1];
    return {
      dottedPath: cut > 0 ? toPath(points.slice(0, cut + 1)) : '',
      solidPath: cut < points.length - 1 ? toPath(points.slice(cut)) : '',
      areaPath: `${toPath(points)} L${end.x.toFixed(1)} ${HEIGHT} L${points[0].x.toFixed(1)} ${HEIGHT} Z`,
      lastPoint: { x: end.x, y: end.y },
    };
  }, [series, hasTrend]);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold opacity-90">Net Worth Trend</span>
        <div role="group" aria-label="Period" className="flex items-center gap-1 p-0.5 rounded-full bg-on-hero/10">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRangeId(r.id)}
              aria-pressed={rangeId === r.id}
              className={`h-7 px-2.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                rangeId === r.id ? 'bg-on-hero text-hero' : 'text-on-hero/80 hover:text-on-hero'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {hasTrend ? (
        <>
          <div className="min-w-0">
            <h2 className="text-[28px] sm:text-4xl font-medium tabular-nums leading-none break-words">
              {change >= 0 ? '+' : '-'}
              {hideDigits(formatIdr(Math.abs(change)), isPrivacyMode)}
            </h2>
            <span className="block mt-2 text-sm tabular-nums opacity-80">
              {changePercent >= 0 ? '+' : ''}
              {changePercent.toFixed(1)}% since {shortDate(first.date)}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="w-full h-24 mt-auto text-on-hero"
            role="img"
            aria-label={`Net worth ${change >= 0 ? 'rose' : 'fell'} ${Math.abs(changePercent).toFixed(1)} percent between ${shortDate(first.date)} and ${shortDate(last.date)}`}
          >
            <path d={areaPath} fill="currentColor" opacity="0.1" />
            {dottedPath && (
              <path d={dottedPath} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" opacity="0.7" vectorEffect="non-scaling-stroke" />
            )}
            {solidPath && (
              <path d={solidPath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            )}
            {lastPoint && <circle cx={lastPoint.x} cy={lastPoint.y} r="3.5" fill="currentColor" />}
          </svg>

          <div className="flex items-center justify-between text-xs gap-2 opacity-90">
            <span className="whitespace-nowrap shrink-0">{shortDate(first.date)}</span>
            <span className="truncate min-w-0">
              {estimatedCount > 0 ? 'Dotted line = estimated' : `${series.length} days recorded`}
            </span>
            <span className="whitespace-nowrap shrink-0">Today</span>
          </div>
        </>
      ) : (
        <p className="text-sm opacity-90 mt-auto">
          Tracking starts today. Your net worth is saved once a day, and the trend appears from tomorrow.
        </p>
      )}
    </>
  );
};
