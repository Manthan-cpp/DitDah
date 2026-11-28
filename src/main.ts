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
import { createSessionStore } from './adapters/storage/session-store';
import { createBroadcastSync } from './adapters/sync/broadcast-sync';
import { createEventBus, type InputEvent } from './core/input';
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

mountShell(document, { inputBus, session });
