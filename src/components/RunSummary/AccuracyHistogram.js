import React from 'react';
import { binOffsets, summarizeOffsets } from '../../game/accuracy';

const BAR_COLORS = {
  early: 'bg-neon-cyan/70',
  perfect: 'bg-neon-green',
  late: 'bg-amber-400/80',
};

// How early or late a run's stops were: one bar per bin, early on the left,
// a perfect :00 in the middle, late on the right, and a one-line summary.
// Plain HTML: the chart is an image with a text alternative, and each bar
// says its own count on hover / to a screen reader's table view. Hidden
// when there were no presses.
export default function AccuracyHistogram({ entries, centerLabel = ':00' }) {
  if (!entries || entries.length === 0) return null;
  const bins = binOffsets(entries);
  const summary = summarizeOffsets(entries);
  const max = Math.max(1, ...bins.map((b) => b.count));
  const label = `Accuracy: ${summary.text}. ${bins.filter((b) => b.count > 0)
    .map((b) => `${b.label}: ${b.count}`).join(', ')}.`;

  return (
    <div data-testid="accuracy-histogram" className="w-full max-w-xs mx-auto">
      <span className="block text-[10px] text-gray-500 uppercase tracking-wider font-mono text-center mb-2">
        Accuracy
      </span>
      <div
        role="img"
        aria-label={label}
        className="relative flex items-end gap-0.5 h-16 w-full border-b border-gray-700/70"
      >
        {bins.map((b) => (
          <div
            key={b.key}
            title={`${b.label}: ${b.count}`}
            data-testid={`histogram-bar-${b.key}`}
            data-count={b.count}
            className="flex-1 min-w-0 h-full flex items-end"
          >
            <div
              className={`w-full rounded-t-sm transition-[height] duration-500 motion-reduce:transition-none ${
                b.count === 0 ? 'bg-gray-700/40' : BAR_COLORS[b.side]
              }`}
              style={{ height: b.count === 0 ? '2px' : `${Math.max(8, (b.count / max) * 100)}%` }}
            />
          </div>
        ))}
        {/* centre line at target */}
        <div aria-hidden="true" className="absolute left-1/2 -translate-x-1/2 -top-1 -bottom-1 w-px bg-neon-green/40 pointer-events-none" />
      </div>
      <div aria-hidden="true" className="flex justify-between text-[10px] font-mono text-gray-500 mt-1">
        <span>early</span>
        <span>{centerLabel}</span>
        <span>late</span>
      </div>
      <p data-testid="accuracy-summary" className="text-xs font-mono text-gray-300 text-center mt-1 tabular-nums">
        {summary.text}
      </p>
    </div>
  );
}
