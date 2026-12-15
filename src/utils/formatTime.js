export function formatTime(ms) {
  const totalCentiseconds = Math.floor(ms / 10);
  const minutes = Math.floor(totalCentiseconds / 6000);
  const seconds = Math.floor((totalCentiseconds % 6000) / 100);
  const centiseconds = totalCentiseconds % 100;

  return {
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
    centiseconds: String(centiseconds).padStart(2, '0'),
    raw: { minutes, seconds, centiseconds },
  };
}

// Hit window around :00 in centiseconds for the stop-the-clock modes.
export const STOP_TOLERANCE_CS = { classic: 0, weenie: 5 };

export function isStopSuccess(ms, mode) {
  const cs = Math.floor(ms / 10) % 100;
  const tolerance = mode === 'weenie' ? STOP_TOLERANCE_CS.weenie : STOP_TOLERANCE_CS.classic;
  return cs <= tolerance || cs >= (100 - tolerance);
}

// A centisecond tolerance as seconds for rules text: 10 -> "0.1",
// 5 -> "0.05", 4.4 -> "0.044". Rounded to whole milliseconds so fractional
// tempo windows don't show float noise (4.4 / 100 is 0.044000000000000004).
export function csToSeconds(cs) {
  return String(Math.round(cs * 10) / 1000);
}

export function isCentisecondsZero(ms) {
  return Math.floor(ms / 10) % 100 === 0;
}

export function formatTimestamp(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
