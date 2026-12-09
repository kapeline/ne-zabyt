import {createNoteStore} from './event-notes.js';

const recordId='trip-expenses-v1';
const numberFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const money=cents=>numberFormat.format(cents/100);
const range=(low,high)=>low===high?money(low):money(low)+'–'+money(high);
const cents=n=>Math.round(n*100);
const parse=text=>JSON.parse(text||'{}');

function merge(left,right){
  const result={...left};
  for(const [field,change] of Object.entries(right)){
    const old=result[field];
    if(!old || change[0]>old[0] || (change[0]===old[0] && change[1]>old[1]))result[field]=change;
  }
  return result;
}

// A separate version for each edited field keeps changes to other rows intact.
export function expenseStorage(options){
  const store=createNoteStore(options), key=store.handle(recordId);
  const device=crypto.randomUUID().slice(0,12);
  let sequence=Promise.resolve();
  const run=task=>{
    const next=sequence.then(task);
    sequence=next.catch(()=>{});
    return next;
  };
  async function get(){return store.view(await key,recordId,'{}');}
  const values=state=>merge(parse(state.serverText),parse(state.text));
  return {
    read:async()=>values(await get()),
    edit:(fields)=>run(async()=>{
      const state=await get(), data=values(state);
      for(const [field,value] of Object.entries(fields)){
        data[field]=[(data[field]?.[0]||0)+1,device,value];
      }
      await store.draft(await key,recordId,JSON.stringify(data),state);
      return data;
    }),
    sync:()=>run(async()=>{
      for(let attempt=0;attempt<4;attempt++){
        await store.sync(await key);
        const state=await get(), data=values(state);
        if(!state.pending)return data;
        if(!state.pending.conflict)continue;
        if(Object.entries(data).every(([k,v])=>JSON.stringify(parse(state.serverText)[k])===JSON.stringify(v))){
          store.acceptRemote(await key,state.pending.file.id);
          return data;
        }
        await store.draft(await key,recordId,JSON.stringify(data),state);
      }
      throw Error('retry');
    })
  };
}

export function rowCost(row,changes,rate){
  const paid=changes[row.id+'.p']?.[2]??!!row.paid;
  const value=changes[row.id+'.v']?.[2]??{amount:row.actual==null?null:cents(row.actual),advance:0,currency:'BYN'};
  const convert=n=>Math.round(n*(value.currency==='RUB'?rate/100:1));
  const amount=value.amount==null?null:convert(value.amount), advance=convert(value.advance||0);
  const included=row.kind!=='deposit' && (row.kind!=='extra'||amount!==null||advance>0||paid);
  const estimate=row.low!=null;
  const known=amount!==null||estimate;
  const low=Math.max(advance,amount??(estimate?cents(row.low):0));
  const high=Math.max(advance,amount??(estimate?cents(row.high):0));
  const spent=paid&&amount!==null?amount:advance;
  return {paid,value,amount,advance,low,high,spent,included,known,confirmed:paid&&amount!==null};
}

export function budgetTotals(rows,changes,rate){
  const t={low:0,high:0,spent:0,leftLow:0,leftHigh:0,unknown:0,unpricedPaid:0,paidCount:0};
  for(const row of rows){
    const c=rowCost(row,changes,rate);
    if(!c.included)continue;
    t.low+=c.low;t.high+=c.high;t.spent+=c.spent;
    if(c.paid){t.paidCount++;if(c.amount==null)t.unpricedPaid++;}
    else{t.leftLow+=Math.max(0,c.low-c.advance);t.leftHigh+=Math.max(0,c.high-c.advance);}
    if(!c.known)t.unknown++;
  }
  return t;
}

