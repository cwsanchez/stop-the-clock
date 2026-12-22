import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import useJourneyStore, {
  POWERUPS, HALF_SECOND_TARGET_CS, INACTIVITY_WARMUP_MS, isVeilActive,
} from '../../stores/useJourneyStore';
import useTimerStore from '../../stores/useTimerStore';
import useGameStore from '../../stores/useGameStore';
import useRulesPanelStore from '../../stores/useRulesPanelStore';
import { pressHandlers } from '../../utils/pressHandlers';
import { prefersReducedMotion } from '../../utils/motion';
import JourneyEndScreen from './JourneyEndScreen';
import JourneyRulesPanel from './JourneyRulesPanel';
import DifficultySelect from './DifficultySelect';
import SpecialBossOfferModal from './SpecialBossOfferModal';
import PerkDraftModal from './PerkDraftModal';
import useJourneyGame from './useJourneyGame';
import JourneyStageCanvas from './JourneyStageCanvas';
import { emitStageFx } from './stageFx';
import { getFlowTier, getFlowGlowColor } from './stageMath';
import { PauseControls, PauseDialog, EndRunConfirm, RestartConfirm, QuickRestartButton } from './PauseOverlay';
import {
  LivesDisplay, MultiplierHUD, ObjectiveProgress, JourneyTimer,
  JourneyStats, ShieldFlash, LifeLostFlash, TempoHUD, HitTierLabel, PerkBadges,
} from './JourneyHud';
import { PowerUpIndicator, FloatingTarget, PowerUpSlots } from './PowerUps';
import {
  BossOrb, BossEncounter, SpecialBossEffects, SpecialBossStrip,
  ReaperOrb, BossEscapedBanner, BossSlot,
} from './BossVisuals';

// Measures an element's center in canvas-relative CSS coordinates inside the
// Journey card (falling back to normalized coords when rects are zero in tests).
function measureCenterInCard(cardEl, selector, fallbackNorm) {
  if (!cardEl) return { x: fallbackNorm.nx * 400, y: fallbackNorm.ny * 500 };
  const cardRect = cardEl.getBoundingClientRect();
  const el = selector ? cardEl.querySelector(selector) : null;
  if (el && cardRect.width > 0 && cardRect.height > 0) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      return {
        x: r.left - cardRect.left + r.width / 2,
        y: r.top - cardRect.top + r.height / 2,
      };
    }
  }
  const w = cardRect.width || 400;
  const h = cardRect.height || 500;
  return { x: fallbackNorm.nx * w, y: fallbackNorm.ny * h };
}

// The Journey card: full width on phones, capped at 800px from md up so the
// orbs sit close to the clock as they do on a phone.
const CARD = 'relative w-full md:max-w-[800px] mx-auto border rounded-3xl p-6 sm:p-10 backdrop-blur-sm bg-purple-950/10 border-purple-500/10';
const COLLECT_FLASH_MS = 220;

// Energy border glow for the HIT! button scaling cleanly with multiplier (CSS only).
function hitButtonEnergyStyle(multiplier) {
  const intensity = Math.min(Math.max((multiplier - 1) / 4, 0), 1);
  if (intensity <= 0) return undefined;
  const glowColor = multiplier >= 4
    ? `rgba(232,121,249,${0.32 + intensity * 0.28})`
    : multiplier >= 3
      ? `rgba(192,132,252,${0.28 + intensity * 0.25})`
      : `rgba(168,85,247,${0.2 + intensity * 0.22})`;
  const borderColor = multiplier >= 4
    ? 'rgba(232,121,249,0.75)'
    : multiplier >= 3
      ? 'rgba(192,132,252,0.7)'
      : 'rgba(168,85,247,0.6)';
  return {
    borderColor,
    boxShadow: `0 0 ${12 + Math.round(intensity * 20)}px ${glowColor}, inset 0 0 ${6 + Math.round(intensity * 10)}px ${glowColor}`,
  };
}

/* ═══════════════════════════════════════════
   MAIN JOURNEY MODE COMPONENT
   Layout only: game rules live in useJourneyStore, timers and input in
   useJourneyGame, and the pieces of the screen in the files above.
   ═══════════════════════════════════════════ */
