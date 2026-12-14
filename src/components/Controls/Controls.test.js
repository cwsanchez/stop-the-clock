import { render, screen } from '@testing-library/react';
import Controls from './Controls';

// The "Sign in to save scores" hint only makes sense when accounts exist.
let mockConfigured = false;
jest.mock('../../lib/supabaseClient', () => ({
  __esModule: true,
  get supabaseConfigured() { return mockConfigured; },
  supabase: null,
}));

function renderControls() {
  const noop = () => {};
  return render(
    <Controls onStart={noop} onStop={noop} onChain={noop} onSubmit={noop} onReset={noop} onFeverHit={noop} />,
  );
}

test('hint is hidden when Supabase is not configured', () => {
  mockConfigured = false;
  renderControls();
  expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
  expect(screen.queryByText(/sign in to save scores/i)).not.toBeInTheDocument();
});

test('hint shows for guests when Supabase is configured', () => {
  mockConfigured = true;
  renderControls();
  expect(screen.getByText(/sign in to save scores/i)).toBeInTheDocument();
});
