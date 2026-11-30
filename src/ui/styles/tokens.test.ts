import { describe, expect, it } from 'vitest';
import {
  type Cvd,
  contrastRatio,
  deltaE76,
  parseColorTokens,
  parseHex,
  type Rgb,
  simulateCvd,
} from './color-audit';
import motionCss from './motion.css?raw';
import tokensCss from './tokens.css?raw';

const colors = parseColorTokens(tokensCss);
const color = (name: string): Rgb => {
  const hex = colors[name];
  if (!hex) throw new Error(`Missing colour token --${name}`);
  return parseHex(hex);
};

/** Every stylesheet under src/ui, so new component CSS is audited automatically. */
const allCss = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const BODY_TEXT = 4.5; // WCAG 1.4.3 normal text
const LARGE_OR_UI = 3; // WCAG 1.4.3 large text, 1.4.11 non-text UI

describe('palette: obsidian, lavender, electric violet, white', () => {
  it.each([
    ['color-bg-base', '#141218'],
    ['color-accent-secondary', '#b69cd0'],
    ['color-accent-primary', '#5324f8'],
    ['color-text-primary', '#ffffff'],
    ['color-on-accent-primary', '#ffffff'],
    ['color-on-accent-secondary', '#141218'],
  ])('--%s is the reference colour %s', (name, hex) => {
    expect(colors[name]?.toLowerCase()).toBe(hex);
  });

  it('background is obsidian near-black, not pure black', () => {
    expect(colors['color-bg-base']?.toLowerCase()).not.toBe('#000000');
  });

  /** HSL hue in degrees and saturation 0..1. */
  const hueSat = ([r, g, b]: Rgb): [number, number] => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return [0, 0];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s];
  };
  const STATUS = new Set(['color-success', 'color-warning', 'color-danger']);

  it.each(Object.keys(colors).filter((n) => !STATUS.has(n)))(
    '--%s is white or a violet/lavender tint (no amber, brown, or teal left)',
    (name) => {
      const [hue, sat] = hueSat(color(name));
      if (sat < 0.05) return;
      expect(hue, name).toBeGreaterThanOrEqual(240);
      expect(hue, name).toBeLessThanOrEqual(290);
    },
  );
});

describe('colour tokens: contrast', () => {
  const surfaces = ['color-bg-base', 'color-bg-surface', 'color-bg-elevated'];

  it.each(
    surfaces.flatMap((bg) =>
      [
        'color-text-primary',
        'color-text-muted',
        'color-accent-primary-text',
        'color-accent-secondary',
        'color-success',
        'color-warning',
        'color-danger',
      ].map((fg) => [fg, bg] as const),
    ),
  )('%s on %s meets 4.5:1 (usable as body text)', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(BODY_TEXT);
  });

  it.each(surfaces)('electric violet is never text on %s: it is below 4.5:1 there', (bg) => {
    // Documents why --color-accent-primary-text exists. The stylesheet audit below enforces it.
    expect(contrastRatio(color('color-accent-primary'), color(bg))).toBeLessThan(BODY_TEXT);
  });

  it.each(surfaces)('focus ring on %s meets 3:1', (bg) => {
    expect(contrastRatio(color('color-focus-ring'), color(bg))).toBeGreaterThanOrEqual(LARGE_OR_UI);
  });

  it.each([
    ['color-on-accent-primary', 'color-accent-primary'],
    ['color-on-accent-primary', 'color-accent-primary-hover'],
    ['color-on-accent-primary', 'color-accent-primary-press'],
    ['color-on-accent-secondary', 'color-accent-secondary'],
    ['color-on-accent-secondary', 'color-accent-secondary-hover'],
    ['color-on-accent-secondary', 'color-accent-secondary-press'],
  ])('%s on %s (button and key label) meets 4.5:1', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(BODY_TEXT);
  });

  it.each(surfaces)('control borders on %s meet 3:1 (WCAG 1.4.11)', (bg) => {
    expect(contrastRatio(color('color-border-control'), color(bg))).toBeGreaterThanOrEqual(
      LARGE_OR_UI,
    );
  });

  it.each(surfaces)('the Dot key edge (light violet) meets 3:1 on %s', (bg) => {
    expect(contrastRatio(color('color-accent-primary-text'), color(bg))).toBeGreaterThanOrEqual(
      LARGE_OR_UI,
    );
  });
});

