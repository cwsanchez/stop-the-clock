import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { Zap } from 'lucide-react';
import useFocusTrap from '../../hooks/useFocusTrap';
import { SPECIAL_BOSS_POINT_FACTOR, SPECIAL_BOSS_DURATION_MS } from '../../stores/useJourneyStore';

/* ─── Special Boss Offer Modal ─── */
// The run is frozen while this is open. Focus starts on the dialog, not
// Accept, so Space / Enter mashed as hits can't accept by accident; Tab
// reaches the buttons. Escape does nothing: declining is a game decision.
export default function SpecialBossOfferModal({ offer, onAccept, onDecline }) {
  const ref = useRef(null);
  useFocusTrap(ref, Boolean(offer), { initialFocus: 'container' });
  if (!offer) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={`${offer.name} challenge`}
      tabIndex={-1}
      className="outline-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', damping: 22, stiffness: 300 }}
        className="relative flex flex-col items-center gap-4 px-8 py-8 rounded-2xl border max-w-sm w-full mx-4"
        style={{
          background: 'rgba(10,10,20,0.95)',
          borderColor: `${offer.color}50`,
          boxShadow: `0 0 40px ${offer.color}30, 0 0 80px ${offer.color}15`,
        }}
      >
        <span className="text-5xl" style={{ filter: `drop-shadow(0 0 12px ${offer.color})` }}>
          {offer.emoji}
        </span>
        <h3
          className="text-xl font-display uppercase tracking-[0.2em]"
          style={{ color: offer.color, textShadow: `0 0 20px ${offer.color}` }}
        >
          {offer.name}
        </h3>
        <p className="text-xs font-mono text-gray-400 text-center leading-relaxed">
          {offer.description}
        </p>
        <div
          className="flex items-center gap-2 px-3 py-1 rounded-full border mt-1"
          style={{ background: '#fbbf2415', borderColor: '#fbbf2440' }}
        >
          <Zap size={12} className="text-yellow-400" />
          <span className="text-xs font-mono text-yellow-400">×{SPECIAL_BOSS_POINT_FACTOR} MULTIPLIER FOR {SPECIAL_BOSS_DURATION_MS / 1000}s</span>
        </div>
        <p data-testid="special-boss-risk" className="text-xs font-mono text-red-300 text-center leading-relaxed">
          Not beaten in {SPECIAL_BOSS_DURATION_MS / 1000}s? It escapes and costs 1 life (a Shield blocks it). Declining is free.
        </p>
        <div className="flex gap-3 mt-3 w-full">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={onAccept}
            className="flex-1 py-3 rounded-xl border font-mono uppercase tracking-wider text-sm transition-all"
            style={{
              background: `${offer.color}20`,
              borderColor: `${offer.color}60`,
              color: offer.color,
              textShadow: `0 0 8px ${offer.color}`,
              boxShadow: `0 0 15px ${offer.color}20`,
            }}
          >
            Accept
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={onDecline}
            className="flex-1 py-3 rounded-xl border font-mono uppercase tracking-wider text-sm text-gray-400 bg-gray-800/50 border-gray-600/40 hover:bg-gray-700/50 transition-all"
          >
            Decline
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
