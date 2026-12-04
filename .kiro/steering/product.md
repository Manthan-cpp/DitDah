---
inclusion: always
---

# Product: DitDah — "One Bit, Full Voice"

## What it is

DitDah ("Speak in dots and dashes.") is a two-way communication tool for deafblind and severely
motor-impaired people (for example ALS or locked-in syndrome) who can reliably control an input
such as a finger tap, key press, or assistive switch. The user taps Morse code. DitDah decodes it,
speaks it aloud to the conversation partner, and sends the partner's reply back as vibration. It
runs on an ordinary phone browser with no extra hardware.

It resurrects Morse code (first public telegraph message 1844; no longer a required international maritime
distress mode since 1 February 1999) and adds the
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
  conversation-speed. No words-per-minute figure is claimed: typing speed has not been measured with real
  users, and the evaluation harness measures decoding accuracy, not speed. Any speed-up from
  phrase suggestions is unmeasured. The only live figure is the demo overlay's count of taps
  saved, which counts taps and says nothing about rate.
- Never present an accuracy number that has not been produced by the evaluation harness
  (`docs/accuracy-table.md`). The table is in. Calibrated two-key accuracy is far from "~98%" for impaired profiles, and
  calibrated two-key beam search does not beat the fixed baseline on character accuracy; its
  gains show with an uncalibrated start and with one-key (full-timing) input. Quote the table,
  not a round number. The LLM stage has no accuracy or speed figure at all.
- The impaired-user timing data is **synthetic** (Phase 6 simulator), because no public dataset
  exists. Say so plainly and present the simulator as a reusable contribution.

## Prior art (disclose; never imply DitDah is first)

Each entry below was checked against its primary source (Nov 2026).

- **MIO** (Kutner and Hadzidedic, Durham University; IEEE Haptics Symposium 2022, arXiv
  2205.04802) — Android vibrotactile Morse interface, 3-button keypad (dot, square, dash),
  200 ms dot and 600 ms dash vibration, evaluated with 2 deafblind participants. Fixed timing, no
  AI.
- **Samsung Good Vibes** (2019) — two-way vibrotactile Morse app with one interface for the
  deafblind user and one for a sighted user. Known here only through the MIO paper, which found
  no published usability study of it.
- **Project-Morse** (HackUTD IV, December 2019, Devpost) — Morse, text, voice, and vibration for
  deafblind users. Its "What's Next" proposed machine learning for "suggestive simplifications"
  of common phrases. DitDah builds that kind of layer.
- **Arato et al.** (2014, ICCHP, Springer) — one Hungarian deafblind person, SMS on an Android
  phone, Morse and Braille on vibration. Per the MIO paper, about 15 characters per minute for
  known text and 10 for unknown text.
- **SpeakFaster** (Google, *Nature Communications*, 2024) — an LLM expands highly abbreviated
  text for eye-gaze typists with ALS. 57% fewer motor actions than a predictive keyboard in
  offline simulation; text entry 29–60% faster in lab and field tests with two ALS users.
  DitDah applies the expansion idea to Morse tapping. Those figures are theirs, not DitDah's.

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