import { SUPPORTED_CHARS } from '../codec/char-table';

/**
 * Character trigram language model with interpolated Witten-Bell smoothing. Trained offline from
 * lm-corpus.txt by scripts/build-lm.ts; the JSON asset holds raw counts and ships with the app,
 * so scoring is fully offline (Law 6). Probabilities are derived once at load (immutable tables).
 */

export const LM_ORDER = 3;
/** Start-of-utterance padding symbol (not a real character). */
export const LM_PAD = '^';
/** Every character the LM can score: the codec's characters plus the word separator. */
export const LM_VOCAB: readonly string[] = Object.freeze([...SUPPORTED_CHARS, ' ']);

export interface LmModel {
  version: number;
  order: number;
  lines: number;
  /** context (length 0 .. order-1) -> next char -> count */
  counts: Record<string, Record<string, number>>;
}

export interface CharLm {
  /** Natural-log probability of `char` following `history` (only the last order-1 chars matter). */
  logProb(history: string, char: string): number;
  readonly order: number;
}

export function createCharLm(model: LmModel): CharLm {
  const V = LM_VOCAB.length;
  const index = new Map(LM_VOCAB.map((c, i) => [c, i]));
  const uniformLog = Math.log(1 / V);
  const tables = new Map<string, Float64Array>(); // context -> probabilities (not logs)

  const build = (ctx: string): Float64Array => {
    const cached = tables.get(ctx);
    if (cached) return cached;
    const lower = ctx.length === 0 ? null : build(ctx.slice(1));
    const row = model.counts[ctx];
    const probs = new Float64Array(V);
    if (!row) {
      for (let i = 0; i < V; i++) probs[i] = lower ? (lower[i] as number) : 1 / V;
    } else {
      const total = Object.values(row).reduce((a, b) => a + b, 0);
      const types = Object.keys(row).length;
      for (let i = 0; i < V; i++) {
        const c = LM_VOCAB[i] as string;
        const base = lower ? (lower[i] as number) : 1 / V;
        probs[i] = ((row[c] ?? 0) + types * base) / (total + types);
      }
    }
    tables.set(ctx, probs);
    return probs;
  };
  for (const ctx of Object.keys(model.counts)) build(ctx);
  const logTables = new Map([...tables].map(([k, p]) => [k, Float64Array.from(p, Math.log)]));

  const order = model.order;
  // Longest known context for each (padded) history tail, found once and reused. The result only
  // depends on the immutable tables above, so memoizing it cannot change any score.
  const resolved = new Map<string, Float64Array | null>();
  const resolve = (padded: string): Float64Array | null => {
    const hit = resolved.get(padded);
    if (hit !== undefined) return hit;
    let found: Float64Array | null = null;
    for (let k = order - 1; k >= 0 && !found; k--) {
      found = logTables.get(padded.slice(padded.length - k)) ?? null;
    }
    resolved.set(padded, found);
    return found;
  };
  return {
    order,
    logProb(history, char) {
      const i = index.get(char);
      if (i === undefined) return uniformLog;
      // Only the last order-1 characters matter; pad short histories with the start symbol.
      const tail = history.slice(-(order - 1));
      const padded =
        tail.length === order - 1 ? tail : LM_PAD.repeat(order - 1 - tail.length) + tail;
      const t = resolve(padded);
      return t ? (t[i] as number) : uniformLog;
    },
  };
}
