## Cursor Cloud specific instructions

This is a **Create React App** project ("Stop the Clock!" game) — a React 18 SPA. It runs fully offline with no env vars (guest-only, all four modes playable). Supabase (Auth + Postgres) is an optional backend used only for accounts and leaderboards; it is enabled when `REACT_APP_SUPABASE_URL` and `REACT_APP_SUPABASE_ANON_KEY` are set (see `.env.example`; `.env` is gitignored — never commit it). Code checks `supabaseConfigured` from `src/lib/supabaseClient.js` before touching Supabase.

### Running the app

- **Dev server:** `npm start` (port 3000). No `.env` needed. See `README.md` for full script list.
- **Build:** `npm run build`
- **Tests:** `CI=true npm test` (use `CI=true` to avoid Jest interactive watch mode). The full suite is expected to pass.

### Caveats

- **No standalone ESLint config:** CRA embeds ESLint in `react-scripts`. Lint errors surface during `npm start` / `npm run build`. There is no separate `npm run lint` script.
- **Babel warning:** You may see a warning about `@babel/plugin-proposal-private-property-in-object` — this is a known CRA deprecation issue and does not affect functionality.
- **Timing:** judge inputs with `getElapsedNow()` from `src/stores/useTimerStore.js`, not `elapsedMs` (which only updates once per animation frame).