describe('Dot (violet) vs Dash (lavender) key distinguishability', () => {
  const MIN_DELTA_E = 30; // CIE76; > 20 reads as clearly different colours
  const states = [
    ['rest', 'color-accent-primary', 'color-accent-secondary'],
    ['hover', 'color-accent-primary-hover', 'color-accent-secondary-hover'],
    ['press', 'color-accent-primary-press', 'color-accent-secondary-press'],
  ] as const;

  it.each(states)('%s: clearly distinct with typical colour vision', (_s, dotName, dashName) => {
    expect(deltaE76(color(dotName), color(dashName))).toBeGreaterThanOrEqual(MIN_DELTA_E);
  });

  it.each(
    states.flatMap(([s, dotName, dashName]) =>
      (['protanopia', 'deuteranopia', 'tritanopia'] as Cvd[]).map(
        (type) => [s, type, dotName, dashName] as const,
      ),
    ),
  )('%s: stays clearly distinct under simulated %s', (_s, type, dotName, dashName) => {
    expect(
      deltaE76(simulateCvd(color(dotName), type), simulateCvd(color(dashName), type)),
    ).toBeGreaterThanOrEqual(MIN_DELTA_E);
  });

  it('the Dot and Dash text accents on dark surfaces differ with typical vision', () => {
    // Used for placeholders and message bars, always beside a glyph, label, or bar width.
    expect(
      deltaE76(color('color-accent-primary-text'), color('color-accent-secondary')),
    ).toBeGreaterThanOrEqual(20);
  });

  it('warning is distinguishable from the Dot accents with typical vision', () => {
    // Warning states always carry an icon as well (accessibility-rules.md).
    expect(deltaE76(color('color-warning'), color('color-accent-primary'))).toBeGreaterThanOrEqual(
      30,
    );
    expect(
      deltaE76(color('color-warning'), color('color-accent-primary-text')),
    ).toBeGreaterThanOrEqual(30);
  });
});

describe('Home hero: text and buttons', () => {
  // There is no scrim over the shards, so contrast is checked against the obsidian base the hero
  // is painted on. Where a bright shard passes behind a glyph, the obsidian text shadow
  // (--hero-text-shadow) gives the stroke its own dark edge.
  it.each(['color-text-primary', 'color-text-muted', 'color-accent-secondary'])(
    '%s on the hero base meets 4.5:1',
    (fg) => {
      expect(contrastRatio(color(fg), color('color-bg-base'))).toBeGreaterThanOrEqual(BODY_TEXT);
    },
  );

  it('the white Transmit button and its hover take obsidian text at 4.5:1 or more', () => {
    for (const bg of ['color-text-primary', 'color-hero-primary-hover']) {
      expect(contrastRatio(color('color-bg-base'), color(bg)), bg).toBeGreaterThanOrEqual(
        BODY_TEXT,
      );
    }
  });

  it('the Receive button fill (5% white over the base) keeps white text at 4.5:1 or more', () => {
    const base = color('color-bg-base');
    const fill = [0, 1, 2].map((i) => 0.95 * (base[i] as number) + 0.05) as unknown as Rgb;
    expect(contrastRatio(color('color-text-primary'), fill)).toBeGreaterThanOrEqual(BODY_TEXT);
  });

  it('the hero text shadow is obsidian, not a colour glow', () => {
    expect(tokensCss).toMatch(/--hero-text-shadow:[^;]*rgb\(6 5 10 \/ 0\.8\)/);
  });
});

describe('staggered menu panel', () => {
  it.each(['color-on-menu', 'color-menu-accent'])(
    '%s on the white menu sheet meets 4.5:1',
    (fg) => {
      expect(contrastRatio(color(fg), color('color-menu-surface'))).toBeGreaterThanOrEqual(
        BODY_TEXT,
      );
    },
  );

  it('the focus ring on the sheet (obsidian) meets 3:1', () => {
    expect(
      contrastRatio(color('color-on-menu'), color('color-menu-surface')),
    ).toBeGreaterThanOrEqual(LARGE_OR_UI);
  });
});

