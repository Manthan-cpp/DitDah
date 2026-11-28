// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { createSessionStore } from '../adapters/storage/session-store';
import { createEventBus, type InputEvent } from '../core/input';
import { mountShell } from './shell/shell';

const body = /<body>([\s\S]*)<\/body>/.exec(indexHtml)?.[1] ?? '';
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 60));
const press = (el: Element): void => {
  el.dispatchEvent(
    new PointerEvent('pointerdown', {
      pointerId: 1,
      pointerType: 'touch',
      bubbles: true,
      cancelable: true,
    }),
  );
  el.dispatchEvent(
    new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', bubbles: true }),
  );
};

async function openTalk(url: string) {
  window.history.replaceState(null, '', url);
  document.body.innerHTML = body;
  const inputBus = createEventBus<InputEvent>();
  const recorded: InputEvent[] = [];
  inputBus.subscribe((e) => recorded.push(e));
  const unmount = mountShell(document, {
    inputBus,
    session: createSessionStore({ storage: null }),
  });
  await settle();
  const key = (id: string) =>
    document.querySelector(`.view--talk button[data-input-id="${id}"]`) as HTMLButtonElement;
  return { recorded, unmount, key };
}

describe('Talk screen', () => {
  let unmount = (): void => {};
  afterEach(() => unmount());

  it('publishes DOT then DASH on the app bus and shows them in the readout', async () => {
    const t = await openTalk('/#/talk');
    unmount = t.unmount;
    press(t.key('key-dot'));
    press(t.key('key-dash'));
    expect(t.recorded.map((e) => e.inputId)).toEqual(['key-dot', 'key-dash']);
    expect(document.querySelector('[data-part="current"]')?.textContent).toBe('· −');
    expect(document.querySelector('.debug-panel')).toBeNull();
  });

  it('shows the debug panel with both events when the URL has ?debug', async () => {
    const t = await openTalk('/?debug#/talk');
    unmount = t.unmount;
    press(t.key('key-dot'));
    press(t.key('key-dash'));
    const rows = document.querySelectorAll('.debug-panel tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('key-dash');
  });

  it('stops listening when leaving Talk', async () => {
    const t = await openTalk('/#/talk');
    unmount = t.unmount;
    const dot = t.key('key-dot');
    window.location.hash = '#/about';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle();
    press(dot);
    expect(t.recorded).toHaveLength(0);
  });
});
