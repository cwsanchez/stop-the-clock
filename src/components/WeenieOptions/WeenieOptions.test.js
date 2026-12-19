import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import useSettingsStore from '../../stores/useSettingsStore';
import WeenieOptions, { UNRANKED_NOTE } from './WeenieOptions';

// The Extra easy switch: a real (visually hidden) checkbox drawn as a pill.
const extraEasy = () => screen.getByRole('checkbox', { name: /extra easy/i });

function renderOptions() {
  // Mirrors App: the handler saves the setting, so the switch follows it.
  const onChange = jest.fn((on) => useSettingsStore.getState().setWeenieExtraEasy(on));
  render(<WeenieOptions onExtraEasyChange={onChange} />);
  return onChange;
}

beforeEach(() => {
  localStorage.clear();
  act(() => { useSettingsStore.setState({ weenieExtraEasy: false, weenieStartGapMs: 0 }); });
});

test('is still a labelled checkbox, keeping the window explanation and the unranked note', () => {
  renderOptions();
  const box = extraEasy();
  expect(box).toHaveAttribute('type', 'checkbox');
  expect(box).not.toBeChecked();
  // Hidden visually but not from assistive tech; the drawn track / knob are decorative.
  expect(box).toHaveClass('sr-only', 'peer');
  expect(screen.getByTestId('weenie-extra-easy-track')).toHaveAttribute('aria-hidden', 'true');
  expect(box.closest('label')).toHaveTextContent('Extra easy');
  expect(box.closest('label')).toHaveTextContent('±0.1s window (normally ±0.05s)');
  expect(box.closest('label')).toHaveTextContent(UNRANKED_NOTE);
  // Visible focus ring and checked glow come from the input's state.
  expect(screen.getByTestId('weenie-extra-easy-track').className).toMatch(/peer-focus-visible:ring-2/);
  expect(screen.getByTestId('weenie-extra-easy-track').className).toMatch(/peer-checked:/);
});

test('Space toggles it from the keyboard and focus stays on the switch', () => {
  const onChange = renderOptions();
  const box = extraEasy();
  box.focus();
  // (user-event 13 dispatches the keyup click outside act.)
  act(() => { userEvent.keyboard(' '); });
  expect(onChange).toHaveBeenLastCalledWith(true);
  expect(box).toBeChecked();
  expect(document.activeElement).toBe(box);
  act(() => { userEvent.keyboard(' '); });
  expect(onChange).toHaveBeenLastCalledWith(false);
  expect(box).not.toBeChecked();
});

test('a mouse click on the switch toggles it and drops focus so Space / Enter press Start', () => {
  const onChange = renderOptions();
  const box = extraEasy();
  box.focus();
  fireEvent.pointerDown(box.closest('label'));
  fireEvent.click(box, { detail: 1 });
  expect(onChange).toHaveBeenCalledWith(true);
  expect(box).toBeChecked();
  expect(document.activeElement).not.toBe(box);

  // A label-forwarded click (detail 0) after a pointer press also blurs.
  box.focus();
  fireEvent.pointerDown(box.closest('label'));
  fireEvent.click(box, { detail: 0 });
  expect(onChange).toHaveBeenLastCalledWith(false);
  expect(document.activeElement).not.toBe(box);
});

test('the countdown slider is unchanged', () => {
  renderOptions();
  const slider = screen.getByRole('slider', { name: /countdown/i });
  fireEvent.change(slider, { target: { value: '2500' } });
  expect(useSettingsStore.getState().weenieStartGapMs).toBe(2500);
  expect(slider).toHaveAttribute('aria-valuetext', '2.5 s');
});
