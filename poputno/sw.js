const scope = self.registration.scope;
const cacheName='chet-karelia-2027-v1-'+new URL(scope).pathname;
const files=['./','./index.html','./guide.css','./guide.js','./route.js','./assets/mark.svg','./assets/ruskeala-winter.webp','./manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('poputno-independent-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(scope))return;
  event.respondWith(fetch(req).catch(async()=>{
    const cache=await caches.open(cacheName);
    const stored=await cache.match(req.mode==='navigate'?new URL('./index.html',scope).href:req,{ignoreSearch:true});
    return stored||Response.error();
  }));
});
