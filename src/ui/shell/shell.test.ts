// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { createSessionStore } from '../../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../../core/input';
import { VIEWS } from '../views';
import { mountShell } from './shell';

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 60));

const go = async (hash: string): Promise<void> => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await settle();
  // Under a busy full-suite run the two-frame focus hand-off can take longer than 60 ms:
  // wait (up to 1 s) for the announcement that marks the end of a route change.
  for (let i = 0; i < 20 && !document.getElementById('route-announcer')?.textContent; i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
};

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const announcer = (): string => document.getElementById('route-announcer')?.textContent ?? '';
const current = (): string[] =>
  [...document.querySelectorAll('.site-nav__link[aria-current="page"]')].map(
    (a) => a.textContent ?? '',
  );
const visibleViews = (): Element[] => [
  ...document.querySelectorAll('#main > .view:not([aria-hidden="true"])'),
];

describe('app shell', () => {
  let unmount: () => void = () => {};
  afterEach(() => unmount());

  beforeEach(async () => {
    window.history.replaceState(null, '', '/');
    document.body.innerHTML = body;
    document.title = '';
    unmount = mountShell(document);
    await settle();
  });

  it('has header, nav, and main landmarks plus a skip link first in tab order', () => {
    expect(document.querySelector('header')).not.toBeNull();
    expect(document.querySelector('nav[aria-label="Main"]')).not.toBeNull();
    expect(document.querySelector('main#main')).not.toBeNull();
    expect(document.body.firstElementChild?.id).toBe('skip-link');
  });

  it('renders landing on first load without moving focus or announcing', () => {
    expect(document.title).toBe('DitDah — One Bit, Full Voice');
    expect(window.location.hash).toBe('#/');
    expect([...document.querySelectorAll('.site-nav__link')].map((a) => a.textContent)).toEqual([
      'Home',
      'Transmit',
      'Receive',
      'Settings',
    ]);
    expect(current()).toEqual(['Home']);
    expect(document.activeElement).toBe(document.body);
    expect(announcer()).toBe('');
  });

  it.each([
    // Calibration and About are not in the header nav, so no nav link is current there.
    ['#/calibrate', 'Calibration · DitDah', 'Calibration page', null, 'calibrate-title'],
    [
      '#/transmit',
      'Transmit (Morse → English) · DitDah',
      'Transmit (Morse → English) page',
      'Transmit',
      'transmit-title',
    ],
    [
      '#/receive',
      'Receive (English → Morse) · DitDah',
      'Receive (English → Morse) page',
      'Receive',
      'receive-title',
    ],
    // Talk is reachable but not in the header nav, so no nav link is current there.
    ['#/talk', 'Talk · DitDah', 'Talk page', null, 'talk-title'],
    ['#/settings', 'Settings · DitDah', 'Settings page', 'Settings', 'settings-title'],
    [
      '#/about',
      'About & accessibility · DitDah',
      'About & accessibility page',
      null,
      'about-title',
    ],
  ])(
    'navigating to %s updates title, focus, announcement, and nav',
    async (hash, title, said, nav, h1) => {
      await go(hash);
      expect(document.title).toBe(title);
      expect(document.activeElement?.id).toBe(h1);
      expect(announcer()).toBe(said);
      expect(current()).toEqual(nav === null ? [] : [nav]);
      expect(visibleViews()).toHaveLength(1);
    },
  );

  it('hides the outgoing view from assistive tech immediately', async () => {
    await go('#/talk');
    const views = [...document.querySelectorAll('#main > .view')];
    for (const v of views.filter((v) => !v.classList.contains('view--talk'))) {
      expect(v.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('normalizes non-canonical hashes', async () => {
    await go('#/TALK/');
    expect(window.location.hash).toBe('#/talk');
    expect(document.title).toBe('Talk · DitDah');
  });

  it('shows Home and says so for unknown routes', async () => {
    await go('#/talk');
    await go('#/nope');
    expect(window.location.hash).toBe('#/');
    expect(announcer()).toBe('Page not found. Showing Home.');
    expect(document.activeElement?.id).toBe('landing-title');
  });

  it('skip link moves focus to the current heading without changing the route', async () => {
    await go('#/settings');
    (document.getElementById('skip-link') as HTMLAnchorElement).click();
    expect(document.activeElement?.id).toBe('settings-title');
    expect(window.location.hash).toBe('#/settings');
  });

  it('mounts views with the shared context and cleans up once on retire and on unmount', async () => {
    unmount();
    const cleanup = vi.fn();
    const mount = vi.fn(() => cleanup);
    const original = VIEWS.settings;
    (VIEWS as Record<string, unknown>).settings = { render: original.render, mount };
    try {
      window.history.replaceState(null, '', '/');
      document.body.innerHTML = body;
      const ctx = {
        inputBus: createEventBus<InputEvent>(),
        session: createSessionStore({ storage: null }),
      };
      unmount = mountShell(document, ctx);
      await go('#/settings');
      expect(mount).toHaveBeenCalledTimes(1);
      expect(mount.mock.calls[0]).toEqual([expect.any(HTMLElement), ctx]);
      await go('#/about');
      expect(cleanup).toHaveBeenCalledTimes(1);
      await go('#/settings');
      unmount();
      unmount = () => {};
      expect(cleanup).toHaveBeenCalledTimes(2);
    } finally {
      (VIEWS as Record<string, unknown>).settings = original;
    }
  });
});
