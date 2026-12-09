import {twoGisRoute} from './two-gis.js';
import {eventLinks, webUrl} from './event-links.js';
import {setupEventNotes} from './event-notes.js';
import {setupBudget} from './budget.js';
import {setupTickets} from './tickets.js';
import {icon,paintIcons} from './icons.js';
import {parseCalendar,existingId} from './calendar.js';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function actionLink({url,label,kind}) {
  if (/^tel:\+\d{8,15}$/.test(url)) return '<a class="chip" href="'+esc(url)+'">'+icon('phone')+esc(label)+'</a>';
  if (kind==='route' && webUrl(url)) {
    const route=new URL(url);
    if (route.origin==='https://yandex.by' && route.pathname==='/maps/' && route.searchParams.get('mode')==='routes' && route.searchParams.has('rtext')) {
      const extra=twoGisRoute(route);
      const native='yandexmaps://yandex.by/maps/'+route.search;
      return '<a class="chip" href="'+esc(native)+'">'+icon(kind)+esc(label)+' · в приложении</a>'+
        '<a class="chip" href="'+esc(route.href)+'" rel="noopener noreferrer" target="_blank">'+esc(label)+' · Яндекс в браузере</a>'+
        (extra?'<a class="chip" href="'+esc(extra)+'" rel="noopener noreferrer" target="_blank">'+esc(label)+' · 2ГИС</a>':'');
    }
  }
  return webUrl(url)?'<a class="chip" href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+icon(kind)+esc(label)+'</a>':'';
}
const days=['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница'];
const weekdays=['Вс','Пн','Вт','Ср','Чт','Пт'];
let day=Math.min(11,Math.max(6,Number(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Minsk'}).replace('2026-12-',''))||6));
let all=[],base=[],changes=[],timer;
const meta=window.tripMeta;
const areas=meta.areas;
function notify(msg){$('#message').textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$('#message').textContent='',6500);}
function typeOf(e){if(/🍜|☕|🥣|🍽|🥐|🥪/.test(e.icon))return ['Еда','food','food'];if(/🚶|🚗|🚇|🚕/.test(e.icon))return ['В пути','route','go'];return ['Остановка','visit',''];}
function mealOptions(id){
  const options=meta.mealCards?.[id];
  if(!options?.length)return '';
  return '<section class="meal-options" aria-label="Расходы на еду"><p>На двоих</p>'+options.map(option=>{
    const map=option.url ? actionLink({url:option.url,label:'Карточка места'+(option.rating?' · '+option.rating+' ★':''),kind:'pin'}) : '';
    const directions=option.directions ? actionLink({url:option.directions,label:'Маршрут к '+option.name.split(' · ').at(-1),kind:'route'}) : '';
    const menu=option.menu ? actionLink({url:option.menu,label:'Меню',kind:'food'}) : '';
    return '<div class="meal-choice"><div class="meal-price"><strong>'+esc(option.name)+'</strong><b>'+esc(option.price)+'</b></div>'+
      (option.detail?'<p>'+esc(option.detail)+'</p>':'')+(directions||map||menu?'<div class="actions">'+directions+map+menu+'</div>':'')+'</div>';
  }).join('')+'</section>';
}
function renderRoute(){
  $('#daybar').innerHTML=weekdays.map((w,i)=>'<button class="date-btn" aria-label="'+(i+6)+' декабря, '+days[i]+'" aria-pressed="'+(day===i+6)+'" data-day="'+(i+6)+'"><span>'+w+'</span><b>'+(i+6)+'</b></button>').join('');
  const list=all.filter(e=>Number(e.start.slice(8,10))===day).sort((a,b)=>a.start.localeCompare(b.start));
  $('#day-date').textContent=days[day-6]+', '+day+' декабря';
  $('#day-name').textContent=areas[day-6];
  $('#day-count').textContent=list.length&&list[0].start?' '+list[0].start.slice(11)+' — '+list.at(-1).end.slice(11):'';
  $('#timeline').innerHTML=list.map(e=>{
    const [category,symbol,color]=typeOf(e),{links,notes}=eventLinks(e, Object.hasOwn(meta.venues||{},e.id) ? meta.venues[e.id] : undefined, meta);
    const attached=wallet.card(e);
    const flag=meta.flags[e.id]||'';
    const noteButton=window.noteAccess?'<button type="button" class="chip note-chip" data-event-note="'+esc(e.id)+'" aria-label="'+esc('Заметка к событию «'+e.title+'»')+'">'+icon('note')+'Заметка</button>':'';
    return '<article class="event"><div class="event-top"><strong>'+(e.allDay?'Весь день':esc(e.start.slice(11)+' — '+e.end.slice(11)))+'</strong><span class="event-type '+color+'">'+icon(symbol)+category+'</span></div><h4>'+esc(e.title)+'</h4>'+
      (e.location?'<div class="address">'+icon('pin')+esc(e.location)+'</div>':'')+(flag?'<p class="flag">'+esc(flag)+'</p>':'')+mealOptions(e.id)+
      '<div class="actions">'+attached.visible+noteButton+links.map(actionLink).join('')+'</div>'+
      (notes.length||attached.extra?'<details><summary>Подробности</summary>'+(notes.length?'<p>'+esc(notes.join('\n'))+'</p>':'')+attached.extra+'</details>':'')+'</article>';
    }).join('')||'<div class="empty">На этот день событий нет.</div>';
}
$('#daybar').onclick=ev=>{const b=ev.target.closest('[data-day]');if(b){day=Number(b.dataset.day);renderRoute();$('#daybar [aria-pressed=true]').focus({preventScroll:true});}};
// Also remove the former purchase sidebar on devices holding a previous HTML shell.
$('#museums')?.closest('.side-links')?.remove();
function showPage(){
  const name=['route','tickets','calendar','budget'].includes(location.hash.slice(1))?location.hash.slice(1):'route';
  document.querySelectorAll('.page').forEach(n=>n.hidden=n.id!==name);
  document.querySelectorAll('[data-page]').forEach(a=>{if(a.dataset.page===name)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  document.querySelector('.hero').hidden=name!=='route';
  if(name==='budget')void expenses?.open();

}
addEventListener('hashchange',()=>{showPage();window.scrollTo(0,0);});
const expenses=setupBudget({budget:meta.budget,token:window.noteAccess,vault:window.vault,icon,esc});
const wallet=setupTickets({events:()=>all,meta,renderRoute,notify,esc});
if(window.noteAccess && window.vault)setupEventNotes({token:window.noteAccess,vault:window.vault,defaults:meta.noteDefaults,events:()=>all,icon});
function matchesPreviousSchedule(event) {
  const key=event.id.replace(/@google\.com$/i,'');
  const previous=meta.outdatedSlots?.[key];
  if (!previous) return false;
  const history=Array.isArray(previous) ? previous : [previous];
  return history.some(old=>old.title===event.title && old.start===event.start && old.end===event.end
    && (old.location||'')===(event.location||'') && old.descriptions.includes(event.description||''));
}
function mergedEvents(){
  const merged=new Map(base.map(event=>[event.id,event]));
  for(const event of changes)if(!matchesPreviousSchedule(event))merged.set(event.id,event);
  return [...merged.values()];
}
$('#import-ics').onclick=()=>$('#ics-file').click();
$('#ics-file').onchange=async ev=>{
  const f=ev.target.files[0];ev.target.value='';if(!f)return;
  const panel=$('#import-preview');panel.replaceChildren();
  try{
    const {events,skipped}=parseCalendar(await f.text());if(!events.length){notify('В файле нет разовых событий на 6–11 декабря.'+(skipped?' Повторяющиеся или неподдерживаемые события пропущены.':''));return;}
    const box=document.createElement('div');box.className='selection';
    box.innerHTML='<h3>События для импорта</h3><p>Отметь только события этой поездки.</p>'+(skipped?'<p>Повторяющиеся или неподдерживаемые события пропущены.</p>':'')+events.map((e,i)=>'<label><input type="checkbox" value="'+i+'">'+esc(e.start.slice(8,10)+' дек. '+e.start.slice(11)+' · '+e.title)+'</label>').join('')+'<button class="solid" data-import>Сохранить выбранные</button><button class="soft" data-cancel>Отмена</button>';panel.append(box);
    box.querySelector('[data-cancel]').onclick=()=>panel.replaceChildren();
    box.querySelector('[data-import]').onclick=async()=>{
      const selected=[...box.querySelectorAll('input:checked')].map(x=>events[+x.value]);if(!selected.length){notify('Сначала выбери события.');return;}
      const map=new Map(changes.map(e=>[e.id,e]));for(const e of selected){const id=existingId(e,[...all,...map.values()]);const old=map.get(id)||all.find(x=>x.id===id)||{};map.set(id,{...old,...e,id,importUid:e.id,url:e.url||old.url||''});}
      try{const next=[...map.values()];const val=JSON.stringify(next);localStorage.setItem('poputno-edits',window.vault?JSON.stringify(await window.vault.sealText(val)):val);changes=next;all=mergedEvents();renderRoute();panel.replaceChildren();notify('Расписание обновлено. Событий: '+selected.length);}catch{notify('Не удалось сохранить изменения на устройстве.');}
    };
  }catch{notify('Не удалось прочитать .ics. Нужен файл календаря, распакованный из ZIP.');}
};
paintIcons();
try{
  base=window.tripData??await (await fetch('./trip.json')).json();
  const raw=localStorage.getItem('poputno-edits');if(raw){try{changes=JSON.parse(window.vault?await window.vault.openText(JSON.parse(raw)):raw);}catch{changes=[];}}
  all=mergedEvents();renderRoute();showPage();await wallet.refresh(true).catch(wallet.failed);
}catch{notify('Расписание не загрузилось. Открой страницу ещё раз.');}
