import type { MorseSymbol } from './types';

/**
 * Two-key draft buffer for the live readout: the symbols of the letter in progress plus the
 * last few committed raw groups (e.g. ".-") and "/" word markers. It never decodes to letters.
 */

export interface SymbolDraftSnapshot {
  readonly current: MorseSymbol[];
  readonly groups: string[];
}

export interface SymbolDraft {
  add(symbol: MorseSymbol): void;
  /** Moves the current symbols into groups. Returns the group, or null if nothing was pending. */
  commitLetter(): string | null;
  /** Appends a "/" marker after a letter; never leading and never doubled. */
  commitWord(): void;
  /** Fresh copies; mutating them does not affect the draft. */
  snapshot(): SymbolDraftSnapshot;
}

export function createSymbolDraft(options: { maxGroups?: number } = {}): SymbolDraft {
  const { maxGroups = 12 } = options;
  if (!Number.isInteger(maxGroups) || maxGroups < 1) {
    throw new RangeError(`maxGroups must be an integer >= 1, got ${maxGroups}`);
  }
  let current: MorseSymbol[] = [];
  let groups: string[] = [];
  const push = (g: string): void => {
    groups = [...groups, g].slice(-maxGroups);
  };

  return {
    add(symbol) {
      current = [...current, symbol];
    },
    commitLetter() {
      if (current.length === 0) return null;
      const group = current.join('');
      current = [];
      push(group);
      return group;
    },
    commitWord() {
      const last = groups[groups.length - 1];
      if (last === undefined || last === '/') return;
      push('/');
    },
    snapshot() {
      return { current: [...current], groups: [...groups] };
    },
  };
}
