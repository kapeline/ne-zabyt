import {icon} from './icons.js';
import {createTicketSync} from './ticket-sync.js';
import {openTicketStore, filenameEvent} from './ticket-store.js';

export function setupTickets({events, meta, renderRoute, notify, esc}) {
  const $ = s => document.querySelector(s);
  const store = openTicketStore(indexedDB, window.vault);
  const types = {pdf:'application/pdf', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', heic:'image/heic', heif:'image/heif'};
  let tickets = [], sequence = 0, fileEvent = null, blobUrl;
  const editor = document.createElement('dialog');
  editor.className = 'ticket-editor';
  editor.setAttribute('aria-labelledby','attachment-title');
  document.body.append(editor);
  const eventById = id => events().find(e => e.id === id);
  const eventLabel = e => e.start.slice(8,10)+' дек. · '+e.start.slice(11)+' · '+e.title;
  const visibleName = id => eventById(id) ? eventLabel(eventById(id)) : 'Событие отсутствует в расписании';
  const channel = typeof BroadcastChannel==='function' ? new BroadcastChannel('poputno-ticket-changes') : null;
  const sync = null;
  const status = $('#ticket-sync-status');
  const retry = $('#sync-tickets');
  let syncing=null, rerun=false;
  function syncNow() {
    if (!sync) return;
    if (syncing) {rerun=true; return syncing;}
    syncing=(async()=>{
      if (retry) retry.disabled=true;
      try {
        do {
          rerun=false;
          if (status) status.textContent='Синхронизируем билеты…';
          await sync();
          await refresh();
        } while (rerun);
        if (status) status.textContent=tickets.length ? 'Синхронизировано билетов: '+tickets.length+'. Можно открыть без интернета.' : 'В хранилище поездки пока нет билетов.';
      } catch {
        await refresh().catch(()=>{});
        if (status) status.textContent='Синхронизация не завершена. Сохранённые здесь билеты можно открыть без интернета.';
      } finally {
        syncing=null;
        if (retry) retry.disabled=false;
      }
    })();
    return syncing;
  }
  if (retry) {retry.hidden=!sync; retry.onclick=syncNow;}
  if (sync) {
    window.addEventListener('online',syncNow);
    window.addEventListener('pageshow',()=>syncNow());
    window.setInterval(()=>{if (!document.hidden) syncNow();},60000);
  }
  async function refresh(migrate=false) {
    const version = ++sequence;
    let items = await store.list();
    if(migrate){
      const changes = [];
      for(const ticket of items){
        if(Object.hasOwn(ticket,'eventId')) continue;
        const eventId = filenameEvent(ticket.name, events(), meta.ticketHints);
        if(eventId) changes.push({ticket,eventId});
      }
      if(changes.length){
        try { await store.assign(changes); channel?.postMessage('updated'); }
        catch { /* A simultaneous user edit takes precedence. */ }
        items = await store.list();
      }
    }
    if(version!==sequence)return;
    tickets=items;
    renderWallet();renderRoute();
    if (migrate) syncNow();
  }
  const failed = () => notify('Не удалось прочитать или сохранить билет на этом устройстве. Открой список ещё раз.');
  async function changed() { channel?.postMessage('updated');await refresh();syncNow(); }
  if(channel) channel.onmessage=()=>refresh().catch(failed);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh().catch(failed);syncNow();}});

  function card(event) {
    const linked=tickets.filter(t=>t.eventId===event.id);
    const buttons=linked.map(t=>'<button class="ticket-open chip" data-view="'+esc(t.id)+'" title="'+esc(t.name)+'">'+icon('ticket')+'Показать билет'+(linked.length>1?' · '+esc(t.name):'')+'</button>').join('');
    const attach='<button class="chip attach" data-attach="'+esc(event.id)+'">'+icon('plus')+'Прикрепить билет</button>';
    return {visible:buttons+((linked.length || meta.ticketEvents?.includes(event.id))?attach:''), extra:!linked.length&&!meta.ticketEvents?.includes(event.id)?attach:''};
  }
  function renderWallet() {
    $('#ticket-list').innerHTML = tickets.length ? tickets.map(t=>
      '<article class="file-card"><div class="file-content"><button class="file-open" data-view="'+esc(t.id)+'"><i>'+icon('ticket')+'</i><span><strong>'+esc(t.name)+'</strong><span class="filetype">'+esc(t.type.split('/')[1])+' · Показать билет</span></span></button>'+
      '<button class="assignment" data-edit-ticket="'+esc(t.id)+'">'+icon('calendar')+esc(t.eventId?visibleName(t.eventId):'Привязать к событию')+'</button></div>'+
      '<button data-remove="'+esc(t.id)+'" aria-label="Удалить билет '+esc(t.name)+'">'+icon('trash')+'</button></article>').join('') :
      '<div class="empty"><i>'+icon('ticket')+'</i><h3>Здесь будут ваши билеты</h3><p>Добавь PDF или фото и выбери событие поездки.</p><button class="soft" data-add>'+icon('plus')+'Добавить билет</button></div>';
  }
  function edit(title, content) {
    editor.innerHTML='<div class="viewer-head"><h2 id="attachment-title">'+esc(title)+'</h2><button type="button" data-close aria-label="Закрыть">'+icon('close')+'</button></div><div class="ticket-form">'+content+'<p role="status" class="ticket-status"></p></div>';
    editor.querySelector('[data-close]').onclick=()=>editor.close();
    if(!editor.open)editor.showModal();
  }
  function selectEvent(ticket=null) {
    const sorted=[...events()].sort((a,b)=>a.start.localeCompare(b.start));
    const options=sorted.map(e=>'<option value="'+esc(e.id)+'"'+(e.id===ticket?.eventId?' selected':'')+'>'+esc(eventLabel(e))+'</option>').join('');
    edit(ticket?'К какому событию прикрепить?':'Добавить билет', (ticket?'<p>'+esc(ticket.name)+'</p>':'')+
      '<label>Событие поездки<select data-event><option value="">Без события</option>'+options+'</select></label>'+
      '<button class="solid" data-save>'+(ticket?'Сохранить':'Выбрать файлы')+'</button>');
    const button=editor.querySelector('[data-save]');
    button.onclick=async()=>{
      const id=editor.querySelector('select').value || null;
      if(!ticket){editor.close();pickFiles(id);return;}
      button.disabled=true;
      try{await store.assign([{ticket,eventId:id}]);editor.close();await changed();notify(id?'Билет прикреплён к событию.':'Привязка снята. Билет в разделе «Билеты».');}
      catch{await refresh().catch(failed);editError();}
    };
  }
  function editError(){editor.querySelector('.ticket-status').textContent='Список изменился или запись недоступна. Закрой окно и попробуй ещё раз.';}
  async function attachTo(event) {
    await refresh();
    // Tickets assigned elsewhere can be moved explicitly from the wallet.
    const choices=tickets.filter(t=>!t.eventId || t.eventId===event.id);
    const rows=choices.map(t=>'<label class="ticket-choice"><input type="checkbox" value="'+esc(t.id)+'"'+(t.eventId===event.id?' checked':'')+'><span>'+esc(t.name)+'</span></label>').join('');
    edit('Прикрепить билет','<p>'+esc(eventLabel(event))+'</p>'+
      (choices.length?'<fieldset><legend>Из сохранённых билетов</legend>'+rows+'</fieldset><button class="solid" data-save>Сохранить</button>':'')+
      '<button class="soft" data-upload>'+icon('upload')+'Загрузить с телефона</button>');
    editor.querySelector('[data-upload]').onclick=()=>{editor.close();pickFiles(event.id);};
    const button=editor.querySelector('[data-save]');
    if(button)button.onclick=async()=>{
      button.disabled=true;
      const selected=new Set([...editor.querySelectorAll('input:checked')].map(input=>input.value));
      const updates=choices.map(ticket=>({ticket,eventId:selected.has(ticket.id)?event.id:null})).filter(c=>c.eventId!==(c.ticket.eventId||null));
      try{await store.assign(updates);editor.close();await changed();notify('Билеты события сохранены.');}
      catch{await refresh().catch(failed);editError();}
    };
  }
  function pickFiles(id){fileEvent=id;$('#ticket-files').value='';$('#ticket-files').click();}
  $('#ticket-files').onchange=async ev=>{
    const files=[...ev.target.files], eventId=fileEvent;fileEvent=null;ev.target.value='';
    let added=0;const errors=[];
    for(const f of files){
      try{
        const type=types[f.name.split('.').pop().toLowerCase()] || Object.values(types).find(t=>t===f.type);
        if(!type)throw Error('формат не поддерживается');
        await store.add(f,type,eventId);added++;
      }catch(err){errors.push(f.name+' — '+(err.name==='QuotaExceededError'?'память заполнена':err.message));}
    }
    try{await changed();notify('Добавлено билетов: '+added+(errors.length?'. '+errors.join(', '):''));}catch{failed();}
  };
  async function view(ticket){
    const url=URL.createObjectURL(await store.file(ticket));
    if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=url;
    $('#viewer-title').textContent=ticket.name;
    const body=$('#viewer-body');body.replaceChildren();
    if(ticket.type==='application/pdf'){const obj=document.createElement('object');obj.type=ticket.type;obj.data=url;body.append(obj);}
    else{const img=document.createElement('img');img.src=url;img.alt=ticket.name;img.onerror=()=>{img.alt='Для этого формата открой оригинал';};body.append(img);}
    const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.className='soft';a.textContent='Открыть оригинал';body.append(a);
    if(!$('#viewer').open)$('#viewer').showModal();
  }
  async function handle(ev){
    const btn=ev.target.closest('button');if(!btn)return;
    try{
      if(btn.hasAttribute('data-add')){selectEvent();return;}
      if(btn.dataset.attach){const e=eventById(btn.dataset.attach);if(e)await attachTo(e);return;}
      const t=tickets.find(t=>t.id===(btn.dataset.view||btn.dataset.editTicket||btn.dataset.remove));if(!t)return;
      if(btn.dataset.editTicket){selectEvent(t);return;}
      if(btn.dataset.view){await view(t);return;}
      if(confirm('Удалить «'+t.name+'» с этого устройства?')){await store.remove(t.id);await changed();}
    }catch{failed();}
  }
  $('#timeline').addEventListener('click',handle);
  $('#ticket-list').addEventListener('click',handle);
  $('#add-ticket').onclick=()=>selectEvent();
  $('#close-viewer').onclick=()=>$('#viewer').close();
  $('#viewer').onclose=()=>{$('#viewer-body').replaceChildren();if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=null;};
  return {card,refresh,failed};
}
