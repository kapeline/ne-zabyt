// Convert a local clock reading in an IANA zone to Minsk time, including DST.
function localDate(value, zone) {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour='00', minute='00', second='00', utc] = match;
  const wall = Date.UTC(+year, +month-1, +day, +hour, +minute, +second);
  let instant = wall;
  if (!utc) {
    const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: zone || 'Europe/Minsk',
      year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' });
    for (let i=0;i<3;i++) {
      const local = formatter.format(new Date(instant)).replace(' ', 'T');
      const difference = wall - Date.parse(local+'Z');
      if (!difference) break;
      instant += difference;
    }
  }
  return new Date(instant+3*3600000).toISOString().slice(0,16);
}
const decode = s => (s || '').replace(/\\([nN,;\\])/g, (_,c) => c.toLowerCase()==='n'?'\n':c);
export const cleanTitle = title => title.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u,'').trim();
export function parseCalendar(raw) {
  if (!/BEGIN:VCALENDAR/i.test(raw)) throw Error('Формат файла не распознан.');
  const rows = raw.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'').split('\n');
  let fields=null, nesting=0, skipped=0;
  const events=[];
  for (const row of rows) {
    if(row.toUpperCase()==='BEGIN:VEVENT') {fields={};nesting=0;continue;}
    if(!fields) continue;
    if(row.toUpperCase()==='END:VEVENT') {
      const f=fields;fields=null;
      if(!f.DTSTART || f.STATUS?.value==='CANCELLED') continue;
      try {
        if (f.RRULE) {skipped++;continue;}
        const start=localDate(f.DTSTART.value,f.DTSTART.zone);
        if(!start || start<'2026-12-06' || start>='2026-12-12') continue;
        const end=f.DTEND?localDate(f.DTEND.value,f.DTEND.zone):start;
        if(!end || end<start) {skipped++;continue;}
        const title=cleanTitle(decode(f.SUMMARY?.value))||'Событие';
        const uid=decode(f.UID?.value)||start+'|'+title;
        events.push({id:uid+(f['RECURRENCE-ID']?'#'+f['RECURRENCE-ID'].value:''),title,icon:(f.SUMMARY?.value||'').match(/^[\p{Extended_Pictographic}\uFE0F\u200D]+/u)?.[0]||'',
          start,end,allDay:f.DTSTART.value.length===8,description:decode(f.DESCRIPTION?.value),location:decode(f.LOCATION?.value),url:decode(f.URL?.value)});
      } catch {skipped++;}
      continue;
    }
    if(/^BEGIN:/i.test(row)){nesting++;continue;}
    if(/^END:/i.test(row)){nesting--;continue;}
    if(nesting) continue;
    const match=/^([\w-]+)((?:;(?:[^":]|"[^"]*")*)?):(.*)$/.exec(row);
    if(match) fields[match[1].toUpperCase()]={value:match[3],zone:match[2].match(/;TZID="?([^";]+)"?/i)?.[1]};
  }
  return {events,skipped};
}
export function existingId(incoming, saved) {
  const id=incoming.id.replace(/@google\.com$/i,'');
  const exact=saved.find(e=>e.id===incoming.id || e.id===id || e.importUid===incoming.id);
  if(exact) return exact.id;
  const names=saved.filter(e=>e.title===incoming.title && e.start.slice(0,10)===incoming.start.slice(0,10));
  return names.find(e=>e.start===incoming.start)?.id || (names.length===1?names[0].id:incoming.id);
}
