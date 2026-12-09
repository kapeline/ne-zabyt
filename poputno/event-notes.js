const prefix = 'poputno-note-v1:';
const empty = () => ({version:null,file:null,pending:null});
const toHex = bytes => Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');

export function createNoteStore({token,vault,storage=localStorage,send=fetch}) {
  const locks = new Map();
  async function handle(eventId) {
    return toHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token + ':' + eventId)));
  }
  function read(key) {
    const raw = storage.getItem(prefix+key);
    return raw ? JSON.parse(raw) : empty();
  }
  function write(key,state) {storage.setItem(prefix+key,JSON.stringify(state));}
  function queue(key,task) {
    const next = (locks.get(key)||Promise.resolve()).catch(()=>{}).then(task);
    locks.set(key,next);
    return next.finally(()=>{if(locks.get(key)===next) locks.delete(key);});
  }
  function sync(key) {
    return queue(key,async()=>{
      const current=read(key);
      if(current.pending)write(key,{version:current.pending.file.id,file:current.pending.file,pending:null});
    });
  }
  async function textOf(file,eventId,fallback) {
    if (!file) return fallback;
    const value=JSON.parse(await vault.openText(file));
    if (value.eventId!==eventId || typeof value.text!=='string') throw new Error('format');
    return value.text;
  }
  async function view(key,eventId,fallback='') {
    const record=read(key);
    const serverText=await textOf(record.file,eventId,fallback);
    const text=record.pending?await textOf(record.pending.file,eventId,fallback):serverText;
    return {text,serverText,version:record.version,pending:record.pending,known:Boolean(record.file || record.pending)};
  }
  async function draft(key,eventId,text,opened) {
    const file={id:crypto.randomUUID(),...await vault.sealText(JSON.stringify({eventId,text}))};
    const now=read(key);
    const currentId=now.pending?.file.id, openedId=opened.pending?.file.id;
    if(currentId && currentId!==openedId) throw new Error('newer-draft');
    // A successful background upload of the very draft that the editor opened
    // is a valid new base. Every other stale base must be checked by the server.
    const version=openedId && now.file?.id===openedId ? now.version : opened.version;
    write(key,{...now,pending:{version,file,conflict:false}});
  }
  function acceptRemote(key,pendingId) {
    const now=read(key);
    if (now.pending?.file.id!==pendingId) throw new Error('newer-draft');
    write(key,{...now,pending:null});
  }
  async function retry() {
    const keys=[];
    for(let i=0;i<storage.length;i++){
      const name=storage.key(i);
      if(name?.startsWith(prefix) && read(name.slice(prefix.length)).pending) keys.push(name.slice(prefix.length));
    }
    await Promise.allSettled(keys.map(sync));
  }
  return {handle,view,sync,draft,acceptRemote,retry};
}

