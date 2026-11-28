import type { DiscardReason } from '../../adapters/input/pointer-key';
import type { EventBus, InputEvent, InputId } from '../../core/input';

/** Debug mode is on when the page URL has `?debug` before the hash, e.g. `/?debug#/talk`. */
export function isDebugMode(search: string): boolean {
  return new URLSearchParams(search).has('debug');
}

export interface DebugPanel {
  discarded(inputId: InputId, reason: DiscardReason, now: number): void;
  unmount(): void;
}

const MAX_ROWS = 50;
const ms = (n: number): string => n.toFixed(1);

/**
 * Developer telemetry: the raw `{ timestamp, duration, inputId }` stream plus discarded presses.
 * It is also the end-to-end check that the bus delivers correctly shaped events: each event is
 * logged to the console as well.
 */
export function mountDebugPanel(
  container: HTMLElement,
  options: { bus: EventBus<InputEvent>; log?: (...args: unknown[]) => void },
): DebugPanel {
  const { bus, log = console.debug } = options;
  const doc = container.ownerDocument;
  const details = doc.createElement('details');
  details.className = 'debug-panel card';
  details.open = true;
  details.innerHTML = `
    <summary>Debug: raw input events</summary>
    <div class="debug-panel__scroll">
      <table class="debug-panel__table">
        <thead><tr><th scope="col">#</th><th scope="col">timestamp (ms)</th>
        <th scope="col">duration (ms)</th><th scope="col">inputId</th>
        <th scope="col">gap since release (ms)</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>`;
  container.append(details);
  const tbody = details.querySelector('tbody') as HTMLTableSectionElement;

  let index = 0;
  let lastRelease: number | null = null;
  const addRow = (cells: string[], discarded = false): void => {
    const tr = doc.createElement('tr');
    if (discarded) tr.dataset.discarded = '';
    for (const text of cells) {
      const td = doc.createElement('td');
      td.textContent = text;
      tr.append(td);
    }
    tbody.prepend(tr);
    while (tbody.children.length > MAX_ROWS) tbody.lastElementChild?.remove();
  };

  const unsubscribe = bus.subscribe((e) => {
    index += 1;
    const gap = lastRelease === null ? '—' : ms(e.timestamp - lastRelease);
    lastRelease = e.timestamp + e.duration;
    addRow([String(index), ms(e.timestamp), ms(e.duration), e.inputId, gap]);
    log('[input]', e);
  });

  return {
    discarded(inputId, reason, now) {
      addRow(['—', ms(now), '—', inputId, `discarded: ${reason}`], true);
      log('[input] discarded', inputId, reason);
    },
    unmount() {
      unsubscribe();
      details.remove();
    },
  };
}
