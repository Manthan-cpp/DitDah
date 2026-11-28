import { describe, expect, it } from 'vitest';
import { createProfileStore, DEFAULT_PROFILE, PROFILE_KEY, parseProfile } from './profile-store';

const fakeStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  };
};

describe('profile store', () => {
  it('round-trips a profile through storage', () => {
    const s = fakeStorage();
    const store = createProfileStore(s);
    expect(store.load()).toEqual(DEFAULT_PROFILE);
    store.save({ schemaVersion: 1, unitMs: 230, calibrated: true });
    expect(createProfileStore(s).load()).toEqual({
      schemaVersion: 1,
      unitMs: 230,
      calibrated: true,
    });
    expect(JSON.parse(s.m.get(PROFILE_KEY) ?? '')).toMatchObject({ schemaVersion: 1 });
  });

  it.each([
    'not json',
    '{"schemaVersion":2,"unitMs":200}',
    '{"schemaVersion":1,"unitMs":"x"}',
    'null',
    '[]',
  ])('treats stored data as untrusted: %s falls back to the default', (raw) => {
    expect(parseProfile(raw)).toEqual(DEFAULT_PROFILE);
  });

  it('clamps an out-of-range unit', () => {
    expect(parseProfile('{"schemaVersion":1,"unitMs":5000,"calibrated":true}').unitMs).toBe(600);
  });

  it('works in memory when storage is unavailable or throws', () => {
    const mem = createProfileStore(null);
    mem.save({ schemaVersion: 1, unitMs: 180, calibrated: true });
    expect(mem.load().unitMs).toBe(180);
    const broken = createProfileStore({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    broken.save({ schemaVersion: 1, unitMs: 200, calibrated: true });
    expect(broken.load().unitMs).toBe(200);
  });
});
