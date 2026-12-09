const $=s=>document.querySelector(s);
const encoder=new TextEncoder(),decoder=new TextDecoder();
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const to64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);};
const valid=k=>/^[A-Za-z0-9_-]{43}$/.test(k||'');
function createVault(key){
 const options=(iv)=>({name:'AES-GCM',iv,additionalData:encoder.encode('poputno-local-v1')});
 async function sealBuffer(data){const iv=crypto.getRandomValues(new Uint8Array(12));return {iv:to64(iv),bytes:await crypto.subtle.encrypt(options(iv),key,data)};}
 async function openBuffer(data){return crypto.subtle.decrypt(options(un64(data.iv)),key,data.bytes);}
 return {sealBuffer,openBuffer,async sealText(s){const b=await sealBuffer(encoder.encode(s));return {iv:b.iv,bytes:to64(new Uint8Array(b.bytes))};},async openText(b){return decoder.decode(await openBuffer({iv:b.iv,bytes:un64(b.bytes)}));}};
}

async function decryptTrip(raw,bytes){
 const key=await crypto.subtle.importKey('raw',un64(raw),'AES-GCM',false,['decrypt','encrypt']);
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:encoder.encode('poputno-independent-v1')},key,bytes.slice(12));
 return {trip:JSON.parse(decoder.decode(data)),key};
}


const namespace='poputno-independent';
async function open(raw){
 if(!valid(raw))throw Error('key');
 const response=await fetch('./trip.bin');if(!response.ok)throw Error('load');
 const {trip,key}=await decryptTrip(raw,new Uint8Array(await response.arrayBuffer()));
 const vault=createVault(key);
 localStorage.setItem(namespace,raw);
 if(new URLSearchParams(location.hash.slice(1)).has('trip'))history.replaceState(null,'',location.pathname+location.search);
 window.tripData=trip.events;window.tripMeta=trip.meta;window.noteAccess=namespace;window.vault=vault;
 window.tripMeta.noteDefaults={...window.tripMeta.noteDefaults,...trip.notes};
 const {openTicketStore}=await import('./ticket-store.js');
 const db=openTicketStore(indexedDB,vault);
 for(const t of trip.tickets||[]){
   if(!await db.get(t.id))await db.replace(undefined,{id:t.id,encrypted:true,info:await vault.sealText(JSON.stringify(t.info)),data:await vault.sealBuffer(un64(t.bytes))});
 }
 document.body.innerHTML=trip.body;document.title='Беларусь вдвоём · Попутно';
 document.documentElement.style.setProperty('--winter','url("'+trip.winter+'")');
 for(const img of document.querySelectorAll('[data-avatar]'))img.src=trip.avatar;
 const portrait=document.querySelector('[rel=apple-touch-icon]');if(portrait && trip.avatar)portrait.href=trip.avatar;
 const profile=document.querySelector('.profile');profile.removeAttribute('href');profile.removeAttribute('target');
 await import('./app.js');
 const status=document.querySelector('#ticket-sync-status');if(status)status.textContent='Билеты сохраняются на этом телефоне.';
}
function gate(){
 const g=document.querySelector('#gate-content');
 g.innerHTML='<h1>Беларусь вдвоём</h1><p>Открой личную ссылку поездки или введи код доступа.</p><form><input type="password" aria-label="Код доступа" autocomplete="off" required><button class="solid">Открыть поездку</button></form><p role="status"></p>';
 g.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await open(g.querySelector('input').value.trim())}catch{g.querySelector('[role=status]').textContent='Проверь код и подключение.'}};
}
// A shared link can target the tab that is already displaying the access form.
window.addEventListener('hashchange',()=>{
 const raw=new URLSearchParams(location.hash.slice(1)).get('trip');
 if(valid(raw) && document.getElementById('gate-content'))location.reload();
});
try{await open(new URLSearchParams(location.hash.slice(1)).get('trip')||localStorage.getItem(namespace))}catch{gate()}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
