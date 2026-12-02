// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { createSessionStore } from '../../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../../core/input';
import { mountShell } from '../shell/shell';

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (ms = 60): Promise<void> => new Promise((r) => setTimeout(r, ms));
const text = (sel: string): string =>
  document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
let unmount = (): void => {};
afterEach(() => unmount());

async function openHome(): Promise<void> {
  window.history.replaceState(null, '', '/#/');
  document.body.innerHTML = body;
  unmount = mountShell(document, {
    inputBus: createEventBus<InputEvent>(),
    session: createSessionStore({ storage: null }),
  });
  await settle();
}

describe('Home hero', () => {
  it('shows only the title, the subtitle, and two one-word buttons', async () => {
    await openHome();
    const content = document.querySelector('.view--landing .hero__content') as HTMLElement;
    expect([...content.children].map((e) => `${e.tagName.toLowerCase()}.${e.className}`)).toEqual([
      'h1.hero__title',
      'p.lede',
      'div.cta-row',
    ]);
    expect(text('.hero__content h1')).toBe('One Bit, Full Voice');
    expect(text('.hero__content .lede')).toBe(
      'Tap Morse code with one finger, one switch, or one blink. DitDah speaks it aloud for the person you are talking to, and turns their reply into vibration you can feel.',
    );
    const buttons = [...content.querySelectorAll('.cta-row a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
      a.className,
    ]);
    expect(buttons).toEqual([
      ['Transmit', '#/transmit', 'btn btn--primary btn--lg'],
      ['Receive', '#/receive', 'btn btn--secondary btn--lg'],
    ]);
    expect(content.querySelector('.eyebrow, .honesty-note')).toBeNull();
    // The chevron on Transmit is decoration: hidden, so the name stays "Transmit".
    expect(content.querySelector('.btn--primary svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('without WebGPU shows the static backdrop and never adds a canvas', async () => {
    await openHome();
    const hero = document.querySelector('.view--landing .hero') as HTMLElement;
    expect(hero.dataset.backdrop).toBe('static');
    expect(document.querySelector('canvas')).toBeNull();
    expect(document.querySelector('.hero__markers')).not.toBeNull();
  });

  it('hides every decorative layer from assistive tech', async () => {
    await openHome();
    for (const sel of ['.hero__backdrop', '.hero__stage']) {
      expect(document.querySelector(sel)?.getAttribute('aria-hidden'), sel).toBe('true');
    }
  });

  it('marks the route on .app so only Home floats the header', async () => {
    await openHome();
    const app = document.querySelector('.app') as HTMLElement;
    expect(app.dataset.route).toBe('landing');
    window.location.hash = '#/settings';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle();
    expect(app.dataset.route).toBe('settings');
  });

  it('mounts the scroll section below the hero with only its title', async () => {
    await openHome();
    const section = document.querySelector('.view--landing .landing__scroll') as HTMLElement;
    expect(section).not.toBeNull();
    expect(document.querySelector('.hero .landing__scroll')).toBeNull();
    expect(section.querySelector('.scroll-expand')).not.toBeNull();
    expect(section.textContent?.replace(/\s+/g, ' ').trim()).toBe('Build to scale');
    expect(section.querySelector('.scroll-expand__hint, .scroll-expand__overlay')).toBeNull();
    const img = section.querySelector('img.scroll-expand__media') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/media/scroll-expand-frame.svg');
    expect(img.getAttribute('alt')).toBe('');
  });

  it('tears the scroll section down with the page', async () => {
    await openHome();
    window.location.hash = '#/settings';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await new Promise((r) => setTimeout(r, 700));
    expect(document.querySelector('.scroll-expand')).toBeNull();
  });
});
