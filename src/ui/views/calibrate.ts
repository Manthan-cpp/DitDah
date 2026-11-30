import { type Clock, monotonicNow } from '../../adapters/clock';
import { createEventBus, createGapTracker, type InputEvent } from '../../core/input';
import {
  CALIBRATION_STEPS,
  type CalibrationSamples,
  EMPTY_SAMPLES,
  estimateUnit,
  evaluateAttempt,
  mergeSamples,
} from '../../core/normalizer';
import { mountMorseKeys } from '../components/morse-keys';
import type { MountContext } from './types';

const TOTAL = CALIBRATION_STEPS.length;
const glyphs = (code: string): string => [...code].map((s) => (s === '.' ? '·' : '−')).join(' ');
const spoken = (code: string): string =>
  [...code].map((s) => (s === '.' ? 'dot' : s === '-' ? 'dash' : 'unknown')).join(' ');

/**
 * Silence that ends one calibration attempt. Calibration cannot assume the user's rhythm yet,
 * so the letter is considered finished after a generous pause: 3 units of 400 ms = 1.2 s.
 */
export const CALIBRATION_SILENCE_UNIT_MS = 400;
/** After this many misses on one letter, offer to skip it. */
export const MISSES_BEFORE_SKIP_OFFER = 2;

export const calibrateView = (): string => `
  <div class="calibrate">
    <p class="eyebrow" data-part="eyebrow">Step 1 of ${TOTAL}</p>
    <h1 class="calibrate__title" id="calibrate-title" tabindex="-1">Learn your rhythm</h1>

    <ol class="progress" aria-label="Calibration progress" data-part="progress">
      ${CALIBRATION_STEPS.map(
        (s, i) =>
          `<li class="progress__step"${i === 0 ? ' aria-current="step"' : ''}><span class="visually-hidden">Step ${i + 1}: ${s.letter}</span></li>`,
      ).join('')}
    </ol>

    <div class="calibrate__skip">
      <button type="button" class="btn btn--ghost btn--block" data-action="skip" aria-describedby="skip-help">
        Skip calibration (use default timing)
      </button>
      <p class="calibrate__help" id="skip-help">
        Uses a standard rhythm of 150 ms per dot. You can calibrate later from this page.
      </p>
    </div>

    <div class="calibrate__stage" data-part="stage"></div>

    <p class="calibrate__entered">
      <span class="calibrate__entered-label">You tapped:</span>
      <span class="calibrate__entered-value" data-part="entered">nothing yet</span>
    </p>
    <p class="calibrate__feedback" data-part="feedback"></p>
    <p class="visually-hidden" aria-live="polite" data-part="live"></p>

    <div class="keys-dock" role="group" aria-label="Morse keys" data-slot="keys"></div>
  </div>
`;

export interface CalibrationDeps {
  now?: Clock;
  raf?: (cb: () => void) => number;
  cancelRaf?: (id: number) => void;
  /** Delay before removing a card that has faded out. */
  setTimer?: (cb: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
  haptic?: () => boolean;
}

/**
 * Guided calibration: tap E, I, S (dot-heavy) and T, M, O (dash-heavy), one letter per step.
 * Matching attempts contribute press and pause timings; the unit is their median. A wrong
 * attempt is simply retried, and after two misses the step can be skipped, so nobody is trapped.
 */
export function mountCalibrate(
  root: HTMLElement,
  ctx: MountContext,
  deps: CalibrationDeps = {},
): () => void {
  const win = root.ownerDocument.defaultView;
  if (!win) throw new Error('calibration needs a window');
  const {
    now = monotonicNow,
    raf = (cb) => win.requestAnimationFrame(cb),
    cancelRaf = (id) => win.cancelAnimationFrame(id),
    setTimer = (cb, ms) => win.setTimeout(cb, ms),
    clearTimer = (id) => win.clearTimeout(id),
    haptic,
  } = deps;
  const doc = root.ownerDocument;
  const part = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const el = root.querySelector<T>(
      `[data-part="${name}"], [data-slot="${name}"], [data-action="${name}"]`,
    );
    if (!el) throw new Error(`calibration is missing "${name}"`);
    return el;
  };
  const stage = part('stage');
  const eyebrow = part('eyebrow');
  const entered = part('entered');
  const feedback = part('feedback');
  const live = part('live');
  const progress = [...part('progress').querySelectorAll<HTMLElement>('li')];
  const skipAll = part<HTMLButtonElement>('skip');

