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

  it('stacks backdrop < fibers < copy, and only the copy takes input', () => {
    expect(zIndex('.hero__backdrop')).toBeLessThan(zIndex('.hero__stage'));
    expect(zIndex('.hero__stage')).toBeLessThan(zIndex('.hero__content'));
    expect(ruleBody(shell(), '.hero__stage')).toMatch(/pointer-events:\s*none/);
    expect(ruleBody(css('ghost-fibers.css'), '.ghost-fibers-canvas')).toMatch(
      /pointer-events:\s*none/,
    );
  });

  it('keeps the fiber stage a full-size absolute layer that the fibers container fills', () => {
    // ghost-fibers.css loads later and sets position: relative on .ghost-fibers-container. The
    // container is mounted inside the stage, so the stage must stay a full-size absolute layer
    // (a collapsed stage once shrank the hero canvas to 0 px) and the container fills it.
    const stage = ruleBody(shell(), '.hero > .hero__stage') ?? '';
    expect(stage).toMatch(/position:\s*absolute/);
    expect(stage).toMatch(/inset:\s*0/);
    expect(stage).toMatch(/width:\s*100%/);
    expect(stage).toMatch(/height:\s*100%/);
    const container = ruleBody(css('ghost-fibers.css'), '.ghost-fibers-container') ?? '';
    expect(container).toMatch(/position:\s*relative/);
    expect(container).toMatch(/width:\s*100%/);
    expect(container).toMatch(/height:\s*100%/);
  });

  it('has no scrim or dark overlay over the fibers', () => {
    expect(shell()).not.toMatch(/\.hero__scrim|\.hero__content::before|--hero-scrim/);
  });

  it('gives the title and subtitle a text shadow instead, in the body sans-serif', () => {
    const title = ruleBody(shell(), '.hero__title') ?? '';
    expect(title).toMatch(/font-family:\s*var\(--font-body\)/);
    expect(title).toMatch(/letter-spacing:\s*-0\.03em/);
    expect(title).toMatch(/line-height:\s*1\.1;/);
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

  it('makes Receive a glass button: nearly clear, blurring the fibers behind it', () => {
    const glass = ruleBody(shell(), '.hero .cta-row .btn--secondary') ?? '';
    expect(glass).toMatch(/backdrop-filter:\s*blur\(14px\) saturate\(140%\)/);
    expect(glass).toMatch(/-webkit-backdrop-filter:\s*blur\(14px\) saturate\(140%\)/);
    expect(glass).toMatch(/background-color:\s*var\(--color-hero-ghost-fill\)/);
  });

  it('floats a transparent header on Home, matching every other route', () => {
    const home = ruleBody(shell(), '.app[data-route="landing"] .site-header') ?? '';
    expect(home).toMatch(/position:\s*absolute/);
    expect(home).toMatch(/background:\s*transparent/);
    expect(home).toMatch(/border-bottom:\s*none/);
  });

  it('fades between the static and live backdrop with opacity only', () => {
    for (const sel of ['.hero__stage', '.hero__markers']) {
      expect(ruleBody(shell(), sel)).toMatch(/transition:\s*opacity var\(--duration-slow\)/);
    }
  });
});

describe('site chrome on every route', () => {
  const shell = (): string => css('shell.css');

  it('floats the base header transparently, with no border and no surface fill', () => {
    const header = ruleBody(shell(), '.site-header') ?? '';
    expect(header).toMatch(/position:\s*absolute/);
    expect(header).toMatch(/background:\s*transparent/);
    expect(header).toMatch(/border-bottom:\s*none/);
    expect(header).not.toMatch(/--color-bg-surface/);
  });

  it('keeps the safe-area top padding and the 48 px header row', () => {
    expect(ruleBody(shell(), '.site-header')).toMatch(
      /padding-top:\s*max\(var\(--space-1\), env\(safe-area-inset-top\)\)/,
    );
    expect(ruleBody(shell(), '.site-header__inner')).toMatch(
      /min-height:\s*calc\(var\(--target-min\) \+ var\(--space-2\)\)/,
    );
  });

  it('keeps the header clear while the menu is open', () => {
    const open = ruleBody(shell(), '.app[data-menu="open"] .site-header') ?? '';
    expect(open).toMatch(/background:\s*transparent/);
    expect(open).toMatch(/border-bottom:\s*none/);
    expect(open).not.toMatch(/--color-bg-surface/);
  });

  it('gives the app a single grid track that fills the viewport', () => {
    const app = ruleBody(shell(), '.app') ?? '';
    expect(app).toMatch(/position:\s*relative/);
    expect(app).toMatch(/grid-template-rows:\s*1fr;/);
    expect(app).toMatch(/min-height:\s*100dvh/);
  });

  it.each(['.brand', '.sm-toggle'])('%s carries the legibility shadow on every route', (sel) => {
    const body = ruleBody(shell(), sel) ?? ruleBody(css('staggered-menu.css'), sel) ?? '';
    expect(body).toMatch(/text-shadow:\s*var\(--hero-text-shadow\)/);
  });

  it('no longer describes a solid header on inner routes', () => {
    const raw = Object.entries(sheets).find(([p]) => p.endsWith('shell.css'))?.[1] ?? '';
    expect(raw).not.toBe('');
    expect(raw).not.toMatch(/keeps the solid header/);
  });
});

