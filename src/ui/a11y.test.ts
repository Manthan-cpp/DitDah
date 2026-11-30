// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { createSessionStore } from '../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../core/input';
import { ROUTE_ORDER, type RouteId, routeHash } from './router/routes';
import { mountShell } from './shell/shell';

/**
 * Accessibility audit of every screen against .kiro/steering/accessibility-rules.md. It checks
 * what can be checked without a layout engine: landmarks, headings, accessible names, id
 * references, live regions, keyboard order, and inline targets. Sizes, contrast, focus rings,
 * and motion are audited on the stylesheets in a11y-styles.test.ts and tokens.test.ts.
 */
const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (ms = 80): Promise<void> => new Promise((r) => setTimeout(r, ms));
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';
const INTERACTIVE = 'a[href], button, input, select, textarea, summary';

let unmount = (): void => {};
afterEach(() => unmount());

async function open(url: string, prepare?: (s: ReturnType<typeof createSessionStore>) => void) {
  const session = createSessionStore({ storage: null });
  prepare?.(session);
  window.history.replaceState(null, '', url);
  document.body.innerHTML = body;
  unmount = mountShell(document, { inputBus: createEventBus<InputEvent>(), session });
  await settle();
  return session;
}

/** Elements a person can reach: not hidden, and not inside a hidden or inert subtree. */
function reachable(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) =>
      !el.closest('[hidden], [aria-hidden="true"], [inert]') && !(el as HTMLInputElement).disabled,
  );
}

function textWithoutHidden(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  for (const h of clone.querySelectorAll('[aria-hidden="true"], .visually-hidden:empty'))
    h.remove();
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function accessibleName(el: Element): string {
  const aria = el.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = by
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (t) return t;
  }
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    const forLabel = el.id ? document.querySelector(`label[for="${el.id}"]`) : null;
    const t = textWithoutHidden(forLabel ?? el.closest('label') ?? document.createElement('i'));
    if (t) return t;
    return '';
  }
  return textWithoutHidden(el);
}

function audit(scope: string): string[] {
  const issues: string[] = [];
  const main = document.querySelector('main') as HTMLElement;
  const live = main.querySelector('.view:not([aria-hidden="true"])') ?? main;

  // Landmarks and the page heading.
  if (!document.querySelector('header')) issues.push('no <header> landmark');
  if (!document.querySelector('nav[aria-label]')) issues.push('no labelled <nav> landmark');
  if (!main) issues.push('no <main> landmark');
  const h1s = live.querySelectorAll('h1');
  if (h1s.length !== 1) issues.push(`expected one <h1>, found ${h1s.length}`);
  if (h1s[0] && h1s[0].getAttribute('tabindex') !== '-1')
    issues.push('<h1> cannot receive focus on navigation');
  if (!document.title.trim()) issues.push('empty document title');
  if (!/<html[^>]*\slang="en"/.test(indexHtml)) issues.push('missing page language in index.html');

  // Heading levels never skip.
  let prev = 1;
  for (const h of live.querySelectorAll('h1,h2,h3,h4')) {
    const level = Number(h.tagName[1]);
    if (level > prev + 1)
      issues.push(`heading jumps from h${prev} to h${level}: "${h.textContent?.trim()}"`);
    prev = level;
  }

  // Every interactive element has a name and an explicit button type.
  for (const el of document.querySelectorAll<HTMLElement>(INTERACTIVE)) {
    if (el.closest('[aria-hidden="true"]') && !el.closest('.view[aria-hidden="true"]')) {
      issues.push(`focusable element inside aria-hidden: ${el.outerHTML.slice(0, 70)}`);
    }
    if (el.closest('[hidden], .view[aria-hidden="true"]')) continue;
    if (!accessibleName(el)) issues.push(`no accessible name: ${el.outerHTML.slice(0, 90)}`);
    if (el.tagName === 'BUTTON' && !el.getAttribute('type'))
      issues.push(`button without type: ${el.outerHTML.slice(0, 70)}`);
  }

  // Keyboard order: only natural order, nothing forced ahead of it, and no div buttons.
  for (const el of document.querySelectorAll<HTMLElement>('[tabindex]')) {
    const t = Number(el.getAttribute('tabindex'));
    if (t > 0) issues.push(`positive tabindex: ${el.outerHTML.slice(0, 60)}`);
    if (
      t === 0 &&
      !['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY'].includes(el.tagName)
    ) {
      issues.push(`custom control in tab order: ${el.outerHTML.slice(0, 60)}`);
    }
  }
  for (const el of document.querySelectorAll('[role="button"], [onclick]'))
    issues.push(`non-native control: ${el.outerHTML.slice(0, 60)}`);
  if (reachable(document).length < 3) issues.push('almost nothing is keyboard reachable');

  // Ids are unique and every reference resolves.
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  for (const id of new Set(ids.filter((v, i) => ids.indexOf(v) !== i)))
    issues.push(`duplicate id: ${id}`);
  for (const attr of ['aria-controls', 'aria-labelledby', 'aria-describedby']) {
    for (const el of document.querySelectorAll(`[${attr}]`)) {
      for (const ref of (el.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean)) {
        if (!document.getElementById(ref))
          issues.push(`${attr}="${ref}" points at nothing (${el.tagName.toLowerCase()})`);
      }
    }
  }
  for (const l of document.querySelectorAll('label[for]')) {
    if (!document.getElementById(l.getAttribute('for') ?? ''))
      issues.push(`label for="${l.getAttribute('for')}" points at nothing`);
  }

  // Live regions: polite only (assertive is reserved for critical errors, which the app has none of).
  for (const el of document.querySelectorAll('[aria-live]')) {
    const v = el.getAttribute('aria-live');
    if (v !== 'polite' && v !== 'off')
      issues.push(`aria-live="${v}" on ${el.tagName.toLowerCase()}`);
  }
  if (!document.querySelector('#route-announcer[aria-live="polite"]'))
    issues.push('route announcer missing');

  // Targets: an inline link inside a sentence cannot be 48 px tall, so links must be buttons.
  for (const a of document.querySelectorAll<HTMLAnchorElement>(
    'main p a[href], main li a[href], main dd a[href]',
  )) {
    if (!a.classList.contains('btn'))
      issues.push(`inline text link (target too small): "${a.textContent?.trim()}"`);
  }

  // Colour is never the only signal: status-like text elements need an icon or words.
  for (const el of document.querySelectorAll('.word--uncertain')) {
    if (!el.querySelector('.word__flag') || !el.querySelector('.visually-hidden'))
      issues.push('uncertain word marked by colour or underline alone');
  }
  return issues.map((i) => `[${scope}] ${i}`);
}

