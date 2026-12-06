import { ref } from 'vue';

export type SystemPermission = NotificationPermission | 'unsupported';

const supported = typeof window !== 'undefined' && 'Notification' in window;

/** Current permission. */
export const systemPermission = ref<SystemPermission>(
  supported ? Notification.permission : 'unsupported',
);

/**
 * Asks the browser for permission.
 * After 'granted' or 'denied' it just returns the saved answer.
 */
export async function requestSystemPermission(): Promise<SystemPermission> {
  if (!supported) return 'unsupported';
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // for very old browsers treat as not answered
    }
  }
  systemPermission.value = Notification.permission;
  return systemPermission.value;
}

export interface SystemNotification {
  title: string;
  body: string;
  tag: string;
  route: string | null;
}

const ICON = 'icons/icon-192x192.png';

/** Shows an OS notification. */
export function showSystemNotification(
  n: SystemNotification,
  openRoute: (route: string) => void,
): boolean {
  if (!supported) return false;
  systemPermission.value = Notification.permission; // the user may have changed it in the browser
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body: n.body,
    tag: n.tag,
    icon: ICON,
    data: { route: n.route },
  };

  try {
    const shown = new Notification(n.title, options);
    shown.onclick = () => {
      window.focus();
      if (n.route) openRoute(n.route);
      shown.close();
    };
  } catch {
    // Android Chrome and installed PWAs only allow notifications through the service worker.
    void navigator.serviceWorker
      ?.getRegistration()
      .then((reg) => reg?.showNotification(n.title, options));
  }
  return true;
}

/** Messages from the service worker's notification click handler: open the given route. */
export function listenForServiceWorkerClicks(openRoute: (route: string) => void) {
  navigator.serviceWorker?.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: string; route?: string } | null;
    if (data?.type === 'notification-click' && data.route) openRoute(data.route);
  });
}
