import { render, screen, fireEvent, act } from '@testing-library/react';
import { getMusicState, SILENT } from '../../utils/musicState';
import { buildShareResult, buildShareText, DEFAULT_SHARE_URL, getShareUrl } from '../../game/shareText';
import { describeShareCard } from '../../utils/shareCard';

jest.mock('canvas-confetti', () => jest.fn());
jest.mock('../../hooks/useSound', () => {
  const mockSounds = {};
  ['playSuccess', 'playFail', 'playNewBest', 'playFeverHit', 'playFeverPerfect',
    'playMultiplierChime', 'playFeverEnd', 'playLifeLost', 'playBossDefeat',
    'playPowerUp', 'playShieldBreak', 'playHitTier', 'playPowerUpUse', 'playBossEscape',
    'playOrbPop', 'playBeatPulse', 'playOverdriveStart', 'playHeatShieldSave'].forEach((name) => {
    mockSounds[name] = jest.fn();
  });
  return { __esModule: true, default: () => mockSounds, getAudioContext: () => null };
});

const originalEnv = process.env;
let App;
let useGameStore;
let useTimerStore;
let useAuthStore;
let useSettingsStore;
let useJourneyStore;
let timerClock;
let PROGRESS_KEY;
let RULES_SEEN_KEY;
let SETTINGS_KEY;
let WEENIE_MUTATORS_KEY;
let WEENIE_MUTATOR_BESTS_KEY;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
  useGameStore = require('../../stores/useGameStore').default;
  useTimerStore = require('../../stores/useTimerStore').default;
  timerClock = require('../../stores/useTimerStore').timerClock;
  useAuthStore = require('../../stores/useAuthStore').default;
  useSettingsStore = require('../../stores/useSettingsStore').default;
  useJourneyStore = require('../../stores/useJourneyStore').default;
  PROGRESS_KEY = require('../../lib/localProgress').PROGRESS_KEY;
  RULES_SEEN_KEY = require('../../lib/rulesSeen').RULES_SEEN_KEY;
  SETTINGS_KEY = require('../../stores/useSettingsStore').SETTINGS_KEY;
  WEENIE_MUTATORS_KEY = require('../../lib/classicMutatorsStorage').WEENIE_MUTATORS_KEY;
  WEENIE_MUTATOR_BESTS_KEY = require('../../lib/classicMutatorsStorage').WEENIE_MUTATOR_BESTS_KEY;
});

afterAll(() => {
  process.env = originalEnv;
});

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  localStorage.setItem(RULES_SEEN_KEY, JSON.stringify({
    classic: true, weenie: true, fever: true, journey: true,
  }));
  timerClock.startTime = null;
  timerClock.baseElapsed = 0;
  useTimerStore.getState().resetTimer();
  useAuthStore.setState({ user: null, profile: null });
  useSettingsStore.setState({
    muted: false,
    musicMuted: false,
    weenieExtraEasy: false,
    weenieStartGapMs: 0,
    feverDifficulty: 'normal',
  });
  useJourneyStore.getState().resetJourney();
  useGameStore.getState().setMode('weenie');
});

afterEach(() => {
  if (jest.isMockFunction(setTimeout)) {
    act(() => { jest.runOnlyPendingTimers(); });
  }
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const advance = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const modeTab = (name) => screen.getAllByRole('button').find((b) => b.textContent.trim() === name);

describe('M7: Default landing mode & Casual rename with backwards-compatible storage', () => {
  test('fresh store defaults to Casual (internal key "weenie") with Classic right alongside', () => {
    let freshDefaultMode;
    jest.isolateModules(() => {
      const freshStore = require('../../stores/useGameStore').default;
      freshDefaultMode = freshStore.getState().mode;
    });
    expect(freshDefaultMode).toBe('weenie');

    render(<App />);
    expect(screen.getByTestId('casual-badge')).toHaveTextContent(/casual/i);
    expect(screen.getByTestId('casual-badge').textContent).not.toMatch(/weenie/i);
    expect(modeTab('Casual')).toBeInTheDocument();
    expect(modeTab('Classic')).toBeInTheDocument();
    expect(screen.queryByText(/weenie/i)).not.toBeInTheDocument();
  });

  test('existing stc:v1:progress / settings / weenieMutators saves load cleanly under Casual', () => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      version: 1,
      modes: { weenie: { best: 14, streak: 5, bestStreak: 14 } },
    }));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      weenieExtraEasy: false,
      weenieStartGapMs: 1500,
    }));
    localStorage.setItem(WEENIE_MUTATORS_KEY, JSON.stringify({ marked: false, blind: false }));
    localStorage.setItem(WEENIE_MUTATOR_BESTS_KEY, JSON.stringify({ blind: 7 }));
    useSettingsStore.setState(require('../../stores/useSettingsStore').readSettings());

    render(<App />);
    expect(screen.getByTestId('score-best-value')).toHaveTextContent('14');
    expect(useGameStore.getState().score).toBe(5);
    expect(screen.getByLabelText(/countdown: 1\.5 s/i)).toBeInTheDocument();
  });
});

