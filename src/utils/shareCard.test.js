import {
  CARD_SIZE,
  cardAccent,
  modeBadgeText,
  formatCardDate,
  fitScoreFontSize,
  describeShareCard,
  renderShareCard,
} from './shareCard';
import { buildShareResult } from '../game/shareText';

const entries = [{ offsetMs: 0 }, { offsetMs: 12 }, { offsetMs: -20 }];
const result = (over) => buildShareResult({ score: 12, entries, date: '2026-12-19', ...over });

describe('share card layout (pure)', () => {
  test('mode pill text for every mode, with the variant after a dot', () => {
    expect(modeBadgeText('Classic')).toBe('CLASSIC');
    expect(modeBadgeText('Casual (Extra easy)')).toBe('CASUAL · EXTRA EASY');
    expect(modeBadgeText('Fever (Easy)')).toBe('FEVER · EASY');
    expect(modeBadgeText('Journey (Normal)')).toBe('JOURNEY · NORMAL');
    expect(modeBadgeText('')).toBe('CLASSIC');
    expect(modeBadgeText(undefined)).toBe('CLASSIC');
  });

  test('dates read the same everywhere: "SAT · DEC 19 · 2026"', () => {
    expect(formatCardDate('2026-12-19')).toBe('SAT · DEC 19 · 2026');
    expect(formatCardDate('2027-01-01')).toBe('FRI · JAN 1 · 2027');
    expect(formatCardDate('2026-13-01')).toBe('2026-13-01');
    expect(formatCardDate('')).toBe('');
    expect(formatCardDate(null)).toBe('');
  });

  test('long scores shrink to fit; short ones stay big', () => {
    expect(fitScoreFontSize('12')).toBe(200);
    expect(fitScoreFontSize('12345.6')).toBeLessThan(200);
    expect(fitScoreFontSize('12345.6') * 7 * 0.8).toBeLessThanOrEqual(CARD_SIZE - 220);
    expect(fitScoreFontSize('9'.repeat(40))).toBe(96);
  });

  test.each([
    ['classic', {}, 'CLASSIC', '#00f0ff', 'STREAK', '12'],
    ['weenie', { extraEasy: true }, 'CASUAL · EXTRA EASY', '#fbbf24', 'STREAK', '12'],
    ['fever', { difficulty: 'easy', score: 48.25 }, 'FEVER · EASY', '#ff4400', 'SCORE', '48.3'],
    ['journey', { difficulty: 'insanity', score: 1234.56 }, 'JOURNEY · INSANITY', '#a855f7', 'SCORE', '1234.6'],
  ])('%s card: badge, accent and score', (mode, over, badge, accent, label, score) => {
    const card = describeShareCard(result({ mode, ...over }));
    expect(card.modeBadge).toBe(badge);
    expect(card.accent).toBe(accent);
    expect(card.modeAccent).toBe(accent);
    expect(card.dailyBadge).toBeNull();
    expect(card.dateLine).toBe('');
    expect(card.scoreLabel).toBe(label);
    expect(card.scoreText).toBe(score);
    expect(card.footer).toBe('SAT · DEC 19 · 2026');
    expect(card.url).toBe('localhost');
  });

  test('Daily Journey: gold DAILY pill, mode pill keeps its colour, clear daily date', () => {
    const r = result({ mode: 'journey', difficulty: 'normal', score: 88.4, dailyDate: '2026-12-19' });
    const card = describeShareCard(r);
    expect(card.accent).toBe(cardAccent(r));
    expect(card.accent).toBe('#fbbf24');
    expect(card.modeAccent).toBe('#a855f7');
    expect(card.dailyBadge).toBe('DAILY');
    expect(card.modeBadge).toBe('JOURNEY · NORMAL');
    expect(card.dateLine).toBe('SAT · DEC 19 · 2026');
    expect(card.footer).toMatch(/daily challenge/i);
  });
});

describe('renderShareCard', () => {
  test('no 2D canvas: resolves null so callers share text only', async () => {
    const noCtx = { createElement: () => ({ getContext: () => null, toBlob: jest.fn() }) };
    await expect(renderShareCard(result({ mode: 'classic' }), noCtx)).resolves.toBeNull();
    await expect(renderShareCard(result({ mode: 'classic' }), {})).resolves.toBeNull();
  });

  function fakeDoc(ctxOverrides = {}) {
    const texts = [];
    const grad = { addColorStop: jest.fn() };
    const ctx = {
      fillRect: jest.fn(), strokeRect: jest.fn(), beginPath: jest.fn(), moveTo: jest.fn(),
      arcTo: jest.fn(), rect: jest.fn(), closePath: jest.fn(), fill: jest.fn(), stroke: jest.fn(),
      save: jest.fn(), restore: jest.fn(), createRadialGradient: jest.fn(() => grad),
      measureText: jest.fn((t) => ({ width: t.length * 20 })),
      fillText: jest.fn((t) => texts.push(t)),
      ...ctxOverrides,
    };
    const canvas = { getContext: () => ctx, toBlob: (cb) => cb(new Blob(['png'])) };
    return { doc: { createElement: () => canvas }, ctx, texts };
  }

  test('draws the pills, daily date and score, and resolves a PNG blob', async () => {
    const { doc, texts } = fakeDoc();
    const r = result({ mode: 'journey', difficulty: 'normal', score: 88.4, dailyDate: '2026-12-19' });
    const blob = await renderShareCard(r, doc);
    expect(blob).toBeInstanceOf(Blob);
    expect(texts).toEqual(expect.arrayContaining([
      'STOP THE CLOCK!', 'DAILY', 'JOURNEY · NORMAL', 'SAT · DEC 19 · 2026', 'SCORE', '88.4', 'localhost',
    ]));
  });

  test('contexts without arcTo still draw (plain rectangles)', async () => {
    const { doc, ctx } = fakeDoc({ arcTo: undefined });
    await expect(renderShareCard(result({ mode: 'fever', score: 3 }), doc)).resolves.toBeInstanceOf(Blob);
    expect(ctx.rect).toHaveBeenCalled();
  });

  test('a drawing error falls back to null', async () => {
    const { doc } = fakeDoc({ fillText: () => { throw new Error('boom'); } });
    await expect(renderShareCard(result({ mode: 'classic' }), doc)).resolves.toBeNull();
  });
});
