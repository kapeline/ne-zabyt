const VERSION='poputno-independent-v2';
const files=['./','./index.html','./app.js','./two-gis.js','./tickets.js','./ticket-store.js','./ticket-sync.js','./event-links.js','./event-notes.js','./budget.js','./calendar.js','./icons.js','./style.css','./modes.js','./modes.css','./manifest.webmanifest','./icon.png','./trip.bin'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(VERSION);await c.addAll(files);await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('poputno-independent-')&&name!==VERSION)await caches.delete(name);
 await self.clients.claim();
})()));
const urls=new Set(files.map(s=>new URL(s,self.registration.scope).href));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const incoming=new URL(e.request.url);
 if(e.request.mode==='navigate' && incoming.origin===location.origin && incoming.pathname===new URL('./',self.registration.scope).pathname && incoming.searchParams.has('portrait')){
   e.respondWith(fetch(e.request).catch(async()=>{const cache=await caches.open(VERSION);return await cache.match('./') || Response.error();}));return;
 }
 if(!urls.has(e.request.url))return;
 e.respondWith((async()=>{const c=await caches.open(VERSION);try{const r=await fetch(e.request);if(r.ok&&!r.redirected&&new URL(r.url).origin===location.origin)await c.put(e.request,r.clone());return r;}catch(err){const r=await c.match(e.request);if(r)return r;throw err;}})());
});
