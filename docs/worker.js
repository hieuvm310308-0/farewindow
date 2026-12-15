self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL('./#watchlist',self.registration.scope);
  event.waitUntil((async()=>{
    const tabs = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const found = tabs.find(w=>w.url.startsWith(self.registration.scope));
    if (!found) return self.clients.openWindow(url.href);
    await found.navigate(url.href);
    return found.focus();
  })());
});
