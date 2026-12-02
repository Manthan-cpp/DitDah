# Third-party notices

DitDah's own code is MIT licensed (see `LICENSE`). The parts below are not, or come from others.

## AeroShards (React Bits)

`src/ui/components/aero-shards.ts` and `src/ui/components/aero-shards.css` are a port of the
React Bits "AeroShards" component (TypeScript + CSS variant) to a plain DOM module. The shaders and
the simulation are unchanged; the changes are listed at the top of `aero-shards.ts`.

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
licence as AeroShards above (MIT + Commons Clause, copyright (c) 2026 David Haz).

## ScrollExpand (React Bits)

`src/ui/components/scroll-expand.ts` and `src/ui/components/scroll-expand.css` are a port of the
React Bits "ScrollExpand" component (TypeScript + CSS variant) to a plain DOM module, used below
the Home hero. The expansion maths is unchanged; the differences are listed at the top of
`scroll-expand.ts`. Same source and licence as AeroShards above (MIT + Commons Clause,
copyright (c) 2026 David Haz).

## Lenis

Smooth (inertial) wheel scrolling, `lenis` on npm. MIT licence, darkroom.engineering.
https://github.com/darkroomengineering/lenis

## GSAP

Animation (the staggered menu timeline, the Home hero entrance) and ScrollTrigger (the Home
scroll section), `gsap` on npm. Used under the GSAP "Standard 'no charge' license"
(https://gsap.com/standard-license), which allows use in this app. GSAP is installed from npm
and is not copied into this repository.

## vgpu and @vgpu/wgsl

WebGPU helpers used by the Home hero, loaded on demand. MIT licence, Vercel Labs.
https://github.com/vercel-labs/vgpu