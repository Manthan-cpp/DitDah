import type { InputEvent } from '../input/types';
import {
  createNormalizer,
  type Normalizer,
  type NormalizerOptions,
} from '../normalizer/normalizer';
import { type BeamOptions, createBeamDecoder, type DecodedWord } from './beam';

/**
 * Live decoding: presses go in one at a time, committed words come out. This is the streaming
 * form of normalizer -> beam search that the evaluation harness runs over whole recordings.
 *
 * Each press is classified by the normalizer (which learns the user's unit and is never reset
 * between messages), the gap before it is fed to the beam as a boundary, and the press itself as
 * a symbol. The last word of a message has no following press, so silence or the end of the
 * message must flush it explicitly.
 */

export interface StreamingDecoderOptions {
  beam: BeamOptions;
  normalizer?: NormalizerOptions;
}

export interface StreamingDecoder {
  /** Feed one press. Returns words that this press's preceding gap completed. */
  push(event: InputEvent): DecodedWord[];
  /** The silence after the last press reached a letter or word deadline. */
  silence(kind: 'letter' | 'word'): DecodedWord[];
  /** Commit the word in progress (end of message). */
  finish(): DecodedWord[];
  /** Start a new message. Keeps the learned unit. */
  reset(): void;
  /** Best guess of the message so far, for suggestions. Does not change the decoder. */
  peek(): string;
  readonly unitMs: number;
  /** Presses seen since the last reset. */
  readonly taps: number;
}

export function createStreamingDecoder(options: StreamingDecoderOptions): StreamingDecoder {
  const normalizer: Normalizer = createNormalizer(options.normalizer);
  let beam = createBeamDecoder(options.beam);
  // After a flush or reset the next press's gap is measured from the previous message, so it is
  // not a boundary inside the new one.
  let skipNextGap = true;
  let taps = 0;

  return {
    push(event) {
      const press = normalizer.push(event);
      taps += 1;
      let committed: DecodedWord[] = [];
      if (press.gapBefore && !skipNextGap) committed = beam.pushBoundary(press.gapBefore);
      skipNextGap = false;
      beam.pushSymbol(press.symbols);
      return committed;
    },
    silence(kind) {
      if (kind !== 'word') return [];
      skipNextGap = true;
      return beam.flush();
    },
    finish() {
      skipNextGap = true;
      return beam.flush();
    },
    reset() {
      beam = createBeamDecoder(options.beam);
      skipNextGap = true;
      taps = 0;
    },
    peek: () => beam.peek(),
    get unitMs() {
      return normalizer.unitMs;
    },
    get taps() {
      return taps;
    },
  };
}
