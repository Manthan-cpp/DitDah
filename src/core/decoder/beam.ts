import { UNKNOWN_CHAR } from '../codec/text-codec';
import { childOf, TRIE_ROOT, type TrieNode } from '../codec/trie';
import type { BoundaryCandidate, SymbolCandidate } from '../normalizer/bands';
import type { NormalizedPress } from '../normalizer/normalizer';
import type { CharLm } from './char-lm';

/**
 * Beam search over the ITU trie, scoring each path by
 *   S = lambdaTiming * log P(timing) + lambdaLm * log P_LM(text).
 *
 * - Valid-prefix pruning: a symbol that steps off the trie, an intra gap after a node with no
 *   children, or a letter end on a node with no character all leave the valid path. They are not
 *   dropped outright: they continue as an "invalid letter" hypothesis with a heavy penalty and
 *   decode to UNKNOWN_CHAR, so decoding can always recover and never returns nothing.
 * - Word-boundary collapse: when a gap is confidently a word gap (or input ends), the beam
 *   collapses to its best path and the word is committed with a confidence score. This keeps the
 *   beam bounded per word, no matter how long the message is.
 */

export interface BeamOptions {
  lm: CharLm;
  beamWidth?: number;
  lambdaTiming?: number;
  lambdaLm?: number;
  /** A gap whose word probability reaches this commits the word. */
  commitWordP?: number;
  lowConfidenceThreshold?: number;
  /** Log penalty for leaving the valid trie (an unknown letter). */
  invalidLogPenalty?: number;
}

/** Defaults; lambdaLm chosen on the dev corpus (docs/tuning.md). */
export const BEAM_DEFAULTS = Object.freeze({
  beamWidth: 3,
  lambdaTiming: 1,
  lambdaLm: 0.3,
  commitWordP: 0.8,
  lowConfidenceThreshold: 0.6,
  invalidLogPenalty: Math.log(1e-4),
});

export interface DecodedWord {
  readonly text: string;
  /**
   * 0..1: the winning path's share of the beam (softmax over scores) times the probability of
   * the least certain timing decision in the word. Conservative on purpose: one coin-flip gap is
   * enough to flag the word for the partner to check.
   */
  readonly confidence: number;
  readonly lowConfidence: boolean;
}

export interface DecodeStep {
  readonly symbols: readonly SymbolCandidate[];
  /** Boundary after this press. The final step's boundary is implied (end of input = word). */
  readonly boundaryAfter: readonly BoundaryCandidate[] | null;
}

interface Hyp {
  readonly committed: string; // full text so far, words separated by spaces
  readonly word: string; // letters of the current word
  readonly node: TrieNode | null; // null = invalid letter in progress
  readonly seq: string;
  readonly timing: number;
  readonly lm: number;
  readonly wordMinLogP: number; // least certain timing decision in the current word
  readonly endedWord: boolean; // last boundary was a word boundary
}

export interface BeamDecoder {
  pushSymbol(candidates: readonly SymbolCandidate[]): void;
  /** Returns the words committed by this boundary (usually none or one). */
  pushBoundary(candidates: readonly BoundaryCandidate[]): DecodedWord[];
  /** End of input: commits the word in progress, if any. */
  flush(): DecodedWord[];
  /**
   * Best guess of the whole text so far, including the word in progress and ending the letter
   * in progress. Does not change the decoder. Unknown letters are left out.
   */
  peek(): string;
  readonly words: readonly DecodedWord[];
}

