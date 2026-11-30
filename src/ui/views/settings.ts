import { createByokStore } from '../../adapters/llm/byok';
import { deviceStorage } from '../../adapters/storage/session-store';
import { DEFAULT_OUTPUT_UNIT_MS } from '../../core/haptics/schedule';
import type { MountContext } from './types';

const OUTPUT_UNITS = [200, 250, DEFAULT_OUTPUT_UNIT_MS, 300, 350, 400, 500] as const;
const RATES = [0.8, 0.9, 1, 1.1, 1.2] as const;

const note = (text: string): string => `<span class="setting__note">${text}</span>`;
const row = (name: string, value: string): string => `
  <div class="setting">
    <dt class="setting__name">${name}</dt>
    <dd class="setting__value">${value}</dd>
  </div>`;

const unitLabel = (u: number): string =>
  `${u} ms per dot${u === DEFAULT_OUTPUT_UNIT_MS ? ' (default)' : ''}, dash ${3 * u} ms`;

export const settingsView = (): string => `
  <h1 id="settings-title" tabindex="-1">Settings</h1>
  <p class="lede">Changes save on this device as you make them.</p>

  <div class="settings-grid">
    <section class="card setting-group" aria-labelledby="set-input">
      <h2 class="card__title" id="set-input">Input mode</h2>
      <dl class="setting-list">
        ${row('Keys', `Two keys: Dot and Dash${note('The most reliable mode, used by default.')}`)}
        ${row('One-key timing mode', `Off${note('Short press for dot, hold for dash. Planned for single-switch users.')}`)}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-timing">
      <h2 class="card__title" id="set-timing">Timing and haptics</h2>
      <dl class="setting-list">
        ${row(
          'Your tapping rhythm',
          `<span data-setting="rhythm">Not calibrated (default 150 ms per dot)</span>${note(
            'Learned from calibration, then refined as you tap.',
          )}
          <a class="btn btn--ghost" href="#/calibrate">Calibrate now</a>`,
        )}
        ${row(
          '<label for="set-output-unit">Reply vibration speed</label>',
          `<select class="field" id="set-output-unit" data-setting="output-unit">
            ${OUTPUT_UNITS.map((u) => `<option value="${u}">${unitLabel(u)}</option>`).join('')}
          </select>${note(
            'Slower than your tapping on purpose, so dots and dashes are easy to tell apart by touch. Separate from your tapping rhythm.',
          )}`,
        )}
        ${row(
          'Vibration support',
          `<span data-setting="vibration">Checking…</span>${note(
            'Not available in Safari on iPhone. A visual pulse is shown instead.',
          )}`,
        )}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-speech">
      <h2 class="card__title" id="set-speech">Speech</h2>
      <dl class="setting-list">
        ${row('Voice', `System default${note('Uses the voices built into your browser, preferring ones that work offline. Nothing is sent online.')}`)}
        ${row(
          '<label for="set-rate">Speaking rate</label>',
          `<select class="field" id="set-rate" data-setting="rate">
            ${RATES.map((r) => `<option value="${r}">${r === 1 ? '1.0 (normal)' : r.toFixed(1)}</option>`).join('')}
          </select>`,
        )}
        ${row(
          'Speak as words are decoded',
          `<label class="check"><input type="checkbox" data-setting="incremental" />
            <span>Speak each word as soon as it is decoded</span></label>${note(
              'Turn this off if you use phrase suggestions, so single letters are not spoken before a phrase is chosen. The finished message is then spoken once.',
            )}`,
        )}
        ${row('Uncertain words', `Marked with a dashed underline and a ? icon, and spoken a little lower and slower`)}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-predict">
      <h2 class="card__title" id="set-predict">Phrase prediction</h2>
      <dl class="setting-list">
        ${row(
          'Suggestions',
          `<span data-setting="predict-state">Off</span>${note(
            'Suggests up to three full phrases from a few letters. Nothing is said or sent until you tap one.',
          )}
          <button type="button" class="btn btn--ghost" data-action="predict-toggle" aria-expanded="false" aria-controls="consent-panel">Turn on phrase suggestions</button>
          <div class="notice m-panel" id="consent-panel" data-part="consent" role="group" aria-labelledby="consent-title">
            <h3 class="notice__title" id="consent-title">Before you turn this on</h3>
            <p>Suggestions send the letters decoded so far and your last few messages to Google's Gemini
            service, through this app's relay or through your own key. Your tap timing, rhythm, and
            settings never leave this device.</p>
            <p>On Google's free tier, Google may use what you send to improve its products, and people may
            read it. Do not use suggestions for private or sensitive information. In the EU,
            Switzerland, and the UK, Google applies its paid-service terms to the free tier as well.</p>
            <div class="notice__actions">
              <button type="button" class="btn btn--primary" data-action="consent-yes">I understand. Turn on.</button>
              <button type="button" class="btn btn--ghost" data-action="consent-no">Cancel</button>
            </div>
          </div>`,
        )}
        ${row(
          '<label for="set-byok">Your own Gemini API key</label>',
          `<input class="field" id="set-byok" type="password" autocomplete="off" spellcheck="false" data-part="byok" />
          <div class="notice__actions">
            <button type="button" class="btn btn--ghost" data-action="byok-save">Save key</button>
            <button type="button" class="btn btn--ghost" data-action="byok-clear">Remove key</button>
          </div>
          <span class="setting__note" data-setting="byok-state" aria-live="polite"></span>${note(
            "Optional. Saved only in this browser and sent only to Google. Without it, suggestions use this app's relay. A paid key may have different data terms.",
          )}`,
        )}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-motion">
      <h2 class="card__title" id="set-motion">Motion</h2>
      <dl class="setting-list">
        ${row('Animations', `Follows your system's reduced-motion setting${note('With reduced motion, screens fade instead of sliding or scaling.')}`)}
        ${row(
          'Always reduce motion',
          `<label class="check"><input type="checkbox" data-setting="reduce-motion" />
            <span>Reduce motion on every screen</span></label>${note('Applies even if your device setting is off.')}`,
        )}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-about">
      <h2 class="card__title" id="set-about">About and accessibility</h2>
      <p class="card__body">How DitDah works, its honest limits, the work it builds on, and the
      accessibility statement.</p>
      <a class="btn btn--ghost" href="#/about">About DitDah and accessibility</a>
    </section>
  </div>
