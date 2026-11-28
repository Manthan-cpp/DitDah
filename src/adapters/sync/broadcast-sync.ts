import type { SessionAction } from '../../core/session';
import type { SessionSync } from '../storage/session-store';

/**
 * Two-device demo without a network: two tabs of the app on one machine share the conversation
 * through BroadcastChannel (same origin, no server, works offline). Open one tab with
 * `?role=sender` and one with `?role=partner`.
 *
 * Messages are plain data and are validated by the store before use. Settings and the user's
 * timing profile are never sent.
 */

export const SYNC_CHANNEL_NAME = 'ditdah-conversation';

export interface ChannelLike {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  close(): void;
}

export type ChannelFactory = (name: string) => ChannelLike;

const browserFactory = (): ChannelFactory | null =>
  typeof BroadcastChannel === 'function'
    ? (name) => new BroadcastChannel(name) as unknown as ChannelLike
    : null;

/** Null when BroadcastChannel is unavailable; the split-screen layout still works on one page. */
export function createBroadcastSync(
  factory: ChannelFactory | null = browserFactory(),
  instanceId = Math.random().toString(36).slice(2),
): SessionSync | null {
  if (!factory) return null;
  let channel: ChannelLike;
  try {
    channel = factory(SYNC_CHANNEL_NAME);
  } catch {
    return null;
  }
  return {
    post(action: SessionAction) {
      try {
        channel.postMessage({ v: 1, from: instanceId, action });
      } catch {
        // A message that cannot be cloned or a closed channel: local state is unaffected.
      }
    },
    onMessage(listener) {
      const handler = (event: { data: unknown }): void => {
        const d = event.data;
        if (typeof d !== 'object' || d === null) return;
        const msg = d as { v?: unknown; from?: unknown; action?: unknown };
        if (msg.v !== 1 || msg.from === instanceId) return;
        listener(msg.action);
      };
      channel.addEventListener('message', handler);
      return () => channel.removeEventListener('message', handler);
    },
    close() {
      try {
        channel.close();
      } catch {
        // Already closed.
      }
    },
  };
}

/** Which part of the Talk screen this page shows, from `?role=` in the URL. */
export type TalkRole = 'sender' | 'partner' | null;

export function talkRoleFromSearch(search: string): TalkRole {
  const role = new URLSearchParams(search).get('role');
  return role === 'sender' || role === 'partner' ? role : null;
}
