import { buildShareResult, buildShareText, modeLabel, shareFileName } from './shareText';
import { offsetEntry } from './accuracy';

const streak = [...Array(4).fill(0), 25].map((ms, i) => offsetEntry(ms, i < 4));

test('Classic: streak, emoji grid and accuracy line', () => {
  const r = buildShareResult({ mode: 'classic', score: 4, entries: streak, date: '2026-12-16' });
  expect(buildShareText(r)).toBe([
    '⏱️ Stop the Clock! Classic — Streak 4',
    '🟩🟩🟩🟩🟥',
    'avg 3 ms late · 4 of 5 perfect',
  ].join('\n'));
  expect(r.date).toBe('2026-12-16');
  expect(shareFileName(r)).toBe('stop-the-clock-classic-2026-12-16.png');
});

test('Weenie Extra easy, Weenie mutators, Fever Easy, and Journey difficulty are named', () => {
  expect(modeLabel('weenie', { extraEasy: true })).toBe('Weenie Hut Jr (Extra easy)');
  expect(modeLabel('weenie', { mutators: ['Marked Target', 'Blind Finish'] }))
    .toBe('Weenie Hut Jr (Marked Target + Blind Finish)');
  expect(modeLabel('weenie', { extraEasy: true, mutators: ['Blind Finish'] }))
    .toBe('Weenie Hut Jr (Extra easy, Blind Finish)');
  expect(modeLabel('weenie')).toBe('Weenie Hut Jr');
  expect(modeLabel('classic', { extraEasy: true })).toBe('Classic');
  expect(modeLabel('fever', { difficulty: 'easy' })).toBe('Fever (Easy)');
  expect(modeLabel('fever', { difficulty: 'normal' })).toBe('Fever');
  expect(modeLabel('fever')).toBe('Fever');
  expect(modeLabel('journey', { difficulty: 'insanity' })).toBe('Journey (Insanity)');
});

test('Fever / Journey share a one-decimal score', () => {
  const r = buildShareResult({ mode: 'fever', score: 42.456, entries: [offsetEntry(0, true)] });
  expect(r.scoreLabel).toBe('Score');
  expect(buildShareText(r).split('\n')[0]).toBe('⏱️ Stop the Clock! Fever — Score 42.5');

  const easy = buildShareResult({ mode: 'fever', score: 42.456, entries: [offsetEntry(0, true)], difficulty: 'easy' });
  expect(buildShareText(easy).split('\n')[0]).toBe('⏱️ Stop the Clock! Fever (Easy) — Score 42.5');
});

test('a daily run leads with the date and names the file "daily"', () => {
  const r = buildShareResult({
    mode: 'journey', score: 120, entries: [offsetEntry(0, true)], difficulty: 'normal', dailyDate: '2026-12-16',
  });
  expect(buildShareText(r).split('\n')[0]).toBe('⏱️ Stop the Clock! Daily 2026-12-16 — Journey (Normal) — Score 120.0');
  expect(shareFileName(r)).toBe('stop-the-clock-daily-2026-12-16.png');
});

test('no presses: no grid, no accuracy line, no bins', () => {
  const r = buildShareResult({ mode: 'fever', score: 0, entries: [] });
  expect(buildShareText(r)).toBe('⏱️ Stop the Clock! Fever — Score 0.0');
  expect(r.bins).toEqual([]);
});
