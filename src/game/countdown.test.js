import { countdownSeconds, nextCountdownWaitMs } from './countdown';

test('shows whole seconds rounded up', () => {
  expect(countdownSeconds(3000)).toBe(3);
  expect(countdownSeconds(2500)).toBe(3);
  expect(countdownSeconds(2000)).toBe(2);
  expect(countdownSeconds(1)).toBe(1);
  expect(countdownSeconds(500)).toBe(1);
});

test('steps on whole seconds, the odd half first', () => {
  expect(nextCountdownWaitMs(2500)).toBe(500);
  expect(nextCountdownWaitMs(2000)).toBe(1000);
  expect(nextCountdownWaitMs(500)).toBe(500);
  expect(nextCountdownWaitMs(0)).toBe(0);
});

test('the steps of every slider value add up to the gap', () => {
  for (let gap = 500; gap <= 5000; gap += 500) {
    let left = gap;
    const shown = [];
    while (left > 0) {
      shown.push(countdownSeconds(left));
      left -= nextCountdownWaitMs(left);
    }
    expect(left).toBe(0);
    expect(shown).toEqual(Array.from({ length: Math.ceil(gap / 1000) }, (_, i) => Math.ceil(gap / 1000) - i));
  }
});
