import { expect, it, vi } from 'vitest';
import { monotonicNow } from './clock';

it('reads performance.now(), never Date.now()', () => {
  const perf = vi.spyOn(performance, 'now').mockReturnValue(1234.5);
  const date = vi.spyOn(Date, 'now');
  expect(monotonicNow()).toBe(1234.5);
  expect(date).not.toHaveBeenCalled();
  perf.mockRestore();
  date.mockRestore();
});