/** The body of the first `@media <query>` block, read by matching braces (rules nest inside). */
function mediaBlock(source: string, query: string): string {
  const start = source.indexOf(`@media ${query}`);
  if (start < 0) throw new Error(`@media ${query} not found`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error(`@media ${query} is not closed`);
}

/** The value of one declaration in a rule body, with whitespace collapsed. */
const decl = (body: string, prop: string): string =>
  (new RegExp(`(?:^|[;{\\s])${prop}:\\s*([^;]+);`).exec(body)?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .trim();

describe('content clears the header, and the inner-route header follows the view column', () => {
  const shell = (): string => css('shell.css');
  const INNER = '.app:not([data-route="landing"]) .site-header__inner';

  it('defines --header-height as the header row min-height plus the header top padding', () => {
    expect(decl(ruleBody(shell(), ':root') ?? '', '--header-height')).toBe(
      'calc( var(--target-min) + var(--space-2) + max(var(--space-1), env(safe-area-inset-top)) )',
    );
  });

  it('pads the top of every inner-route view by the header height plus --space-3', () => {
    expect(decl(ruleBody(shell(), '.view') ?? '', 'padding')).toMatch(
      /^calc\(var\(--header-height\) \+ var\(--space-3\)\) /,
    );
  });

  it('leaves the Home view padding at 0 on top, with a selector that outranks .view', () => {
    expect(decl(ruleBody(shell(), '.view.view--landing') ?? '', 'padding')).toBe(
      '0 0 calc(var(--space-6) + env(safe-area-inset-bottom))',
    );
  });

  it('gives the inner-route header row the 72rem view column and its base side padding', () => {
    const inner = ruleBody(shell(), INNER) ?? '';
    const view = decl(ruleBody(shell(), '.view') ?? '', 'padding');
    expect(decl(inner, 'max-width')).toBe('72rem');
    expect(decl(inner, 'margin')).toBe('0 auto');
    expect(decl(ruleBody(shell(), '.view') ?? '', 'max-width')).toBe('72rem');
    for (const side of ['right', 'left']) {
      const value = decl(inner, `padding-${side}`);
      expect(value).toBe(`max(var(--space-2), env(safe-area-inset-${side}))`);
      expect(view).toContain(value);
    }
  });

  it('bumps the inner-route header side padding with .view at 600px', () => {
    const sm = mediaBlock(shell(), '(min-width: 600px)');
    const inner = ruleBody(sm, INNER) ?? '';
    const view = ruleBody(sm, '.view') ?? '';
    for (const side of ['right', 'left']) {
      const value = decl(inner, `padding-${side}`);
      expect(value).toBe(`max(var(--space-3), env(safe-area-inset-${side}))`);
      expect(decl(view, `padding-${side}`)).toBe(value);
    }
  });

  it('keeps the base header row edge to edge for Home', () => {
    const inner = ruleBody(shell(), '.site-header__inner') ?? '';
    expect(decl(inner, 'max-width')).toBe('none');
    expect(decl(inner, 'padding')).toBe('0 var(--page-edge-right) 0 var(--page-edge-left)');
  });

  it('keeps the keys dock sticky at the bottom with safe-area padding', () => {
    const dock = ruleBody(shell(), '.keys-dock') ?? '';
    expect(decl(dock, 'position')).toBe('sticky');
    expect(decl(dock, 'bottom')).toBe('0');
    expect(decl(dock, 'padding')).toMatch(/env\(safe-area-inset-bottom\)/);
  });
});

describe('view headings use the Home sans-serif heading style', () => {
  const shell = (): string => css('shell.css');

  it.each(['.view h1', '.view h2'])('%s uses --font-body, semibold, -0.03em', (sel) => {
    const body = ruleBody(shell(), sel);
    expect(body, `${sel} not found in shell.css`).not.toBeNull();
    expect(decl(body ?? '', 'font-family')).toBe('var(--font-body)');
    expect(decl(body ?? '', 'font-weight')).toBe('var(--font-weight-semibold)');
    expect(decl(body ?? '', 'letter-spacing')).toBe('-0.03em');
  });

  it('leaves the font size to the base heading scale', () => {
    // No override here keeps the base h1/h2 sizes, which are at or above the 16 px floor.
    expect(ruleBody(shell(), '.view h1') ?? '').not.toMatch(/font-size/);
  });

  it('keeps the keyboard focus ring on the view h1', () => {
    expect(decl(ruleBody(shell(), '.view h1:focus-visible') ?? '', 'outline-color')).toBe(
      'var(--color-focus-ring)',
    );
  });
});

describe('touch targets are at least 48 px', () => {
  const MIN =
    /min-height:\s*(var\(--target-min\)|calc\(var\(--target-min\)[^;]*\)|max\(var\(--target-morse-min-height\)[^;]*\))/;
  it.each([
    ['components.css', '.btn'],
    ['talk.css', '.field'],
    ['talk.css', '.check'],
    ['staggered-menu.css', '.sm-toggle'],
    ['staggered-menu.css', '.sm-item'],
    ['staggered-menu.css', '.sm-more-link'],
    ['shell.css', '.brand'],
    ['shell.css', '.skip-link'],
    ['morse-keys.css', '.morse-key'],
    ['debug-panel.css', '.debug-panel > summary'],
  ])('%s %s', (file, selector) => {
    const body = ruleBody(css(file), selector);
    expect(body, `${selector} not found in ${file}`).not.toBeNull();
    expect(body).toMatch(MIN);
  });

  it('the menu toggle is at least 48 px wide too', () => {
    expect(ruleBody(css('staggered-menu.css'), '.sm-toggle')).toMatch(
      /min-width:\s*var\(--target-min\)/,
    );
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
