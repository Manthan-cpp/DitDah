import { describe, expect, it } from 'vitest';

/**
 * The stylesheet half of the accessibility audit (.kiro/steering/accessibility-rules.md):
 * touch targets, focus indicators, reduced motion, and text size. Contrast is audited on the
 * tokens in tokens.test.ts.
 */
const sheets = import.meta.glob<string>('./**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const css = (name: string): string => {
  const hit = Object.entries(sheets).find(([p]) => p.endsWith(name));
  if (!hit) throw new Error(`stylesheet ${name} not found`);
  return hit[1].replace(/\/\*[\s\S]*?\*\//g, '');
};
const all = Object.entries(sheets).map(([path, text]) => ({
  path,
  text: text.replace(/\/\*[\s\S]*?\*\//g, ''),
}));

/** The declarations of the first rule whose selector list contains `selector` exactly. */
function ruleBody(source: string, selector: string): string | null {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of source.matchAll(re)) {
    const selectors = (m[1] ?? '').split(',').map((s) => s.trim());
    if (selectors.includes(selector)) return m[2] ?? '';
  }
  return null;
}

describe('Home hero layout', () => {
  const shell = (): string => css('shell.css');
  const zIndex = (selector: string): number =>
    Number(/z-index:\s*(-?\d+)/.exec(ruleBody(shell(), selector) ?? '')?.[1]);

  it('fills the viewport on phones and desktops', () => {
    expect(ruleBody(shell(), '.hero')).toMatch(/min-height:\s*100dvh/);
  });

  it('stacks backdrop < shards < copy, and only the copy takes input', () => {
    expect(zIndex('.hero__backdrop')).toBeLessThan(zIndex('.hero__stage'));
    expect(zIndex('.hero__stage')).toBeLessThan(zIndex('.hero__content'));
    expect(ruleBody(shell(), '.hero__stage')).toMatch(/pointer-events:\s*none/);
    expect(ruleBody(css('aero-shards.css'), '.aero-shards-canvas')).toMatch(
      /pointer-events:\s*none/,
    );
  });

  it('keeps the shard stage a full-size absolute layer after .aero-shards is added', () => {
    // aero-shards.css loads later and sets position: relative on .aero-shards, which once
    // collapsed the stage (and the WebGPU canvas) to 0 px. Two classes must outrank it.
    const stage = ruleBody(shell(), '.hero > .hero__stage') ?? '';
    expect(stage).toMatch(/position:\s*absolute/);
    expect(stage).toMatch(/inset:\s*0/);
    expect(stage).toMatch(/width:\s*100%/);
    expect(stage).toMatch(/height:\s*100%/);
    const classes = (sel: string): number => (sel.match(/\.[\w-]+/g) ?? []).length;
    expect(ruleBody(css('aero-shards.css'), '.aero-shards')).toMatch(/position:\s*relative/);
    expect(classes('.hero > .hero__stage')).toBeGreaterThan(classes('.aero-shards'));
  });

  it('has no scrim or dark overlay over the shards', () => {
    expect(shell()).not.toMatch(/\.hero__scrim|\.hero__content::before|--hero-scrim/);
  });

  it('gives the title and subtitle a text shadow instead, in the body sans-serif', () => {
    const title = ruleBody(shell(), '.hero__title') ?? '';
    expect(title).toMatch(/font-family:\s*var\(--font-body\)/);
    expect(title).toMatch(/letter-spacing:\s*-0\.025em/);
    expect(title).toMatch(/line-height:\s*1\.08/);
    expect(title).toMatch(/text-shadow:\s*var\(--hero-text-shadow\)/);
    expect(ruleBody(shell(), '.hero .lede')).toMatch(/text-shadow:\s*var\(--hero-text-shadow\)/);
  });

  it('uses flat hero buttons: no gradient, no glow', () => {
    expect(ruleBody(shell(), '.hero .cta-row .btn')).toMatch(/box-shadow:\s*none/);
    for (const sel of ['.hero .cta-row .btn--primary', '.hero .cta-row .btn--secondary']) {
      expect(ruleBody(shell(), sel) ?? '', sel).not.toMatch(/gradient|shadow-accent/);
    }
    expect(ruleBody(shell(), '.hero .cta-row .btn--secondary')).toMatch(
      /border:\s*1px solid var\(--color-hero-ghost-border\)/,
    );
  });

  it('puts the brand and the hero copy on the same left edge, with the header edge to edge', () => {
    const inner = ruleBody(shell(), '.site-header__inner') ?? '';
    expect(inner).toMatch(/max-width:\s*none/);
    expect(inner).toMatch(/justify-content:\s*space-between/);
    expect(inner).toMatch(/padding:\s*0 var\(--page-edge-right\) 0 var\(--page-edge-left\)/);
    expect(ruleBody(shell(), '.hero__content')).toMatch(/var\(--page-edge-left\);/);
  });

  it('makes Receive a glass button: nearly clear, blurring the shards behind it', () => {
    const glass = ruleBody(shell(), '.hero .cta-row .btn--secondary') ?? '';
    expect(glass).toMatch(/backdrop-filter:\s*blur\(14px\) saturate\(140%\)/);
    expect(glass).toMatch(/-webkit-backdrop-filter:\s*blur\(14px\) saturate\(140%\)/);
    expect(glass).toMatch(/background-color:\s*var\(--color-hero-ghost-fill\)/);
  });

  it('floats a transparent header over the hero on Home only', () => {
    const home = ruleBody(shell(), '.app[data-route="landing"] .site-header') ?? '';
    expect(home).toMatch(/position:\s*absolute/);
    expect(home).toMatch(/background:\s*transparent/);
    expect(home).toMatch(/border-bottom:\s*none/);
    expect(ruleBody(shell(), '.site-header')).toMatch(
      /background-color:\s*var\(--color-bg-surface\)/,
    );
  });

  it('fades between the static and live backdrop with opacity only', () => {
    for (const sel of ['.hero__stage', '.hero__markers']) {
      expect(ruleBody(shell(), sel)).toMatch(/transition:\s*opacity var\(--duration-slow\)/);
    }
  });
});

describe('touch targets are at least 48 px', () => {
  const MIN =
    /min-height:\s*(var\(--target-min\)|calc\(var\(--target-min\)[^;]*\)|max\(var\(--target-morse-min-height\)[^;]*\))/;
  it.each([
    ['components.css', '.btn'],
    ['talk.css', '.field'],
    ['talk.css', '.check'],
    ['shell.css', '.site-nav__link'],
    ['shell.css', '.brand'],
    ['shell.css', '.skip-link'],
    ['morse-keys.css', '.morse-key'],
    ['debug-panel.css', '.debug-panel > summary'],
  ])('%s %s', (file, selector) => {
    const body = ruleBody(css(file), selector);
    expect(body, `${selector} not found in ${file}`).not.toBeNull();
    expect(body).toMatch(MIN);
  });

  it('nav links are at least 48 px wide too, and the nav scrolls rather than overflowing', () => {
    expect(ruleBody(css('shell.css'), '.site-nav__link')).toMatch(
      /min-width:\s*var\(--target-min\)/,
    );
    expect(ruleBody(css('shell.css'), '.site-nav')).toMatch(/overflow-x:\s*auto/);
  });

  it('the Dot and Dash keys are much larger, with a dead-zone gap of at least 12 px', () => {
    expect(ruleBody(css('morse-keys.css'), '.morse-key')).toMatch(/--target-morse-min-height/);
    expect(css('tokens.css')).toMatch(/--target-morse-min-height:\s*88px/);
    expect(css('tokens.css')).toMatch(/--target-morse-gap:\s*12px/);
  });

  it('the checkbox box itself is 24 px inside a 48 px row', () => {
    expect(ruleBody(css('talk.css'), '.check input')).toMatch(/width:\s*var\(--space-3\)/);
  });
});

describe('focus indicators are never removed', () => {
  it('base styles give every interactive element a ring that fades in on keyboard focus', () => {
    const base = css('base.css');
    expect(base).toMatch(
      /:where\(a, button, input, select, textarea, summary, \[tabindex\]\)\s*\{[^}]*outline:\s*var\(--focus-ring-width\) solid transparent/,
    );
    expect(base).toMatch(/:focus-visible\s*\{\s*outline-color:\s*var\(--color-focus-ring\)/);
    expect(base).toMatch(/transition:\s*var\(--transition-interactive\)/);
  });

  it.each(all)('$path never sets outline to none or 0', ({ text }) => {
    for (const m of text.matchAll(/outline(?:-style)?:\s*([^;}]+)/g)) {
      const v = (m[1] ?? '').trim();
      expect(v, `outline: ${v}`).not.toMatch(/^(none|0)(\s|$)/);
    }
  });

  it('a heading or main area that takes programmatic focus only hides its ring when not keyboard-focused', () => {
    expect(css('shell.css')).toMatch(
      /\.view h1:focus-visible\s*\{\s*outline-color:\s*var\(--color-focus-ring\)/,
    );
  });
});

describe('reduced motion covers every component', () => {
  const MOTION = /(translate|scale|rotate)[XYZ3d]*\(/;
  // Position-only offsets and a data-driven progress fill: not decorative motion.
  const ALLOWED = new Set(['scaleX(0)', 'translateX(-50%)', 'translateX(-100%)']);

  it('central override zeroes every shift and scale token, both for the system setting and the app setting', () => {
    const motion = css('motion.css');
    for (const t of ['motion-shift-sm', 'motion-shift-md', 'motion-lift']) {
      expect([...motion.matchAll(new RegExp(`--${t}:\\s*0px;`, 'g'))]).toHaveLength(2);
    }
    for (const t of ['motion-scale-hover', 'motion-scale-press', 'motion-scale-enter']) {
      expect([...motion.matchAll(new RegExp(`--${t}:\\s*1;`, 'g'))]).toHaveLength(2);
    }
    expect(motion).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(motion).toMatch(/:root\[data-motion="reduce"\]/);
  });

  it.each(all.filter((s) => !s.path.endsWith('motion.css') && !s.path.includes('/preview/')))(
    '$path: every translate, scale, or rotate comes from a motion token',
    ({ text }) => {
      for (const m of text.matchAll(/transform:\s*([^;]+);/g)) {
        const v = (m[1] ?? '').trim();
        if (!MOTION.test(v) || /var\(--motion-/.test(v)) continue;
        expect(ALLOWED.has(v), `transform: ${v}`).toBe(true);
      }
    },
  );

  it.each(all)('$path: no keyframe animations outside the central layer', ({ path, text }) => {
    if (path.endsWith('motion.css')) return;
    expect(text).not.toMatch(/@keyframes|animation(?:-name)?\s*:/);
  });

  it('the vibration pulse follows the vibration exactly, so it has no transition', () => {
    for (const sel of ['.pulse', '.pulse[data-on="true"]', '.pulse__glyph', '.pulse__label']) {
      expect(ruleBody(css('talk.css'), sel) ?? '', sel).not.toMatch(/transition|animation/);
    }
  });

  it('the new components use only the shared interactive transition or duration tokens', () => {
    const talk = css('talk.css');
    for (const m of talk.matchAll(/transition:\s*([^;]+);/g)) {
      expect((m[1] ?? '').trim()).toBe('var(--transition-interactive)');
    }
  });
});

describe('text stays at least 16 px', () => {
  it.each(all)('$path sets no font size below the floor', ({ text }) => {
    for (const m of text.matchAll(/font-size:\s*([^;]+);/g)) {
      const v = (m[1] ?? '').trim();
      if (v.startsWith('var(--font-size-')) continue;
      const rem = /^([\d.]+)rem$/.exec(v);
      const px = /^([\d.]+)px$/.exec(v);
      const em = /^([\d.]+)em$/.exec(v);
      // Fluid sizes are allowed when their smallest value is already at the floor.
      const clamp = /^clamp\(\s*([\d.]+)rem\s*,/.exec(v);
      if (clamp) expect(Number(clamp[1]), v).toBeGreaterThanOrEqual(1);
      else if (rem) expect(Number(rem[1])).toBeGreaterThanOrEqual(1);
      else if (px) expect(Number(px[1])).toBeGreaterThanOrEqual(16);
      else if (em)
        expect(
          Number(em[1]),
          `${v}: icon glyphs only, sized from a 25 px+ parent`,
        ).toBeGreaterThanOrEqual(0.7);
      else expect(v, 'unrecognised font-size').toMatch(/^inherit$/);
    }
  });

  it('the type scale starts at 16 px', () => {
    expect(css('tokens.css')).toMatch(/--font-size-sm:\s*1rem;/);
  });
});
