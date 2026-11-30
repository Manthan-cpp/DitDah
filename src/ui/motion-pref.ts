import type { SessionStore } from '../adapters/storage/session-store';

/**
 * "Always reduce motion". When on, <html data-motion="reduce"> applies the same central override
 * as the system's prefers-reduced-motion setting (see motion.css), so one switch covers every
 * component. The system setting keeps working on its own when this is off.
 */
export function bindMotionPreference(doc: Document, session: SessionStore): () => void {
  const apply = (): void => {
    if (session.getState().prefs.reduceMotion) doc.documentElement.dataset.motion = 'reduce';
    else delete doc.documentElement.dataset.motion;
  };
  apply();
  let last = session.getState().prefs.reduceMotion;
  return session.subscribe((state) => {
    if (state.prefs.reduceMotion === last) return;
    last = state.prefs.reduceMotion;
    apply();
  });
}
