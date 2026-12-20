import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Controls, { SLOT_ARM_DELAY_MS } from '../components/Controls/Controls';
import useTimerStore from '../stores/useTimerStore';
import useGameStore from '../stores/useGameStore';
import {
  pressHandlers,
  handlePrimaryActionKey,
  handlePrimaryActionKeyUp,
} from './pressHandlers';

// jsdom has no PointerEvent. framer-motion's whileTap needs it to dispatch
// its synthetic keyboard "press" (the source of the Enter double-fire), so
// provide a minimal one to reproduce real-browser behaviour.
beforeAll(() => {
  if (!window.PointerEvent) {
    window.PointerEvent = class PointerEvent extends MouseEvent {
      constructor(type, init = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
        this.isPrimary = init.isPrimary ?? false;
        this.pointerType = init.pointerType ?? '';
      }
    };
  }
  window.addEventListener('keydown', handlePrimaryActionKey);
  window.addEventListener('keyup', handlePrimaryActionKeyUp);
});

afterAll(() => {
  window.removeEventListener('keydown', handlePrimaryActionKey);
  window.removeEventListener('keyup', handlePrimaryActionKeyUp);
});

function renderControls(mode, onPress) {
  act(() => {
    useGameStore.setState({ mode, feverRunActive: mode === 'fever', feverEnded: false });
    useTimerStore.setState({ phase: 'running', running: true });
  });
  const noop = () => {};
  render(
    <Controls
      onStart={noop}
      onStop={onPress}
      onChain={noop}
      onSubmit={noop}
      onReset={noop}
      onFeverHit={onPress}
    />,
  );
}

// Journey's HIT! is a plain <button> wired the same way.
function JourneyLikeHit({ onPress }) {
  return (
    <button type="button" {...pressHandlers(onPress)} data-primary-action="">
      HIT!
    </button>
  );
}

const cases = [
  ['Classic Stop', () => {
    const onPress = jest.fn();
    // Classic's Stop ignores presses for SLOT_ARM_DELAY_MS after it appears.
    jest.useFakeTimers();
    renderControls('classic', onPress);
    act(() => { jest.advanceTimersByTime(SLOT_ARM_DELAY_MS); });
    jest.useRealTimers();
    return { onPress, button: screen.getByRole('button', { name: /^stop$/i }) };
  }],
  ['Fever HIT!', () => {
    const onPress = jest.fn();
    renderControls('fever', onPress);
    return { onPress, button: screen.getByRole('button', { name: /hit!/i }) };
  }],
  ['Journey HIT!', () => {
    const onPress = jest.fn();
    render(<JourneyLikeHit onPress={onPress} />);
    return { onPress, button: screen.getByRole('button', { name: /hit!/i }) };
  }],
];

describe.each(cases)('%s', (_name, setup) => {
  test('Enter with the primary button focused fires exactly once', () => {
    const { onPress, button } = setup();
    act(() => button.focus());
    expect(document.activeElement).toBe(button);

    const notPrevented = fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.keyUp(button, { key: 'Enter' });

    expect(notPrevented).toBe(false); // browser's own Enter activation is blocked
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('held Space (repeat keydowns + keyup) fires once and never scrolls', () => {
    const { onPress } = setup();
    document.body.focus();

    const results = [fireEvent.keyDown(document.body, { key: ' ' })];
    for (let i = 0; i < 5; i++) {
      results.push(fireEvent.keyDown(document.body, { key: ' ', repeat: true }));
    }
    results.push(fireEvent.keyUp(document.body, { key: ' ' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    // Every keydown/keyup had its default (page scroll / keyup click) prevented.
    expect(results.every((notPrevented) => notPrevented === false)).toBe(true);
  });

  test('held Space with the primary button focused fires once, keyup does not click', () => {
    const { onPress, button } = setup();
    act(() => button.focus());

    fireEvent.keyDown(button, { key: ' ' });
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    const keyUpNotPrevented = fireEvent.keyUp(button, { key: ' ' });

    expect(keyUpNotPrevented).toBe(false);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

test('a real (trusted) pointer press still fires on pointerdown', () => {
  const onPress = jest.fn();
  const { onPointerDown } = pressHandlers(onPress);
  onPointerDown({ nativeEvent: { isTrusted: true }, button: 0, pointerId: 1 });
  expect(onPress).toHaveBeenCalledTimes(1);
  // An untrusted (synthetic) pointerdown is ignored.
  onPointerDown({ nativeEvent: { isTrusted: false }, button: 0, pointerId: 1 });
  expect(onPress).toHaveBeenCalledTimes(1);
  // Release the trailing-click guard armed by the trusted press.
  window.dispatchEvent(new window.PointerEvent('pointerdown'));
});
