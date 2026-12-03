# Third-party notices

DitDah's own code is MIT licensed (see `LICENSE`). The parts below are not, or come from others.

## GhostFibers (React Bits)

`src/ui/components/ghost-fibers.ts` and `src/ui/components/ghost-fibers.css` are a port of the
React Bits "GhostFibers" component (TypeScript + CSS variant) to a plain DOM module, the Home hero
backdrop. The shaders and the render loop are unchanged; the changes are listed at the top of
`ghost-fibers.ts`.

Source: https://github.com/DavidHDev/react-bits

Licence: MIT + Commons Clause License Condition v1.0. Copyright (c) 2026 David Haz.

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software
> and associated documentation files (the "Software"), to deal in the Software without
> restriction, including without limitation the rights to use, copy, modify, merge, publish, and
> distribute the Software as part of an application, website, or product, subject to the
> following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> **Commons Clause Restriction.** You may use this Software, including for any commercial
> purpose, so long as you do not sell, sublicense, or redistribute the components themselves,
> whether alone, in a bundle, or as a ported version.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
> BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
> DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The full text is at https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md. In short: the
port is used here as part of this application only. Do not copy it out of DitDah to sell or
redistribute it as a component.

## StaggeredMenu (React Bits)

`src/ui/components/staggered-menu.ts` and `src/ui/components/staggered-menu.css` are a port of the
React Bits "StaggeredMenu" component (TypeScript + CSS variant), the site navigation. It is
rebuilt as plain DOM with no React, animated with GSAP like the original. The layout, colour layers, staggered timings, numbering, and text roll follow the
original; the differences are listed at the top of `staggered-menu.ts`. Same source and the same
licence as GhostFibers above (MIT + Commons Clause, copyright (c) 2026 David Haz).

## ScrollExpand (React Bits)

`src/ui/components/scroll-expand.ts` and `src/ui/components/scroll-expand.css` are a port of the
React Bits "ScrollExpand" component (TypeScript + CSS variant) to a plain DOM module, used below
the Home hero. The expansion maths is unchanged; the differences are listed at the top of
`scroll-expand.ts`. Same source and licence as GhostFibers above (MIT + Commons Clause,
copyright (c) 2026 David Haz).

## ScrollReveal (React Bits)

`src/ui/components/scroll-reveal.ts` and `src/ui/components/scroll-reveal.css` are a port of the
React Bits "ScrollReveal" component (TypeScript + CSS variant) to a plain DOM module, used for the
word-by-word history passage on Home. The splitting and reveal maths are unchanged; the
differences are listed at the top of `scroll-reveal.ts`. Same source and licence as GhostFibers
above (MIT + Commons Clause, copyright (c) 2026 David Haz).

## ColorBends (React Bits)

`src/ui/components/color-bends.ts` and `src/ui/components/color-bends.css` are a port of the
React Bits "ColorBends" component (TypeScript + CSS variant) to a plain DOM module, the fixed
backdrop behind Home below the hero. It draws with raw WebGL instead of `three`; the fragment
shader's `main()` body is unchanged, and the other differences are listed at the top of
`color-bends.ts`. Same source and licence as GhostFibers above (MIT + Commons Clause,
copyright (c) 2026 David Haz).

## Portrait of Samuel Morse

`public/media/samuel-morse.jpg`, the portrait in the Home history section. It is believed to be a
public-domain 19th-century engraving.

Source: to be confirmed by the project owner before release.

Licence: to be confirmed by the project owner before release.

## Telegraph illustration

`public/media/telegraph-1837.jpg`, the illustration of Samuel Morse and Alfred Vail in the Home
"Invention" section. Supplied by the project owner.

Source: to be confirmed by the project owner before release.

Licence: to be confirmed by the project owner before release.

## First telegraph message collage

`public/media/telegraph-1844.jpg`, the collage about the first telegraph message (24 May 1844) in
the Home "Legacy" section. Supplied by the project owner.

Source: to be confirmed by the project owner before release.

Licence: to be confirmed by the project owner before release.

## Lenis

Smooth (inertial) wheel scrolling, `lenis` on npm. MIT licence, darkroom.engineering.
https://github.com/darkroomengineering/lenis

## GSAP

Animation (the staggered menu timeline, the Home hero entrance) and ScrollTrigger (the Home
scroll section and its captions), `gsap` on npm. Used under the GSAP "Standard 'no charge' license"
(https://gsap.com/standard-license), which allows use in this app. GSAP is installed from npm
and is not copied into this repository.

## Galaxy (React Bits)

`src/ui/components/galaxy.ts` and `src/ui/components/galaxy.css` are a port of the React Bits
"Galaxy" component (TypeScript + CSS variant) to a plain DOM module, used as the fixed
background on Transmit, Receive, and History. Same source and licence as above (MIT + Commons
Clause, copyright (c) 2026 David Haz).

## Hyperspeed (React Bits)

`src/ui/components/hyperspeed.ts` and `src/ui/components/hyperspeed.css` are a port of the React
Bits "Hyperspeed" component (TypeScript + CSS variant) to a plain DOM module, used as the
background inside Home's emerging footer. Same source and licence as above (MIT + Commons Clause,
copyright (c) 2026 David Haz).
