/** Monotonic millisecond clock (Law 3). Never Date.now(): it jumps with NTP and sleep/wake. */
export type Clock = () => number;

export const monotonicNow: Clock = () => performance.now();
