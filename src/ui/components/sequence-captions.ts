/**
 * Captions over Home's image sequence. ScrollExpand reports the wanted frame and whether the
 * media fills the screen (`frames.onFrame`); `update` maps that to one of three captions, one
 * per 100-frame window, and switches with GSAP. On enter the words reveal quickly one after
 * another (fade, blur 4px, base opacity 0.1, small rise, like the history ScrollReveal); on
 * leave the caption fades out drifting up. Under reduced motion the switch is a plain opacity
 * change.
 */
import { gsap } from '../motion/gsap';
import { motionReduced } from '../motion/reduced';
import './sequence-captions.css';

/** 0 = no caption. */
export type CaptionId = 0 | 1 | 2 | 3;

/** Which caption shows for a wanted frame (1-based) and the expanded state. */
export function captionFor(wanted: number, expanded: boolean): CaptionId {
  if (!expanded) return 0;
  if (wanted <= 100) return 1;
  if (wanted <= 200) return 2;
  return 3;
}

/** The caption copy, one array of parts per caption (caption 2 has a left and a right part). */
export const CAPTIONS: ReadonlyArray<{ id: 1 | 2 | 3; parts: ReadonlyArray<[string, string]> }> = [
  {
    id: 1,
    parts: [
      [
        'main',
        'For someone with ALS or locked-in syndrome, every tap is decoded and spoken aloud to the person beside them.',
      ],
    ],
  },
  {
    id: 2,
    parts: [
      ['left', 'Their partner types a reply.'],
      ['right', 'A deafblind hand feels it in Morse.'],
    ],
  },
  {
    id: 3,
    parts: [
      [
        'main',
        'One finger, one switch, even one blink. A single reliable movement is all DitDah needs.',
      ],
    ],
  },
];

export interface SequenceCaptions {
  update(wanted: number, expanded: boolean): void;
  destroy(): void;
}

const HIDDEN_WORD = { opacity: 0.1, filter: 'blur(4px)', y: 8 };
const SHOWN_WORD = { opacity: 1, filter: 'blur(0px)', y: 0 };

/** A `<p>` that carries the full text as its name, with the words as hidden spans. */
function renderPart(doc: Document, text: string): { p: HTMLElement; words: HTMLElement[] } {
  const p = doc.createElement('p');
  p.className = 'seq-caption__text';
  p.setAttribute('aria-label', text);
  const words: HTMLElement[] = [];
  for (const token of text.split(/(\s+)/)) {
    if (token === '') continue;
    if (/^\s+$/.test(token)) {
      p.append(doc.createTextNode(token));
      continue;
    }
    const span = doc.createElement('span');
    span.className = 'seq-caption__word';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = token;
    p.append(span);
    words.push(span);
  }
  return { p, words };
}

export function mountSequenceCaptions(stage: HTMLElement): SequenceCaptions {
  const doc = stage.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'seq-captions';
  const groups = new Map<CaptionId, HTMLElement>();
  const wordsOf = new Map<CaptionId, HTMLElement[]>();
  stage.append(root);
  for (const caption of CAPTIONS) {
    const group = doc.createElement('div');
    group.className = `seq-caption seq-caption--${caption.id}`;
    group.dataset.caption = String(caption.id);
    root.append(group);
    const list: HTMLElement[] = [];
    for (const [slot, text] of caption.parts) {
      const part = doc.createElement('div');
      part.className = `seq-caption__part seq-caption__part--${slot}`;
      const { p, words } = renderPart(doc, text);
      part.append(p);
      group.append(part);
      list.push(...words);
    }
    groups.set(caption.id, group);
    wordsOf.set(caption.id, list);
  }
  const all = [...groups.values()];
  const allWords = [...wordsOf.values()].flat();
  gsap.set(all, { autoAlpha: 0, y: 0 });

  let active: CaptionId = 0;
  let live = true;

  const resetWords = (id: CaptionId): void => {
    const words = wordsOf.get(id) ?? [];
    gsap.killTweensOf(words);
    gsap.set(words, HIDDEN_WORD);
  };

  return {
    update(wanted, expanded) {
      if (!live) return;
      const next = captionFor(wanted, expanded);
      if (next === active) return;
      const prev = active;
      active = next;
      const oldGroup = groups.get(prev);
      const newGroup = groups.get(next);
      if (motionReduced(doc)) {
        gsap.killTweensOf(all);
        gsap.killTweensOf(allWords);
        for (const g of all) if (g !== newGroup) gsap.set(g, { autoAlpha: 0, y: 0 });
        gsap.set(allWords, { opacity: 1, filter: 'none', y: 0 });
        if (newGroup) gsap.set(newGroup, { autoAlpha: 1, y: 0 });
        return;
      }
      if (oldGroup) {
        gsap.to(oldGroup, {
          autoAlpha: 0,
          y: -12,
          duration: 0.35,
          ease: 'power2.in',
          overwrite: true,
          onComplete: () => {
            if (active !== prev) resetWords(prev);
          },
        });
      }
      if (newGroup) {
        gsap.killTweensOf(newGroup);
        gsap.fromTo(
          newGroup,
          { autoAlpha: 0, y: 0 },
          { autoAlpha: 1, y: 0, duration: 0.2, ease: 'power1.out', overwrite: true },
        );
        gsap.fromTo(wordsOf.get(next) ?? [], HIDDEN_WORD, {
          ...SHOWN_WORD,
          duration: 0.35,
          stagger: 0.035,
          ease: 'power2.out',
          overwrite: true,
        });
      }
    },
    destroy() {
      if (!live) return;
      live = false;
      gsap.killTweensOf(all);
      gsap.killTweensOf(allWords);
      root.remove();
    },
  };
}