export function setupBudget({budget,token,vault,esc,icon}){
  const page=document.querySelector('#budget');
  if(!page||!budget||!token||!vault)return null;
  const {rows,rubPer100:rate}=budget;
  const db=expenseStorage({token,vault});
  const groups=[...new Set(rows.map(r=>r.group))];
  const layout=page.querySelector('[data-expense-list]'),summary=page.querySelector('[data-totals]');
  const status=page.querySelector('[data-sync]'), dialog=document.getElementById('expense-editor');
  let data={}, started=false, busy=false, working=false, active=null;
  const rowById=id=>rows.find(r=>r.id===id);
  const cost=r=>rowCost(r,data,rate);
  function render(){
    const t=budgetTotals(rows,data,rate);
    const cards=[['По известным статьям',range(t.low,t.high)],['Уже внесли',money(t.spent)],['Осталось по плану',range(t.leftLow,t.leftHigh)]];
    summary.innerHTML=cards.map(([s,n])=>'<div><span>'+s+'</span><strong>'+n+' <small>BYN</small></strong></div>').join('');
    page.querySelector('[data-coverage]').textContent='Полностью оплачено позиций — '+t.paidCount+'.'+(t.unpricedPaid?' Из них без точной суммы — '+t.unpricedPaid+'.':'')+(t.unknown?' Сумму ещё нужно уточнить по '+t.unknown+' поз.':'');
    for(const r of rows){
      const el=layout.querySelector('[data-line="'+r.id+'"]'),c=cost(r);
      const cb=el.querySelector('input');cb.checked=c.paid;cb.disabled=busy;el.classList.toggle('is-paid',c.paid);
      el.querySelector('[data-val]').textContent=c.amount!==null?money(c.value.amount)+' '+c.value.currency
        :r.low!=null?'≈ '+range(cents(r.low),cents(r.high))+' BYN':'Указать сумму';
      const tag=el.querySelector('[data-part]');
      tag.textContent=c.paid?(r.kind==='deposit'?'Внесён':'Оплачено')+(c.amount===null?' · сумма не указана':''):c.advance?'Внесено '+money(c.value.advance)+' '+c.value.currency:'';
    }
    for(const [i,g] of groups.entries()){
      const entries=rows.filter(r=>r.group===g), costs=entries.map(cost).filter(c=>c.included);
      const total=layout.querySelector('[data-subtotal="'+i+'"]');
      total.textContent=costs.some(c=>c.known||c.advance>0)?range(costs.reduce((s,c)=>s+c.low,0),costs.reduce((s,c)=>s+c.high,0))+' BYN':'';
    }
  }
  layout.innerHTML=groups.map((g,i)=>'<section class="expense-group"><h3>'+esc(g)+'<span data-subtotal="'+i+'"></span></h3>'+rows.filter(r=>r.group===g).map(r=>{
    const verb=r.kind==='deposit'?'Залог внесён':'Полностью оплачено';
    return '<div class="expense-line" data-line="'+r.id+'"><label><input type="checkbox" data-pay="'+r.id+'" aria-label="'+esc(verb+' · '+r.title)+'"><span>'+esc(r.title)+'<small>'+ (r.day?r.day+' дек. ':'')+'<b data-part></b></small></span></label><button class="amount" data-edit="'+r.id+'" aria-label="'+esc('Изменить сумму · '+r.title)+'"><span data-val></span>'+icon('note')+'</button></div>';
  }).join('')+'</section>').join('');
  async function refresh(){
    if(working||document.hidden||page.hidden)return;
    working=true;
    try{data=await db.sync();render();status.textContent='Сохранено на этом телефоне';}
    catch{status.textContent='Данные на этом устройстве. Повторим синхронизацию при подключении.';}
    finally{working=false;}
  }
  async function save(fields){
    busy=true;render();
    try{data=await db.edit(fields);render();status.textContent='Сохранено на устройстве';}
    catch{status.textContent='Сохранить не удалось. Проверь свободное место и повтори.';return false;}
    finally{busy=false;render();}
    void refresh();return true;
  }
  layout.addEventListener('change',e=>{
    const id=e.target.dataset.pay;
    if(!id)return;
    const row=rowById(id),current=cost(row),paid=e.target.checked;
    const fields={[id+'.p']:paid};
    // Ticking a published fixed price confirms the displayed amount.
    if(paid && current.amount===null && row.fixed){
      fields[id+'.v']={amount:cents(row.low),advance:current.advance,currency:'BYN'};
    }
    void save(fields);
  });
  const form=dialog.querySelector('form'),amount=form.elements.amount,advance=form.elements.advance,currency=form.elements.currency;
  layout.addEventListener('click',e=>{
    const button=e.target.closest('[data-edit]');if(!button||busy)return;
    const row=rowById(button.dataset.edit),c=cost(row);active=row.id;
    dialog.querySelector('h2').textContent=row.title;
    dialog.querySelector('[data-detail]').textContent=[row.low==null?'':'Ориентир на двоих — '+range(cents(row.low),cents(row.high))+' BYN.',row.detail||''].filter(Boolean).join(' ');
    const source=dialog.querySelector('a');source.hidden=!row.url;if(row.url)source.href=row.url;else source.removeAttribute('href');
    amount.value=c.value.amount==null?'':String(c.value.amount/100).replace('.',',');
    advance.value=c.value.advance?String(c.value.advance/100).replace('.',','):'';
    currency.value=c.value.currency;
    dialog.querySelector('[data-advance]').hidden=row.kind==='deposit'||c.paid;
    dialog.querySelector('[data-error]').textContent='';dialog.showModal();
  });
  function readAmount(input){
    const raw=input.value.trim().replace(',','.');
    if(!raw)return null;
    if(!/^\d{1,9}(\.\d{1,2})?$/.test(raw))throw Error('Введи положительную сумму или 0. После запятой можно указать две цифры.');
    return Math.round(Number(raw)*100);
  }
  form.onsubmit=async e=>{
    e.preventDefault();if(!active||busy)return;
    try{
      const id=active, a=readAmount(amount);
      const p=dialog.querySelector('[data-advance]').hidden?0:readAmount(advance)||0;
      if(a!==null&&p>a)throw Error('Аванс превышает общую сумму.');
      if(await save({[id+'.v']:{amount:a,advance:p,currency:currency.value}}))dialog.close();
    }catch(err){dialog.querySelector('[data-error]').textContent=err.message;}
  };
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  async function open(){
    if(!started){started=true;busy=true;try{data=await db.read();}finally{busy=false;}}
    render();await refresh();
  }
  window.addEventListener('online',refresh);window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  window.setInterval(refresh,30000);
  return {open};
}
