import { describe, expect, it } from 'vitest';
import { ROUTE_ORDER } from '../router/routes';
import { VIEWS } from '.';

describe('view templates', () => {
  it.each(ROUTE_ORDER)('%s has exactly one focusable h1 with the expected id', (id) => {
    const html = VIEWS[id].render();
    const h1s = html.match(/<h1\b[^>]*>/g) ?? [];
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toContain(`id="${id}-title"`);
    expect(h1s[0]).toContain('tabindex="-1"');
  });

  it.each(ROUTE_ORDER)('%s uses real placeholder copy, not lorem ipsum', (id) => {
    expect(VIEWS[id].render().toLowerCase()).not.toMatch(/lorem|ipsum|todo|tbd/);
  });

  it.each(ROUTE_ORDER)('%s never claims real-time speed', (id) => {
    for (const m of VIEWS[id].render().matchAll(/real-time/gi)) {
      const before = VIEWS[id].render().slice(Math.max(0, (m.index ?? 0) - 6), m.index);
      expect(before).toMatch(/not\s*$/);
    }
  });

  it('the Home hero is just the title, subtitle, and Transmit / Receive', () => {
    const html = VIEWS.landing.render();
    expect(html).toMatch(
      /<a class="btn btn--primary btn--lg" href="#\/transmit">Transmit<svg[^>]*aria-hidden="true"/,
    );
    expect(html).toMatch(/<a class="btn btn--secondary btn--lg" href="#\/receive">Receive<\/a>/);
    expect(html).not.toContain('Morse code, brought back');
  });

  it('about names all prior art and the honest framing', () => {
    const html = VIEWS.about.render();
    for (const name of ['MIO', 'Samsung Good Vibes', 'Project-Morse', 'Arato', 'SpeakFaster']) {
      expect(html).toContain(name);
    }
    expect(html).toContain('AI-assisted texting rate, not real-time');
  });

  it('calibration offers a skip action that names the default timing', () => {
    expect(VIEWS.calibrate.render()).toMatch(/Skip calibration \(use default timing\)/);
  });

  it('settings covers every planned group', () => {
    const html = VIEWS.settings.render();
    for (const g of ['Input mode', 'Timing and haptics', 'Speech', 'Phrase prediction', 'Motion']) {
      expect(html).toContain(g);
    }
  });

  it('calibration has a skip button, a card stage, and a keys slot', () => {
    const html = VIEWS.calibrate.render();
    expect(html).toContain('data-action="skip"');
    expect(html).toContain('data-part="stage"');
    expect(html).toContain('data-slot="keys"');
    expect(VIEWS.calibrate.mount).toBeTypeOf('function');
  });

  it('talk provides slots for the readout, debug panel, and keys', () => {
    const html = VIEWS.talk.render();
    for (const s of ['readout', 'debug', 'keys']) expect(html).toContain(`data-slot="${s}"`);
    expect(VIEWS.talk.mount).toBeTypeOf('function');
  });

  it('transmit renders the A-Z and 1-9 Morse vocabulary alongside the tapping workspace', () => {
    const html = VIEWS.transmit.render();
    expect(html).toContain('Vocabulary (A–Z, 1–9)');
    for (const ch of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), ...'123456789'.split('')]) {
      expect(html).toContain(`<span class="vocab-item__char">${ch}</span>`);
    }
    expect(html).toContain('aria-label="A: dit dah"');
    expect(html).toContain('aria-label="9: dah dah dah dah dit"');
  });
});