export function createBeamDecoder(options: BeamOptions): BeamDecoder {
  const cfg = { ...BEAM_DEFAULTS, ...options };
  const { lm } = cfg;
  const score = (h: Hyp): number => cfg.lambdaTiming * h.timing + cfg.lambdaLm * h.lm;
  const fresh = (committed: string, timing = 0, lmScore = 0): Hyp => ({
    committed,
    word: '',
    node: TRIE_ROOT,
    seq: '',
    timing,
    lm: lmScore,
    wordMinLogP: 0,
    endedWord: false,
  });
  let beam: Hyp[] = [fresh('')];
  const words: DecodedWord[] = [];

  const keep = (cands: Hyp[]): Hyp[] => {
    const best = new Map<string, Hyp>();
    for (const h of cands) {
      const key = `${h.committed}|${h.word}|${h.node ? h.seq : `!${h.seq}`}|${h.endedWord}`;
      const prev = best.get(key);
      if (!prev || score(h) > score(prev)) best.set(key, h);
    }
    return [...best.values()].sort((a, b) => score(b) - score(a)).slice(0, cfg.beamWidth);
  };

  const endLetter = (h: Hyp): Hyp => {
    const char = h.node?.char ?? null;
    const history = h.committed + h.word;
    if (char === null) {
      return {
        ...h,
        word: h.word + UNKNOWN_CHAR,
        node: TRIE_ROOT,
        seq: '',
        timing: h.node ? h.timing + cfg.invalidLogPenalty : h.timing,
        lm: h.lm + lm.logProb(history, UNKNOWN_CHAR),
      };
    }
    return {
      ...h,
      word: h.word + char,
      node: TRIE_ROOT,
      seq: '',
      lm: h.lm + lm.logProb(history, char),
    };
  };

  /** Text already emitted as committed words. */
  let emitted = '';

  /**
   * Collapse the beam to its best word-final path and emit every word added since the last
   * commit (a weak word gap can leave more than one word pending).
   */
  const commit = (): DecodedWord[] => {
    const ended = beam.filter((h) => h.endedWord);
    const sorted = [...(ended.length ? ended : beam)].sort((a, b) => score(b) - score(a));
    const top = sorted[0];
    if (!top) return [];
    const scores = sorted.map(score);
    const max = scores[0] as number;
    const share = 1 / scores.reduce((a, s) => a + Math.exp(s - max), 0);
    const weakest = Math.exp(top.wordMinLogP);
    const newText = top.committed.slice(emitted.length).trim();
    emitted = top.committed;
    beam = [fresh(top.committed, top.timing, top.lm)];
    const out: DecodedWord[] = [];
    for (const text of newText.split(' ').filter(Boolean)) {
      let confidence = share * weakest;
      if (text.includes(UNKNOWN_CHAR)) confidence = Math.min(confidence, 0.3);
      out.push({ text, confidence, lowConfidence: confidence < cfg.lowConfidenceThreshold });
    }
    words.push(...out);
    return out;
  };

  const endWord = (h: Hyp): Hyp => ({
    ...h,
    committed: `${h.committed}${h.word} `,
    word: '',
    lm: h.lm + lm.logProb(h.committed + h.word, ' '),
    endedWord: true,
  });

  return {
    pushSymbol(candidates) {
      const next: Hyp[] = [];
      for (const h of beam) {
        for (const { symbol, p } of candidates) {
          const lp = Math.log(p);
          const child = h.node ? childOf(h.node, symbol) : null;
          next.push({
            ...h,
            node: child,
            seq: h.seq + symbol,
            timing: h.timing + lp + (h.node && !child ? cfg.invalidLogPenalty : 0),
            wordMinLogP: Math.min(h.wordMinLogP, lp),
            endedWord: false,
          });
        }
      }
      beam = keep(next);
    },
    pushBoundary(candidates) {
      const next: Hyp[] = [];
      for (const h of beam) {
        for (const { boundary, p } of candidates) {
          const lp = Math.log(p);
          const step = { ...h, timing: h.timing + lp, wordMinLogP: Math.min(h.wordMinLogP, lp) };
          if (boundary === 'intra') {
            // Continue the letter only if the trie can still grow from here.
            if (step.node && !step.node.dot && !step.node.dash) continue;
            next.push(step);
          } else if (boundary === 'letter') {
            next.push(endLetter(step));
          } else {
            next.push(endWord(endLetter(step)));
          }
        }
      }
      beam = keep(next.length ? next : beam);
      const pWord = candidates.find((c) => c.boundary === 'word')?.p ?? 0;
      return pWord >= cfg.commitWordP ? commit() : [];
    },
    flush() {
      beam = beam.map((h) => (h.seq || h.word ? endWord(endLetter(h)) : { ...h, endedWord: true }));
      return commit();
    },
    peek() {
      const best = beam
        .map((h) => (h.seq ? endLetter(h) : h))
        .sort((a, c) => score(c) - score(a))[0];
      return best ? (best.committed + best.word).replaceAll(UNKNOWN_CHAR, '').trim() : '';
    },
    get words() {
      return words;
    },
  };
}

/** Steps for the decoder from normalized presses: each press plus the gap after it. */
export function stepsFromPresses(presses: readonly NormalizedPress[]): DecodeStep[] {
  return presses.map((p, i) => ({
    symbols: p.symbols,
    boundaryAfter: presses[i + 1]?.gapBefore ?? null,
  }));
}

/** Decode a complete stream. */
export function beamDecode(
  steps: readonly DecodeStep[],
  options: BeamOptions,
): { text: string; words: DecodedWord[] } {
  const d = createBeamDecoder(options);
  for (const s of steps) {
    d.pushSymbol(s.symbols);
    if (s.boundaryAfter) d.pushBoundary(s.boundaryAfter);
  }
  d.flush();
  const words = [...d.words];
  return { text: words.map((w) => w.text).join(' '), words };
}
