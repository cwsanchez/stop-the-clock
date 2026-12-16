// Weenie Hut Jr's start-gap countdown, as pure steps. The countdown shows
// whole seconds rounded up (2.5 s left shows "3"), and the number changes
// on each whole second: a 2.5 s gap shows 3 for 0.5 s, then 2, then 1.

// The number shown with `remainingMs` left.
export function countdownSeconds(remainingMs) {
  return Math.ceil(remainingMs / 1000);
}

// How long until the shown number changes (or, on the last second, until
// the countdown ends and the clock starts).
export function nextCountdownWaitMs(remainingMs) {
  if (remainingMs <= 0) return 0;
  const part = remainingMs % 1000;
  return part === 0 ? 1000 : part;
}
