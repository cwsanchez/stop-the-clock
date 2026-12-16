import { render, screen, fireEvent, act, within } from '@testing-library/react';
import AccuracyHistogram from './AccuracyHistogram';
import ShareButton from './ShareButton';
import RunSummary from './RunSummary';
import { offsetEntry } from '../../game/accuracy';
import { buildShareResult } from '../../game/shareText';

const entries = [0, 0, 25, -15, 200].map((ms, i) => offsetEntry(ms, i < 4));
const result = buildShareResult({ mode: 'classic', score: 4, entries, date: '2026-12-16' });

function setNavigator(props) {
  const saved = {};
  Object.keys(props).forEach((k) => {
    saved[k] = Object.getOwnPropertyDescriptor(window.navigator, k);
    Object.defineProperty(window.navigator, k, { configurable: true, value: props[k] });
  });
  return () => Object.keys(props).forEach((k) => {
    if (saved[k]) Object.defineProperty(window.navigator, k, saved[k]);
    else delete window.navigator[k];
  });
}

let restoreNav = () => {};
beforeEach(() => {
  // jsdom has no canvas: share text only (unless a test draws a card).
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  restoreNav();
  restoreNav = () => {};
  jest.restoreAllMocks();
});

describe('AccuracyHistogram', () => {
  test('hidden when there were no presses', () => {
    const { container } = render(<AccuracyHistogram entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  test('one bar per bin with its count, a centre line, and a text summary', () => {
    render(<AccuracyHistogram entries={entries} />);
    const chart = screen.getByRole('img');
    expect(chart).toHaveAccessibleName("Accuracy: avg 38 ms late · 2 of 5 perfect. 1–2 cs early: 1, on :00: 2, 1–2 cs late: 1, 11+ cs late: 1.");
    expect(screen.getByTestId('histogram-bar-perfect')).toHaveAttribute('data-count', '2');
    expect(screen.getByTestId('histogram-bar-late-1')).toHaveAttribute('data-count', '1');
    expect(screen.getByTestId('histogram-bar-early-1')).toHaveAttribute('data-count', '1');
    expect(screen.getByTestId('histogram-bar-late-far')).toHaveAttribute('data-count', '1');
    expect(screen.getByTestId('accuracy-summary')).toHaveTextContent('avg 38 ms late · 2 of 5 perfect');
    expect(screen.getByText('early')).toBeInTheDocument();
    expect(screen.getByText('late')).toBeInTheDocument();
  });

  test('fits a 360 px screen: full width up to max-w-xs, bars shrink, no fixed widths', () => {
    render(<AccuracyHistogram entries={entries} />);
    const box = screen.getByTestId('accuracy-histogram');
    expect(box).toHaveClass('w-full', 'max-w-xs');
    const bars = screen.getByRole('img').querySelectorAll('[data-count]');
    expect(bars).toHaveLength(13);
    bars.forEach((b) => expect(b).toHaveClass('flex-1', 'min-w-0'));
    expect(box.innerHTML).not.toMatch(/w-\[\d+px\]|min-w-\[/);
  });

  test('bar growth respects reduced motion', () => {
    render(<AccuracyHistogram entries={entries} />);
    const fill = screen.getByTestId('histogram-bar-perfect').firstChild;
    expect(fill).toHaveClass('motion-reduce:transition-none');
  });
});

describe('ShareButton', () => {
  test('labelled, keyboard-focusable button', () => {
    render(<ShareButton result={result} />);
    const btn = screen.getByRole('button', { name: 'Share your Classic result' });
    btn.focus();
    expect(document.activeElement).toBe(btn);
  });

  test('no share sheet: copies the text and says "Copied!", then the message clears', async () => {
    const writeText = jest.fn().mockResolvedValue();
    restoreNav = setNavigator({ clipboard: { writeText } });
    jest.useFakeTimers();
    render(<ShareButton result={result} />);
    await act(async () => { fireEvent.click(screen.getByTestId('share-button')); });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('⏱️ Stop the Clock! Classic — Streak 4'));
    expect(writeText.mock.calls[0][0]).toContain('🟩🟩🟨🟨🟥');
    expect(screen.getByTestId('share-feedback')).toHaveTextContent('Copied!');
    act(() => { jest.advanceTimersByTime(3000); });
    expect(screen.getByTestId('share-feedback')).toHaveTextContent('');
    jest.useRealTimers();
  });

  test('cancelling the share sheet shows no error and copies nothing', async () => {
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    const writeText = jest.fn();
    restoreNav = setNavigator({ share: jest.fn().mockRejectedValue(abort), clipboard: { writeText } });
    render(<ShareButton result={result} />);
    await act(async () => { fireEvent.click(screen.getByTestId('share-button')); });
    expect(screen.getByTestId('share-feedback')).toBeEmptyDOMElement();
    expect(writeText).not.toHaveBeenCalled();
  });

  test('with a canvas, the image card is drawn and shared as a PNG file', async () => {
    const ctx = new Proxy({}, {
      get: (target, prop) => {
        if (prop === 'createRadialGradient') return () => ({ addColorStop: () => {} });
        if (!(prop in target)) target[prop] = jest.fn();
        return target[prop];
      },
      set: (target, prop, value) => { target[prop] = value; return true; },
    });
    HTMLCanvasElement.prototype.getContext.mockReturnValue(ctx);
    const toBlob = jest.spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((cb) => cb(new Blob(['png'], { type: 'image/png' })));
    const share = jest.fn().mockResolvedValue();
    restoreNav = setNavigator({ share, canShare: () => true });
    render(<ShareButton result={result} />);
    await act(async () => { fireEvent.click(screen.getByTestId('share-button')); });
    expect(toBlob).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalledWith('STOP THE CLOCK!', expect.any(Number), expect.any(Number));
    expect(ctx.fillText).toHaveBeenCalledWith('4', expect.any(Number), expect.any(Number));
    expect(share.mock.calls[0][0].files[0].name).toBe('stop-the-clock-classic-2026-12-16.png');
    expect(screen.getByTestId('share-feedback')).toHaveTextContent('Shared!');
  });
});

test('RunSummary: histogram and Share together, stacked and centred', () => {
  render(<RunSummary mode="weenie" extraEasy score={3} entries={entries} />);
  const box = screen.getByTestId('run-summary');
  expect(box).toHaveClass('w-full', 'flex', 'flex-col', 'items-center');
  expect(within(box).getByRole('img')).toBeInTheDocument();
  expect(within(box).getByRole('button', { name: 'Share your Weenie Hut Jr (Extra easy) result' })).toBeInTheDocument();
});

test('RunSummary with no presses still offers Share, without a histogram', () => {
  render(<RunSummary mode="fever" score={0} entries={[]} />);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByTestId('share-button')).toBeInTheDocument();
});
