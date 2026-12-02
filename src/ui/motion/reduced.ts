/**
 * One answer to "should this move?": the system setting or the app's "Always reduce motion"
 * (`<html data-motion="reduce">`, set by motion-pref.ts). Read it at the moment of animating;
 * both can change while the page is open.
 */
export function motionReduced(doc: Document): boolean {
  if (doc.documentElement.dataset.motion === 'reduce') return true;
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Calls `onChange` when either reduced-motion source changes. Returns a cleanup. */
export function watchReducedMotion(doc: Document, onChange: () => void): () => void {
  const query = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  query?.addEventListener?.('change', onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => {
    query?.removeEventListener?.('change', onChange);
    observer.disconnect();
  };
}
