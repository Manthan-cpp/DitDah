// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { createEventBus, createInputEvent, type InputEvent, type InputId } from '../../core/input';
import { mountInputReadout } from './input-readout';

const U = 100;

function setup() {
  document.body.innerHTML = '<div id="r"></div>';
  const container = document.getElementById('r') as HTMLElement;
  const bus = createEventBus<InputEvent>();
  let t = 0;
  let frames = new Map<number, () => void>();
  let nextId = 1;
  const readout = mountInputReadout(container, {
    bus,
    unitMs: U,
    now: () => t,
    raf: (cb) => {
      const id = nextId++;
      frames.set(id, cb);
      return id;
    },
    cancelRaf: (id) => frames.delete(id),
  });
  const runFrames = (): void => {
    const pending = frames;
    frames = new Map();
    for (const cb of pending.values()) cb();
  };
  const at = (ms: number): void => {
    t = ms;
    runFrames();
  };
  const tap = (start: number, dur: number, id: InputId = 'key-dot'): void => {
    t = start;
    readout.pressStarted(start);
    t = start + dur;
    bus.publish(createInputEvent(start, start + dur, id) as InputEvent);
  };
  const text = (part: string): string =>
    container.querySelector(`[data-part="${part}"]`)?.textContent ?? '';
  return { container, bus, readout, at, tap, text, frames: () => frames, runFrames };
}

describe('input readout', () => {
  let h: ReturnType<typeof setup>;
  beforeEach(() => {
    h = setup();
  });

  it('starts idle with nothing entered', () => {
    expect(h.text('current')).toBe('none yet');
    expect(h.text('groups')).toBe('none yet');
    expect(h.text('status')).toBe('Ready. Tap DOT or DASH.');
    expect(h.frames().size).toBe(0);
  });

  it('shows the current letter as glyphs and status while pressing and open', () => {
    h.readout.pressStarted(0);
    expect(h.text('status')).toBe('Pressing…');
    h.bus.publish(createInputEvent(0, 50, 'key-dot') as InputEvent);
    h.tap(100, 150, 'key-dash');
    expect(h.text('current')).toBe('· −');
    h.at(260);
    expect(h.text('status')).toBe('Letter open. Pause to end it.');
  });

  it('commits the letter at 3u and the word at 7u, announcing only commits', () => {
    const live = (): string => h.text('live');
    h.tap(0, 50, 'key-dot');
    h.tap(100, 150, 'key-dash');
    expect(live()).toBe('');
    h.at(250 + 3 * U);
    expect(h.text('current')).toBe('none yet');
    expect(h.text('groups')).toBe('· −');
    expect(live()).toBe('Letter ended: dot dash.');
    expect(h.text('status')).toBe('Letter ended. Tap next letter or pause to finish.');
    h.at(250 + 7 * U);
    expect(live()).toBe('Word ended.');
    expect(h.text('groups')).toBe('· −   /');
    expect(h.text('status')).toBe('Ready. Tap DOT or DASH.');
  });

  it('announces both commits together when they land in one frame', () => {
    h.tap(0, 50, 'key-dash');
    h.at(10_000);
    expect(h.text('live')).toBe('Letter ended: dash. Word ended.');
  });

  it('does not touch the live region on press start or release', () => {
    h.tap(0, 50);
    h.at(50 + 3 * U);
    const before = h.text('live');
    h.tap(500, 50); // before the 7u word deadline at 750
    expect(h.text('live')).toBe(before);
  });

  it('drives the bar with scaleX(letterProgress) and stops frames when idle', () => {
    const fill = h.container.querySelector<HTMLElement>('[data-part="fill"]') as HTMLElement;
    h.tap(0, 100);
    h.at(100 + 150);
    expect(fill.style.transform).toBe('scaleX(0.5)');
    h.at(100 + 7 * U);
    expect(fill.style.transform).toBe('scaleX(1)');
    expect(h.frames().size).toBe(0);
    h.readout.pressStarted(2000);
    expect(h.frames().size).toBe(1);
  });

  it('labels the letter marker and hides the bar from screen readers', () => {
    const bar = h.container.querySelector('.gap-bar');
    expect(bar?.getAttribute('aria-hidden')).toBe('true');
    expect(bar?.textContent).toContain('letter');
    expect(bar?.textContent).not.toContain('word');
  });

  it('adds no symbol for single-channel events (classified later from duration)', () => {
    h.bus.publish(createInputEvent(0, 100, 'sim-impairment') as InputEvent);
    expect(h.text('current')).toBe('none yet');
  });

  it('resumes the silence timer after a cancelled press', () => {
    h.tap(0, 50);
    h.readout.pressStarted(100);
    h.readout.pressCancelled(120);
    h.at(50 + 3 * U);
    expect(h.text('groups')).toBe('·');
  });

  it('unmount cancels frames, unsubscribes, and clears its markup', () => {
    h.tap(0, 50);
    expect(h.bus.size).toBe(1);
    h.readout.unmount();
    expect(h.bus.size).toBe(0);
    expect(h.frames().size).toBe(0);
    expect(h.container.innerHTML).toBe('');
  });
});
