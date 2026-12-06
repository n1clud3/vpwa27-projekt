self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const route = event.notification.data && event.notification.data.route;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const win = windows[0];
      if (win) {
        if (route) win.postMessage({ type: 'notification-click', route });
        return win.focus();
      }
      // hash router: routes live after "#"
      return self.clients.openWindow(route ? `./#${route}` : './');
    }),
  );
});
