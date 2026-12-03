// @vitest-environment happy-dom
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollTrigger } from '../motion/gsap';
import { mountScrollExpand } from './scroll-expand';

let stop = (): void => {};
afterEach(() => {
  stop();
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
});

function setup(reduced: boolean) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host') as HTMLElement;
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  const raf = vi.spyOn(window, 'requestAnimationFrame');
  stop = mountScrollExpand(host, {
    src: '/sequence/ezgif-frame-001.jpg',
    title: 'Build to scale',
    useWindowScroll: true,
    scrollEngine: 'native',
    reducedMotion: () => reduced,
  });
  const track = host.querySelector('.scroll-expand__track') as HTMLElement;
  const scrollTo = (top: number): void => {
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
  };
  const frame = host.querySelector('.scroll-expand__frame') as HTMLElement;
  const title = host.querySelector('.scroll-expand__title') as HTMLElement;
  const media = host.querySelector('.scroll-expand__media') as HTMLElement;
  return { host, track, frame, title, media, raf, scrollTo };
}

describe('mountScrollExpand', () => {
  it('builds the frame, the title, and a track sized from the viewport', () => {
    const s = setup(false);
    expect(s.title.textContent).toBe('Build to scale');
    expect(s.host.querySelector('.scroll-expand__hint, .scroll-expand__overlay')).toBeNull();
    // 800 px stage x (1 + 1.2 scroll + 0.35 hold)
    expect(s.track.style.height).toBe('2040px');
    expect(s.frame.style.clipPath).toContain('round 24px');
  });

  it('smooths with requestAnimationFrame when motion is allowed', () => {
    const s = setup(false);
    s.raf.mockClear();
    s.scrollTo(-480);
    expect(s.raf).toHaveBeenCalled();
  });

  it('snaps without requestAnimationFrame under reduced motion, with no zoom or lift', () => {
    const s = setup(true);
    s.raf.mockClear();
    s.scrollTo(-960); // the whole expansion span: fully open
    expect(s.raf).not.toHaveBeenCalled();
    expect(s.frame.style.clipPath).toBe('inset(0% 0% 0% 0% round 0px)');
    expect(s.media.style.transform).toBe('none');
    expect(s.title.style.transform).toBe('none');
    expect(s.title.style.opacity).toBe('0');
  });

  it('by default follows a ScrollTrigger on the track, and kills it on cleanup', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const host = document.getElementById('host') as HTMLElement;
    const create = vi.spyOn(ScrollTrigger, 'create');
    const off = mountScrollExpand(host, {
      src: '/x.svg',
      title: 'Build to scale',
      useWindowScroll: true,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const trigger = create.mock.results[0]?.value as ScrollTrigger;
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      trigger: host.querySelector('.scroll-expand__track'),
      start: 'top top',
    });
    const kill = vi.spyOn(trigger, 'kill');
    off();
    expect(kill).toHaveBeenCalled();
  });

  it('cleanup removes the section and stops listening', () => {
    const s = setup(true);
    stop();
    stop = () => {};
    expect(s.host.querySelector('.scroll-expand')).toBeNull();
  });
});

const SEED = 20261201;

const frameUrl = (i: number): string => `/sequence/ezgif-frame-${String(i).padStart(3, '0')}.jpg`;

/** Lets queued promise chains (the preload workers) run to completion. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Mounts with a 300-frame sequence. innerHeight 800 gives a 2040 px track and a 1240 px pin
 * span: expansion ends at 960 px and the 280 px hold scrubs the frames. Smoothing 0 snaps, so
 * each scroll applies at once.
 */
function setupFrames(
  load: (url: string) => Promise<unknown>,
  concurrency?: number,
  pace: { holdDistance?: number; delay?: number } = {},
) {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host') as HTMLElement;
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  stop = mountScrollExpand(host, {
    src: frameUrl(1),
    alt: '',
    title: 'Build to scale',
    useWindowScroll: true,
    scrollEngine: 'native',
    smoothing: 0,
    ...(pace.holdDistance !== undefined ? { holdDistance: pace.holdDistance } : {}),
    frames: {
      count: 300,
      url: frameUrl,
      load,
      ...(concurrency ? { concurrency } : {}),
      ...(pace.delay !== undefined ? { delay: pace.delay } : {}),
    },
  });
  const track = host.querySelector('.scroll-expand__track') as HTMLElement;
  const img = host.querySelector('.scroll-expand__media') as HTMLImageElement;
  const scrollTo = (top: number): void => {
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
  };
  return { track, img, scrollTo, shown: () => img.getAttribute('src') };
}