describe('every screen passes the structural audit', () => {
  it.each(ROUTE_ORDER)('%s', async (id: RouteId) => {
    await open(`/${routeHash(id)}`);
    expect(audit(id)).toEqual([]);
  });

  it.each([
    ['talk with demo tools', '/?demo#/talk'],
    ['talk, partner side only', '/?role=partner#/talk'],
    ['talk, sender side only', '/?role=sender#/talk'],
  ])('%s', async (name, url) => {
    await open(url);
    expect(audit(name)).toEqual([]);
  });

  it('talk with suggestions on, words in the draft, and a reply in the history', async () => {
    await open('/#/talk', (s) => {
      s.dispatch({ type: 'prefs/set', patch: { predictionEnabled: true } });
      s.dispatch({
        type: 'draft/words',
        words: [{ text: 'MAYBE', confidence: 0.3, lowConfidence: true }],
      });
      s.dispatch({ type: 'turn/commit', turn: s.makeTurn('partner', 'DO YOU NEED HELP') });
    });
    expect(audit('talk, full')).toEqual([]);
  });

  it('settings with the privacy notice open', async () => {
    await open('/#/settings');
    (document.querySelector('[data-action="predict-toggle"]') as HTMLElement).click();
    expect(audit('settings, notice open')).toEqual([]);
  });

  it('talk with the demo reset question open', async () => {
    await open('/?demo#/talk');
    (document.querySelector('[data-action="reset"]') as HTMLElement).click();
    expect(audit('demo reset open')).toEqual([]);
  });

  it('calibration part-way through and when finished', async () => {
    await open('/#/calibrate');
    expect(audit('calibrate, start')).toEqual([]);
    (document.querySelector('[data-action="skip"]') as HTMLElement).click();
    await settle(20);
    expect(audit('calibrate, done')).toEqual([]);
  });
});

