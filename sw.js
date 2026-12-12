const NOM = 'coran-v5';
// Tout est enregistré dès l'installation : l'appli, les icônes et les 114 sourates avec traduction
const FICHIERS = ['./', './index.html', './app.js', './manifest.json', './quran-data.json',
  './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(NOM).then(c => c.addAll(FICHIERS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(noms => Promise.all(noms.filter(n => n !== NOM).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // Données du Coran : toujours depuis le téléphone (le fichier ne change pas)
  if (url.pathname.endsWith('quran-data.json')) {
    e.respondWith(caches.match('./quran-data.json').then(r => r || fetch(req)));
    return;
  }

  // Reste de l'appli : réseau d'abord (mises à jour), cache en secours
  e.respondWith(
    fetch(req)
      .then(rep => {
        const copie = rep.clone();
        caches.open(NOM).then(c => c.put(req, copie));
        return rep;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
