import { render, screen, fireEvent, act } from '@testing-library/react';

// Count celebrations without drawing confetti or playing audio in jsdom.
jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape'].forEach((name) => { mockSounds[name] = jest.fn(); });
  return { __esModule: true, default: () => mockSounds, mockSounds };
});

// Render the app the way a fresh clone runs it: no Supabase env vars.
// supabaseConfigured is computed at import time, so clear the vars and
// load App afterwards.
const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let timerClock;
let useJourneyStore;
let PROGRESS_KEY;
let RULES_SEEN_KEY;
let confetti;
let sounds;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  useTimerStore = require('../../stores/useTimerStore').default;
  timerClock = require('../../stores/useTimerStore').timerClock;
  useJourneyStore = require('../../stores/useJourneyStore').default;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
  RULES_SEEN_KEY = require('../../lib/rulesSeen').RULES_SEEN_KEY;
  confetti = require('canvas-confetti');
  sounds = require('../../hooks/useSound').mockSounds;
});

afterAll(() => {
  process.env = originalEnv;
});

let now = 0;
beforeEach(() => {
  localStorage.clear();
  // Most tests are about play, not first-run guidance: treat every mode's
  // rules panel as already seen. Guidance tests clear this.
  markAllRulesSeen();
  now = 1000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  freshTimer();
  useGameStore.getState().setMode('classic');
});

function markAllRulesSeen() {
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
}

function freshTimer() {
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
}

afterEach(() => {
  jest.restoreAllMocks();
  confetti.mockClear();
  Object.values(sounds).forEach((fn) => fn.mockClear());
  delete window.matchMedia;
});

const wait = (ms) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

function modeTab(name) {
  return screen.getAllByRole('button').find((b) => b.textContent.trim() === name);
}

function bestValue() {
  return screen.getByText(/^best$/i).parentElement.nextSibling.textContent;
}

// The streak number animates with AnimatePresence, so outgoing values can
// linger in the DOM; the newest one is rendered last.
function streakValue() {
  return screen.getByText(/^streak$/i).parentElement.parentElement.lastElementChild.textContent;
}

// Start, let `ms` pass on the (mocked) clock, then Stop via keyboard-style
// activation so the press is judged at exactly that time.
function playOneStop(ms) {
  fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
  now += ms;
  fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
}

test('renders without Supabase configured, offline as a guest', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: /stop the clock/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^start$/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  expect(screen.getAllByText(/leaderboards need supabase/i).length).toBeGreaterThan(0);
});

test('hides the sign-in hint when Supabase is not configured', () => {
  render(<App />);
  expect(screen.queryByText(/sign in to save scores/i)).not.toBeInTheDocument();
  // still hidden after a stop, when the hint used to appear
  playOneStop(3970);
  expect(screen.queryByText(/sign in to save scores/i)).not.toBeInTheDocument();
});

test('shows early / late / perfect after a Classic stop, from the judged time', () => {
  render(<App />);
  playOneStop(3970); // 03.97 -> missed, early by 0.03s
  expect(screen.getByTestId('press-offset')).toHaveTextContent('Early by 0.03s');
  fireEvent.click(screen.getByRole('button', { name: /reset/i }));
  expect(screen.queryByTestId('press-offset')).not.toBeInTheDocument();

  playOneStop(2004); // 02.00 -> hit
  expect(screen.getByTestId('press-offset')).toHaveTextContent('Perfect');
});

test('offline best and streak are saved locally and shown after reload', () => {
  const { unmount } = render(<App />);
  expect(bestValue()).toBe('0');

  playOneStop(2000); // hit
  fireEvent.click(screen.getByRole('button', { name: /chain/i }));
  return new Promise((resolve) => setTimeout(resolve, 80)).then(() => {
    now += 1000;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i })); // 01.00 -> hit
    expect(streakValue()).toBe('2');

    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    expect(saved.version).toBe(1);
    expect(saved.modes.classic).toEqual({ best: 2, streak: 2, bestStreak: 2 });

    // "Reload": fresh game state, same storage.
    unmount();
    freshTimer();
    useGameStore.setState({ score: 0, personalBest: 0, bestStreak: 0 });
    render(<App />);
    expect(bestValue()).toBe('2');
    expect(streakValue()).toBe('2');

    // A miss ends the stored streak but keeps the best.
    playOneStop(1500);
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)).modes.classic)
      .toEqual({ best: 2, streak: 0, bestStreak: 2 });
  });
});

