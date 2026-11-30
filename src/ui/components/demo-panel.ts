import type { SessionStore } from '../../adapters/storage/session-store';
import type { Telemetry } from '../telemetry';

/** Demo tools are on when the page URL has `?demo` before the hash, e.g. `/?demo#/talk`. */
export function isDemoMode(search: string): boolean {
  return new URLSearchParams(search).has('demo');
}

export interface DemoPanelOptions {
  session: SessionStore;
  /** Present on the tapping side only; the partner side has no decoder to report on. */
  telemetry: Telemetry | null;
}

const ms = (n: number | null): string => (n === null ? '—' : `${n.toFixed(2)} ms`);

/**
 * Demo tools. They add visibility and control around the real pipeline (nothing is mocked and
 * there is no second code path): a telemetry overlay, a blindfold switch that silences audio on
 * the tapping device, and a confirmed reset between takes.
 */
export function mountDemoPanel(container: HTMLElement, options: DemoPanelOptions): () => void {
  const { session, telemetry } = options;
  container.innerHTML = `
    <section class="demo" aria-label="Demo tools">
      <h2 class="demo__title">Demo tools</h2>
      ${
        telemetry
          ? `<label class="check"><input type="checkbox" data-part="show-telemetry" checked />
              <span>Show live telemetry</span></label>
            <dl class="telemetry" data-part="telemetry">
              <div class="telemetry__row"><dt>Tapping unit (û)</dt><dd data-t="unit">—</dd></div>
              <div class="telemetry__row"><dt>Latest word</dt><dd data-t="word">—</dd></div>
              <div class="telemetry__row"><dt>Decoder latency</dt><dd data-t="latency">—</dd></div>
              <div class="telemetry__row"><dt>Taps saved</dt><dd data-t="saved">0</dd></div>
            </dl>`
          : ''
      }
      <label class="check"><input type="checkbox" data-part="blindfold" />
        <span>Blindfold test: silence audio on the tapping device</span></label>
      <p class="demo__hint">Only vibration and the on-screen pulse stay on, so a blindfolded person feels the reply.</p>
      <button type="button" class="btn btn--ghost" data-action="reset" aria-expanded="false" aria-controls="demo-reset-panel">Reset demo…</button>
      <div class="notice m-panel" id="demo-reset-panel" data-part="confirm" role="group" aria-labelledby="demo-reset-title">
        <h3 class="notice__title" id="demo-reset-title">Clear this conversation?</h3>
        <p>This removes every message and the message being tapped, here and in the linked tab. Settings are kept.</p>
        <label class="check"><input type="checkbox" data-part="keep-cal" checked />
          <span>Keep my calibrated rhythm</span></label>
        <div class="notice__actions">
          <button type="button" class="btn btn--primary" data-action="reset-yes">Clear conversation</button>
          <button type="button" class="btn btn--ghost" data-action="reset-no">Cancel</button>
        </div>
      </div>
      <p class="visually-hidden" aria-live="polite" data-part="live"></p>
    </section>`;
  const q = <T extends HTMLElement>(sel: string): T => container.querySelector(sel) as T;
  const blindfold = q<HTMLInputElement>('[data-part="blindfold"]');
  const live = q('[data-part="live"]');
  const confirm = q('[data-part="confirm"]');
  const resetBtn = q<HTMLButtonElement>('[data-action="reset"]');
  const keepCal = q<HTMLInputElement>('[data-part="keep-cal"]');

  const savedTotal = (): number =>
    session.getState().turns.reduce((n, t) => n + (t.tapsSaved ?? 0), 0);
  const renderTelemetry = (): void => {
    if (!telemetry) return;
    const t = telemetry.get();
    q('[data-t="unit"]').textContent = t.unitMs === null ? '—' : `${Math.round(t.unitMs)} ms`;
    q('[data-t="word"]').textContent =
      t.lastWord === null
        ? '—'
        : `${t.lastWord}${t.lastConfidence === null ? '' : ` (${Math.round(t.lastConfidence * 100)}% sure)`}`;
    q('[data-t="latency"]').textContent =
      t.lastDecodeMs === null ? '—' : `last ${ms(t.lastDecodeMs)}, slowest ${ms(t.worstDecodeMs)}`;
    q('[data-t="saved"]').textContent = String(savedTotal());
  };
  const renderBlindfold = (): void => {
    blindfold.checked = session.getState().demo.blindfold;
  };
  renderTelemetry();
  renderBlindfold();

  const openConfirm = (open: boolean): void => {
    confirm.toggleAttribute('data-shown', open);
    resetBtn.setAttribute('aria-expanded', String(open));
    (open ? q<HTMLButtonElement>('[data-action="reset-no"]') : resetBtn).focus();
  };

  q('[data-part="show-telemetry"]')?.addEventListener('change', (e) => {
    q('[data-part="telemetry"]').hidden = !(e.target as HTMLInputElement).checked;
  });
  blindfold.addEventListener('change', () => {
    session.dispatch({ type: 'demo/set', patch: { blindfold: blindfold.checked } });
    live.textContent = blindfold.checked
      ? 'Blindfold test on. Sound is off on this device. Vibration and the pulse still play.'
      : 'Blindfold test off. Sound is back on.';
  });
  resetBtn.addEventListener('click', () => openConfirm(!confirm.hasAttribute('data-shown')));
  q('[data-action="reset-no"]').addEventListener('click', () => openConfirm(false));
  q('[data-action="reset-yes"]').addEventListener('click', () => {
    // The Talk screen reacts to the reset (new decoder, fresh telemetry), here and in a linked tab.
    session.dispatch({ type: 'session/reset', keepCalibration: keepCal.checked });
    openConfirm(false);
    live.textContent = 'Demo reset. Ready for a new take.';
  });
  confirm.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape') openConfirm(false);
  });

  const offTelemetry = telemetry?.subscribe(renderTelemetry);
  const offSession = session.subscribe(() => {
    renderBlindfold();
    renderTelemetry();
  });
  return () => {
    offTelemetry?.();
    offSession();
    container.innerHTML = '';
  };
}
