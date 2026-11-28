import { POPULATION_DEFAULT_UNIT_MS } from '../../core/input/types';
import { clampUnit } from '../../core/normalizer/normalizer';

/**
 * The user's timing profile, persisted on the device. Data read back from storage is treated as
 * untrusted: anything malformed or from another schema version falls back to the default.
 * The conversation/session store will grow from this later; the key and schema stay compatible.
 */
export interface TimingProfile {
  readonly schemaVersion: 1;
  /** Input unit (one dot) in ms, clamped to the normalizer's [50, 600] range. */
  readonly unitMs: number;
  /** False when calibration was skipped or had too few usable taps. */
  readonly calibrated: boolean;
}

export const DEFAULT_PROFILE: TimingProfile = Object.freeze({
  schemaVersion: 1,
  unitMs: POPULATION_DEFAULT_UNIT_MS,
  calibrated: false,
});

export const PROFILE_KEY = 'ditdah.profile';

export interface ProfileStore {
  load(): TimingProfile;
  save(profile: TimingProfile): void;
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage when it exists and works (it can throw in private modes), otherwise null. */
export function deviceStorage(): KeyValue | null {
  try {
    const s = globalThis.localStorage;
    const probe = `${PROFILE_KEY}.probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export function parseProfile(raw: string | null): TimingProfile {
  if (!raw) return DEFAULT_PROFILE;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return DEFAULT_PROFILE;
    const o = v as Record<string, unknown>;
    if (o.schemaVersion !== 1 || typeof o.unitMs !== 'number' || !Number.isFinite(o.unitMs)) {
      return DEFAULT_PROFILE;
    }
    return { schemaVersion: 1, unitMs: clampUnit(o.unitMs), calibrated: o.calibrated === true };
  } catch {
    return DEFAULT_PROFILE;
  }
}

/** Store backed by `storage`; with null, an in-memory store (nothing persists). */
export function createProfileStore(storage: KeyValue | null = deviceStorage()): ProfileStore {
  let memory: TimingProfile = DEFAULT_PROFILE;
  return {
    load() {
      if (!storage) return memory;
      try {
        return parseProfile(storage.getItem(PROFILE_KEY));
      } catch {
        return memory;
      }
    },
    save(profile) {
      const clean = parseProfile(JSON.stringify(profile));
      memory = clean;
      try {
        storage?.setItem(PROFILE_KEY, JSON.stringify(clean));
      } catch {
        // Storage full or blocked: keep the in-memory copy for this session.
      }
    },
  };
}