  const bus = createEventBus<InputEvent>(); // calibration taps never reach the conversation
  const tracker = createGapTracker({ unitMs: CALIBRATION_SILENCE_UNIT_MS });
  let stepIndex = 0;
  let misses = 0;
  let attempt: InputEvent[] = [];
  let samples: CalibrationSamples = EMPTY_SAMPLES;
  let frame: number | null = null;
  let done = false;
  const timers = new Set<number>();

  const say = (text: string): void => {
    live.textContent = text;
  };

  /** Cross-fade to a new card over --duration-slow (the .m-route primitive). */
  const showCard = (html: string): HTMLElement => {
    const old = stage.querySelector<HTMLElement>('.calibrate__card[data-shown]');
    const card = doc.createElement('article');
    card.className = 'card card--elevated calibrate__card m-route';
    card.innerHTML = html;
    if (old) {
      old.removeAttribute('data-shown');
      old.setAttribute('aria-hidden', 'true');
      const id = setTimer(() => {
        old.remove();
        timers.delete(id);
      }, 1000);
      timers.add(id);
    }
    stage.append(card);
    raf(() => raf(() => card.toggleAttribute('data-shown', true)));
    return card;
  };

  const renderStep = (): void => {
    const step = CALIBRATION_STEPS[stepIndex];
    if (!step) return;
    eyebrow.textContent = `Step ${stepIndex + 1} of ${TOTAL}`;
    progress.forEach((li, i) => {
      if (i === stepIndex) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      li.toggleAttribute('data-done', i < stepIndex);
    });
    const key = step.code.startsWith('.') ? 'DOT' : 'DASH';
    showCard(`
      <p class="calibrate__glyph" aria-hidden="true">${glyphs(step.code)}</p>
      <h2 class="card__title">Tap the letter ${step.letter}: ${step.described}</h2>
      <p class="card__body">Press ${key} ${step.code.length === 1 ? 'once' : `${step.code.length} times`}
      at the speed that feels natural, then pause. There is no time limit.</p>`);
    entered.textContent = 'nothing yet';
    say(`Step ${stepIndex + 1} of ${TOTAL}. Tap the letter ${step.letter}: ${step.described}.`);
  };

  const finish = (skipped: boolean): void => {
    done = true;
    detachKeys();
    stopLoop();
    const est = skipped ? null : estimateUnit(samples);
    const calibrated = !!est?.calibrated;
    const unitMs = calibrated && est ? est.unitMs : 150;
    ctx.session.dispatch({ type: 'profile/set', patch: { unitMs, calibrated } });
    progress.forEach((li) => {
      li.removeAttribute('aria-current');
      li.toggleAttribute('data-done', true);
    });
    eyebrow.textContent = 'Done';
    feedback.textContent = '';
    entered.textContent = '';
    root.querySelector('.calibrate__entered')?.setAttribute('hidden', '');
    skipAll.closest('.calibrate__skip')?.setAttribute('hidden', '');
    const title = calibrated
      ? 'Your rhythm is learned'
      : skipped
        ? 'Using the standard rhythm'
        : 'Not enough taps to learn your rhythm';
    const body = calibrated
      ? `About ${unitMs} ms per dot (the standard is 150 ms). DitDah keeps adjusting as you tap.`
      : 'DitDah will use 150 ms per dot and adjust as you tap. You can calibrate again any time.';
    const card = showCard(`
      <p class="calibrate__glyph calibrate__glyph--done" aria-hidden="true">${calibrated ? '✓' : '·−'}</p>
      <h2 class="card__title" data-part="result-title">${title}</h2>
      <p class="card__body" data-part="result">${body}</p>
      <div class="cta-row">
        <a class="btn btn--primary btn--lg" href="#/transmit">Start transmitting</a>
        <button type="button" class="btn btn--ghost btn--lg" data-action="restart">Calibrate again</button>
      </div>`);
    card.querySelector('[data-action="restart"]')?.addEventListener('click', restart);
    say(`${title}. ${body}`);
  };

