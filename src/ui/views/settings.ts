import type { MountContext } from './types';

const setting = (name: string, value: string, note = ''): string => `
  <div class="setting">
    <dt class="setting__name">${name}</dt>
    <dd class="setting__value">${value}${note ? `<span class="setting__note">${note}</span>` : ''}</dd>
  </div>`;

export const settingsView = (): string => `
  <h1 id="settings-title" tabindex="-1">Settings</h1>
  <p class="lede">These are the defaults. Controls for changing them are being added.</p>

  <div class="settings-grid">
    <section class="card setting-group" aria-labelledby="set-input">
      <h2 class="card__title" id="set-input">Input mode</h2>
      <dl class="setting-list">
        ${setting('Keys', 'Two keys: Dot and Dash', 'The most reliable mode, used by default.')}
        ${setting('One-key timing mode', 'Off', 'Short press for dot, hold for dash. Planned for single-switch users.')}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-timing">
      <h2 class="card__title" id="set-timing">Timing and haptics</h2>
      <dl class="setting-list">
        ${setting('Your tapping rhythm', '<span data-setting="rhythm">Not calibrated (default 150 ms per dot)</span>', 'Learned from calibration, then refined as you tap. <a href="#/calibrate">Calibrate now</a>.')}
        ${setting('Reply vibration speed', '250 ms per dot', 'Slower than input on purpose, so dots and dashes are easy to tell apart by touch.')}
        ${setting('Vibration support', 'Depends on your device', 'Not available in Safari on iPhone. A visual pulse is shown instead.')}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-speech">
      <h2 class="card__title" id="set-speech">Speech</h2>
      <dl class="setting-list">
        ${setting('Voice', 'System default', 'Uses the voices built into your browser. Nothing is sent online.')}
        ${setting('Speaking rate', '1.0 (normal)')}
        ${setting('Uncertain words', 'Marked with a dashed underline and an icon')}
      </dl>
    </section>

    <section class="card setting-group" aria-labelledby="set-predict">
      <h2 class="card__title" id="set-predict">Phrase prediction</h2>
      <dl class="setting-list">
        ${setting('Suggestions', 'Off', 'Suggests up to three full phrases from a few letters. Nothing is said or sent until you accept one.')}
        ${setting('Your own Gemini API key', 'Not set', 'Optional. Stored only on this device.')}
      </dl>
      <p class="privacy-note">
        <span class="privacy-note__icon" aria-hidden="true">!</span>
        When suggestions are on, your decoded text and recent messages are sent to Google Gemini.
        Your tap timing never leaves this device. Google's free-tier terms may allow it to use
        requests to improve its products.
      </p>
    </section>

    <section class="card setting-group" aria-labelledby="set-motion">
      <h2 class="card__title" id="set-motion">Motion</h2>
      <dl class="setting-list">
        ${setting('Animations', "Follows your system's reduced-motion setting", 'With reduced motion, screens fade instead of sliding or scaling.')}
        ${setting('Always reduce motion', 'Off')}
      </dl>
    </section>
  </div>
`;

/** Show the stored rhythm. */
export function mountSettings(root: HTMLElement, ctx: MountContext): () => void {
  const el = root.querySelector('[data-setting="rhythm"]');
  const p = ctx.profile.load();
  if (el) {
    el.textContent = p.calibrated
      ? `Calibrated: about ${Math.round(p.unitMs)} ms per dot`
      : `Not calibrated (default ${Math.round(p.unitMs)} ms per dot)`;
  }
  return () => {};
}
