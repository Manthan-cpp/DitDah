/**
 * Minimal synchronous publish/subscribe bus. Zero dependencies, closure state only.
 *
 * - Listeners run in subscription order.
 * - The listener list is snapshotted per publish, so subscribing or unsubscribing inside a
 *   listener takes effect on the next publish.
 * - Each listener is isolated: a throw is reported to `onListenerError` and the remaining
 *   listeners still run. A debug logger can never break decoding.
 */

export type Listener<T> = (event: T) => void;

export interface EventBus<T> {
  publish(event: T): void;
  /** Returns an idempotent unsubscribe. Subscribing one function twice gives two subscriptions. */
  subscribe(listener: Listener<T>): () => void;
  readonly size: number;
}

export interface EventBusOptions<T> {
  onListenerError?: (error: unknown, event: T) => void;
}

export function createEventBus<T>(options: EventBusOptions<T> = {}): EventBus<T> {
  const { onListenerError } = options;
  let subscriptions: ReadonlyArray<{ listener: Listener<T> }> = [];

  return {
    publish(event) {
      for (const sub of subscriptions) {
        try {
          sub.listener(event);
        } catch (error) {
          try {
            onListenerError?.(error, event);
          } catch {
            // The error reporter itself failed; nothing safe left to do. Keep delivering.
          }
        }
      }
    },
    subscribe(listener) {
      const sub = { listener };
      subscriptions = [...subscriptions, sub];
      return () => {
        subscriptions = subscriptions.filter((s) => s !== sub);
      };
    },
    get size() {
      return subscriptions.length;
    },
  };
}
