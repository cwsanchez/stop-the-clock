import { render, screen } from '@testing-library/react';

// Render the app the way a fresh clone runs it: no Supabase env vars.
// supabaseConfigured is computed at import time, so clear the vars and
// load App afterwards.
const originalEnv = process.env;
let App;

beforeAll(() => {
  process.env = { ...originalEnv };
  delete process.env.REACT_APP_SUPABASE_URL;
  delete process.env.REACT_APP_SUPABASE_ANON_KEY;
  App = require('./App').default;
});

afterAll(() => {
  process.env = originalEnv;
});

test('renders without Supabase configured, offline as a guest', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: /stop the clock/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^start$/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();
  expect(screen.getAllByText(/leaderboards need supabase/i).length).toBeGreaterThan(0);
});
