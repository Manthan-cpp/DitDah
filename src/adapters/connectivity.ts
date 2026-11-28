/** Report whether the browser thinks it is online, and when that changes. */
export function watchConnectivity(win: Window, onChange: (online: boolean) => void): () => void {
  const up = (): void => onChange(true);
  const down = (): void => onChange(false);
  win.addEventListener('online', up);
  win.addEventListener('offline', down);
  return () => {
    win.removeEventListener('online', up);
    win.removeEventListener('offline', down);
  };
}

export const isOnline = (win: Window): boolean => win.navigator.onLine !== false;
