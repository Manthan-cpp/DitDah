import { talkRoleFromSearch } from '../../adapters/sync/broadcast-sync';
import { createStreamingDecoder, DEFAULT_LM, type DecodedWord } from '../../core/decoder';
import { buildPredictionInput, tapsSaved } from '../../core/predict';
import { isDebugMode, mountDebugPanel } from '../components/debug-panel';
import { mountDraftView } from '../components/draft-view';
import { mountHapticPanel } from '../components/haptic-panel';
import { mountInputReadout } from '../components/input-readout';
import { mountMorseKeys } from '../components/morse-keys';
import { mountReplyForm } from '../components/reply-form';
import { mountSpokenBanner } from '../components/spoken-banner';
import { mountSuggestionStrip } from '../components/suggestion-strip';
import { mountTranscript } from '../components/transcript';
import { createBrowserServices } from '../services';
import { bindSpeechEffects, bindVibrationEffects, createReplyPlayback } from './talk-effects';
import type { MountContext } from './types';

export const talkView = (): string => `
  <div class="talk">
    <h1 class="talk__title" id="talk-title" tabindex="-1">Conversation</h1>

    <section class="talk__pane talk__pane--sender" aria-labelledby="sender-title">
      <h2 class="talk__subtitle" id="sender-title">Your messages</h2>
      <div data-slot="transcript"></div>
      <div data-slot="draft"></div>
      <div data-slot="suggestions"></div>
      <div data-slot="haptics"></div>
      <div data-slot="readout"></div>
      <div data-slot="debug"></div>
      <div class="keys-dock" role="group" aria-label="Morse keys" data-slot="keys"></div>
    </section>

    <section class="talk__pane talk__pane--partner" aria-labelledby="partner-title">
      <h2 class="talk__subtitle" id="partner-title">Partner view</h2>
      <div data-slot="p-banner"></div>
      <div data-slot="p-transcript"></div>
      <div data-slot="p-draft"></div>
      <div data-slot="p-reply"></div>
    </section>
  </div>
`;

/**
 * Wire the Talk screen: keys -> live decoding -> draft -> speech and transcript, partner replies
 * -> vibration and pulse, and optional phrase suggestions. Everything flows through the session
 * store, so a second tab with `?role=partner` (or the split screen at 900 px and wider) sees and
 * hears the same conversation.
 */
