// Legacy localStorage helper from when rules panels auto-opened on first visit.
// RulesPanel no longer auto-opens; this module is kept harmless for backwards
// compatibility with existing stored keys and test setup.
//
// Stored shape: { classic: true, fever: true, ... } (absent = not seen yet)

export const RULES_SEEN_KEY = 'stc:v1:rulesSeen';

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    return null; // access can throw (e.g. storage disabled)
  }
}

function readSeen(store) {
  try {
    const parsed = JSON.parse(store.getItem(RULES_SEEN_KEY));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

export function hasSeenRules(mode, storage) {
  const store = getStorage(storage);
  // No storage: never auto-open, or it would pop up on every visit.
  if (!store) return true;
  return readSeen(store)[mode] === true;
}

export function markRulesSeen(mode, storage) {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(RULES_SEEN_KEY, JSON.stringify({ ...readSeen(store), [mode]: true }));
  } catch (e) {
    // quota exceeded / private mode: the panel may show again next visit
  }
}
