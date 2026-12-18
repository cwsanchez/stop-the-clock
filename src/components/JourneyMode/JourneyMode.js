import React from 'react';
import { Zap } from 'lucide-react';
import useJourneyStore, { POWERUPS } from '../../stores/useJourneyStore';
import useGameStore from '../../stores/useGameStore';
import { pressHandlers } from '../../utils/pressHandlers';
import JourneyEndScreen from './JourneyEndScreen';
import JourneyRulesPanel from './JourneyRulesPanel';
import DifficultySelect from './DifficultySelect';
import SpecialBossOfferModal from './SpecialBossOfferModal';
import PerkDraftModal from './PerkDraftModal';
import useJourneyGame from './useJourneyGame';
import { PauseControls, PauseDialog, EndRunConfirm, RestartConfirm, QuickRestartButton } from './PauseOverlay';
import {
  JourneyBackground, LivesDisplay, MultiplierHUD, ObjectiveProgress, JourneyTimer,
  JourneyStats, ShieldFlash, LifeLostFlash, TempoHUD, HitTierLabel, PerkBadges,
} from './JourneyHud';
import { PowerUpIndicator, FloatingTarget, PowerUpSlots } from './PowerUps';
import {
  BossOrb, BossEncounter, SpecialBossEffects, SpecialMultiplierBanner,
  PhantomTargetBanner, ReaperOrb, BossEscapedBanner, SpecialBossGoal, BossSlot,
} from './BossVisuals';

/* ═══════════════════════════════════════════
   MAIN JOURNEY MODE COMPONENT
   Layout only: game rules live in useJourneyStore, timers and input in
   useJourneyGame, and the pieces of the screen in the files above.
   ═══════════════════════════════════════════ */