export function setupEventNotes({token,vault,defaults={},events,icon}) {
  const store=createNoteStore({token,vault});
  const dialog=document.createElement('dialog');
  dialog.className='event-note-dialog';
  dialog.setAttribute('aria-labelledby','note-title');
  dialog.innerHTML='<form class="note-form"><div class="viewer-head"><h2 id="note-title">Заметка</h2><button type="button" data-close aria-label="Закрыть">'+icon('close')+'</button></div>'+
    '<p class="note-event"></p><label for="event-note-text">Моя заметка</label><textarea id="event-note-text" rows="4" maxlength="1000" placeholder="Что хочется запомнить?"></textarea>'+
    '<div class="note-conflict" hidden><strong>С другого устройства</strong><p></p><button type="button" class="soft" data-accept>Взять этот текст</button></div>'+
    '<p role="status" aria-live="polite" class="note-status"></p><button type="submit" class="solid" data-save>Сохранить</button></form>';
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s), area=find('textarea'), status=find('[role=status]'), save=find('[data-save]'), conflict=find('.note-conflict');
  let current=null;
  function showState(c,state,connected,afterSave=false) {
    if(current!==c)return;
    c.opened=state;
    area.value=state.text;
    area.disabled=false;
    save.disabled=false;
    c.dirty=false;
    conflict.hidden=!state.pending?.conflict;
    find('.note-conflict p').textContent=state.serverText || 'Заметка пуста.';
    save.textContent=conflict.hidden?'Сохранить':'Сохранить мой текст';
    if(!conflict.hidden) status.textContent='На другом устройстве заметку изменили. Выбери текст, который хочешь сохранить.';
    else if(state.pending)status.textContent='Сохранено на этом устройстве. Отправим при подключении.';
    else if(!connected)status.textContent='Нет связи. Можно сохранить заметку на этом устройстве.';
    else status.textContent=afterSave?'Сохранено на этом телефоне.':'';
  }
  async function refresh(c) {
    if(!c || c.busy || !c.key)return;
    let online=true;
    try{await store.sync(c.key);}catch{online=false;}
    const state=await store.view(c.key,c.id,defaults[c.id]||'');
    if(current===c && !c.dirty && !c.busy) showState(c,state,online);
  }
  async function open(event) {
    const c={id:event.id,key:null,dirty:false,busy:false,opened:null};
    current=c;
    find('.note-event').textContent=event.title;
    area.value='';area.disabled=true;save.disabled=true;conflict.hidden=true;
    status.textContent='Открываем заметку…';
    if(!dialog.open)dialog.showModal();
    try{
      c.key=await store.handle(event.id);
      const cached=await store.view(c.key,c.id,defaults[c.id]||'');
      if(current!==c)return;
      showState(c,cached,true);
      await refresh(c);
    }catch{if(current===c)status.textContent='Не удалось открыть заметку. Закрой её и попробуй ещё раз.';}
  }
  area.addEventListener('input',()=>{if(current){current.dirty=true;status.textContent='Есть несохранённые изменения.';}});
  find('form').addEventListener('submit',async e=>{
    e.preventDefault();const c=current;if(!c?.opened||c.busy)return;
    const text=area.value.trim();c.busy=true;save.disabled=true;area.disabled=true;
    try{
      await store.draft(c.key,c.id,text,c.opened);
      let online=true;try{await store.sync(c.key);}catch{online=false;}
      const state=await store.view(c.key,c.id,defaults[c.id]||'');
      showState(c,state,online,true);
    }catch(err){
      if(c===current)status.textContent=err.message==='newer-draft'?'В другой вкладке появился новый черновик. Скопируй свой текст и открой заметку снова.':'Сохранить не удалось. Текст остался в поле.';
    }finally{c.busy=false;if(c===current){save.disabled=false;area.disabled=false;}}
  });
  find('[data-accept]').onclick=async()=>{
    const c=current;if(!c?.opened?.pending || c.busy)return;
    try{store.acceptRemote(c.key,c.opened.pending.file.id);showState(c,await store.view(c.key,c.id,defaults[c.id]||''),true,true);}
    catch{status.textContent='Заметка изменилась. Открой её ещё раз.';}
  };
  function close(){
    if(current?.busy)return;
    if(current?.dirty&&!confirm('Закрыть заметку без сохранения?'))return;
    dialog.close();
  }
  find('[data-close]').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onclose=()=>{current=null;};
  document.getElementById('timeline').addEventListener('click',e=>{
    const btn=e.target.closest('[data-event-note]');
    if(btn){const event=events().find(x=>x.id===btn.dataset.eventNote);if(event)open(event);}
  });
  async function reconnect(){
    if(document.hidden || !navigator.onLine)return;
    try{await store.retry();await refresh(current);}catch{/* Retain the local copy for the next attempt. */}
  }
  window.addEventListener('online',reconnect);
  window.addEventListener('focus',reconnect);
  document.addEventListener('visibilitychange',reconnect);
  window.setInterval(reconnect,30000);
  reconnect();
}
