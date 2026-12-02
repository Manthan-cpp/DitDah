// @vitest-environment happy-dom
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
    src: '/media/scroll-expand-frame.svg',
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