test('corrupt saved progress does not break the app', () => {
  localStorage.setItem(PROGRESS_KEY, '{not json');
  render(<App />);
  expect(bestValue()).toBe('0');
});

test('mute toggle is remembered and its label says what it will do', () => {
  const { unmount } = render(<App />);
  const btn = screen.getByRole('button', { name: 'Mute sound' });
  fireEvent.click(btn);
  expect(btn).toHaveAccessibleName('Unmute sound');
  expect(JSON.parse(localStorage.getItem('stc:v1:settings'))).toEqual({ muted: true });
  unmount();
  render(<App />);
  const again = screen.getByRole('button', { name: 'Unmute sound' });
  fireEvent.click(again);
  expect(again).toHaveAccessibleName('Mute sound');
  expect(JSON.parse(localStorage.getItem('stc:v1:settings'))).toEqual({ muted: false });
});

test('a clicked mode tab gives up focus so Space starts the game', () => {
  render(<App />);
  const tab = screen.getAllByRole('button').find((b) => /weenie hut jr/i.test(b.textContent));
  tab.focus();
  fireEvent.click(tab, { detail: 1 }); // a mouse click
  expect(document.activeElement).not.toBe(tab);
  fireEvent.keyDown(window, { key: ' ' });
  fireEvent.keyUp(window, { key: ' ' });
  expect(useTimerStore.getState().phase).toBe('running');
});

