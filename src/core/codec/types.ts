import type { MorseSymbol } from '../input/types';

export type { MorseSymbol } from '../input/types';

export type Boundary = 'intra' | 'letter' | 'word';

/** Result of looking up one letter's symbol sequence in the trie. */
export interface DecodeResult {
  readonly char: string | null;
  readonly valid: boolean;
  readonly rawSequence: string;
}

/** A press classified as a symbol, plus the boundary implied by the gap after it. */
export interface Classification {
  readonly symbol: MorseSymbol;
  readonly boundary: Boundary;
}

/** A press of `duration` followed by a silence of `gap` (units for ideal timing, ms once scaled). */
export interface TimingElement {
  readonly duration: number;
  readonly gap: number;
}

export interface EncodeReport {
  readonly morse: string;
  /** Characters absent from the table, in the order encountered. */
  readonly skipped: readonly string[];
}

export interface DecodeReport {
  /** Unknown letters appear as UNKNOWN_CHAR (U+FFFD); nothing is omitted. */
  readonly text: string;
  /** Sentinel results for every unknown letter, in order. */
  readonly invalid: readonly DecodeResult[];
}
