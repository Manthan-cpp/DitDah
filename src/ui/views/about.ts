const priorArt = (name: string, meta: string, body: string): string => `
  <li class="card prior-art">
    <h3 class="card__title">${name}</h3>
    <p class="prior-art__meta">${meta}</p>
    <p class="card__body">${body}</p>
  </li>`;

export const aboutView = (): string => `
  <h1 id="about-title" tabindex="-1">About DitDah</h1>
  <p class="lede">
    Morse code carried its first public telegraph message in 1844 and stopped being a required
    international maritime distress mode on 1 February 1999. It needs
    only one signal, on or off, so anyone who can make one reliable movement can use it. DitDah
    pairs it with adaptive decoding and optional AI phrase suggestions.
  </p>

  <section class="section" aria-labelledby="limits-title">
    <h2 id="limits-title">Honest limits</h2>
    <ul class="plain-list">
      <li><strong>AI-assisted texting rate, not real-time.</strong> Tapping Morse is slow, and typing
        speed has not been measured with real users. Phrase suggestions aim to cut the number of taps,
        but it will still feel like careful texting, not a phone call.</li>
      <li><strong>Tested on simulated tapping.</strong> No public dataset of impaired-user Morse timing
        exists, so accuracy is measured with a simulator of tremor, fatigue, and spasms. Every
        accuracy figure we publish comes from a script anyone can rerun.</li>
      <li><strong>Phrase suggestions need the internet.</strong> Everything else works offline.</li>
    </ul>
  </section>

  <section class="section" aria-labelledby="prior-title">
    <h2 id="prior-title">Work this builds on</h2>
    <p>DitDah is not the first Morse tool for deafblind people. It adds the AI layer earlier projects
    proposed but did not build.</p>
    <ul class="prior-art-list">
      ${priorArt('MIO', 'Durham University, 2022', 'An Android vibrotactile Morse interface with a three-button keypad, tested with two deafblind participants. Fixed timing, no AI.')}
      ${priorArt('Samsung Good Vibes', 'Samsung, 2019', 'Two-way Morse input and vibration output, released as an accessibility app.')}
      ${priorArt('Project-Morse', 'HackUTD, 2019', 'Morse to text to voice, and back to vibration, for deafblind users. Its roadmap proposed machine-learning phrase suggestions. DitDah builds that part.')}
      ${priorArt('Arato et al.', '2014', 'A Morse and Braille hybrid used by one deafblind participant at about 10 to 15 characters per minute.')}
      ${priorArt('SpeakFaster', 'Google, Nature Communications, 2024', 'An LLM expands the first letters of words into full phrases for eye-gaze typists with ALS: 57% fewer motor actions in simulation, and 29 to 60% faster text entry in lab and field tests. DitDah applies the same idea to Morse tapping.')}
    </ul>
  </section>

  <section class="section" aria-labelledby="a11y-title">
    <h2 id="a11y-title">Accessibility statement</h2>
    <p>These are requirements for every screen, checked during development and audited before
    release:</p>
    <ul class="plain-list">
      <li>Every control is at least 48 by 48 pixels; the Dot and Dash keys are much larger.</li>
      <li>Text contrast is at least 4.5 to 1, and icons and controls at least 3 to 1.</li>
      <li>Meaning is never shown by colour alone. Dot and Dash carry a symbol and a word.</li>
      <li>Everything works with a keyboard or switch, with a visible focus indicator.</li>
      <li>Screen readers announce page changes, new messages, and calibration steps.</li>
      <li>Animations respect your reduced-motion setting.</li>
      <li>Vibration is optional; every haptic signal also has a visual one.</li>
    </ul>
    <p>Found a barrier? Please tell us.</p>
    <a class="btn btn--ghost" href="https://github.com/Manthan-cpp/DitDah/issues">Report an accessibility problem on GitHub</a>
  </section>
`;