describe('mountScrollExpand image sequence', () => {
  it('shows frame 1 at rest, even once every frame has loaded', async () => {
    const s = setupFrames(() => Promise.resolve());
    expect(s.track.style.height).toBe('2040px');
    expect(s.shown()).toBe(frameUrl(1));
    await flush();
    s.scrollTo(0);
    expect(s.shown()).toBe(frameUrl(1));
  });

  it('holds frame 1 through the expansion, which ends at 960 px', async () => {
    const load = vi.fn(() => Promise.resolve());
    const s = setupFrames(load);
    await flush();
    expect(load).toHaveBeenCalledTimes(299); // frames 2..300
    for (const top of [0, -480, -959, -960]) {
      s.scrollTo(top);
      expect(s.shown()).toBe(frameUrl(1));
    }
    s.scrollTo(-961); // first step into the hold: 1 + round(299 / 280) = 2
    expect(s.shown()).toBe(frameUrl(2));
  });

  it('maps the hold (960 to 1240 px) to frame 1 + round(((s - 960) / 280) x 299)', async () => {
    const s = setupFrames(() => Promise.resolve());
    await flush();
    s.scrollTo(-1030); // 1 + round(0.25 x 299) = 76
    expect(s.shown()).toBe(frameUrl(76));
    s.scrollTo(-1200); // 1 + round((240 / 280) x 299) = 257
    expect(s.shown()).toBe(frameUrl(257));
  });

  it('shows the highest ready frame at or below the wanted one', async () => {
    // Only frames up to 50 load; the rest fail.
    const s = setupFrames((url) => {
      const n = Number(/(\d{3})\.jpg$/.exec(url)?.[1]);
      return n <= 50 ? Promise.resolve() : Promise.reject(new Error('missing'));
    });
    await flush();
    s.scrollTo(-1030); // wants 76
    expect(s.shown()).toBe(frameUrl(50));
  });

  it('stops on the last frame at the end and stays there', async () => {
    const s = setupFrames(() => Promise.resolve());
    await flush();
    s.scrollTo(-1240);
    expect(s.shown()).toBe(frameUrl(300));
    s.scrollTo(-3000);
    expect(s.shown()).toBe(frameUrl(300));
  });

  it('loads nothing under reduced motion, and starts preloading once it is removed', async () => {
    document.documentElement.dataset.motion = 'reduce';
    const load = vi.fn(() => Promise.resolve());
    const s = setupFrames(load);
    await flush();
    expect(load).not.toHaveBeenCalled();
    s.scrollTo(-1100); // inside the hold, where motion would scrub
    expect(s.shown()).toBe(frameUrl(1));
    delete document.documentElement.dataset.motion;
    await flush(); // the MutationObserver callback
    await flush(); // the preload workers
    expect(load).toHaveBeenCalled();
  });

  it('starts no new loads after cleanup', async () => {
    let release = (): void => {};
    const load = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    setupFrames(load, 1);
    expect(load).toHaveBeenCalledTimes(1);
    stop();
    stop = () => {};
    release();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
  });

  // Feature: scroll-image-sequence, Property 2: Frame 1 until full expansion
  // Feature: scroll-image-sequence, Property 3: Frames are monotonic and end on the last frame
  // **Validates: Requirements 1.3, 1.4, 5.1, 5.2, 5.3, 5.4**
  it(`Properties 2 and 3: frame 1 before 960 px, then monotonic up to frame 300 (seed ${SEED})`, async () => {
    const frameNo = (url: string | null): number => Number(/(\d{3})\.jpg$/.exec(url ?? '')?.[1]);
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 2000 }), { minLength: 1, maxLength: 30 }),
        async (raw) => {
          const positions = [...raw].sort((a, b) => a - b);
          const s = setupFrames(() => Promise.resolve());
          try {
            await flush();
            let last = 1;
            for (const top of positions) {
              s.scrollTo(-top);
              const n = frameNo(s.shown());
              expect(n).toBeGreaterThanOrEqual(last);
              last = n;
              if (top < 960) {
                expect(n).toBe(1);
              } else if (top >= 1240) {
                expect(n).toBe(300);
              } else {
                const x = ((top - 960) / 280) * 299;
                // At an exact .5 the float rounding may go either way.
                const tie = Math.abs(x - Math.floor(x) - 0.5) < 1e-9;
                const want = 1 + Math.round(x);
                if (tie) expect([want - 1, want]).toContain(n);
                else expect(n).toBe(want);
              }
            }
          } finally {
            stop();
            stop = () => {};
          }
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});

const frameNo = (url: string | null): number => Number(/(\d{3})\.jpg$/.exec(url ?? '')?.[1]);

/** Accepts `want`, or `want - 1` when x sits on an exact .5 (float rounding may go either way). */
function expectRounded(n: number, x: number): void {
  const want = 1 + Math.round(x);
  const tie = Math.abs(x - Math.floor(x) - 0.5) < 1e-6;
  if (tie) expect([want - 1, want]).toContain(n);
  else expect(n).toBe(want);
}

