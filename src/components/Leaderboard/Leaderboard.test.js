import { render, screen, fireEvent, within } from '@testing-library/react';

jest.mock('../../lib/supabaseClient', () => ({ supabaseConfigured: true, supabase: null }));

const Leaderboard = require('./Leaderboard').default;
const { formatDailyBoardDate, rankBadgeClass, RankBadge } = require('./Leaderboard');
const useLeaderboardStore = require('../../stores/useLeaderboardStore').default;

const rows = Array.from({ length: 6 }, (_, i) => ({ displayName: `player-with-a-long-name-${i + 1}`, highScore: 100 - i }));

beforeEach(() => {
  useLeaderboardStore.setState({
    classicLeaderboard: rows,
    loading: false,
    activeLeaderboardTab: 'classic',
    period: 'all-time',
    timeUntilReset: '5h 12m',
    setPeriod: (period) => useLeaderboardStore.setState({ period }),
  });
});

test('ranks 1–3 use the same badge box as 4+ (numbers, podium tint), so rows line up', () => {
  render(<Leaderboard />);
  const badges = screen.getAllByTestId('rank-badge');
  expect(badges.map((b) => b.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
  const box = (el) => el.className.split(' ').filter((c) => /^(w|h)-/.test(c)).join(' ');
  badges.forEach((b) => expect(box(b)).toBe(box(badges[0])));
  expect(badges[0].className).toMatch(/amber/);
  expect(badges[3].className).toMatch(/gray/);
  expect(rankBadgeClass(2)).not.toBe(rankBadgeClass(4));
  expect(rankBadgeClass(1)).not.toBe(rankBadgeClass(3));
});

test('RankBadge has an accessible rank label', () => {
  render(<RankBadge rank={3} />);
  expect(screen.getByLabelText('Rank 3')).toHaveAttribute('data-rank', '3');
});

test('360px: long names truncate, scores and badges never shrink', () => {
  render(<Leaderboard />);
  const row = screen.getAllByTestId('leaderboard-row')[0];
  const name = within(row).getByText(/player-with-a-long-name-1/);
  expect(name.className).toMatch(/truncate/);
  expect(name.className).toMatch(/min-w-0/);
  expect(within(row).getByText('100').className).toMatch(/flex-shrink-0/);
  expect(within(row).getByTestId('rank-badge').className).toMatch(/flex-shrink-0/);
  expect(screen.getByRole('heading', { name: /leaderboard/i }).className).toMatch(/whitespace-nowrap/);
});

test('daily board states the UTC day and the reset countdown', () => {
  render(<Leaderboard />);
  expect(screen.queryByTestId('daily-board-info')).not.toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole('radio', { name: /daily/i }));
  fireEvent.click(screen.getByRole('radio', { name: /daily/i }));
  const info = screen.getByTestId('daily-board-info');
  expect(info).toHaveTextContent(/Today ·/);
  expect(info).toHaveTextContent(/UTC/);
  expect(info).toHaveTextContent('Resets in 5h 12m');
  expect(info.className).toMatch(/flex-wrap/);
  within(info).getAllByText((_, el) => el.tagName === 'SPAN' && el.parentElement === info)
    .forEach((span) => expect(span.className).toMatch(/whitespace-nowrap/));
});

test('formatDailyBoardDate uses the UTC date (the board resets at 00:00 UTC)', () => {
  expect(formatDailyBoardDate(new Date(Date.UTC(2026, 11, 19, 23, 30)))).toBe('Sat, Dec 19 UTC');
  expect(formatDailyBoardDate(Date.UTC(2027, 0, 1, 0, 5))).toBe('Fri, Jan 1 UTC');
  expect(formatDailyBoardDate(new Date('nope'))).toBe('');
});
