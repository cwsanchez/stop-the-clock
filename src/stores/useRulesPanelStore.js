import { create } from 'zustand';

// Whether a "how to play" panel is open. While it is, the game must not
// start: Start handlers check isRulesPanelOpen().
const useRulesPanelStore = create(() => ({ open: false }));

export function isRulesPanelOpen() {
  return useRulesPanelStore.getState().open;
}

export default useRulesPanelStore;