describe('mountScrollExpand image sequence with a delay', () => {
  // holdDistance 1.35, delay 0.35 at innerHeight 800: track 2840 px, pin span 2040 px, expansion
  // ends at 960 px, the delay at 1240 px, and the 800 px scrub runs to 2040 px.
  const pace = { holdDistance: 1.35, delay: 0.35 };

  it('keeps frame 1 through the expansion and the delay', async () => {
    const s = setupFrames(() => Promise.resolve(), undefined, pace);
    expect(s.track.style.height).toBe('2840px');
    await flush();
    for (const top of [0, -480, -960, -1100, -1240]) {
      s.scrollTo(top);
      expect(s.shown()).toBe(frameUrl(1));
    }
    s.scrollTo(-1242); // 1 + round((2 / 800) x 299) = 2
    expect(s.shown()).toBe(frameUrl(2));
  });

  it('maps the scrub (1240 to 2040 px) to frame 1 + round(((s - 1240) / 800) x 299)', async () => {
    const s = setupFrames(() => Promise.resolve(), undefined, pace);
    await flush();
    s.scrollTo(-1440); // 1 + round(0.25 x 299) = 76
    expect(s.shown()).toBe(frameUrl(76));
    s.scrollTo(-1840); // 1 + round(0.75 x 299) = 225
    expect(s.shown()).toBe(frameUrl(225));
  });

  it('ends on frame 300 at 2040 px and stays there', async () => {
    const s = setupFrames(() => Promise.resolve(), undefined, pace);
    await flush();
    s.scrollTo(-2040);
    expect(s.shown()).toBe(frameUrl(300));
    s.scrollTo(-4000);
    expect(s.shown()).toBe(frameUrl(300));
  });

  it('clamps a delay longer than the hold: frame 1 until the pin end, then frame 300', async () => {
    const s = setupFrames(() => Promise.resolve(), undefined, { holdDistance: 1.35, delay: 5 });
    expect(s.track.style.height).toBe('2840px'); // the delay does not change the track
    await flush();
    for (const top of [-960, -1500, -2039]) {
      s.scrollTo(top);
      expect(s.shown()).toBe(frameUrl(1));
    }
    s.scrollTo(-2040);
    expect(s.shown()).toBe(frameUrl(300));
  });

  // Feature: scroll-image-sequence, Property 2: Frame 1 until full expansion plus delay
  // Feature: scroll-image-sequence, Property 3: Frames are monotonic and end on the last frame
  // **Validates: Requirements 1.3, 1.4, 5.3, 5.4, 6.2, 6.3, 6.4, 6.5, 6.8**
  it(`Properties 2 and 3: frame 1 until expansion + clamped delay, then the delayed mapping (seed ${SEED})`, async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 400 }), // holdDistance x 100
        fc.integer({ min: -100, max: 600 }), // delay x 100: negative and above-hold values too
        fc.array(fc.integer({ min: 0, max: 4500 }), { minLength: 1, maxLength: 30 }),
        async (hold100, delay100, raw) => {
          const holdDistance = hold100 / 100;
          const delay = delay100 / 100;
          const positions = [...raw].sort((a, b) => a - b);
          // Expected geometry in px at innerHeight 800.
          const delayPx = Math.min(Math.max(delay, 0), holdDistance) * 800;
          const scrubStart = 960 + delayPx;
          const pinEnd = 960 + holdDistance * 800;
          const scrubPx = pinEnd - scrubStart;
          const s = setupFrames(() => Promise.resolve(), undefined, { holdDistance, delay });
          try {
            await flush();
            let last = 1;
            for (const top of positions) {
              s.scrollTo(-top);
              const n = frameNo(s.shown());
              expect(n).toBeGreaterThanOrEqual(last);
              last = n;
              const nearEdge = (edge: number): boolean => Math.abs(top - edge) < 1e-6;
              if (scrubPx <= 1e-9) {
                // No scrub left: frame 1, then a jump to frame 300 at the pin end.
                if (nearEdge(pinEnd)) expect([1, 300]).toContain(n);
                else expect(n).toBe(top < pinEnd ? 1 : 300);
              } else if (top <= scrubStart) {
                expect(n).toBe(1);
              } else if (top >= pinEnd) {
                expect(n).toBe(300);
              } else {
                expectRounded(n, ((top - scrubStart) / scrubPx) * 299);
              }
            }
          } finally {
            stop();
            stop = () => {};
          }
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });

  // Feature: scroll-image-sequence, Property 4: Zero delay keeps the hold-phase mapping
  // **Validates: Requirements 6.1, 6.6**
  it(`Property 4: delay 0 shows the same frames as no delay, the hold-phase mapping (seed ${SEED})`, async () => {
    const run = async (holdDistance: number, delay: number | undefined, positions: number[]) => {
      const s = setupFrames(() => Promise.resolve(), undefined, {
        holdDistance,
        ...(delay !== undefined ? { delay } : {}),
      });
      try {
        await flush();
        return positions.map((top) => {
          s.scrollTo(-top);
          return frameNo(s.shown());
        });
      } finally {
        stop();
        stop = () => {};
      }
    };
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 400 }), // holdDistance x 100
        fc.array(fc.integer({ min: 0, max: 4500 }), { minLength: 1, maxLength: 20 }),
        async (hold100, positions) => {
          const holdDistance = hold100 / 100;
          const withZero = await run(holdDistance, 0, positions);
          const without = await run(holdDistance, undefined, positions);
          expect(withZero).toEqual(without);
          const holdPx = holdDistance * 800;
          positions.forEach((top, i) => {
            const n = withZero[i] as number;
            if (top <= 960) expect(n).toBe(1);
            else if (top >= 960 + holdPx) expect(n).toBe(300);
            else expectRounded(n, ((top - 960) / holdPx) * 299);
          });
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});

