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

describe('colour tokens: contrast', () => {
  const surfaces = ['color-bg-base', 'color-bg-surface', 'color-bg-elevated'];

  it.each(
    surfaces.flatMap((bg) =>
      [
        'color-text-primary',
        'color-text-muted',
        'color-accent-primary',
        'color-accent-secondary',
        'color-success',
        'color-warning',
        'color-danger',
      ].map((fg) => [fg, bg] as const),
    ),
  )('%s on %s meets 4.5:1 (usable as body text)', (fg, bg) => {
    expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(BODY_TEXT);
  });

  it.each(surfaces)('focus ring on %s meets 3:1', (bg) => {
    expect(contrastRatio(color('color-focus-ring'), color(bg))).toBeGreaterThanOrEqual(LARGE_OR_UI);
  });

  it.each([
    'color-accent-primary',
    'color-accent-primary-hover',
    'color-accent-primary-press',
    'color-accent-secondary',
    'color-accent-secondary-hover',
    'color-accent-secondary-press',
  ])('text on %s (button label) meets 4.5:1', (bg) => {
    expect(contrastRatio(color('color-on-accent'), color(bg))).toBeGreaterThanOrEqual(BODY_TEXT);
  });

  it.each(surfaces)('control borders on %s meet 3:1 (WCAG 1.4.11)', (bg) => {
    expect(contrastRatio(color('color-border-control'), color(bg))).toBeGreaterThanOrEqual(
      LARGE_OR_UI,
    );
  });

  it('background is warm near-black, not pure black', () => {
    expect(colors['color-bg-base']?.toLowerCase()).not.toBe('#000000');
    const [r, , b] = color('color-bg-base');
    expect(r).toBeGreaterThan(b); // warm undertone
  });
});

describe('Dot (amber) vs Dash (teal) distinguishability', () => {
  const dot = color('color-accent-primary');
  const dash = color('color-accent-secondary');
  const MIN_DELTA_E = 30; // CIE76; > 20 reads as clearly different colours

  it('is clearly distinct with typical colour vision', () => {
    expect(deltaE76(dot, dash)).toBeGreaterThanOrEqual(MIN_DELTA_E);
  });

  it.each<Cvd>(['protanopia', 'deuteranopia', 'tritanopia'])(
    'stays clearly distinct under simulated %s',
    (type) => {
      expect(deltaE76(simulateCvd(dot, type), simulateCvd(dash, type))).toBeGreaterThanOrEqual(
        MIN_DELTA_E,
      );
    },
  );

  it('warning is distinguishable from the Dot accent with typical vision', () => {
    // Under CVD these converge; warning states always carry an icon (accessibility-rules.md).
    expect(deltaE76(color('color-warning'), dot)).toBeGreaterThanOrEqual(15);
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