export default function JourneyMode({ onSubmit, resetTimerLoop }) {
  const cardRef = useRef(null);
  const [hitRippleCount, setHitRippleCount] = useState(0);
  const [collectFlash, setCollectFlash] = useState(null);
  const collectFlashTimer = useRef(null);
  // Bumped when a power-up orb is pressed with every slot full (the slots say so).
  const [slotsFullNotice, setSlotsFullNotice] = useState(0);
  const {
    lives, journeyActive, journeyEnded, journeyStartMs, currentMultiplier, perfectStreak, hitsWithoutMiss,
    currentBoss, bossProgress, bossesDefeated,
    bossDefeatedAnimation, floatingTargets, powerUpSlots, powerUpEndsAt,
    journeyScore, totalHits, difficultySelected,
    powerUpsCollected,
    bossOrbs,
    specialBossOffer, currentSpecialBoss, specialBossMultiplierEndMs, specialBonusBoss,
    forceHalfSecond, reaperOrbs, difficulty, tempoLevel, bossDeadline, specialBossProgress,
    perks, perkDraft, steadyHandHits, objectiveWave,
  } = useJourneyStore();
  const inWarmUp = useTimerStore((s) => (s.elapsedMs - journeyStartMs) < INACTIVITY_WARMUP_MS);
  const veiled = useJourneyStore(isVeilActive);
  const personalBest = useGameStore((s) => s.personalBest);
  const rulesOpen = useRulesPanelStore((s) => s.open);
  const {
    shieldFlash, lifeLostFlash, escapedBoss, inactivityNotice, hitFeedback, multiplierBumps, tierSwell,
    handleStart, handleStartDaily, handleHit, handleCollectTarget, handleUsePowerUp, handleClickBossOrb, handleClickReaperOrb, handleReset,
    frozen, paused, confirmingEnd, confirmingRestart, pause, resume,
    requestEndRun, cancelEndRun, confirmEndRun,
    requestRestart, cancelRestart, confirmRestart, restartNow,
    acceptOffer, declineOffer, pickPerk,
  } = useJourneyGame({ resetTimerLoop });

  const onHitPress = useCallback(() => {
    if (!prefersReducedMotion()) setHitRippleCount((c) => c + 1);
    handleHit();
  }, [handleHit]);

  // A taken orb bursts on the stage canvas (ring + sparks + a trail to where
  // it went). Under reduced motion the canvas draws no FX, so a static bright
  // ring marks the spot for a moment instead.
  const celebrateOrb = useCallback((pos, dest, color, targetKind) => {
    if (prefersReducedMotion()) {
      clearTimeout(collectFlashTimer.current);
      setCollectFlash({ x: pos.x, y: pos.y, color });
      collectFlashTimer.current = setTimeout(() => setCollectFlash(null), COLLECT_FLASH_MS);
      return;
    }
    emitStageFx({
      type: 'orbCollect',
      channel: 'journey',
      x: pos.x,
      y: pos.y,
      targetX: dest.x,
      targetY: dest.y,
      color,
      targetKind,
    });
  }, []);
  useEffect(() => () => clearTimeout(collectFlashTimer.current), []);

  // Capture each orb's position BEFORE calling the store handler (which removes
  // the orb from the DOM on click). Ignored clicks (frozen / slots full) do not pop.
  const onCollectTarget = useCallback((targetId) => {
    const target = useJourneyStore.getState().floatingTargets.find((t) => t.id === targetId);
    const fallback = { nx: target?.side === 'left' ? 0.1 : 0.9, ny: (target?.y ?? 45) / 100 };
    const pos = measureCenterInCard(cardRef.current, `[data-powerup-orb="${targetId}"]`, fallback);
    const dest = measureCenterInCard(cardRef.current, '[data-testid="powerup-slots"]', { nx: 0.86, ny: 0.16 });
    const result = handleCollectTarget(targetId);
    if (result?.took) celebrateOrb(pos, dest, target?.powerUp?.color || '#a855f7', 'powerUp');
    // Refused because every slot is full (not frozen, and the orb is still
    // there): point the player at the slots instead of silently doing nothing.
    else if (result && target && !useJourneyStore.getState().powerUpSlots.includes(null)) {
      setSlotsFullNotice((n) => n + 1);
    }
  }, [handleCollectTarget, celebrateOrb]);

  const onClickBossOrb = useCallback((orbId) => {
    const { bossOrbs: orbs, currentBoss: boss } = useJourneyStore.getState();
    const orb = orbs.find((o) => o.id === orbId);
    const fallback = { nx: (orb?.x ?? 50) / 100, ny: (orb?.y ?? 45) / 100 };
    const pos = measureCenterInCard(cardRef.current, `[data-boss-orb="${orbId}"]`, fallback);
    const dest = measureCenterInCard(cardRef.current, '[data-testid="boss-slot"]', { nx: 0.5, ny: 0.22 });
    const result = handleClickBossOrb(orbId);
    if (result?.took) celebrateOrb(pos, dest, boss?.color || '#10b981', 'boss');
  }, [handleClickBossOrb, celebrateOrb]);

  const onClickReaperOrb = useCallback((orbId) => {
    const orb = useJourneyStore.getState().reaperOrbs.find((o) => o.id === orbId);
    const fallback = { nx: (orb?.x ?? 50) / 100, ny: (orb?.y ?? 45) / 100 };
    const pos = measureCenterInCard(cardRef.current, `[data-reaper-orb="${orbId}"]`, fallback);
    const dest = measureCenterInCard(cardRef.current, '[data-testid="boss-slot"]', { nx: 0.5, ny: 0.22 });
    const destroyed = handleClickReaperOrb(orbId);
    if (destroyed) celebrateOrb(pos, dest, '#f87171', 'boss');
  }, [handleClickReaperOrb, celebrateOrb]);

  if (!difficultySelected) {
    return (
      <div className={CARD}>
        <JourneyRulesPanel />
        <DifficultySelect onStart={handleStart} onStartDaily={handleStartDaily} />
      </div>
    );
  }

  if (journeyEnded) {
    return (
      <div className={CARD}>
        <JourneyEndScreen onSubmit={onSubmit} onReset={handleReset} />
      </div>
    );
  }

  const journeyFlowTier = journeyActive ? getFlowTier(hitsWithoutMiss) : 0;
  // Arena priority: the special boss, then a mini-boss still in the fight
  // (a defeated one dissolves its arena straight away).
  const arenaBossIds = [
    currentSpecialBoss?.id,
    currentBoss && !bossDefeatedAnimation ? currentBoss.id : null,
  ].filter(Boolean);

  return (
    <div
      ref={cardRef}
      data-flow-tier={journeyFlowTier}
      className={`${CARD} min-h-[500px] ${rulesOpen ? 'overflow-visible' : 'overflow-hidden'} sm:!pt-4`}
      style={
        journeyActive && currentMultiplier >= 3
          ? { animation: 'journey-glow 1.5s ease-in-out infinite' }
          : {}
      }
    >
      {tierSwell.n > 0 && (
        <div
          key={tierSwell.n}
          aria-hidden="true"
          data-testid="tier-swell-glow"
          data-tier={tierSwell.tier}
          className={`pointer-events-none absolute inset-0 rounded-3xl z-0 card-tier-swell-${tierSwell.n % 2}`}
          style={{ '--flow-glow': getFlowGlowColor('journey', tierSwell.tier, 0.38) }}
        />
      )}
      <JourneyStageCanvas
        multiplier={currentMultiplier}
        tempoLevel={tempoLevel}
        forceHalfSecond={forceHalfSecond}
        frozen={frozen}
        active={journeyActive}
        perfectStreak={perfectStreak}
        streak={journeyActive ? hitsWithoutMiss : 0}
        bossIds={arenaBossIds}
      />

      <ShieldFlash show={shieldFlash} />
      <LifeLostFlash show={lifeLostFlash} />

      <SpecialBossEffects boss={currentSpecialBoss} />

      <JourneyRulesPanel />

      {/* HUD Top Bar */}
      <div data-testid="journey-hud" className={`relative z-10 flex items-start justify-between gap-2 ${journeyActive ? 'mb-2' : 'mb-4'}`}>
        <div className="relative flex flex-col gap-2 min-w-0">
          <LivesDisplay lives={lives} />
          {journeyActive && <PauseControls onPause={pause} onEndRun={requestEndRun} />}
          {/* Perks and running power-up timers come and go during a run, so
              they float under the pause controls (out of the layout flow,
              in the room the taller right column leaves): the HUD row keeps
              its height and the clock and HIT! never move. */}
          {journeyActive && (
            <div
              data-testid="journey-hud-status"
              className="absolute left-0 top-full mt-1.5 flex flex-col items-start gap-1 w-max pointer-events-none"
            >
              <PerkBadges owned={perks} steadyHandHits={steadyHandHits} />
              <div className="flex items-center gap-1">
                {POWERUPS.map((p) => (
                  <PowerUpIndicator key={p.id} powerUpId={p.id} endMs={powerUpEndsAt[p.id]} frozen={frozen} />
                ))}
              </div>
            </div>
          )}
        </div>
        {/* Right padding keeps clear of the rules (i) button on both mobile and desktop */}
        <div className="flex flex-col items-end gap-2 min-w-0 pr-8 sm:pr-6">
          <MultiplierHUD multiplier={currentMultiplier} bumps={multiplierBumps} />
          <TempoHUD difficulty={difficulty} level={tempoLevel} />
          {journeyActive && <PowerUpSlots slots={powerUpSlots} onUse={handleUsePowerUp} fullNotice={slotsFullNotice} />}
        </div>
      </div>

      {/* Boss: its own row above the clock, so it never covers the digits */}
      {/* Special boss: ×3 window, goal (+ Phantom's .50 target) and escape
          notices, in one row above the boss slot (reserved all run, even
          when empty, so nothing below moves). */}
      {journeyActive && (
        <SpecialBossStrip
          boss={currentSpecialBoss}
          bonusBoss={specialBonusBoss}
          endMs={specialBossMultiplierEndMs}
          frozen={frozen}
          progress={specialBossProgress}
          halfSecond={forceHalfSecond}
          escapedBoss={currentBoss ? escapedBoss : null}
        />
      )}

      {journeyActive && (
        <BossSlot>
          {currentBoss && (
            <BossEncounter
              boss={currentBoss}
              progress={bossProgress}
              defeated={bossDefeatedAnimation}
              deadline={bossDeadline}
              frozen={frozen}
            />
          )}
          {/* With a mini-boss card up, an escape notice goes to the strip. */}
          {!currentBoss && <BossEscapedBanner boss={escapedBoss} />}
        </BossSlot>
      )}

      {/* Floating Targets */}
      {floatingTargets.map(t => (
        <FloatingTarget key={t.id} target={t} onCollect={onCollectTarget} frozen={frozen} />
      ))}

      {/* Boss Orbs (orbCollect bosses) */}
      {currentBoss && currentBoss.objective === 'orbCollect' && bossOrbs.map(o => (
        <BossOrb
          key={o.id}
          orb={o}
          bossColor={currentBoss.color}
          lifespan={currentBoss.orbLifespan || 3000}
          onClick={onClickBossOrb}
          frozen={frozen}
        />
      ))}

      {/* Reaper Orbs (Soul Reaper special boss) */}
      {currentSpecialBoss?.id === 'soulReaper' && reaperOrbs.map(o => (
        <ReaperOrb key={o.id} orb={o} onClick={onClickReaperOrb} frozen={frozen} />
      ))}

      {collectFlash && (
        <div
          aria-hidden="true"
          data-testid="orb-collect-flash"
          className="pointer-events-none absolute z-30 w-20 h-20 -ml-10 -mt-10 rounded-full border-4"
          style={{
            left: collectFlash.x,
            top: collectFlash.y,
            borderColor: collectFlash.color,
            boxShadow: `0 0 24px ${collectFlash.color}, inset 0 0 18px ${collectFlash.color}`,
            background: `${collectFlash.color}33`,
          }}
        />
      )}

      {/* Center: Timer + Message + Controls */}
      <div className="relative z-10 flex flex-col items-center justify-center mt-2">
        <JourneyTimer
          multiplier={currentMultiplier}
          active={journeyActive}
          pulse={hitFeedback}
          shake={lifeLostFlash}
          veiled={veiled}
          targetCs={forceHalfSecond ? HALF_SECOND_TARGET_CS : 0}
        />
        {journeyActive && <HitTierLabel feedback={hitFeedback} />}

        {journeyActive && (
          // One fixed-height line (never wraps), so a new message as the
          // multiplier changes can't move HIT! on a narrow phone.
          <p
            data-testid="journey-status"
            role={inactivityNotice ? 'status' : undefined}
            data-inactivity-notice={inactivityNotice ? 'true' : undefined}
            className={`h-5 max-w-full truncate whitespace-nowrap text-xs sm:text-sm leading-5 font-mono tracking-wide mt-2 ${
              inactivityNotice
                ? inactivityNotice.shielded
                  ? 'text-blue-300 font-semibold'
                  : 'text-red-300 font-semibold'
                : totalHits === 0 && inWarmUp && !forceHalfSecond
                  ? 'text-purple-200/85'
                  : 'text-purple-300/70'
            }`}
          >
            {inactivityNotice
              ? inactivityNotice.text
              : forceHalfSecond
                ? 'Target .50 — hit on the half second! 🕰️'
                : totalHits === 0 && inWarmUp
                  ? `Warm-up: ${INACTIVITY_WARMUP_MS / 1000}s to land your first hit`
                  : currentMultiplier >= 4
                    ? 'COSMIC POWER! Keep going! ✨'
                    : currentMultiplier >= 3
                      ? 'Blazing through! ⚔️'
                      : currentMultiplier >= 2
                        ? 'Building momentum... 🔮'
                        : 'Hit when centiseconds reach :00!'}
          </p>
        )}

        {journeyActive && (
          <div className="mt-3 sm:mt-4">
            <button
              {...pressHandlers(onHitPress)}
              data-primary-action=""
              data-ripple-count={hitRippleCount}
              className="relative overflow-hidden flex items-center gap-2 px-8 py-4 text-base rounded-2xl border font-mono uppercase tracking-wider text-purple-300 bg-purple-500/20 border-purple-500/50 hover:bg-purple-500/30 hover:shadow-[0_0_25px_rgba(168,85,247,0.4)] hover:scale-105 active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-900"
              style={hitButtonEnergyStyle(currentMultiplier)}
            >
              {hitRippleCount > 0 && (
                <span
                  key={hitRippleCount}
                  aria-hidden="true"
                  data-testid="btn-ripple"
                  className="btn-ripple-wave"
                />
              )}
              <Zap size={22} className="relative z-10" />
              <span className="relative z-10">HIT!</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom stats */}
      <JourneyStats
        journeyScore={journeyScore}
        totalHits={totalHits}
        bossesDefeated={bossesDefeated}
        personalBest={personalBest}
      />

      {/* Objective Progress Bars */}
      {journeyActive && (
        <div className="relative z-10 flex justify-center mt-4">
          <ObjectiveProgress
            powerUpsCollected={powerUpsCollected}
            totalHits={totalHits}
            bossesDefeated={bossesDefeated}
            wave={objectiveWave}
          />
        </div>
      )}

      {/* Tucked corner Restart pill (own row below objective bars, clear of orb zone & 360px safe) */}
      {journeyActive && (
        <div className="relative z-10 flex justify-end mt-3">
          <QuickRestartButton onRestart={requestRestart} />
        </div>
      )}

      <SpecialBossOfferModal
        offer={specialBossOffer}
        onAccept={acceptOffer}
        onDecline={declineOffer}
      />

      {/* Keyed by its cards, so a second draft in a row starts afresh */}
      <PerkDraftModal key={perkDraft ? perkDraft.join() : 'none'} draft={perkDraft} owned={perks} onPick={pickPerk} />

      {/* Paused (the offer or a draft, while open, takes precedence) */}
      {journeyActive && paused && !specialBossOffer && !perkDraft && (
        confirmingEnd ? (
          <EndRunConfirm onConfirm={confirmEndRun} onCancel={cancelEndRun} />
        ) : confirmingRestart ? (
          <RestartConfirm onConfirm={confirmRestart} onCancel={cancelRestart} />
        ) : (
          <PauseDialog onResume={resume} onRestart={restartNow} onEndRun={requestEndRun} />
        )
      )}
    </div>
  );
}
