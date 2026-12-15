import { RULES_SEEN_KEY, hasSeenRules, markRulesSeen } from './rulesSeen';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

test('modes start unseen and are remembered one by one', () => {
  const store = memoryStorage();
  expect(hasSeenRules('classic', store)).toBe(false);
  markRulesSeen('classic', store);
  expect(hasSeenRules('classic', store)).toBe(true);
  expect(hasSeenRules('fever', store)).toBe(false);
  markRulesSeen('fever', store);
  expect(JSON.parse(store.data[RULES_SEEN_KEY])).toEqual({ classic: true, fever: true });
});

test('uses the stc:v1: key prefix', () => {
  expect(RULES_SEEN_KEY).toBe('stc:v1:rulesSeen');
});

test('corrupt data counts as unseen and is repaired on the next save', () => {
  const store = memoryStorage({ [RULES_SEEN_KEY]: '{oops' });
  expect(hasSeenRules('weenie', store)).toBe(false);
  markRulesSeen('weenie', store);
  expect(JSON.parse(store.data[RULES_SEEN_KEY])).toEqual({ weenie: true });
});

test('a storage that throws on write does not break anything', () => {
  const store = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  expect(() => markRulesSeen('journey', store)).not.toThrow();
});