describe('keyboard and switch access', () => {
  it('the skip link is the first thing reached, and everything else follows the page order', async () => {
    await open('/#/talk');
    const order = reachable(document);
    expect(order[0]?.id).toBe('skip-link');
    // Closed, the menu panel is inert: the toggle is the one nav stop, right after the brand.
    expect(order.filter((e) => e.classList.contains('site-nav__link'))).toEqual([]);
    const toggle = document.getElementById('menu-toggle') as HTMLElement;
    expect(order.indexOf(toggle)).toBeGreaterThan(0);
    const firstKey = order.findIndex((e) => e.classList.contains('morse-key'));
    expect(firstKey).toBeGreaterThan(order.indexOf(toggle));
    // Open, the four links come next, in order, before anything on the page.
    toggle.click();
    const opened = reachable(document).filter((e) => e.classList.contains('site-nav__link'));
    expect(opened.map((e) => e.textContent)).toEqual(['Home', 'Transmit', 'Receive', 'Settings']);
    toggle.click();
  });

  it.each([
    ['/#/', '#/calibrate'],
    ['/#/', '#/about'],
    ['/#/settings', '#/calibrate'],
    ['/#/settings', '#/about'],
    ['/#/', '#/transmit'],
    ['/#/', '#/receive'],
    ['/#/', '#/talk'],
  ])(
    '%s has a reachable, named link to %s (on the page or in the open menu)',
    async (page, target) => {
      await open(page);
      // Calibrate, Talk, and About live in the menu's More links on Home now.
      (document.getElementById('menu-toggle') as HTMLElement).click();
      const link = reachable(document).find(
        (e) => e.getAttribute('href') === target && !e.classList.contains('site-nav__link'),
      );
      expect(link, target).toBeDefined();
      expect(accessibleName(link as HTMLElement).length).toBeGreaterThan(0);
    },
  );

  it('settings controls are all reachable and none is trapped', async () => {
    await open('/#/settings');
    const names = reachable(document).map((e) => accessibleName(e));
    for (const expected of [
      'Reply vibration speed',
      'Speaking rate',
      'Turn on phrase suggestions',
      'Your own Gemini API key',
    ]) {
      expect(
        names.some((n) => n.includes(expected)),
        expected,
      ).toBe(true);
    }
  });

  it('Escape closes an open question without acting', async () => {
    const s = await open('/#/settings');
    const toggle = document.querySelector('[data-action="predict-toggle"]') as HTMLElement;
    toggle.click();
    const panel = document.querySelector('[data-part="consent"]') as HTMLElement;
    expect(panel.hasAttribute('data-shown')).toBe(true);
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.hasAttribute('data-shown')).toBe(false);
    expect(s.getState().prefs.predictionEnabled).toBe(false);
    expect(document.activeElement).toBe(toggle);
  });

  it('the settings toggle names the panel it controls and reports whether it is open', async () => {
    await open('/#/settings');
    const toggle = document.querySelector('[data-action="predict-toggle"]') as HTMLElement;
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel?.getAttribute('data-part')).toBe('consent');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('Transmit and Receive', () => {
  it('Transmit reaches the Morse keys after the nav, and every control has a name', async () => {
    await open('/#/transmit');
    const order = reachable(document);
    const keys = order.filter((e) => e.classList.contains('morse-key'));
    expect(keys.map((k) => accessibleName(k))).toEqual([
      expect.stringContaining('DOT'),
      expect.stringContaining('DASH'),
    ]);
    for (const e of order) expect(accessibleName(e).length, e.outerHTML).toBeGreaterThan(0);
  });

  it('Receive labels the reply box, and the Morse preview never interrupts typing', async () => {
    await open('/#/receive');
    const input = document.querySelector('#reply-input') as HTMLInputElement;
    expect(accessibleName(input)).toContain('Reply');
    const preview = document.querySelector('.morse-preview') as HTMLElement;
    expect(preview.closest('[aria-live]')).toBeNull();
    expect(preview.querySelector('[aria-live]')).toBeNull();
    expect(preview.getAttribute('aria-labelledby')).toBe('morse-preview-title');
  });
});

describe('announcements', () => {
  it('new messages are announced through a polite region, once, not by re-reading the history', async () => {
    const s = await open('/#/talk');
    const region = document.querySelector(
      '[data-slot="transcript"] [data-part="announce"]',
    ) as HTMLElement;
    expect(region.getAttribute('aria-live')).toBe('polite');
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('partner', 'YES COMING') });
    expect(region.textContent).toBe('Partner replied: YES COMING');
    s.dispatch({ type: 'turn/commit', turn: s.makeTurn('sender', 'THANK YOU') });
    expect(region.textContent).toBe('Message sent: THANK YOU');
    expect(document.querySelector('[data-slot="transcript"] ol')?.hasAttribute('aria-live')).toBe(
      false,
    );
  });

  it('only one side of the split screen announces, so nothing is read twice', async () => {
    await open('/#/talk');
    expect(document.querySelectorAll('[data-slot="p-transcript"] [aria-live]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-slot="p-draft"] [aria-live]')).toHaveLength(0);
  });
});

describe('always reduce motion', () => {
  it('is a real setting: it saves, and switches the whole app to the reduced-motion layer', async () => {
    const { bindMotionPreference } = await import('./motion-pref');
    const session = await open('/#/settings');
    const off = bindMotionPreference(document, session);
    const box = document.querySelector('[data-setting="reduce-motion"]') as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(document.documentElement.dataset.motion).toBeUndefined();
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(session.getState().prefs.reduceMotion).toBe(true);
    expect(document.documentElement.dataset.motion).toBe('reduce');
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(document.documentElement.dataset.motion).toBeUndefined();
    off();
  });

  it('starts reduced when it was saved that way', async () => {
    const { bindMotionPreference } = await import('./motion-pref');
    const session = createSessionStore({ storage: null });
    session.dispatch({ type: 'prefs/set', patch: { reduceMotion: true } });
    const off = bindMotionPreference(document, session);
    expect(document.documentElement.dataset.motion).toBe('reduce');
    off();
    delete document.documentElement.dataset.motion;
  });
});
