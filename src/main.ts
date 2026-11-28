import './ui/styles/tokens.css';
import './ui/styles/motion.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import './ui/styles/shell.css';
import './ui/components/morse-keys.css';
import './ui/components/input-readout.css';
import './ui/components/debug-panel.css';
import { createProfileStore } from './adapters/storage/profile-store';
import { createEventBus, type InputEvent } from './core/input';
import { mountShell } from './ui/shell/shell';

// One app-level input stream. A failing subscriber is logged and never blocks the others.
const inputBus = createEventBus<InputEvent>({
  onListenerError: (error, event) => console.error('Input listener failed', error, event),
});

// The timing profile (calibrated unit) persists on this device only.
mountShell(document, { inputBus, profile: createProfileStore() });
