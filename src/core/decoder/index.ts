import { type CharLm, createCharLm, type LmModel } from './char-lm';
import model from './lm-model.json';

export * from './beam';
export * from './char-lm';

/** The bundled, offline character LM (built by `npm run build:lm`). */
export const DEFAULT_LM: CharLm = createCharLm(model as LmModel);
