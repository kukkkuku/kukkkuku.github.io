const CACHE='pace-promotion-mini-1.0.5'
const BASE=new URL('./',self.location.href)
const ASSETS=['./','./index.html','./app.js','./style.css','./manifest.webmanifest','./icon-192.png','./icon-512.png','./promotion-template.xlsx']
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(key=>key.startsWith('pace-promotion-mini-')&&key!==CACHE).map(key=>caches.delete(key)))
  await self.clients.claim()
})()))
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting()})
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))return
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE)
    const cached=await cache.match(event.request,{ignoreSearch:true})
    if(cached)return cached
    try{return await fetch(event.request)}
    catch{if(event.request.mode==='navigate')return cache.match(new URL('index.html',BASE).href);throw new Error('Offline')}
  })())
})
