self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "NMK Opticals", body: event.data ? event.data.text() : "You have a new notification." };
  }

  const title = payload.title || "NMK Opticals";
  const options = {
    body: payload.body || "You have a new admin notification.",
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    tag: payload.tag || "nmk-admin-notification",
    renotify: true,
    data: { url: payload.url || "/admin/dashboard" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/admin/dashboard", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});