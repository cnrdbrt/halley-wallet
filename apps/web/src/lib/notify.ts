const KEY = 'halley.notify';

export const notifyEnabled = () => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
};

export const setNotifyEnabled = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
};

export async function ensureNotifyPermission(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const p = await Notification.requestPermission();
  return p === 'granted';
}

export function showIncomingNotice(title: string, body: string) {
  if (!notifyEnabled()) return;
  const opts: NotificationOptions = { body, tag: 'halley-tx-' + Date.now(), icon: '/icon-192.png', badge: '/favicon-32.png' };
  const click = (n: Notification) => {
    n.onclick = () => {
      window.focus();
      n.close();
    };
  };
  try {
    if (navigator.serviceWorker?.ready) {
      void navigator.serviceWorker.ready.then((reg) => {
        if (reg.showNotification) return reg.showNotification(title, opts);
        if (Notification.permission === 'granted') click(new Notification(title, opts));
      });
      return;
    }
  } catch {
    /* fall through */
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    click(new Notification(title, opts));
  } catch {
    /* some WebViews reject Notification ctor */
  }
}
