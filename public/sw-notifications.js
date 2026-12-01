// Service Worker push & notification click handler for iOS, Android, and PC installed PWAs
self.addEventListener('push', function (event) {
  if (!event.data) return;

  var payload = {};
  try {
    payload = event.data.json();
  } catch (err) {
    payload = {
      title: 'KRA PIN Checker',
      body: event.data.text() || 'New verification activity recorded.',
    };
  }

  var title = payload.title || 'KRA PIN Checker';
  var targetUrl = payload.url || '/';
  var options = {
    body: payload.body || '',
    icon: payload.icon || '/kra-icon-192-v2.png',
    badge: payload.badge || '/kra-icon-192-v2.png',
    tag: payload.tag || 'kra-checker-alert',
    renotify: true,
    data: {
      url: targetUrl,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var rawTargetUrl = (event.notification.data && event.notification.data.url) || '/';
  var fullTargetUrl = rawTargetUrl;
  try {
    fullTargetUrl = new URL(rawTargetUrl, self.location.origin).href;
  } catch (err) {
    fullTargetUrl = self.location.origin + '/';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if (client.url && client.url.indexOf(self.location.origin) === 0 && 'focus' in client) {
          return client.focus().then(function (focusedClient) {
            var activeClient = focusedClient || client;
            try {
              activeClient.postMessage({
                type: 'KRA_NOTIFICATION_CLICK',
                url: rawTargetUrl,
                data: event.notification.data || {},
              });
            } catch (err) {
              if ('navigate' in activeClient) {
                return activeClient.navigate(fullTargetUrl).catch(function () {
                  return activeClient;
                });
              }
            }
            return activeClient;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
      return undefined;
    })
  );
});
