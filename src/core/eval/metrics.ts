/** Levenshtein edit distance over any sequence. */
export function editDistance<T>(a: readonly T[], b: readonly T[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(
        (prev[j] as number) + 1,
        (cur[j - 1] as number) + 1,
        (prev[j - 1] as number) + cost,
      );
    }
    prev = cur;
  }
  return prev[b.length] as number;
}

/** Character error rate: edit distance / reference length. */
export function charErrorRate(reference: string, hypothesis: string): number {
  return reference.length ? editDistance([...reference], [...hypothesis]) / reference.length : 0;
}

const words = (s: string): string[] => s.split(' ').filter(Boolean);

/** Word error rate: word-level edit distance / reference word count. */
export function wordErrorRate(reference: string, hypothesis: string): number {
  const r = words(reference);
  return r.length ? editDistance(r, words(hypothesis)) / r.length : 0;
}
