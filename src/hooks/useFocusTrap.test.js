import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import AuthModal from '../components/AuthModal/AuthModal';
import ProfileModal from '../components/ProfileModal/ProfileModal';
import ChallengeModal from '../components/ChallengeModal/ChallengeModal';
import SpecialBossOfferModal from '../components/JourneyMode/SpecialBossOfferModal';
import useAuthStore from '../stores/useAuthStore';
import { SPECIAL_BOSSES } from '../stores/useJourneyStore';

const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey });
const escape = () => fireEvent.keyDown(document.activeElement, { key: 'Escape' });

// Tab from the last control wraps to the first, Shift+Tab from the first
// wraps to the last: focus never leaves the dialog.
function expectTabTrapped(dialog) {
  const controls = Array.from(dialog.querySelectorAll('button:not([disabled]), input:not([disabled])'));
  expect(controls.length).toBeGreaterThan(1);
  const first = controls[0];
  const last = controls[controls.length - 1];

  last.focus();
  tab();
  expect(document.activeElement).toBe(first);
  tab(true);
  expect(document.activeElement).toBe(last);
}

afterEach(() => {
  act(() => useAuthStore.setState({ showAuthModal: false }));
});

test('AuthModal: focus starts in the form, Tab is trapped, Escape closes and frees focus', () => {
  // A page button that had focus before the modal opened.
  render(<button type="button">outside</button>);
  screen.getByText('outside').focus();

  render(<AuthModal />);
  act(() => useAuthStore.setState({ showAuthModal: true }));
  const dialog = screen.getByRole('dialog');
  expect(document.activeElement).toBe(screen.getByPlaceholderText(/email address/i));
  expectTabTrapped(dialog);

  escape();
  expect(useAuthStore.getState().showAuthModal).toBe(false);
  // Back on the page (not on a button), so Space / Enter drive the game.
  expect(document.activeElement).toBe(document.body);
});

test('ProfileModal: Tab is trapped and Escape closes it', () => {
  const onClose = jest.fn();
  const { rerender } = render(<ProfileModal isOpen onClose={onClose} />);
  const dialog = screen.getByRole('dialog');
  expect(document.activeElement).toBe(screen.getByPlaceholderText(/display name/i));
  // Save is disabled until a new name is available, so the trap cycles over
  // the enabled controls (close button and the name field).
  expectTabTrapped(dialog);

  escape();
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<ProfileModal isOpen={false} onClose={onClose} />);
  expect(document.activeElement).toBe(document.body);
});

test('ChallengeModal: Tab is trapped and Escape cancels', () => {
  const onCancel = jest.fn();
  render(<ChallengeModal isOpen onSuccess={jest.fn()} onCancel={onCancel} />);
  const dialog = screen.getByRole('dialog');
  expect(dialog.contains(document.activeElement)).toBe(true);
  expectTabTrapped(dialog);

  escape();
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test('special-boss offer: focus starts on the dialog, Tab is trapped, Escape does not decline', () => {
  const onAccept = jest.fn();
  const onDecline = jest.fn();
  const offer = { ...SPECIAL_BOSSES.hits, objectiveId: 'hits' };
  const { rerender } = render(<SpecialBossOfferModal offer={offer} onAccept={onAccept} onDecline={onDecline} />);
  const dialog = screen.getByRole('dialog', { name: /lich king/i });

  // Not on Accept: a Space / Enter meant as a hit can't accept the offer.
  expect(document.activeElement).toBe(dialog);
  tab(true);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /decline/i }));
  expectTabTrapped(dialog);

  escape();
  expect(onDecline).not.toHaveBeenCalled();
  expect(onAccept).not.toHaveBeenCalled();

  rerender(<SpecialBossOfferModal offer={null} onAccept={onAccept} onDecline={onDecline} />);
  expect(document.activeElement).toBe(document.body);
});
