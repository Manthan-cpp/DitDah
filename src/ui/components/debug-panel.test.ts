// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createEventBus, createInputEvent, type InputEvent } from '../../core/input';
import { isDebugMode, mountDebugPanel } from './debug-panel';

const ev = (t: number, d: number): InputEvent =>
  createInputEvent(t, t + d, 'key-dot') as InputEvent;

describe('isDebugMode', () => {
  it.each([
    ['?debug', true],
    ['?debug=1', true],
    ['?x=1&debug', true],
    ['', false],
    ['?debugx=1', false],
  ])('%j -> %s', (search, expected) => {
    expect(isDebugMode(search)).toBe(expected);
  });
});

describe('debug panel', () => {
  const setup = () => {
    document.body.innerHTML = '<div id="d"></div>';
    const container = document.getElementById('d') as HTMLElement;
    const bus = createEventBus<InputEvent>();
    const log = vi.fn();
    const panel = mountDebugPanel(container, { bus, log });
    const rows = (): string[][] =>
      [...container.querySelectorAll('tbody tr')].map((tr) =>
        [...tr.querySelectorAll('td')].map((td) => td.textContent ?? ''),
      );
    return { container, bus, log, panel, rows };
  };

  it('lists each event with timestamp, duration, inputId, and gap, newest first', () => {
    const h = setup();
    h.bus.publish(ev(1000, 80));
    h.bus.publish(ev(1300, 240));
    expect(h.rows()).toEqual([
      ['2', '1300.0', '240.0', 'key-dot', '220.0'],
      ['1', '1000.0', '80.0', 'key-dot', '—'],
    ]);
    expect(h.log).toHaveBeenCalledTimes(2);
  });

  it('shows discarded presses with their reason', () => {
    const h = setup();
    h.panel.discarded('key-dash', 'blur', 500);
    expect(h.rows()[0]).toEqual(['—', '500.0', '—', 'key-dash', 'discarded: blur']);
  });

  it('keeps only the last 50 rows', () => {
    const h = setup();
    for (let i = 0; i < 60; i++) h.bus.publish(ev(i * 100, 10));
    expect(h.rows()).toHaveLength(50);
    expect(h.rows()[0]?.[0]).toBe('60');
  });

  it('unmount unsubscribes and removes the panel', () => {
    const h = setup();
    h.panel.unmount();
    expect(h.bus.size).toBe(0);
    expect(h.container.querySelector('details')).toBeNull();
  });
});