export default function JourneyMode({ onSubmit, resetTimerLoop }) {
  const {
    lives, journeyActive, journeyEnded, currentMultiplier,
    currentBoss, bossProgress, bossesDefeated,
    bossDefeatedAnimation, floatingTargets, powerUpSlots, powerUpEndsAt,
    journeyScore, totalHits, difficultySelected,
    powerUpsCollected,
    bossOrbs,
    specialBossOffer, currentSpecialBoss, specialBossMultiplierEndMs, specialBonusBoss,
    forceHalfSecond, reaperOrbs, difficulty, tempoLevel, bossDeadline, specialBossProgress,
    perks, perkDraft, steadyHandHits,
  } = useJourneyStore();
  const personalBest = useGameStore((s) => s.personalBest);
  const {
    shieldFlash, lifeLostFlash, escapedBoss, hitFeedback, multiplierBumps,
    handleStart, handleStartDaily, handleHit, handleCollectTarget, handleUsePowerUp, handleClickBossOrb, handleClickReaperOrb, handleReset,
    frozen, paused, confirmingEnd, confirmingRestart, pause, resume,
    requestEndRun, cancelEndRun, confirmEndRun,
    requestRestart, cancelRestart, confirmRestart, restartNow,
    acceptOffer, declineOffer, pickPerk,
  } = useJourneyGame({ resetTimerLoop });

  if (!difficultySelected) {
    return (
      <div className="relative w-full border rounded-3xl p-6 sm:p-10 backdrop-blur-sm bg-purple-950/10 border-purple-500/10">
        <JourneyRulesPanel />
        <DifficultySelect onStart={handleStart} onStartDaily={handleStartDaily} />
      </div>
    );
  }

  if (journeyEnded) {
    return (
      <div className="relative w-full border rounded-3xl p-6 sm:p-10 backdrop-blur-sm bg-purple-950/10 border-purple-500/10">
        <JourneyEndScreen onSubmit={onSubmit} onReset={handleReset} />
      </div>
    );
  }

  return (
    <div
      className="relative w-full border rounded-3xl p-6 sm:p-10 backdrop-blur-sm bg-purple-950/10 border-purple-500/10 min-h-[500px] overflow-hidden"
      style={
        journeyActive && currentMultiplier >= 3
          ? { animation: 'journey-glow 1.5s ease-in-out infinite' }
          : {}
      }
    >
      <JourneyBackground
        multiplier={currentMultiplier}
        active={journeyActive}
      />

      <ShieldFlash show={shieldFlash} />
      <LifeLostFlash show={lifeLostFlash} />

      <SpecialBossEffects boss={currentSpecialBoss} />
      <SpecialMultiplierBanner boss={currentSpecialBoss || specialBonusBoss} endMs={specialBossMultiplierEndMs} frozen={frozen} />

      {currentSpecialBoss?.id === 'phantomLord' && forceHalfSecond && <PhantomTargetBanner />}
      <SpecialBossGoal boss={currentSpecialBoss} progress={specialBossProgress} />

      <JourneyRulesPanel />

      {/* HUD Top Bar */}
      <div className="relative z-10 flex items-start justify-between gap-2 mb-4">
        <div className="flex flex-col gap-2 min-w-0">
          <LivesDisplay lives={lives} />
          {journeyActive && <PauseControls onPause={pause} onEndRun={requestEndRun} />}
        </div>
        {/* pr-5 on phones keeps clear of the rules (i) button in the corner */}
        <div className="flex flex-col items-end gap-2 min-w-0 pr-5 sm:pr-0">
          <MultiplierHUD multiplier={currentMultiplier} bumps={multiplierBumps} />
          <TempoHUD difficulty={difficulty} level={tempoLevel} />
          {journeyActive && <PowerUpSlots slots={powerUpSlots} onUse={handleUsePowerUp} />}
          {journeyActive && <PerkBadges owned={perks} steadyHandHits={steadyHandHits} />}
          {POWERUPS.map((p) => (
            <PowerUpIndicator key={p.id} powerUpId={p.id} endMs={powerUpEndsAt[p.id]} frozen={frozen} />
          ))}
        </div>
      </div>

      {/* Boss: its own row above the clock, so it never covers the digits */}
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
          {/* A special boss can escape while a mini-boss is up: then the
              banner sits over the top of the card for a moment. */}
          <BossEscapedBanner boss={escapedBoss} overlay={Boolean(currentBoss)} />
        </BossSlot>
      )}

      {/* Floating Targets */}
      {floatingTargets.map(t => (
        <FloatingTarget key={t.id} target={t} onCollect={handleCollectTarget} />
      ))}

      {/* Boss Orbs (orbCollect bosses) */}
      {currentBoss && currentBoss.objective === 'orbCollect' && bossOrbs.map(o => (
        <BossOrb
          key={o.id}
          orb={o}
          bossColor={currentBoss.color}
          lifespan={currentBoss.orbLifespan || 3000}
          onClick={handleClickBossOrb}
        />
      ))}

      {/* Reaper Orbs (Soul Reaper special boss) */}
      {currentSpecialBoss?.id === 'soulReaper' && reaperOrbs.map(o => (
        <ReaperOrb key={o.id} orb={o} onClick={handleClickReaperOrb} />
      ))}

      {/* Center: Timer + Message + Controls */}
      <div className="relative z-10 flex flex-col items-center justify-center mt-2">
        <JourneyTimer
          multiplier={currentMultiplier}
          active={journeyActive}
          pulse={hitFeedback}
          shake={lifeLostFlash}
        />
        {journeyActive && <HitTierLabel feedback={hitFeedback} />}

        {journeyActive && (
          <p className="text-sm font-mono tracking-wide mt-2 text-purple-300/70">
            {currentMultiplier >= 4
              ? 'COSMIC POWER! Keep going! ✨'
              : currentMultiplier >= 3
                ? 'Blazing through! ⚔️'
                : currentMultiplier >= 2
                  ? 'Building momentum... 🔮'
                  : 'Hit when centiseconds reach :00!'}
          </p>
        )}

        {journeyActive && (
          <div className="mt-8">
            <button
              {...pressHandlers(handleHit)}
              data-primary-action=""
              className="flex items-center gap-2 px-8 py-4 text-base rounded-2xl border font-mono uppercase tracking-wider text-purple-300 bg-purple-500/20 border-purple-500/50 hover:bg-purple-500/30 hover:shadow-[0_0_25px_rgba(168,85,247,0.4)] hover:scale-105 active:scale-95 transition-all"
            >
              <Zap size={22} />
              HIT!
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
