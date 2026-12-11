import {days,deerDay,places,sources} from './route.js';

const byId = id => document.getElementById(id);
const svgPaths = {
  pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/>',
  share:'<path d="M12 15V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  home:'<path d="m2 11 10-8 10 8M5 10v11h14V10M9 21v-7h6v7"/>',
  wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M21 10h-6v5h6M5 5l11-3 1 3"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
  external:'<path d="M7 17 18 6M8 6h10v10"/>',
  time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  car:'<path d="m4 10 2-6h12l2 6M3 11h18v7H3zm2 7v2m14-2v2m-13-6h2m8 0h2"/>'
};
const icon = name => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + svgPaths[name] + '</svg>';
const setting = new URLSearchParams(location.search);
let active = [4,5,6,7,8].includes(Number(setting.get('day'))) ? Number(setting.get('day')) - 4 : 0;
let useDeer = setting.get('finish') === 'deer';
let people = 4;
const money = n => new Intl.NumberFormat('ru-RU').format(n) + ' ₽';
const dayAt = i => i === 4 && useDeer ? deerDay : days[i];
const cost = day => day.stops.reduce((sum,s) => sum + s.cost,0);
const mins = t => Number(t.slice(0,2))*60 + Number(t.slice(3));
function duration(minutes){
  const h = Math.floor(minutes/60), m = minutes%60;
  return [h ? h+' ч' : '', m ? m+' мин' : ''].filter(Boolean).join(' ');
}
function mapLink(place){
  const [title,,url] = places[place];
  return '<a class="map-link" href="'+url+'" target="_blank" rel="noopener">'+icon('pin')+title+'</a>';
}
function renderTabs(){
  byId('day-tabs').innerHTML = days.map((d,i) => '<button role="tab" type="button" id="day-'+d.date+'" data-day="'+i+'" aria-controls="day-panel" aria-selected="'+(i===active)+'" tabindex="'+(i===active?0:-1)+'" aria-label="'+d.date+' января, '+d.long+'"><strong>'+String(d.date).padStart(2,'0')+'</strong><small>'+d.weekday+'</small></button>').join('');
}
function updateUrl(){
  const url = new URL(location.href);
  url.searchParams.set('day',String(active+4));
  if(useDeer) url.searchParams.set('finish','deer'); else url.searchParams.delete('finish');
  history.replaceState(null,'',url);
}
function scenario(){
  return '<div class="toggle-box"><strong>Как провести 8 января?</strong><div class="switches">'+
    [['valley','Долина водопадов'],['deer','Оленья упряжка']].map(([key,title]) => '<button type="button" data-finish="'+key+'" aria-pressed="'+(useDeer === (key==='deer'))+'">'+title+'</button>').join('')+
    '</div><p>Выбор меняет расписание, места на карте и бюджет всей поездки.</p></div>';
}
function renderDay(){
  const d = dayAt(active);
  const activities = d.stops.map(s => {
    const extra = (s.place ? mapLink(s.place) : '') + (s.price ? '<span class="fee">'+s.price+'</span>' : '');
    return '<li class="event '+(s.drive?'drive':'visit')+'"><div class="time">'+s.start+'<small>'+s.end+'</small></div><span class="rail" aria-hidden="true"></span><div class="event-body"><h4>'+s.title+'</h4><p>'+s.detail+'</p><small class="length">'+duration(mins(s.end)-mins(s.start))+'</small>'+(extra ? '<div class="event-extra">'+extra+'</div>' : '')+'</div></li>';
  }).join('');
  const first=d.stops[0], last=d.stops[d.stops.length-1];
  const driving = d.stops.filter(s=>s.drive).reduce((n,s)=>n+mins(s.end)-mins(s.start),0);
  const panel = byId('day-panel');
  panel.setAttribute('aria-labelledby','day-'+d.date);
  panel.innerHTML=(active===4?scenario():'')+'<article class="day-card"><header class="day-head"><div class="eyebrow">'+d.long.toLocaleUpperCase('ru')+' · '+d.date+' ЯНВАРЯ</div><h3>'+d.title+'</h3><p>'+d.area+'</p><div class="day-meta"><span>'+icon('time')+first.start+'–'+last.end+' · МСК</span><span>'+icon('car')+'Переезды ≈ '+duration(driving)+'</span></div></header><ol class="timeline">'+activities+'</ol><div class="day-foot"><span>Развлечения за день · за четверых</span><strong>≈ '+money(cost(d))+'</strong></div></article><div class="day-note"><strong>Перед выездом</strong><p>'+d.note+'</p></div>';
}
function setDay(index,focus=false){
  active=index;
  renderTabs(); renderDay(); updateUrl();
  if(focus) byId('day-'+(index+4)).focus();
}
function renderBudget(){
  const expenses = [['Дом · 4 ночи',60000], ['Развлечения',days.reduce((sum,d,i)=>sum+cost(dayAt(i)),0)],['Еда · 5 дней',30000],['Бензин',5000]];
  const portion=people/4;
  byId('total').textContent='≈ '+money(expenses.reduce((sum,row)=>sum+row[1],0)*portion);
  byId('units').innerHTML=[[4,'На четверых'],[2,'На пару'],[1,'На одного']].map(([n,label])=>'<button type="button" data-people="'+n+'" aria-pressed="'+(people===n)+'">'+label+'</button>').join('');
  byId('breakdown').innerHTML=expenses.map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+money(value*portion)+'</dd></div>').join('');
  byId('estimate').innerHTML='8 января — '+(useDeer?'«Лесная избушка», с упряжкой':'«Долина водопадов»')+'. <button class="text-button" id="change-finish">Изменить</button>';
}
function renderPlaces(){
  const filter=byId('place-filter').value;
  const included=new Set();
  days.forEach((_,i)=>{
    if(filter!=='all' && Number(filter)!==i) return;
    dayAt(i).stops.forEach(s=>{if(s.place) included.add(s.place);});
  });
  byId('place-grid').innerHTML=Array.from(included,key=>{
    const [title,desc,url]=places[key];
    return '<a class="spot" href="'+url+'" target="_blank" rel="noopener"><span class="spot-icon">'+icon('pin')+'</span><span><b>'+title+'</b><small>'+desc+'</small></span>'+icon('external')+'</a>';
  }).join('');
}
byId('day-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-day]');if(b)setDay(Number(b.dataset.day),true);});
byId('day-tabs').addEventListener('keydown',e=>{
  const shifts={ArrowLeft:(active+4)%5,ArrowRight:(active+1)%5,Home:0,End:4};
  if(e.key in shifts){e.preventDefault();setDay(shifts[e.key],true);}
});
byId('day-panel').addEventListener('click',e=>{
  const b=e.target.closest('[data-finish]'); if(!b)return;
  useDeer=b.dataset.finish==='deer';
  renderDay();renderBudget();renderPlaces();updateUrl();
  byId('day-panel').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
});
byId('budget').addEventListener('click',e=>{
  const b=e.target.closest('[data-people]');
  if(b){people=Number(b.dataset.people);renderBudget();byId('units').querySelector('[aria-pressed="true"]').focus({preventScroll:true});}
  if(e.target.closest('#change-finish')){setDay(4);byId('plan').scrollIntoView();byId('day-8').focus({preventScroll:true});}
});
const filter=byId('place-filter');
filter.innerHTML='<option value="all">Все дни</option>'+days.map((d,i)=>'<option value="'+i+'">'+d.date+' января</option>').join('');
filter.addEventListener('change',renderPlaces);
byId('sources').innerHTML='<div class="source-links">'+sources.map(([label,url])=>'<a href="'+url+'" rel="noopener" target="_blank">'+label+'</a>').join('')+'</div>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
byId('share').addEventListener('click',async()=>{
  const url=new URL('https://kapeline.github.io/ne-zabyt/poputno/');
  if(active)url.searchParams.set('day',String(active+4));
  if(useDeer)url.searchParams.set('finish','deer');
  try {
    if(navigator.share){await navigator.share({title:'Четырка · Карелия',url:url.href});return;}
    await navigator.clipboard.writeText(url.href);
    byId('toast').textContent='Ссылка на поездку скопирована';
    window.setTimeout(()=>{byId('toast').textContent='';},3000);
  }catch(error){if(error.name!=='AbortError')window.prompt('Скопируйте ссылку на поездку',url.href);}
});
renderTabs();renderDay();renderBudget();renderPlaces();
if('serviceWorker' in navigator && location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