describe('typography and spacing tokens', () => {
  const value = (name: string): string => {
    const m = new RegExp(`--${name}\\s*:\\s*([^;]+);`).exec(tokensCss);
    if (!m?.[1]) throw new Error(`Missing token --${name}`);
    return m[1].trim();
  };

  it('smallest font size is at least 16px', () => {
    expect(Number.parseFloat(value('font-size-sm')) * 16).toBeGreaterThanOrEqual(16);
  });

  it('body line-height is at least 1.5', () => {
    expect(Number.parseFloat(value('line-height-body'))).toBeGreaterThanOrEqual(1.5);
  });

  it('spacing scale is 8px based', () => {
    for (let i = 1; i <= 8; i++) {
      const px = Number.parseFloat(value(`space-${i}`)) * 16;
      expect(px % 8).toBe(0);
    }
  });

  it.each(['radius-sm', 'radius-md', 'radius-lg'])('%s is between 8 and 12px', (name) => {
    const px = Number.parseFloat(value(name));
    expect(px).toBeGreaterThanOrEqual(8);
    expect(px).toBeLessThanOrEqual(12);
  });

  it('touch target floor is 48px', () => {
    expect(value('target-min')).toBe('48px');
  });
});

describe('motion tokens', () => {
  it.each([
    ['duration-instant', '80ms'],
    ['duration-fast', '150ms'],
    ['duration-base', '250ms'],
    ['duration-slow', '400ms'],
  ])('--%s is %s', (name, expected) => {
    expect(motionCss).toMatch(new RegExp(`--${name}:\\s*${expected};`));
  });

  it.each(['ease-standard', 'ease-emphasized', 'ease-exit'])('--%s is a cubic-bezier', (name) => {
    expect(motionCss).toMatch(new RegExp(`--${name}:\\s*cubic-bezier\\(`));
  });

  it('has a central reduced-motion override that neutralises translate and scale', () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(motionCss);
    expect(block?.[1]).toBeDefined();
    for (const token of ['motion-shift-sm', 'motion-shift-md', 'motion-lift']) {
      expect(block?.[1]).toMatch(new RegExp(`--${token}:\\s*0px;`));
    }
    for (const token of ['motion-scale-hover', 'motion-scale-press', 'motion-scale-enter']) {
      expect(block?.[1]).toMatch(new RegExp(`--${token}:\\s*1;`));
    }
  });
});

describe('stylesheet audit (anti-teleportation and compositor-only rules)', () => {
  const files = Object.entries(allCss);
  const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
  const declarations = (css: string, prop: RegExp): string[] =>
    [...stripComments(css).matchAll(new RegExp(`(?:^|[;{\\s])(${prop.source})\\s*:([^;]+);`, 'g'))]
      .map((m) => m[2] ?? '')
      .filter(Boolean);

  it('found the stylesheets to audit', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  it.each(files)('%s: no hardcoded durations or easing curves outside motion.css', (path, css) => {
    if (path.endsWith('/motion.css')) return;
    for (const d of declarations(css, /transition[\w-]*|animation[\w-]*/)) {
      // Token references such as var(--ease-standard) are allowed; check only what remains.
      expect(d.replace(/var\([^)]*\)/g, ''), path).not.toMatch(
        /\d+m?s\b|cubic-bezier|\b(ease|linear|ease-in|ease-out)\b/,
      );
    }
  });

  it.each(files)('%s: never transitions "all" or layout properties', (path, css) => {
    for (const d of declarations(css, /transition(?:-property)?/)) {
      expect(d, path).not.toMatch(/\ball\b/);
      expect(d, path).not.toMatch(
        /\b(width|height|top|left|right|bottom|margin[\w-]*|padding[\w-]*|box-shadow|inset)\b/,
      );
    }
  });

  it.each(files)('%s: no raw hex colours outside tokens.css', (path, css) => {
    if (path.endsWith('/tokens.css')) return;
    expect(stripComments(css)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it.each(files)('%s: electric violet is only a fill, never text or a border', (path, css) => {
    for (const d of declarations(
      css,
      /color|border[\w-]*|outline[\w-]*|accent-color|caret-color|text-decoration[\w-]*/,
    )) {
      expect(d, path).not.toMatch(/var\(--color-accent-primary(-hover|-press)?\)/);
    }
  });

  it.each(files)('%s: no retired colour tokens', (path, css) => {
    expect(css, path).not.toMatch(/--color-on-accent\)/);
  });

  it.each(files)('%s: no pill shapes', (_path, css) => {
    for (const d of declarations(css, /border-radius/)) {
      expect(d).not.toMatch(/999|9999|50%|100%/);
    }
  });

  it.each(files)('%s: no 0ms transitions', (_path, css) => {
    for (const d of declarations(css, /transition[\w-]*/)) {
      expect(d).not.toMatch(/(^|[\s,])0m?s\b/);
    }
  });
});