`;

/** Bind the controls to the session. */
export function mountSettings(root: HTMLElement, ctx: MountContext): () => void {
  const win = root.ownerDocument.defaultView as Window;
  const { session } = ctx;
  const byok = ctx.services?.byok ?? createByokStore(deviceStorage());
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;

  const rhythm = q('[data-setting="rhythm"]');
  const unitSel = q<HTMLSelectElement>('[data-setting="output-unit"]');
  const vibration = q('[data-setting="vibration"]');
  const rateSel = q<HTMLSelectElement>('[data-setting="rate"]');
  const incremental = q<HTMLInputElement>('[data-setting="incremental"]');
  const reduceMotion = q<HTMLInputElement>('[data-setting="reduce-motion"]');
  const predictState = q('[data-setting="predict-state"]');
  const toggle = q<HTMLButtonElement>('[data-action="predict-toggle"]');
  const consent = q('[data-part="consent"]');
  const byokInput = q<HTMLInputElement>('[data-part="byok"]');
  const byokState = q('[data-setting="byok-state"]');

  const nearest = <T extends number>(list: readonly T[], v: number): T =>
    list.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best));

  const showByok = (): void => {
    const hint = byok.hint();
    byokState.textContent = hint
      ? `A key is saved on this device (ends in ${hint}).`
      : "No key saved. Suggestions use this app's relay.";
  };

  const render = (): void => {
    const { profile, prefs } = session.getState();
    rhythm.textContent = profile.calibrated
      ? `Calibrated: about ${Math.round(profile.unitMs)} ms per dot`
      : `Not calibrated (default ${Math.round(profile.unitMs)} ms per dot)`;
    unitSel.value = String(nearest(OUTPUT_UNITS, profile.outputUnitMs));
    rateSel.value = String(nearest(RATES, prefs.speechRate));
    incremental.checked = prefs.speakIncrementally;
    reduceMotion.checked = prefs.reduceMotion;
    predictState.textContent = prefs.predictionEnabled ? 'On' : 'Off';
    toggle.textContent = prefs.predictionEnabled
      ? 'Turn off phrase suggestions'
      : 'Turn on phrase suggestions';
    // The toggle only expands the notice while suggestions are off.
    if (prefs.predictionEnabled) toggle.removeAttribute('aria-expanded');
    else toggle.setAttribute('aria-expanded', String(consent.hasAttribute('data-shown')));
  };

  const hasVibrate =
    typeof (win.navigator as Navigator & { vibrate?: unknown }).vibrate === 'function';
  vibration.textContent = hasVibrate
    ? 'Available on this device'
    : 'Not available on this device (a visual pulse is shown instead)';

  const openConsent = (open: boolean): void => {
    consent.toggleAttribute('data-shown', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) q<HTMLButtonElement>('[data-action="consent-yes"]').focus();
    else toggle.focus();
  };

  unitSel.addEventListener('change', () =>
    session.dispatch({ type: 'profile/set', patch: { outputUnitMs: Number(unitSel.value) } }),
  );
  rateSel.addEventListener('change', () =>
    session.dispatch({ type: 'prefs/set', patch: { speechRate: Number(rateSel.value) } }),
  );
  reduceMotion.addEventListener('change', () =>
    session.dispatch({ type: 'prefs/set', patch: { reduceMotion: reduceMotion.checked } }),
  );
  incremental.addEventListener('change', () =>
    session.dispatch({ type: 'prefs/set', patch: { speakIncrementally: incremental.checked } }),
  );
  toggle.addEventListener('click', () => {
    if (session.getState().prefs.predictionEnabled) {
      session.dispatch({ type: 'prefs/set', patch: { predictionEnabled: false } });
    } else {
      openConsent(!consent.hasAttribute('data-shown'));
    }
  });
  q('[data-action="consent-yes"]').addEventListener('click', () => {
    session.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
    openConsent(false);
  });
  q('[data-action="consent-no"]').addEventListener('click', () => openConsent(false));
  consent.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape') openConsent(false);
  });
  q('[data-action="byok-save"]').addEventListener('click', () => {
    if (byok.set(byokInput.value)) {
      byokInput.value = '';
      showByok();
    } else {
      byokState.textContent = 'That does not look like an API key. Nothing was saved.';
    }
  });
  q('[data-action="byok-clear"]').addEventListener('click', () => {
    byok.clear();
    byokInput.value = '';
    showByok();
  });

  render();
  showByok();
  const off = session.subscribe(render);
  return off;
}
