import type { SessionStore } from '../../adapters/storage/session-store';
import type { EventBus, InputEvent } from '../../core/input';
import type { AppServices } from '../services';

/** Shared app services handed to views when they mount. */
export interface MountContext {
  /** The one app-level input bus. Keys publish to it; decoding stages subscribe to it. */
  readonly inputBus: EventBus<InputEvent>;
  /** Conversation, profile, and settings: persisted on the device and mirrored between tabs. */
  readonly session: SessionStore;
  /** Test seams. Anything omitted is built from the browser. */
  readonly services?: Partial<AppServices>;
}

export interface ViewDefinition {
  /** Static, trusted markup with one `<h1 id="{route}-title" tabindex="-1">`. */
  render(): string;
  /** Wire behaviour after the markup is in the document. Returns a cleanup. */
  mount?(root: HTMLElement, ctx: MountContext): () => void;
}
