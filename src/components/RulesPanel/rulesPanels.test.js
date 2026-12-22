import { render, screen, fireEvent } from '@testing-library/react';
import JourneyRulesPanel from '../JourneyMode/JourneyRulesPanel';
import FeverRulesPanel from '../FeverRulesPanel/FeverRulesPanel';
import ClassicRulesPanel from '../ClassicRulesPanel/ClassicRulesPanel';
import {
  OBJECTIVES, POWERUPS, MINI_BOSSES, POWERUP_SLOTS, SPECIAL_BOSS_POINT_FACTOR, SPECIAL_BOSS_DURATION_MS,
  STARTING_LIVES, INACTIVITY_PENALTY_MS, INACTIVITY_WARMUP_MS, FIRST_BOSS_DELAY_MS, BOSS_SPAWN_DELAY_MS, BOSS_TIME_SLACK_MS,
} from '../../stores/useJourneyStore';
import { FEVER_INACTIVITY_MS } from '../../stores/useGameStore';
import {
  JOURNEY_TOLERANCE_CS, DIFFICULTY_SCORE_MULTIPLIERS, FEVER_TOLERANCE_CS, FEVER_EASY_TOLERANCE_CS,
  MULTIPLIER_STEP, MAX_MULTIPLIER, DECAY_AFTER_MS, getJourneyTolerance, getMaxTempoLevel,
} from '../../game/judge';
import { STOP_TOLERANCE_CS } from '../../utils/formatTime';

// Rules panels never auto-open; clicking the (i) button opens them on demand.
beforeEach(() => localStorage.clear());

function panelText(name) {
  expect(screen.queryByRole('dialog', { name })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name }));
  return screen.getByRole('dialog', { name }).textContent.replace(/\s+/g, ' ');
}

const s = (ms) => `${ms / 1000}s`;
const tol = (cs) => `±${cs / 100}s`;

test('the Journey rules show the numbers the game uses', () => {
  render(<JourneyRulesPanel />);
  const text = panelText('How Journey Mode Works');

  expect(text).toContain(`${STARTING_LIVES} lives`);
  expect(text).toContain(`${s(INACTIVITY_PENALTY_MS)} without a hit`);
  expect(text).toContain(`${s(INACTIVITY_WARMUP_MS)} warm-up at run start`);
  expect(text).toContain(`+${MULTIPLIER_STEP}× (max ${MAX_MULTIPLIER}×)`);
  expect(text).toContain(`${s(DECAY_AFTER_MS)}+ between hits`);

  expect(text).toContain(`Easy ${tol(JOURNEY_TOLERANCE_CS.easy)} (×${DIFFICULTY_SCORE_MULTIPLIERS.easy} score)`);
  expect(text).toContain(`Normal ${tol(JOURNEY_TOLERANCE_CS.normal)} (×${DIFFICULTY_SCORE_MULTIPLIERS.normal} score)`);
  expect(JOURNEY_TOLERANCE_CS.insanity).toBe(0);
  expect(text).toContain(`Insanity exact only (×${DIFFICULTY_SCORE_MULTIPLIERS.insanity} score)`);

  expect(text).toContain(`tap one anytime to store its power-up in one of ${POWERUP_SLOTS} slots`);
  expect(text).toContain('press 1 / 2 to use it');
  expect(text).toContain(`×${SPECIAL_BOSS_POINT_FACTOR} points for ${s(SPECIAL_BOSS_DURATION_MS)}`);
  expect(text).toContain('it escapes and costs 1 life. Declining is free');
  expect(text).toContain("also counts as the second's hit");
  expect(text).toContain("Orb bosses' orbs can be tapped anytime");
  expect(text).toContain(`its work + ${s(BOSS_TIME_SLACK_MS)}) or it escapes`);
  const range = (d) => `${tol(getJourneyTolerance(d, 0))} → ${tol(getJourneyTolerance(d, getMaxTempoLevel(d)))}`;
  expect(text).toContain(`Easy ${range('easy')}, Normal ${range('normal')}`);
  POWERUPS.forEach((p) => expect(text).toContain(`${p.name} ${s(p.duration)}`));

  expect(text).toContain(`appear ${s(FIRST_BOSS_DELAY_MS)} into the run and ${s(BOSS_SPAWN_DELAY_MS)} after each defeat`);
  expect(text).toContain(`${MINI_BOSSES.length} types`);

  OBJECTIVES.forEach((o) => expect(text).toContain(`${o.target} ${o.label.toLowerCase()}`));
  expect(text).toContain('× difficulty');
});

