import {
  applyPrefsPatch,
  applyProfilePatch,
  type Connectivity,
  type DraftWord,
  EMPTY_DRAFT,
  isRecord,
  MAX_DRAFT_WORDS,
  MAX_TURNS,
  type Prefs,
  type Profile,
  type SessionState,
  sanitizeCount,
  sanitizeTurn,
  sanitizeWords,
  type Turn,
} from './state';

export type SessionAction =
  | { type: 'profile/set'; patch: Partial<Profile> }
  | { type: 'prefs/set'; patch: Partial<Prefs> }
  | { type: 'draft/tap'; count?: number }
  | { type: 'draft/words'; words: readonly DraftWord[] }
  | { type: 'draft/set'; words: readonly DraftWord[] }
  | { type: 'draft/clear' }
  | {
      type: 'turn/commit';
      turn: Turn;
      /** Empty the draft as part of this commit (a sender message being sent). */
      clearDraft?: boolean;
      /** Effect hint, not state: the full text still needs to be spoken. */
      speak?: boolean;
    }
  | { type: 'connectivity/set'; patch: Partial<Connectivity> }
  | { type: 'session/replace'; state: SessionState };

/** Actions that describe the conversation and are mirrored to the other device or tab. */
export const SHARED_ACTION_TYPES: ReadonlySet<SessionAction['type']> = new Set([
  'draft/tap',
  'draft/words',
  'draft/set',
  'draft/clear',
  'turn/commit',
]);

export const isSharedAction = (a: SessionAction): boolean => SHARED_ACTION_TYPES.has(a.type);

/** Validate an action received from another tab. Anything not understood is dropped. */
export function sanitizeRemoteAction(u: unknown): SessionAction | null {
  if (!isRecord(u)) return null;
  switch (u.type) {
    case 'draft/tap':
      return { type: 'draft/tap', count: sanitizeCount(u.count) };
    case 'draft/words':
      return { type: 'draft/words', words: sanitizeWords(u.words) };
    case 'draft/set':
      return { type: 'draft/set', words: sanitizeWords(u.words) };
    case 'draft/clear':
      return { type: 'draft/clear' };
    case 'turn/commit': {
      const turn = sanitizeTurn(u.turn);
      return turn
        ? { type: 'turn/commit', turn, clearDraft: u.clearDraft === true, speak: u.speak === true }
        : null;
    }
    default:
      return null;
  }
}

const shallowEqual = (a: object, b: object): boolean => {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k as keyof typeof b]);
};

/** Pure state transition. Returns the same object when nothing changed. */
export function reduce(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'profile/set': {
      const profile = applyProfilePatch(state.profile, action.patch);
      return profile === state.profile ? state : { ...state, profile };
    }
    case 'prefs/set': {
      const prefs = applyPrefsPatch(state.prefs, action.patch);
      return prefs === state.prefs ? state : { ...state, prefs };
    }
    case 'draft/tap': {
      const count = sanitizeCount(action.count ?? 1);
      return count === 0
        ? state
        : { ...state, draft: { ...state.draft, taps: state.draft.taps + count } };
    }
    case 'draft/words': {
      const added = sanitizeWords(action.words);
      if (!added.length) return state;
      const words = [...state.draft.words, ...added].slice(-MAX_DRAFT_WORDS);
      return { ...state, draft: { ...state.draft, words } };
    }
    case 'draft/set':
      return { ...state, draft: { ...state.draft, words: sanitizeWords(action.words) } };
    case 'draft/clear':
      return state.draft === EMPTY_DRAFT ||
        (state.draft.words.length === 0 && state.draft.taps === 0)
        ? state
        : { ...state, draft: EMPTY_DRAFT };
    case 'turn/commit': {
      const turn = sanitizeTurn(action.turn);
      if (!turn || state.turns.some((t) => t.id === turn.id)) return state;
      return {
        ...state,
        turns: [...state.turns, turn].slice(-MAX_TURNS),
        draft: action.clearDraft ? EMPTY_DRAFT : state.draft,
      };
    }
    case 'connectivity/set': {
      const next = { ...state.connectivity };
      if (typeof action.patch.online === 'boolean') next.online = action.patch.online;
      if (typeof action.patch.llmAvailable === 'boolean')
        next.llmAvailable = action.patch.llmAvailable;
      return shallowEqual(next, state.connectivity) ? state : { ...state, connectivity: next };
    }
    case 'session/replace':
      // Hydration keeps this device's live connectivity.
      return { ...action.state, connectivity: state.connectivity };
    default:
      return state;
  }
}
