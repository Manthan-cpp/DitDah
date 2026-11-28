export const calibrateView = (): string => `
  <div class="calibrate">
    <p class="eyebrow">Step 1 of 3</p>
    <h1 class="calibrate__title" id="calibrate-title" tabindex="-1">Learn your rhythm</h1>

    <ol class="progress" aria-label="Calibration progress">
      <li class="progress__step" aria-current="step"><span class="visually-hidden">Step 1, current</span></li>
      <li class="progress__step"><span class="visually-hidden">Step 2</span></li>
      <li class="progress__step"><span class="visually-hidden">Step 3</span></li>
    </ol>

    <article class="card card--elevated calibrate__step">
      <p class="calibrate__glyph" aria-hidden="true">·</p>
      <h2 class="card__title">Tap one dot</h2>
      <p class="card__body">
        Press the DOT key once, at the speed that feels natural to you. There is no time limit and
        no wrong answer. DitDah measures how long you hold it.
      </p>
    </article>

    <div class="calibrate__skip">
      <a class="btn btn--ghost btn--block" href="#/talk" aria-describedby="skip-help">
        Skip calibration (use default timing)
      </a>
      <p class="calibrate__help" id="skip-help">
        Uses a standard rhythm of 150 ms per dot. You can calibrate later from Settings.
      </p>
    </div>

    <div class="keys-dock" aria-label="Morse keys (not connected yet)" role="group">
      <div class="key-placeholder key-placeholder--dot">
        <span class="key-placeholder__glyph" aria-hidden="true">·</span>
        <span class="key-placeholder__label">DOT</span>
      </div>
      <div class="key-placeholder key-placeholder--dash">
        <span class="key-placeholder__glyph" aria-hidden="true">−</span>
        <span class="key-placeholder__label">DASH</span>
      </div>
    </div>
  </div>
`;
