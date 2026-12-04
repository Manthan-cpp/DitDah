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

  it('history provides a clear history button and transcript slot', () => {
    const html = VIEWS.history.render();
    expect(html).toContain('data-action="clear-history"');
    expect(html).toContain('data-slot="transcript"');
    expect(VIEWS.history.mount).toBeTypeOf('function');
  });

  it('transmit renders the A-Z and 0-9 Morse vocabulary alongside the tapping workspace', () => {
    const html = VIEWS.transmit.render();
    expect(html).toContain('Vocabulary (A–Z, 0–9)');
    for (const ch of [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), ...'1234567890'.split('')]) {
      expect(html).toContain(`<span class="vocab-item__char">${ch}</span>`);
    }
    expect(html).toContain('aria-label="A: dit dah"');
    expect(html).toContain('aria-label="0: dah dah dah dah dah"');
  });
});
