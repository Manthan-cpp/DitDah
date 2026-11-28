export type PredictionErrorKind =
  | 'offline'
  | 'not-configured'
  | 'rate-limited'
  | 'timeout'
  | 'upstream'
  | 'invalid'
  | 'aborted';

/** Why a suggestion request failed, in terms the UI can explain. */
export class PredictionError extends Error {
  constructor(readonly kind: PredictionErrorKind) {
    super(`prediction failed: ${kind}`);
    this.name = 'PredictionError';
  }
}
