// network first, so updates arrive when online; cached copy when offline
const C="farm-v1", LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(["./","manifest.webmanifest","icon-192.png",LIB]))));
self.addEventListener("fetch",e=>{const u=e.request.url;if(e.request.method!=="GET"||!(u.startsWith(self.location.origin)||u===LIB))return;
e.respondWith(fetch(e.request).then(r=>{const copy=r.clone();if(r.ok)caches.open(C).then(c=>c.put(e.request,copy));return r}).catch(()=>caches.match(e.request)))});