/**
 * Same geometry as `setupFrames` (expansion ends at 960 px, the hold scrubs to 1240 px), with
 * `onFrame` recording every report.
 */
function setupOnFrame() {
  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById('host') as HTMLElement;
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  const calls: Array<[number, boolean]> = [];
  stop = mountScrollExpand(host, {
    src: frameUrl(1),
    title: 'Build to scale',
    useWindowScroll: true,
    scrollEngine: 'native',
    smoothing: 0,
    frames: {
      count: 300,
      url: frameUrl,
      load: () => Promise.resolve(),
      onFrame: (wanted, expanded) => calls.push([wanted, expanded]),
    },
  });
  const track = host.querySelector('.scroll-expand__track') as HTMLElement;
  const img = host.querySelector('.scroll-expand__media') as HTMLImageElement;
  const scrollTo = (top: number): void => {
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
  };
  return { calls, scrollTo, shown: () => frameNo(img.getAttribute('src')) };
}

describe('mountScrollExpand frames.onFrame', () => {
  it('reports frame 1, not expanded, at mount, then the expansion and the scrub', async () => {
    const s = setupOnFrame();
    await flush();
    expect(s.calls).toEqual([[1, false]]);
    s.scrollTo(-480); // still expanding, frame 1: no change
    expect(s.calls).toHaveLength(1);
    s.scrollTo(-961); // expanded, frame 2
    s.scrollTo(-1030); // frame 76
    s.scrollTo(-1030); // same position: no report
    s.scrollTo(-1240); // frame 300
    s.scrollTo(-100); // back up: frame 1, not expanded
    expect(s.calls).toEqual([
      [1, false],
      [2, true],
      [76, true],
      [300, true],
      [1, false],
    ]);
  });

  it('reports the expanded change on its own while frame 1 holds', async () => {
    const s = setupOnFrame();
    await flush();
    s.scrollTo(-960.2); // expanded; 1 + round((0.2 / 280) x 299) is still frame 1
    expect(s.calls).toEqual([
      [1, false],
      [1, true],
    ]);
  });

  // Feature: sequence-captions, Property 3: onFrame reports changes only
  // **Validates: Requirements 2.1**
  it(`Property 3: onFrame is called exactly when (wanted, expanded) changes (seed ${SEED})`, async () => {
    await fc.assert(
      fc.asyncProperty(
        // Any order (forward, backward, jumps); skip a hair around 960 px, where float
        // rounding decides whether p reaches exactly 1.
        fc.array(
          fc.integer({ min: 0, max: 2000 }).filter((t) => Math.abs(t - 960) > 0.5),
          { minLength: 1, maxLength: 30 },
        ),
        async (positions) => {
          const s = setupOnFrame();
          try {
            await flush();
            let prev: [number, boolean] = [1, false];
            expect(s.calls).toEqual([prev]);
            for (const top of positions) {
              const before = s.calls.length;
              s.scrollTo(-top);
              // Every frame is ready, so the image shows exactly the wanted frame.
              const now: [number, boolean] = [s.shown(), top > 960];
              const changed = now[0] !== prev[0] || now[1] !== prev[1];
              expect(s.calls.length - before).toBe(changed ? 1 : 0);
              if (changed) expect(s.calls.at(-1)).toEqual(now);
              prev = now;
            }
          } finally {
            stop();
            stop = () => {};
          }
        },
      ),
      { seed: SEED, numRuns: 100 },
    );
  });
});