describe('M7: Offline UI cleanup & honest post-miss copy', () => {
  test('hides offline leaderboard and Guest badge across all modes when Supabase is unconfigured', () => {
    render(<App />);
    ['Casual', 'Classic', 'Fever', 'Journey'].forEach((name) => {
      fireEvent.click(modeTab(name));
      expect(screen.queryByText(/leaderboards need supabase/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /leaderboard/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/^guest$/i)).not.toBeInTheDocument();
    });
  });

  test('miss message does not mention Submit when no Submit button is shown (offline / score 0 / unranked)', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(1500); // running for 1.50s -> miss (and Stop is armed)
    fireEvent.click(screen.getByTestId('weenie-stop'));
    jest.useRealTimers();

    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(await screen.findByText('Missed! Try again.')).toBeInTheDocument();
    expect(screen.queryByText(/submit your score/i)).not.toBeInTheDocument();
  });

  test('miss message mentions Submit only when a Submit button is actually shown', async () => {
    useAuthStore.setState({ user: { id: 'u1' }, profile: { display_name: 'Player1' } });
    render(<App />);
    await act(async () => { await Promise.resolve(); });

    // Score 1 first (stop at 1.00s -> hit), then chain and miss at 1.50s
    fireEvent.click(screen.getByRole('button', { name: /^start$/i }));
    advance(1000);
    fireEvent.click(screen.getByTestId('weenie-stop'));
    advance(400); // Chain arms
    fireEvent.click(screen.getByTestId('weenie-chain'));
    advance(50); // handleChain's 50 ms startTimer fires
    advance(1500); // 1.50s -> miss
    fireEvent.click(screen.getByTestId('weenie-stop'));
    jest.useRealTimers();

    expect(screen.getByRole('button', { name: /^submit$/i })).toBeInTheDocument();
    expect(await screen.findByText('Missed! Submit your score or try again.')).toBeInTheDocument();
  });
});

describe('M7: HUD badges, scrollable rules panel, mobile mode tabs & Daily button', () => {
  test('Casual and Fever badges render inside dedicated timer-badge-slot (not absolute-overlapping top-right)', () => {
    render(<App />);
    const slot = screen.getByTestId('timer-badge-slot');
    const casualBadge = screen.getByTestId('casual-badge');
    expect(slot).toContainElement(casualBadge);
    expect(casualBadge.className).not.toMatch(/\babsolute\b/);

    fireEvent.click(modeTab('Fever'));
    fireEvent.click(screen.getByRole('button', { name: /start fever/i }));
    advance(60);
    const feverSlot = screen.getByTestId('timer-badge-slot');
    const feverBadge = screen.getByTestId('fever-badge');
    expect(feverSlot).toContainElement(feverBadge);
    expect(feverBadge.className).not.toMatch(/\babsolute\b/);
  });

  test('rules panel is scrollable with max-height and Journey HUD has desktop clearance from (i)', () => {
    render(<App />);
    fireEvent.click(modeTab('Journey'));
    fireEvent.click(screen.getByRole('button', { name: 'How Journey Mode Works' }));
    const dialog = screen.getByRole('dialog', { name: 'How Journey Mode Works' });
    const body = screen.getByTestId('rules-panel-body');
    expect(dialog.className).toMatch(/max-h-/);
    expect(body.className).toMatch(/overflow-y-auto/);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Start Journey and check HUD clearance
    fireEvent.click(screen.getByRole('button', { name: /begin journey/i }));
    advance(100);
    const hud = screen.getByTestId('journey-hud');
    const rightCol = hud.lastElementChild;
    expect(rightCol.className).toMatch(/sm:pr-6/);
    expect(rightCol.className).not.toMatch(/sm:pr-0/);
  });

  test('all four mode tab labels are visible on mobile and Daily Challenge stays single-line', () => {
    render(<App />);
    ['Casual', 'Classic', 'Fever', 'Journey'].forEach((name) => {
      const tab = modeTab(name);
      expect(tab).toBeInTheDocument();
      const label = tab.querySelector('span');
      expect(label).toHaveTextContent(name);
      expect(label.className).not.toMatch(/\bhidden\b/);
    });
    const daily = screen.getByTestId('daily-link');
    expect(daily.className).toMatch(/flex-nowrap/);
    expect(daily.className).toMatch(/whitespace-nowrap/);
  });
});

describe('M7: Master mute & share URL', () => {
  test('master mute silences music in getMusicState and reflects in MusicToggle while preserving musicMuted', () => {
    expect(getMusicState({ mode: 'classic', phase: 'running', muted: true, musicMuted: false })).toEqual(SILENT);

    render(<App />);
    const masterBtn = screen.getByRole('button', { name: 'Mute all sound' });
    const musicBtn = screen.getByRole('button', { name: 'Turn music off' });
    expect(musicBtn).toHaveAttribute('data-effectively-muted', 'false');

    fireEvent.click(masterBtn);
    expect(masterBtn).toHaveAccessibleName('Unmute all sound');
    expect(musicBtn).toHaveAttribute('data-effectively-muted', 'true');
    expect(musicBtn).toHaveAttribute('data-master-muted', 'true');
    expect(useSettingsStore.getState().musicMuted).toBe(false);

    fireEvent.click(masterBtn);
    expect(musicBtn).toHaveAttribute('data-effectively-muted', 'false');
    expect(useSettingsStore.getState().musicMuted).toBe(false);
  });

  test('share text and share card both include the clean game URL and Casual label', () => {
    const customUrl = getShareUrl({ origin: 'https://stop-the-clock-three.vercel.app', pathname: '/' });
    expect(customUrl).toBe('stop-the-clock-three.vercel.app');
    expect(getShareUrl(undefined)).toBe('localhost');
    expect(getShareUrl(null)).toBe(DEFAULT_SHARE_URL);

    const res = buildShareResult({
      mode: 'weenie', score: 7, entries: [], date: '2026-12-21', url: customUrl,
    });
    const text = buildShareText(res);
    expect(text).toContain('Casual — Streak 7');
    expect(text).toContain('stop-the-clock-three.vercel.app');
    expect(text).not.toContain('https://');
    expect(text).not.toMatch(/weenie/i);

    const card = describeShareCard(res);
    expect(card.modeBadge).toBe('CASUAL');
    expect(card.url).toBe('stop-the-clock-three.vercel.app');
  });
});
