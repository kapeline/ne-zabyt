export function webUrl(value) {
  try {
    const u = new URL(value);
    return ['http:','https:'].includes(u.protocol) && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
function isSaleLink(url, context) {
  let target;
  try { target=decodeURIComponent(url.hostname+url.pathname+url.search); } catch { return true; }
  return /ticket|kassir|kinoafisha|saleframe|checkout|afisha|\/buy(?:[/?-]|$)|\/book(?:ing)?(?:[/?-]|$)|билет|купить/i.test(target)
    || /купить|покупк|заказ бил|онлайн.билет|продаж[аи] билет|выбор[а]? времени/i.test(context);
}
// Calendar imports and saved edits can still contain links from an older trip version.
function mapLink(url, oldLinks) {
  if (oldLinks?.[url.href]) return new URL(oldLinks[url.href]);
  if (!/^(?:www\.)?google\.[a-z.]+$/.test(url.hostname) || !url.pathname.startsWith('/maps')) return url;
  const q=url.searchParams, target=new URL('https://yandex.by/maps/');
  if(q.get('query')) target.searchParams.set('text',q.get('query'));
  else if(q.get('destination')) {
    const stops=[q.get('origin') || '',...(q.get('waypoints') || '').split('|').filter(Boolean),q.get('destination')];
    target.searchParams.set('rtext',stops.join('~'));
    target.searchParams.set('rtt',({walking:'pd',transit:'mt',driving:'auto',bicycling:'bc'})[q.get('travelmode')] || 'auto');
  } else return url;
  return target;
}
export function eventLinks(event, venueLinks, meta={}) {
  const links=[], notes=[], seen=new Set();
  function add(url,label,kind) {
    if(!url || seen.has(url))return;
    seen.add(url);links.push({url,label,kind});
  }
  const description=event.description || '';
  for (const original of description.split('\n')) {
    let line=original;
    const urls=original.match(/https?:\/\/[^\s<>"\]]+/gi)||[];
    for(const raw of urls) {
      line=line.replace(raw,'');
      const href=webUrl(raw.replace(/&amp;/gi,'&').replace(/[.,;]+$/,''));
      if(!href)continue;
      const url=mapLink(new URL(href),meta.oldMapLinks);
      if (url.hostname==='yandex.by' && url.pathname.startsWith('/maps') && url.searchParams.has('rtext')) {
        const kind=url.searchParams.get('rtt');
        let label=meta.routeLabels?.[url.href] || ({pd:'Пешком',auto:'На машине',mt:'Общественный транспорт'})[kind] || 'Маршрут';
        if (/Вся прогулка|Общая карта/i.test(original)) label='Вся прогулка на карте';
        if (/первая часть/i.test(original)) label='На телефоне · начало';
        if (/Продолжение той же прогулки/i.test(original)) label='На телефоне · продолжение';
        add(url.href,label,'route');
      } else if(url.hostname==='yandex.by' && url.pathname.startsWith('/maps') && url.searchParams.has('text')) {
        add(url.href,'Карточка места','pin');
      } else if(!venueLinks && !isSaleLink(url,original)) {
        if(/меню|блюда/i.test(original)) add(href,'Меню','food');
        else if(url.hostname==='t.me') add(href,'Telegram','web');
        else if(/сайт|контакты|поддержк/i.test(original)) add(href,'Сайт','web');
      }
    }
    line=line.replace(/Наличие билетов и покупка отдельно\.?/gi,'').trim();
    if(line && !/[:：]$/.test(line)) notes.push(line);
  }
  if(!links.some(link=>link.kind==='route' || link.kind==='pin') && event.location && !/уточнить/i.test(event.location)){
    add(meta.namedPlaces?.[event.id] || 'https://yandex.by/maps/?text='+encodeURIComponent(event.location),'Карточка места','pin');
  }
  const arrival=meta.arrivalRoutes?.[event.id];
  if(arrival && !links.some(link=>link.kind==='route')){
    links.unshift({url:arrival,label:'Как добраться по плану',kind:'route'});
  }
  for(const item of venueLinks||[]){
    if(/^tel:\+\d{8,15}$/.test(item.url)) add(item.url,item.label,'phone');
    else if(webUrl(item.url) && !isSaleLink(new URL(item.url),'')) add(item.url,item.label,item.kind||'web');
  }
  return {links,notes};
}
