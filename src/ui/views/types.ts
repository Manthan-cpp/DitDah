import type { ProfileStore } from '../../adapters/storage/profile-store';
import type { EventBus, InputEvent } from '../../core/input';

/** Shared app services handed to views when they mount. */
export interface MountContext {
  /** The one app-level input bus. Keys publish to it; decoding stages subscribe to it. */
  readonly inputBus: EventBus<InputEvent>;
  /** The user's timing profile (calibrated unit), persisted on the device. */
  readonly profile: ProfileStore;
}

export interface ViewDefinition {
  /** Static, trusted markup with one `<h1 id="{route}-title" tabindex="-1">`. */
  render(): string;
  /** Wire behaviour after the markup is in the document. Returns a cleanup. */
  mount?(root: HTMLElement, ctx: MountContext): () => void;
}
