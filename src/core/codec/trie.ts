import { MORSE_TABLE } from './char-table';
import type { DecodeResult, MorseSymbol } from './types';

/** Binary decoding trie: dot is the left branch, dash the right. Built once from the table. */
export interface TrieNode {
  readonly char: string | null;
  readonly dot: TrieNode | null;
  readonly dash: TrieNode | null;
}

interface MutableNode {
  char: string | null;
  dot: MutableNode | null;
  dash: MutableNode | null;
}

function buildTrie(): TrieNode {
  const root: MutableNode = { char: null, dot: null, dash: null };
  for (const [char, code] of Object.entries(MORSE_TABLE)) {
    let node = root;
    for (const s of code) {
      const key = s === '.' ? 'dot' : 'dash';
      node[key] ??= { char: null, dot: null, dash: null };
      node = node[key];
    }
    if (node.char !== null)
      throw new Error(`Duplicate Morse code ${code} for ${node.char} and ${char}`);
    node.char = char;
  }
  const freeze = (n: MutableNode): TrieNode =>
    Object.freeze({
      char: n.char,
      dot: n.dot ? freeze(n.dot) : null,
      dash: n.dash ? freeze(n.dash) : null,
    });
  return freeze(root);
}

/** Root of the decoding trie (a pure derivation of MORSE_TABLE; immutable). */
export const TRIE_ROOT: TrieNode = buildTrie();

/** One trie step. O(1). */
export function childOf(node: TrieNode, symbol: MorseSymbol): TrieNode | null {
  return symbol === '.' ? node.dot : node.dash;
}

/** Walk a symbol sequence from the root; null if it leaves the trie. O(k). */
export function walk(sequence: string): TrieNode | null {
  let node: TrieNode | null = TRIE_ROOT;
  for (const s of sequence) {
    if (s !== '.' && s !== '-') return null;
    node = childOf(node, s);
    if (!node) return null;
  }
  return node;
}

/** Decode one letter's sequence. Unknown sequences return the sentinel; never throws. */
export function decodeLetter(sequence: string): DecodeResult {
  const node = sequence.length > 0 ? walk(sequence) : null;
  const char = node?.char ?? null;
  return char === null
    ? { char: null, valid: false, rawSequence: sequence }
    : { char, valid: true, rawSequence: sequence };
}