test('the Journey rules list exactly Easy, Normal and Insanity', () => {
  render(<JourneyRulesPanel />);
  const text = panelText('How Journey Mode Works');
  const m = DIFFICULTY_SCORE_MULTIPLIERS;
  const t = JOURNEY_TOLERANCE_CS;
  expect(text).toContain(`Easy ${tol(t.easy)} (×${m.easy} score) · Normal ${tol(t.normal)} (×${m.normal} score) · Insanity exact only (×${m.insanity} score)`);
  const range = (d) => `${tol(getJourneyTolerance(d, 0))} → ${tol(getJourneyTolerance(d, getMaxTempoLevel(d)))}`;
  expect(text).toContain(`(Easy ${range('easy')}, Normal ${range('normal')})`);
  expect(text).not.toMatch(/weenie/i);
});

test('the Journey objectives are the rebalanced targets (4 / 40 / 3)', () => {
  render(<JourneyRulesPanel />);
  const text = panelText('How Journey Mode Works');
  expect(text).toContain('4 power-ups, 40 hits, 3 bosses');
  expect(text).toContain('appear 3.5s into the run and 4.5s after each defeat');
  expect(text).not.toMatch(/20 power-ups|30 hits/);
});

test('the Fever rules show the numbers the game uses', () => {
  render(<FeverRulesPanel />);
  const text = panelText('How Fever Mode Works');
  expect(text).toContain(`by ${MULTIPLIER_STEP}× (max ${MAX_MULTIPLIER}×)`);
  expect(text).toContain(`Near hit (${tol(FEVER_TOLERANCE_CS)})`);
  expect(text).toContain(`Hard miss (>${tol(FEVER_TOLERANCE_CS)})`);
  expect(text).toContain(`(${s(DECAY_AFTER_MS)}+ between hits)`);
  expect(text).toContain(`${s(FEVER_INACTIVITY_MS)} without a hit`);
  expect(text).toContain(`Easy widens the hit window to ±${(FEVER_EASY_TOLERANCE_CS / 100).toFixed(2)}s`);
  expect(text).toContain("Easy bests are kept separately and aren't on the leaderboard");
});

test('the Casual rules show its real hit window', () => {
  render(<ClassicRulesPanel mode="weenie" />);
  const text = panelText('How Casual Works');
  const cs = STOP_TOLERANCE_CS.weenie;
  expect(text).toContain(`within ${tol(cs)} of :00`);
  expect(text).toContain(`(:${100 - cs} to :${String(cs).padStart(2, '0')})`);
});

test('the Casual rules show the Extra easy window and that it is unranked', () => {
  render(<ClassicRulesPanel mode="weenie" />);
  const text = panelText('How Casual Works');
  const cs = STOP_TOLERANCE_CS.weenieExtraEasy;
  expect(text).toContain(`widens that to ${tol(cs)} (:${100 - cs} to :${cs})`);
  expect(text).toContain("Extra easy runs aren't ranked");
  expect(text).toContain('Countdown (up to 5s) gives you time to get ready before the clock starts');
  expect(text).not.toMatch(/start gap/i);
  expect(text).not.toMatch(/weenie/i);
  expect(text).toContain('Space or Enter works as Start / Stop / Chain');
});

test('the Classic rules say only an exact :00 hits', () => {
  render(<ClassicRulesPanel mode="classic" />);
  expect(STOP_TOLERANCE_CS.classic).toBe(0);
  const text = panelText('How Classic Works');
  expect(text).toContain('Only an exact :00 is a hit');
  expect(text).not.toMatch(/extra easy|countdown|\/ chain/i);
});
