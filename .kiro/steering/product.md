---
inclusion: always
---

# Product: DitDah — "One Bit, Full Voice"

## What it is

DitDah is a two-way communication tool for deafblind and severely motor-impaired people
(for example ALS or locked-in syndrome) who can reliably control only one input: a finger tap,
a switch press, or a blink. The user taps Morse code. DitDah decodes it, speaks it aloud to the
conversation partner, and sends the partner's reply back as vibration. It runs on an ordinary
phone browser with no extra hardware.

It resurrects Morse code (1844; retired from commercial maritime use in 1999) and adds the
AI layer earlier Morse-accessibility projects never built.

## Decoding pipeline (three layers, in order)

1. **Adaptive timing normalizer** — learns the user's own tap rhythm (online EWMA of their base
   unit) instead of assuming fixed timing. Algorithmic, not an LLM.
2. **Sequence decoder** — beam search (k = 3) over a character n-gram language model, using the
   ITU-R M.1677-1 trie, to recover from mis-timed symbols and gaps. Algorithmic, not an LLM.
3. **LLM phrase prediction** — expands a few decoded letters plus recent conversation into 1–3
   suggested full phrases (the SpeakFaster mechanism). The user must explicitly accept a
   suggestion. Optional and network-dependent; everything else works offline.

## Who it is for

- Primary: deafblind users and users with severe motor impairment and a single reliable input.
- Secondary: their conversation partner (sighted, hearing), who reads/hears the output and
  types short replies.

## Honest framing (mandatory in UI copy, docs, demo, and chat)

- DitDah is **"AI-assisted texting rate, not real-time."** Never call it real-time or
  conversation-speed. Raw Morse is roughly 6–15 WPM depending on impairment; the target is
  roughly 2–3x raw Morse with AI assistance, and only once Phase 9 measures it.
- Never present an accuracy number that has not been produced by the evaluation harness
  (`docs/accuracy-table.md`). In particular, do not cite "~98%+" 2-key accuracy as measured
  until Phase 9 measures it.
- The impaired-user timing data is **synthetic** (Phase 6 simulator), because no public dataset
  exists. Say so plainly and present the simulator as a reusable contribution.

## Prior art (disclose; never imply DitDah is first)

- **MIO** (Durham University, 2022) — Android vibrotactile Morse interface, 3-button keypad,
  200 ms / 600 ms vibration, tested with 2 deafblind participants. Fixed timing, no AI.
- **Samsung Good Vibes** (2019) — two-way vibrotactile Morse accessibility feature.
- **Project-Morse** (HackUTD 2019) — Morse ↔ text ↔ voice ↔ vibration for deafblind users. Its
  "What's Next" proposed ML phrase suggestions; nobody finished that. DitDah builds that layer.
- **Arato et al.** (2014) — one deafblind user, Morse-Braille hybrid, 10–15 chars/min.
- **SpeakFaster** (Google, *Nature Communications*, 2024) — LLM expansion of typed initials for
  ALS eye-gaze users; 57% fewer motor actions in simulation, 29–60% faster in lab/field tests.
  DitDah ports this mechanism from eye-gaze typing to Morse tapping.

## Ethics

- No AI output (beam-search correction or LLM expansion) is spoken or sent without user
  visibility and, for LLM phrases, an explicit accept action (Law 7).
- Low-confidence decodes are flagged to the partner, never presented as certain.
- Phrase prediction sends decoded text and recent turns to a third-party LLM. The UI must say
  so, and the free-tier data-use terms must be disclosed (see Phase 13 notes).

## Hackathon context

- **Kiroween 2026**, Resurrection track, Devpost. Deadline **Dec 4, 2026, 2:00 PM PST**
  (Dec 5, 3:30 AM IST); submit at least 2 hours early.
- **Judging: five equally weighted pillars (20% each):**
  1. Potential Value / Impact
  2. Technological Implementation & Use of Kiro
  3. Design & Polish
  4. Innovation & Idea
  5. Presentation / Pitch
  (Exact Devpost wording to be re-verified in Phases 20/22.)
- Judges inspect `.kiro/` directly. Specs, steering, and hooks are graded deliverables and must
  reflect the real system. `.kiro/` is never gitignored.
- Mandatory artifacts: public GitHub repo with MIT license, visible `.kiro/`, working demo URL,
  video under 3 minutes, written Kiro-usage explanation.

## Source documents

The root-level `plan.md` (what each phase builds), `system-design.md` (architectural rules per
phase), and `design.md` (visual and motion language) are authoritative. Work proceeds one phase
at a time, Phases 0–22 in order, stopping for explicit approval after each.