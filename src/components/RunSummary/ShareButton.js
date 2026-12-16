import React, { useEffect, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { buildShareText, shareFileName, SHARE_TITLE } from '../../game/shareText';
import { renderShareCard } from '../../utils/shareCard';
import { shareResult, SHARE_FEEDBACK } from '../../utils/shareResult';
import { blurAfterPointerClick } from '../../utils/motion';

export const SHARE_FEEDBACK_MS = 2500;

// Shares `result` (buildShareResult()): the image card where the browser
// can, else the text, else a copy, else a download. Brief feedback says
// which; closing the share sheet says nothing.
export default function ShareButton({ result, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const timerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => () => {
    mountedRef.current = false;
    clearTimeout(timerRef.current);
  }, []);

  const handleClick = async (e) => {
    blurAfterPointerClick(e);
    if (busy) return;
    setBusy(true);
    const blob = await renderShareCard(result);
    const outcome = await shareResult({
      text: buildShareText(result),
      title: SHARE_TITLE,
      blob,
      fileName: shareFileName(result),
    });
    if (!mountedRef.current) return;
    setBusy(false);
    setMessage(SHARE_FEEDBACK[outcome] || '');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setMessage(''), SHARE_FEEDBACK_MS);
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-label={`Share your ${result.modeLabel} result`}
        data-testid="share-button"
        className={`flex items-center gap-2 px-5 py-3 text-sm rounded-xl border font-mono uppercase tracking-wider transition-colors bg-neon-cyan/10 border-neon-cyan/40 text-neon-cyan hover:bg-neon-cyan/20 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/60 ${className}`}
      >
        <Share2 size={18} aria-hidden="true" />
        Share
      </button>
      <p role="status" aria-live="polite" data-testid="share-feedback" className="h-4 text-xs font-mono text-gray-400">
        {message}
      </p>
    </div>
  );
}
