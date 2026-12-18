import React, { useId, useRef } from 'react';
import { Pause, Play, Flag, RotateCcw } from 'lucide-react';
import useFocusTrap from '../../hooks/useFocusTrap';
import { blurAfterPointerClick } from '../../utils/motion';

const HUD_BUTTON =
  'flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full border text-[10px] font-mono uppercase tracking-wide sm:tracking-wider whitespace-nowrap transition-colors';
const DIALOG_BUTTON =
  'flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border font-mono uppercase tracking-wider text-sm transition-all';

/* ─── Pause / End Run buttons in the HUD ─── */
export function PauseControls({ onPause, onEndRun }) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <button
        type="button"
        onClick={(e) => { blurAfterPointerClick(e); onPause(); }}
        title="Pause (P)"
        className={`${HUD_BUTTON} text-purple-300/70 border-purple-500/30 hover:text-purple-300 hover:bg-purple-500/10`}
      >
        <Pause size={11} /> Pause
      </button>
      <button
        type="button"
        onClick={(e) => { blurAfterPointerClick(e); onEndRun(); }}
        className={`${HUD_BUTTON} text-gray-400 border-gray-600/40 hover:text-gray-200 hover:bg-gray-700/40`}
      >
        <Flag size={11} /> End Run
      </button>
    </div>
  );
}

/* ─── Subtle corner Restart pill (below objective bars) ─── */
export function QuickRestartButton({ onRestart }) {
  return (
    <button
      type="button"
      onClick={(e) => { blurAfterPointerClick(e); onRestart(); }}
      title="Restart run (Shift+R)"
      className="flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-wide whitespace-nowrap text-gray-500/70 border-gray-700/40 hover:text-gray-300 hover:border-gray-500/50 hover:bg-gray-800/40 transition-colors"
    >
      <RotateCcw size={10} /> Restart
    </button>
  );
}

function Backdrop({ children, dialogRef, labelId }) {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center rounded-3xl bg-black/70 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        data-journey-pause=""
        tabIndex={-1}
        className="flex flex-col items-center gap-4 px-8 py-8 rounded-2xl border max-w-sm w-full mx-4 bg-dark-800 border-purple-500/30 outline-none"
      >
        {children}
      </div>
    </div>
  );
}

/* ─── PAUSED ─── */
// Focus starts on the dialog itself, not Resume, so a stray Space / Enter
// meant as a hit does nothing; P or the Resume button carries on, R restarts.
export function PauseDialog({ onResume, onRestart, onEndRun }) {
  const ref = useRef(null);
  const labelId = useId();
  useFocusTrap(ref, true, { initialFocus: 'container' });

  return (
    <Backdrop dialogRef={ref} labelId={labelId}>
      <h3 id={labelId} className="text-2xl font-display uppercase tracking-[0.3em] text-purple-300">
        Paused
      </h3>
      <p className="text-xs font-mono text-gray-400 text-center">
        The clock, bosses, orbs and power-ups are frozen. Press P to resume or R to restart.
      </p>
      <div className="flex flex-col gap-2.5 mt-2 w-full">
        <button
          type="button"
          onClick={onResume}
          className={`${DIALOG_BUTTON} w-full text-purple-300 bg-purple-500/20 border-purple-500/50 hover:bg-purple-500/30`}
        >
          <Play size={16} /> Resume
        </button>
        <div className="flex gap-3 w-full">
          <button
            type="button"
            onClick={onRestart}
            title="Restart (R)"
            className={`${DIALOG_BUTTON} text-amber-300/90 bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/20`}
          >
            <RotateCcw size={16} /> Restart
          </button>
          <button
            type="button"
            onClick={onEndRun}
            className={`${DIALOG_BUTTON} text-gray-400 bg-gray-800/50 border-gray-600/40 hover:bg-gray-700/50`}
          >
            <Flag size={16} /> End Run
          </button>
        </div>
      </div>
    </Backdrop>
  );
}

/* ─── Restart confirm ─── */
// Escape (or Back) goes back to the PAUSED screen.
export function RestartConfirm({ onConfirm, onCancel }) {
  const ref = useRef(null);
  const backRef = useRef(null);
  const labelId = useId();
  useFocusTrap(ref, true, { initialFocus: backRef, onEscape: onCancel });

  return (
    <Backdrop dialogRef={ref} labelId={labelId}>
      <h3 id={labelId} className="text-xl font-display uppercase tracking-[0.2em] text-purple-300">
        Restart now?
      </h3>
      <p className="text-xs font-mono text-gray-400 text-center">
        Start a fresh run from 00:00:00. This run won't be saved.
      </p>
      <div className="flex gap-3 mt-2 w-full">
        <button
          type="button"
          onClick={onConfirm}
          className={`${DIALOG_BUTTON} text-amber-300 bg-amber-500/15 border-amber-500/40 hover:bg-amber-500/25`}
        >
          <RotateCcw size={16} /> Restart Now
        </button>
        <button
          ref={backRef}
          type="button"
          onClick={onCancel}
          className={`${DIALOG_BUTTON} text-purple-300 bg-purple-500/20 border-purple-500/50 hover:bg-purple-500/30`}
        >
          Back
        </button>
      </div>
    </Backdrop>
  );
}

/* ─── End Run confirm ─── */
// Escape (or Back) goes back to the PAUSED screen.
export function EndRunConfirm({ onConfirm, onCancel }) {
  const ref = useRef(null);
  const keepPlayingRef = useRef(null);
  const labelId = useId();
  useFocusTrap(ref, true, { initialFocus: keepPlayingRef, onEscape: onCancel });

  return (
    <Backdrop dialogRef={ref} labelId={labelId}>
      <h3 id={labelId} className="text-xl font-display uppercase tracking-[0.2em] text-purple-300">
        End this run?
      </h3>
      <p className="text-xs font-mono text-gray-400 text-center">
        Your score so far becomes your final score, the same as running out of lives.
      </p>
      <div className="flex gap-3 mt-2 w-full">
        <button
          type="button"
          onClick={onConfirm}
          className={`${DIALOG_BUTTON} text-red-300 bg-red-500/15 border-red-500/40 hover:bg-red-500/25`}
        >
          <Flag size={16} /> End Run
        </button>
        <button
          ref={keepPlayingRef}
          type="button"
          onClick={onCancel}
          className={`${DIALOG_BUTTON} text-purple-300 bg-purple-500/20 border-purple-500/50 hover:bg-purple-500/30`}
        >
          Back
        </button>
      </div>
    </Backdrop>
  );
}
