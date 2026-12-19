import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { subscribeStageFx } from '../JourneyMode/stageFx';
import { celebrationLabel } from '../../utils/celebrations';

const BADGE_MS = 1200;

const STREAK_COLOR = { classic: '#22d3ee', weenie: '#fbbf24', fever: '#fb923c' };

function badgeColor(kind, channel) {
  if (kind === 'newBest') return '#fde047';
  if (kind === 'perfect') return '#39ff14';
  return STREAK_COLOR[channel] || '#c084fc';
}

// A small glowing pill ("NEW BEST!", "10 IN A ROW!", "PERFECT!") that pops in
// at the top of the stage card when a 'celebrate' stage FX event arrives on
// this channel. Absolutely positioned and pointer-events-none, so it never
// shifts layout or takes a click. Only transform / opacity animate; with
// reduced motion (MotionConfig reducedMotion="user") it simply fades in.
// Decorative: the score, Best and press readout already say the same thing.
export default function CelebrationBadge({ channel }) {
  const [badge, setBadge] = useState(null);
  const idRef = useRef(0);
  const timerRef = useRef(null);

  useEffect(() => {
    setBadge(null);
    const unsubscribe = subscribeStageFx((event) => {
      if (event.type !== 'celebrate' || event.channel !== channel) return;
      const label = celebrationLabel(event);
      if (!label) return;
      idRef.current += 1;
      setBadge({ id: idRef.current, kind: event.kind, label });
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setBadge(null), BADGE_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timerRef.current);
    };
  }, [channel]);

  const color = badge ? badgeColor(badge.kind, channel) : null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-2 sm:top-3 z-20 flex justify-center"
    >
      <AnimatePresence>
        {badge && (
          <motion.div
            key={badge.id}
            data-testid="celebration-badge"
            data-kind={badge.kind}
            initial={{ opacity: 0, scale: 0.6, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -4 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="px-3 py-1 rounded-full border font-display text-[11px] sm:text-xs uppercase tracking-[0.2em] whitespace-nowrap"
            style={{
              color,
              borderColor: `${color}66`,
              background: `${color}1a`,
              boxShadow: `0 0 14px ${color}40, inset 0 0 8px ${color}26`,
            }}
          >
            {badge.label}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