  const advanceStep = (): void => {
    misses = 0;
    stepIndex += 1;
    if (stepIndex >= TOTAL) finish(false);
    else renderStep();
  };

  const offerSkip = (): void => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--ghost calibrate__skip-step';
    btn.textContent = 'Skip this letter';
    btn.addEventListener('click', () => {
      feedback.textContent = '';
      advanceStep();
    });
    feedback.append(' ', btn);
  };

  const evaluate = (): void => {
    const step = CALIBRATION_STEPS[stepIndex];
    if (!step || !attempt.length) return;
    const result = evaluateAttempt(step, attempt);
    attempt = [];
    if (result.matches) {
      samples = mergeSamples(samples, result.samples);
      feedback.textContent = 'Got it.';
      advanceStep();
      return;
    }
    misses += 1;
    const msg = `That was ${spoken(result.entered)}. The letter ${step.letter} is ${spoken(step.code)}. Let's try that one again.`;
    feedback.textContent = msg;
    entered.textContent = 'nothing yet';
    say(msg);
    if (misses >= MISSES_BEFORE_SKIP_OFFER) offerSkip();
  };

  const loop = (): void => {
    frame = null;
    const snap = tracker.advance(now());
    if (snap.commits.some((c) => c.kind === 'letter')) evaluate();
    if (!done && snap.phase !== 'idle' && snap.phase !== 'letter') frame = raf(loop);
  };
  const startLoop = (): void => {
    if (frame === null && !done) frame = raf(loop);
  };
  const stopLoop = (): void => {
    if (frame !== null) cancelRaf(frame);
    frame = null;
  };

  const unsubscribe = bus.subscribe((e) => {
    tracker.observe(e);
    attempt.push(e);
    entered.textContent = glyphs(
      attempt.map((x) => (x.inputId === 'key-dot' ? '.' : '-')).join(''),
    );
    startLoop();
  });

  let detachKeys = mountMorseKeys(part('keys'), {
    publish: (e) => bus.publish(e),
    now,
    ...(haptic ? { haptic } : {}),
    onPressStart: (_id, t) => {
      tracker.pressStarted(t);
      startLoop();
    },
    onPressEnd: (_id, outcome, t) => {
      if (outcome.kind === 'discarded') tracker.pressCancelled(t);
    },
  });

  function restart(): void {
    done = false;
    stepIndex = 0;
    misses = 0;
    attempt = [];
    samples = EMPTY_SAMPLES;
    root.querySelector('.calibrate__entered')?.removeAttribute('hidden');
    skipAll.closest('.calibrate__skip')?.removeAttribute('hidden');
    detachKeys = mountMorseKeys(part('keys'), {
      publish: (e) => bus.publish(e),
      now,
      ...(haptic ? { haptic } : {}),
      onPressStart: (_id, t) => {
        tracker.pressStarted(t);
        startLoop();
      },
      onPressEnd: (_id, outcome, t) => {
        if (outcome.kind === 'discarded') tracker.pressCancelled(t);
      },
    });
    feedback.textContent = '';
    renderStep();
  }

  skipAll.addEventListener('click', () => finish(true));
  renderStep();

  return () => {
    done = true;
    stopLoop();
    detachKeys();
    unsubscribe();
    for (const id of timers) clearTimer(id);
  };
}
