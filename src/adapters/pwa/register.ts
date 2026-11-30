/**
 * Registers the service worker so the app works offline and can be installed. Failure is never
 * an error for the user: the app simply runs online-only.
 */
export interface RegisterOptions {
  url?: string;
}

export async function registerServiceWorker(
  win: Window,
  options: RegisterOptions = {},
): Promise<ServiceWorkerRegistration | null> {
  const sw = win.navigator.serviceWorker;
  // Service workers need a secure context (https or localhost).
  if (!sw || win.isSecureContext === false) return null;
  const url = options.url ?? '/sw.js';
  const register = async (): Promise<ServiceWorkerRegistration | null> => {
    try {
      return await sw.register(url, { scope: '/' });
    } catch {
      return null;
    }
  };
  // Wait for the page to finish loading so registering never competes with the first paint.
  if (win.document.readyState === 'complete') return register();
  return new Promise((resolve) => {
    win.addEventListener('load', () => void register().then(resolve), { once: true });
  });
}
