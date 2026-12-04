import './ui/styles/tokens.css';
import './ui/styles/motion.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import './ui/styles/shell.css';
import './ui/components/morse-keys.css';
import './ui/components/input-readout.css';
import './ui/components/debug-panel.css';
import './ui/styles/talk.css';
import { isOnline, watchConnectivity } from './adapters/connectivity';
import { registerServiceWorker } from './adapters/pwa/register';
import { createSessionStore } from './adapters/storage/session-store';
import { createBroadcastSync } from './adapters/sync/broadcast-sync';
import { DEFAULT_LM, warmUpDecoder } from './core/decoder';
import { createEventBus, type InputEvent } from './core/input';
import { mountPageLoader } from './ui/components/page-loader';
import { bindMotionPreference } from './ui/motion-pref';
import { mountShell } from './ui/shell/shell';

// One app-level input stream. A failing subscriber is logged and never blocks the others.
const inputBus = createEventBus<InputEvent>({
  onListenerError: (error, event) => console.error('Input listener failed', error, event),
});

// Conversation, profile, and settings: saved on this device, and mirrored to other tabs of the
// app on this machine through BroadcastChannel (no server). Open /?role=sender and /?role=partner
// in two tabs for the two-device demo.
const session = createSessionStore({ sync: createBroadcastSync() });
session.dispatch({ type: 'connectivity/set', patch: { online: isOnline(window) } });
watchConnectivity(window, (online) =>
  session.dispatch({ type: 'connectivity/set', patch: { online } }),
);
window.addEventListener('pagehide', () => session.flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') session.flush();
});

bindMotionPreference(document, session);
mountPageLoader(document);
mountShell(document, { inputBus, session });

// Offline support and installability. Only in a production build, so development is never cached.
if (import.meta.env.PROD) void registerServiceWorker(window);

// Compile the decoder while the browser is idle, so the first word of a message is not the
// slowest. Output is discarded; nothing is stored.
const whenIdle: (run: () => void) => void =
  'requestIdleCallback' in window
    ? (run) => window.requestIdleCallback(run, { timeout: 2000 })
    : (run) => window.setTimeout(run, 300);
whenIdle(() => {
  warmUpDecoder({ lm: DEFAULT_LM });
});
