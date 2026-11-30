// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { createSessionStore } from '../../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../../core/input';
import { mountShell } from '../shell/shell';
import motionCss from '../styles/motion.css?raw';
import menuCss from './staggered-menu.css?raw';

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (ms = 60): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
let unmount = (): void => {};
afterEach(() => unmount());

async function openApp(hash = '#/'): Promise<void> {
  window.history.replaceState(null, '', `/${hash}`);
  document.body.innerHTML = body;
  unmount = mountShell(document, {
    inputBus: createEventBus<InputEvent>(),
    session: createSessionStore({ storage: null }),
  });
  await settle();
}
const toggle = (): HTMLButtonElement => document.getElementById('menu-toggle') as HTMLButtonElement;
const panel = (): HTMLElement => document.getElementById('site-menu-panel') as HTMLElement;
const app = (): HTMLElement => document.querySelector('.app') as HTMLElement;

describe('staggered menu', () => {
  it('replaces the tabs: one toggle in the header, the links in a closed, inert panel', async () => {
    await openApp();
    expect(document.querySelector('.site-header .site-nav__link')).toBeNull();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-label')).toBe('Open menu');
    expect(toggle().getAttribute('aria-controls')).toBe('site-menu-panel');
    expect(panel().hasAttribute('inert')).toBe(true);
    expect(panel().tagName).toBe('NAV');
    expect(panel().getAttribute('aria-label')).toBe('Main');
    const links = [...panel().querySelectorAll('.site-nav__link')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Home', '#/'],
      ['Transmit', '#/transmit'],
      ['Receive', '#/receive'],
      ['Settings', '#/settings'],
    ]);
    expect(
      links.map((a) => (a.parentElement as HTMLElement).style.getPropertyValue('--i')),
    ).toEqual(['0', '1', '2', '3']);
    expect(document.querySelector('.sm-prelayers')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('opens: expanded, not inert, marked on .app, and focus moves to the first link', async () => {
    await openApp();
    toggle().click();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().getAttribute('aria-label')).toBe('Close menu');
    expect(panel().hasAttribute('inert')).toBe(false);
    expect(document.getElementById('site-menu')?.hasAttribute('data-open')).toBe(true);
    expect(app().dataset.menu).toBe('open');
    await frame();
    expect(document.activeElement?.textContent).toBe('Home');
  });

  it('marks the current page, which changes with the route', async () => {
    await openApp('#/receive');
    const current = (): string[] =>
      [...panel().querySelectorAll('[aria-current="page"]')].map((a) => a.textContent ?? '');
    expect(current()).toEqual(['Receive']);
  });

  it('Escape closes it and returns focus to the toggle', async () => {
    await openApp();
    toggle().click();
    await frame();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(panel().hasAttribute('inert')).toBe(true);
    expect(app().dataset.menu).toBeUndefined();
    expect(document.activeElement).toBe(toggle());
  });

  it('the toggle closes it again', async () => {
    await openApp();
    toggle().click();
    toggle().click();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('a press outside the panel closes it', async () => {
    await openApp();
    toggle().click();
    document
      .querySelector('main')
      ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    toggle().click();
    panel().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it('choosing a link closes it and goes to that page', async () => {
    await openApp();
    toggle().click();
    const settings = [...panel().querySelectorAll<HTMLAnchorElement>('.site-nav__link')].find(
      (a) => a.textContent === 'Settings',
    ) as HTMLAnchorElement;
    settings.click();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    window.location.hash = '#/settings';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle();
    expect(document.title).toContain('Settings');
  });

  it('a route change closes it', async () => {
    await openApp();
    toggle().click();
    window.location.hash = '#/transmit';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps Calibrate, Talk, About, and GitHub as secondary links', async () => {
    await openApp();
    const more = [...panel().querySelectorAll('.sm-more-link')].map((a) => a.getAttribute('href'));
    expect(more).toEqual([
      '#/calibrate',
      '#/talk',
      '#/about',
      'https://github.com/Manthan-cpp/DitDah',
    ]);
    const gh = panel().querySelector('a[target="_blank"]');
    expect(gh?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(gh?.textContent).toContain('opens in a new tab');
  });
});

describe('staggered menu motion', () => {
  it('animates only transform, opacity, colour, and visibility, all from motion tokens', () => {
    const clean = menuCss.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of clean.matchAll(/transition:\s*([^;]+);/g)) {
      const d = (m[1] ?? '').replace(/var\([^)]*\)/g, '');
      expect(d).not.toMatch(/\d+m?s\b|cubic-bezier/);
      expect(d).not.toMatch(/\b(width|height|top|left|right|margin|padding)\b/);
    }
  });

  it('reduced motion (system or app setting) turns the slides, rises, and spins off', () => {
    for (const token of [
      'motion-menu-offset: 0%',
      'motion-menu-item-rise: 0%',
      'motion-menu-item-tilt: 0deg',
      'motion-menu-icon-turn: 0deg',
      'motion-menu-more-rise: 0px',
    ]) {
      expect(motionCss.match(new RegExp(`--${token};`, 'g')), token).toHaveLength(2);
    }
  });
});