export function mountTalk(root: HTMLElement, ctx: MountContext): () => void {
  const doc = root.ownerDocument;
  const win = doc.defaultView as Window;
  const { session } = ctx;
  const services = { ...createBrowserServices(win, session), ...ctx.services };
  const role = talkRoleFromSearch(win.location.search);
  const slot = (name: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(`[data-slot="${name}"]`);
    if (!el) throw new Error(`Talk view is missing its "${name}" slot`);
    return el;
  };
  const talk = root.querySelector<HTMLElement>('.talk');
  if (role && talk) talk.dataset.role = role;

  const cleanups: Array<() => void> = [];
  const own = (fn: () => void): void => void cleanups.push(fn);

  // ----- Partner side: what is spoken and shown, and the reply box.
  if (role !== 'sender') {
    const speech = services.createSpeech();
    own(() => speech.dispose());
    own(bindSpeechEffects(session, speech));
    own(mountSpokenBanner(slot('p-banner'), { session, speech }));
    own(
      mountTranscript(slot('p-transcript'), {
        session,
        live: false,
        senderLabel: 'Tapped',
        partnerLabel: 'You replied',
        emptyTitle: 'Waiting for the first message',
        emptyBody:
          'Decoded words show here and are spoken. Replies you send are felt as vibration.',
      }),
    );
    own(mountDraftView(slot('p-draft'), { session, live: false, label: 'Message being tapped' }));
    own(mountReplyForm(slot('p-reply'), { session }));
  }

  // ----- Sender side: tapping, decoding, vibration, suggestions.
  if (role !== 'partner') {
    const stream = createStreamingDecoder({
      beam: { lm: DEFAULT_LM },
      normalizer: { unitMs: session.getState().profile.unitMs },
    });
    const { player, tone } = services.createPlayer();
    const predictor = services.createPredictor();
    const playback = createReplyPlayback(session, player);
    own(() => {
      saveUnit();
      predictor.dispose();
      player.dispose();
      tone.dispose();
    });
    own(bindVibrationEffects(session, playback));

    const saveUnit = (): void => {
      const u = Math.round(stream.unitMs);
      if (u !== session.getState().profile.unitMs) {
        session.dispatch({ type: 'profile/set', patch: { unitMs: u } });
      }
    };
    const addWords = (words: DecodedWord[]): void => {
      if (!words.length) return;
      session.dispatch({ type: 'draft/words', words });
      saveUnit();
    };
    const suggest = (): void => {
      if (!session.getState().prefs.predictionEnabled) return;
      const { turns } = session.getState();
      predictor.request(buildPredictionInput(stream.peek(), turns));
    };

    const finishMessage = (): void => {
      addWords(stream.finish());
      const { draft, prefs } = session.getState();
      if (draft.words.length) {
        const text = draft.words.map((w) => w.text).join(' ');
        const confidence = Math.min(...draft.words.map((w) => w.confidence));
        session.dispatch({
          type: 'turn/commit',
          turn: session.makeTurn('sender', text, { confidence }),
          clearDraft: true,
          // Words were already spoken as they were decoded, unless that is switched off.
          speak: !prefs.speakIncrementally,
        });
      } else {
        session.dispatch({ type: 'draft/clear' });
      }
      stream.reset();
      predictor.request(null);
    };
    const clearMessage = (): void => {
      stream.reset();
      session.dispatch({ type: 'draft/clear' });
      predictor.request(null);
    };
    const acceptSuggestion = (phrase: string): void => {
      // The tap on the suggestion is the confirmation. The phrase replaces what was decoded.
      const spent = session.getState().draft.taps;
      const saved = tapsSaved(phrase, spent);
      session.dispatch({
        type: 'draft/set',
        words: phrase.split(' ').map((text) => ({ text, confidence: 1, lowConfidence: false })),
      });
      session.dispatch({
        type: 'turn/commit',
        turn: session.makeTurn('sender', phrase, { confidence: 1, tapsSaved: saved }),
        clearDraft: true,
        speak: true,
      });
      stream.reset();
      predictor.request(null);
      if (isDebugMode(win.location.search)) console.debug('[tapsSaved]', { phrase, spent, saved });
    };

    own(
      mountTranscript(slot('transcript'), {
        session,
        live: true,
        senderLabel: 'You',
        partnerLabel: 'Partner replied',
        emptyTitle: 'No messages yet',
        emptyBody: 'Tap Morse below. Decoded words appear here and are spoken for your partner.',
      }),
    );
    own(
      mountDraftView(slot('draft'), {
        session,
        live: true,
        label: 'Message being tapped',
        actions: { onFinish: finishMessage, onClear: clearMessage },
      }),
    );
    own(
      mountSuggestionStrip(slot('suggestions'), { session, predictor, onAccept: acceptSuggestion }),
    );
    own(
      mountHapticPanel(slot('haptics'), {
        player,
        tone,
        onReplay: () => playback.replayLast(),
      }),
    );

    // Learned availability of the language model, for the connectivity slice.
    own(
      predictor.subscribe((s) => {
        if (s.kind === 'ready')
          session.dispatch({ type: 'connectivity/set', patch: { llmAvailable: true } });
        else if (s.kind === 'unavailable') {
          session.dispatch({ type: 'connectivity/set', patch: { llmAvailable: false } });
        }
      }),
    );

    const readout = mountInputReadout(slot('readout'), {
      now: services.now,
      bus: ctx.inputBus,
      unitMs: session.getState().profile.unitMs,
      onSilenceCommit: (c) => {
        addWords(stream.silence(c.kind));
        suggest();
      },
    });
    own(() => readout.unmount());

    own(
      ctx.inputBus.subscribe((event) => {
        session.dispatch({ type: 'draft/tap' });
        addWords(stream.push(event));
      }),
    );

    const debug = isDebugMode(win.location.search)
      ? mountDebugPanel(slot('debug'), { bus: ctx.inputBus })
      : null;
    if (debug) own(() => debug.unmount());
    own(
      mountMorseKeys(slot('keys'), {
        now: services.now,
        publish: (event) => ctx.inputBus.publish(event),
        onPressStart: (_id, now) => readout.pressStarted(now),
        onPressEnd: (id, outcome, now) => {
          if (outcome.kind !== 'discarded') return;
          readout.pressCancelled(now);
          debug?.discarded(id, outcome.reason, now);
        },
      }),
    );
  }

  return () => {
    for (const fn of cleanups.reverse()) fn();
  };
}
