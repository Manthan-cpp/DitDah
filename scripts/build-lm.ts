/**
 * Offline training for the character n-gram LM. Reads src/core/decoder/lm-corpus.txt and writes
 * src/core/decoder/lm-model.json (counts only; smoothing happens at load time). Run with
 * `npm run build:lm`. Deterministic: same corpus, same output.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { normalize } from '../src/core/codec/text-codec';
import { LM_ORDER, LM_PAD, LM_VOCAB, type LmModel } from '../src/core/decoder/char-lm';

const src = 'src/core/decoder/lm-corpus.txt';
const out = 'src/core/decoder/lm-model.json';
const vocab = new Set(LM_VOCAB);

const lines = readFileSync(src, 'utf8')
  .split(/\r?\n/)
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => [...normalize(l)].filter((c) => vocab.has(c)).join(''))
  .filter(Boolean);

const counts: Record<string, Record<string, number>> = {};
for (const line of lines) {
  const padded = `${LM_PAD.repeat(LM_ORDER - 1) + line} `;
  for (let i = LM_ORDER - 1; i < padded.length; i++) {
    const c = padded[i] as string;
    for (let k = 0; k < LM_ORDER; k++) {
      const ctx = padded.slice(i - k, i);
      const row = counts[ctx] ?? {};
      counts[ctx] = row;
      row[c] = (row[c] ?? 0) + 1;
    }
  }
}

const sorted = Object.fromEntries(
  Object.keys(counts)
    .sort()
    .map((ctx) => [ctx, Object.fromEntries(Object.entries(counts[ctx] ?? {}).sort())]),
);
const model: LmModel = { version: 1, order: LM_ORDER, lines: lines.length, counts: sorted };
const json = JSON.stringify(model);
writeFileSync(out, `${json}\n`);
console.log(
  `lm-model.json: ${lines.length} lines, ${Object.keys(sorted).length} contexts, ${(json.length / 1024).toFixed(1)} KB`,
);