describe('first-run rules panels', () => {
  beforeEach(() => {
    localStorage.removeItem(RULES_SEEN_KEY);
  });

  function closePanel() {
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  }

  test('each mode opens its rules once, on the first visit only', () => {
    const { unmount } = render(<App />);
    // Classic is the first mode a new player sees.
    expect(screen.getByRole('dialog', { name: 'How Classic Works' })).toBeInTheDocument();
    closePanel();

    fireEvent.click(modeTab('Weenie Hut Jr'));
    expect(screen.getByRole('dialog', { name: 'How Weenie Hut Jr Works' })).toBeInTheDocument();
    closePanel();

    fireEvent.click(modeTab('Fever'));
    expect(screen.getByRole('dialog', { name: 'How Fever Mode Works' })).toBeInTheDocument();
    closePanel();

    fireEvent.click(modeTab('Journey'));
    expect(screen.getByRole('dialog', { name: 'How Journey Mode Works' })).toBeInTheDocument();
    closePanel();

    expect(JSON.parse(localStorage.getItem(RULES_SEEN_KEY))).toEqual({
      classic: true, weenie: true, fever: true, journey: true,
    });

    // Revisit every mode, and "reload": nothing opens by itself any more.
    fireEvent.click(modeTab('Classic'));
    unmount();
    render(<App />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    ['Weenie Hut Jr', 'Fever', 'Journey', 'Classic'].forEach((name) => {
      fireEvent.click(modeTab(name));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // The (i) button still opens it on demand.
    fireEvent.click(screen.getByRole('button', { name: 'How Classic Works' }));
    expect(screen.getByRole('dialog', { name: 'How Classic Works' })).toBeInTheDocument();
  });

  test('the game cannot start while the panel is open, and can once it is closed', () => {
    render(<App />);
    expect(screen.getByRole('dialog', { name: 'How Classic Works' })).toBeInTheDocument();

    // Neither the button nor Space / Enter starts the game.
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyUp(window, { key: ' ' });
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyUp(window, { key: 'Enter' });
    expect(useTimerStore.getState().phase).toBe('idle');

    // Clicking outside the panel only closes it.
    fireEvent.click(screen.getByTestId('rules-backdrop'));
    expect(useTimerStore.getState().phase).toBe('idle');

    // Focus is back on the page, so Space starts the game.
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyUp(window, { key: ' ' });
    expect(useTimerStore.getState().phase).toBe('running');
  });

  test('Escape closes the panel and Enter then starts the game', () => {
    render(<App />);
    const close = screen.getByRole('button', { name: 'Close' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).not.toBe(close);
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyUp(window, { key: 'Enter' });
    expect(useTimerStore.getState().phase).toBe('running');
  });

  test('the Journey panel blocks Begin Journey while open', async () => {
    useGameStore.getState().setMode('journey');
    render(<App />);
    expect(screen.getByRole('dialog', { name: 'How Journey Mode Works' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    await wait(80);
    expect(useJourneyStore.getState().journeyActive).toBe(false);
  });
});

describe('new personal best', () => {
  async function chainAndHit(ms) {
    fireEvent.click(screen.getByRole('button', { name: /chain/i }));
    await wait(80);
    now += ms;
    fireEvent.click(screen.getByRole('button', { name: /^stop$/i }));
  }

  test('celebrates once for each hit that sets a new best, not for other hits', async () => {
    render(<App />);
    playOneStop(2000); // hit: streak 1 beats best 0
    await wait(250);
    expect(sounds.playNewBest).toHaveBeenCalledTimes(1);
    expect(confetti).toHaveBeenCalledTimes(1);

    await chainAndHit(1000); // streak 2 beats best 1
    await wait(250);
    expect(sounds.playNewBest).toHaveBeenCalledTimes(2);
    expect(confetti).toHaveBeenCalledTimes(2);

    // New streak: 1 and 2 only tie or trail the best of 2.
    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    playOneStop(3000);
    await chainAndHit(1000);
    await wait(250);
    expect(sounds.playNewBest).toHaveBeenCalledTimes(2);
    expect(confetti).toHaveBeenCalledTimes(2);
    expect(sounds.playSuccess).toHaveBeenCalledTimes(4);

    // Streak 3 beats it again.
    await chainAndHit(1000);
    await wait(250);
    expect(sounds.playNewBest).toHaveBeenCalledTimes(3);
    expect(confetti).toHaveBeenCalledTimes(3);
  });

  test('a miss never celebrates', async () => {
    render(<App />);
    playOneStop(1500);
    await wait(250);
    expect(sounds.playNewBest).not.toHaveBeenCalled();
    expect(confetti).not.toHaveBeenCalled();
  });

  test('with reduced motion there is no confetti, but the sound still plays', async () => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
    render(<App />);
    playOneStop(2000);
    await wait(250);
    expect(sounds.playNewBest).toHaveBeenCalledTimes(1);
    expect(confetti).not.toHaveBeenCalled();
  });
});

test('Journey shows the personal best saved on this device', () => {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify({
    version: 1,
    modes: { journey: { best: 42, streak: 0, bestStreak: 0 } },
  }));
  render(<App />);
  fireEvent.click(modeTab('Journey'));
  expect(screen.getByTestId('journey-best')).toHaveTextContent('42');
});

describe('Journey scoring feedback', () => {
  async function beginJourney(difficulty = 'normal') {
    useGameStore.getState().setMode('journey');
    useJourneyStore.getState().resetJourney();
    useJourneyStore.getState().setDifficulty(difficulty);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    await wait(80);
    expect(useJourneyStore.getState().journeyActive).toBe(true);
  }

  // The game clock started at `now` when the journey began; press HIT
  // exactly `ms` into the run.
  function hitAt(ms, startedAt) {
    now = startedAt + ms;
    fireEvent.click(screen.getByRole('button', { name: /hit!/i }));
  }

  test('the difficulty picker shows each score multiplier', () => {
    useGameStore.getState().setMode('journey');
    useJourneyStore.getState().resetJourney();
    render(<App />);
    expect(screen.getByTestId('difficulty-multiplier-easy')).toHaveTextContent('×1 score');
    expect(screen.getByTestId('difficulty-multiplier-normal')).toHaveTextContent('×1.5 score');
    expect(screen.getByTestId('difficulty-multiplier-insanity')).toHaveTextContent('×2 score');
  });

  test('the picker offers Weenie Hut Jr below Easy, at ×0.5, and it can be chosen', () => {
    useGameStore.getState().setMode('journey');
    useJourneyStore.getState().resetJourney();
    render(<App />);
    const options = screen.getAllByRole('button', { pressed: false })
      .concat(screen.getAllByRole('button', { pressed: true }))
      .filter((b) => b.hasAttribute('aria-pressed'));
    expect(options).toHaveLength(4);
    const labels = screen.getAllByTestId(/^difficulty-multiplier-/).map((el) => el.dataset.testid.replace('difficulty-multiplier-', ''));
    expect(labels).toEqual(['weenieJr', 'easy', 'normal', 'insanity']);
    expect(screen.getByTestId('difficulty-multiplier-weenieJr')).toHaveTextContent('×0.5 score');
    const weenie = screen.getByRole('button', { name: /weenie hut jr/i, pressed: false });
    expect(weenie).toHaveTextContent('±0.1s tolerance');
    fireEvent.click(weenie);
    expect(useJourneyStore.getState().difficulty).toBe('weenieJr');
    expect(screen.getByRole('button', { name: /weenie hut jr/i, pressed: true })).toBeInTheDocument();
  });

  test('the boss-defeat celebration fires on the defeating hit', async () => {
    await beginJourney();
    const startedAt = now;
    act(() => {
      useJourneyStore.setState({
        currentBoss: {
          ...require('../../stores/useJourneyStore').MINI_BOSSES[0], requirement: 2, objectiveDesc: '',
        },
        bossProgress: 0,
        hitsWithoutMiss: 0,
      });
    });

    act(() => hitAt(1000, startedAt));
    expect(sounds.playBossDefeat).not.toHaveBeenCalled();
    expect(confetti).not.toHaveBeenCalled();

    act(() => hitAt(2000, startedAt)); // the defeating hit
    expect(sounds.playBossDefeat).toHaveBeenCalledTimes(1);
    expect(confetti).toHaveBeenCalled();
    expect(useJourneyStore.getState().bossesDefeated).toBe(1);

    // A hit during the defeat animation does not celebrate (or defeat) again.
    act(() => hitAt(3000, startedAt));
    expect(sounds.playBossDefeat).toHaveBeenCalledTimes(1);
    expect(useJourneyStore.getState().bossesDefeated).toBe(1);
  });

  test('an expired reaper orb flashes and plays the life-lost sound', async () => {
    await beginJourney();
    act(() => {
      useJourneyStore.setState({
        currentSpecialBoss: { id: 'soulReaper', name: 'Soul Reaper', color: '#f87171', effect: 'reaperOrbs' },
        specialBossMultiplierEndMs: Date.now() + 60000,
        reaperOrbs: [{ id: 1, x: 10, y: 10, spawnTime: Date.now() - 8000, expiresAt: Date.now() - 1 }],
      });
    });
    await wait(300); // one game-loop tick
    expect(useJourneyStore.getState().lives).toBe(4);
    expect(sounds.playLifeLost).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('life-lost-flash')).toBeInTheDocument();
  });

  test('with a shield up, an expired reaper orb breaks the shield instead', async () => {
    await beginJourney();
    act(() => {
      useJourneyStore.setState({
        currentSpecialBoss: { id: 'soulReaper', name: 'Soul Reaper', color: '#f87171', effect: 'reaperOrbs' },
        specialBossMultiplierEndMs: Date.now() + 60000,
        powerUpEndsAt: { doublePoints: 0, shield: Date.now() + 15000 },
        reaperOrbs: [{ id: 1, x: 10, y: 10, spawnTime: Date.now() - 8000, expiresAt: Date.now() - 1 }],
      });
    });
    await wait(300);
    expect(useJourneyStore.getState().lives).toBe(5);
    expect(useJourneyStore.getState().powerUpEndsAt.shield).toBe(0);
    expect(sounds.playShieldBreak).toHaveBeenCalledTimes(1);
    expect(sounds.playLifeLost).not.toHaveBeenCalled();
    expect(screen.getByTestId('shield-flash')).toBeInTheDocument();
  });

  test('the end screen shows the difficulty multiplier', async () => {
    await beginJourney('insanity');
    const startedAt = now;
    act(() => useJourneyStore.setState({ lives: 1 }));
    act(() => hitAt(1500, startedAt)); // a miss with one life left ends the run
    expect(useJourneyStore.getState().journeyEnded).toBe(true);
    expect(screen.getByTestId('journey-difficulty-multiplier')).toHaveTextContent('×2 Insanity');
  });

  test('a Weenie Hut Jr run ends labelled as such, at ×0.5, not called a bonus', async () => {
    await beginJourney('weenieJr');
    const startedAt = now;
    act(() => useJourneyStore.setState({ lives: 1 }));
    act(() => hitAt(1500, startedAt));
    expect(useJourneyStore.getState().journeyEnded).toBe(true);
    const label = screen.getByTestId('journey-difficulty-multiplier');
    expect(label).toHaveTextContent('×0.5 Weenie Hut Jr difficulty (scores less than Easy)');
    expect(label).not.toHaveTextContent(/bonus/);
    expect(screen.getByText('Final Score (Weenie Hut Jr)')).toBeInTheDocument();
    expect(screen.getByTestId('journey-score-breakdown')).toHaveTextContent('Weenie Hut Jr ×0.5');
  });
});
