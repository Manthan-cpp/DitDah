import { isDebugMode, mountDebugPanel } from '../components/debug-panel';
import { mountInputReadout } from '../components/input-readout';
import { mountMorseKeys } from '../components/morse-keys';
import type { MountContext } from './types';

export const talkView = (): string => `
  <div class="talk">
    <section class="talk__pane talk__pane--sender" aria-labelledby="talk-title">
      <h1 class="talk__title" id="talk-title" tabindex="-1">Conversation</h1>

      <div class="talk__history" aria-label="Message history">
        <div class="empty-state">
          <p class="empty-state__mark" aria-hidden="true">·−·· ·−·· </p>
          <p class="empty-state__title">No messages yet</p>
          <p class="empty-state__body">
            Tap Morse below. Decoding into words is coming next; for now you can see your raw
            dots and dashes and when each letter and word ends.
          </p>
        </div>
      </div>

      <div data-slot="readout"></div>
      <div data-slot="debug"></div>
      <div class="keys-dock" role="group" aria-label="Morse keys" data-slot="keys"></div>
    </section>

    <section class="talk__pane talk__pane--partner" aria-labelledby="partner-title">
      <h2 class="talk__title" id="partner-title">Partner view</h2>
      <div class="empty-state">
        <p class="empty-state__title">Waiting for the first message</p>
        <p class="empty-state__body">
          Decoded words show here as they are spoken. Replies typed here are sent back as
          vibration. Keep replies short: about 24 characters reads comfortably by touch.
        </p>
      </div>
    </section>
  </div>
`;

/** Wire the keys, readout, and (with `?debug`) the debug panel to the app input bus. */
export function mountTalk(root: HTMLElement, ctx: MountContext): () => void {
  const slot = (name: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(`[data-slot="${name}"]`);
    if (!el) throw new Error(`Talk view is missing its "${name}" slot`);
    return el;
  };
  const win = root.ownerDocument.defaultView;
  // The silence deadlines use the user's calibrated unit.
  const readout = mountInputReadout(slot('readout'), {
    bus: ctx.inputBus,
    unitMs: ctx.profile.load().unitMs,
  });
  const debug =
    win && isDebugMode(win.location.search)
      ? mountDebugPanel(slot('debug'), { bus: ctx.inputBus })
      : null;
  const detachKeys = mountMorseKeys(slot('keys'), {
    publish: (event) => ctx.inputBus.publish(event),
    onPressStart: (_id, now) => readout.pressStarted(now),
    onPressEnd: (id, outcome, now) => {
      if (outcome.kind !== 'discarded') return;
      readout.pressCancelled(now);
      debug?.discarded(id, outcome.reason, now);
    },
  });

  return () => {
    detachKeys();
    debug?.unmount();
    readout.unmount();
  };
}
