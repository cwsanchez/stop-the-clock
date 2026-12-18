import { render, screen, act } from '@testing-library/react';
import Controls from './Controls';

// The "Sign in to save scores" hint only makes sense when accounts exist.
let mockConfigured = false;
jest.mock('../../lib/supabaseClient', () => ({
  __esModule: true,
  get supabaseConfigured() { return mockConfigured; },
  supabase: null,
}));

function renderControls() {
  const noop = () => {};
  return render(
    <Controls onStart={noop} onStop={noop} onChain={noop} onSubmit={noop} onReset={noop} onFeverHit={noop} />,
  );
}

test('hint is hidden when Supabase is not configured', () => {
  mockConfigured = false;
  renderControls();
  expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
  expect(screen.queryByText(/sign in to save scores/i)).not.toBeInTheDocument();
});

test('hint shows for guests when Supabase is configured', () => {
  mockConfigured = true;
  renderControls();
  expect(screen.getByText(/sign in to save scores/i)).toBeInTheDocument();
});

describe('Weenie Hut Jr Extra easy', () => {
  const useAuthStore = require('../../stores/useAuthStore').default;
  const useGameStore = require('../../stores/useGameStore').default;
  const useTimerStore = require('../../stores/useTimerStore').default;
  const useSettingsStore = require('../../stores/useSettingsStore').default;

  beforeEach(() => {
    mockConfigured = true;
    useAuthStore.setState({ user: { id: 'u1' } });
    useGameStore.setState({ mode: 'weenie', score: 3, feverRunActive: false, feverEnded: false });
  });

  afterEach(() => act(() => {
    useAuthStore.setState({ user: null });
    useSettingsStore.setState({ weenieExtraEasy: false });
    useTimerStore.getState().resetTimer();
    useGameStore.setState({ mode: 'classic', score: 0 });
  }));

  test.each(['stopped-success', 'stopped-fail'])('%s: Submit is hidden and the reason shown', (phase) => {
    useSettingsStore.setState({ weenieExtraEasy: true });
    useTimerStore.setState({ phase });
    renderControls();
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('unranked-note')).toHaveTextContent("Extra easy runs aren't ranked");
  });

  test('a normal Weenie run can still be submitted', () => {
    useTimerStore.setState({ phase: 'stopped-fail' });
    renderControls();
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
    expect(screen.queryByTestId('unranked-note')).not.toBeInTheDocument();
  });
});

describe('Fever Easy', () => {
  const useAuthStore = require('../../stores/useAuthStore').default;
  const useGameStore = require('../../stores/useGameStore').default;
  const useTimerStore = require('../../stores/useTimerStore').default;
  const useSettingsStore = require('../../stores/useSettingsStore').default;

  beforeEach(() => {
    mockConfigured = true;
    useAuthStore.setState({ user: { id: 'u1' } });
    useGameStore.setState({
      mode: 'fever',
      score: 25,
      feverRunActive: false,
      feverEnded: true,
      feverRunDifficulty: 'easy',
    });
  });

  afterEach(() => act(() => {
    useAuthStore.setState({ user: null });
    useSettingsStore.setState({ feverDifficulty: 'normal' });
    useTimerStore.getState().resetTimer();
    useGameStore.getState().setMode('classic');
  }));

  test('hides Submit Score and explains why for an Easy Fever run', () => {
    useSettingsStore.setState({ feverDifficulty: 'easy' });
    renderControls();
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('fever-easy-note')).toHaveTextContent("Easy runs aren't on the Fever leaderboard");
  });

  test('still hides Submit Score if the setting was changed to normal after an Easy run', () => {
    useSettingsStore.setState({ feverDifficulty: 'normal' });
    renderControls();
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('fever-easy-note')).toHaveTextContent("Easy runs aren't on the Fever leaderboard");
  });

  test('a Normal Fever run still shows Submit Score', () => {
    useGameStore.setState({ feverRunDifficulty: 'normal' });
    useSettingsStore.setState({ feverDifficulty: 'normal' });
    renderControls();
    expect(screen.getByRole('button', { name: /submit score/i })).toBeInTheDocument();
    expect(screen.queryByTestId('fever-easy-note')).not.toBeInTheDocument();
  });
});
