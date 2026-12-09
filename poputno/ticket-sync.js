// The record header and the file are encrypted by the same trip vault as the offline copy.
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function pack(row) {
  if (row.deleted) return new Blob([]);
  const header = encoder.encode(JSON.stringify({info:row.info, iv:row.data.iv}));
  const length = new ArrayBuffer(4);
  new DataView(length).setUint32(0,header.length);
  return new Blob([length,header,row.data.bytes],{type:'application/octet-stream'});
}
async function unpack(response, id, vault) {
  if (response.headers.get('X-Ticket-Deleted') === '1') return {id,encrypted:true,deleted:true};
  const bytes = await response.arrayBuffer();
  const offset = 4 + new DataView(bytes).getUint32(0);
  if (offset > bytes.byteLength - 16) throw Error('Повреждён файл билета.');
  const {info,iv} = JSON.parse(decoder.decode(bytes.slice(4,offset)));
  const data = {iv,bytes:bytes.slice(offset)};
  await vault.openText(info);
  await vault.openBuffer(data);
  return {id,encrypted:true,info,data};
}

export function createTicketSync({store,vault,token,send=fetch}) {
  const root = './api/tickets';
  async function request(url, options={}) {
    const headers = {Authorization:'Bearer '+token, ...options.headers};
    const response = await send(url,{...options, headers, cache:'no-store', redirect:'error'});
    if (!response.ok && response.status !== 409) throw Error('Не удалось синхронизировать билеты ('+response.status+').');
    return response;
  }
  async function catalog() {
    const versions = new Map();
    let cursor;
    do {
      const url = cursor ? root+'?cursor='+encodeURIComponent(cursor) : root;
      const page = await (await request(url)).json();
      for (const entry of page.items) versions.set(entry.id,entry);
      cursor = page.cursor;
    } while (cursor);
    return versions;
  }
  async function syncOne(id, version) {
    const url = root+'/'+encodeURIComponent(id);
    for (let attempt=0;attempt<5;attempt++) {
      const local = await store.get(id);
      if (local && !local.encrypted) throw Error('Билет ещё не зашифрован.');
      if (!local && !version) return;
      if (local && !local.deleted) await vault.openText(local.info);
      if (version && local?.cloudTag===version.tag && !local.dirty) return;

      // A server deletion wins over stale copies on devices that were offline.
      // An existing remote copy also wins over an unmodified, pre-sync duplicate.
      if (version && (version.deleted || !local || !local.dirty)) {
        const response = await request(url);
        const remote = await unpack(response,id,vault);
        if (await store.replace(local,{...remote,cloudTag:response.headers.get('ETag'),dirty:false})) return;
        continue;
      }
      if (!local) return;
      const payload=pack(local);
      const headers = {'Content-Type':'application/octet-stream','X-Ticket-Length':String(payload.size),
        'X-Ticket-Deleted':local.deleted?'1':'0',
        ...(version ? {'If-Match':version.tag} : {'If-None-Match':'*'})};
      const response = await request(url,{method:'PUT',headers,body:payload});
      if (response.status===409) {version=await response.json(); continue;}
      version={id,tag:response.headers.get('ETag'),deleted:Boolean(local.deleted)};
      if (await store.replace(local,{...local,cloudTag:version.tag,dirty:false})) return;
    }
    throw Error('Билет меняется на другом устройстве. Повторим синхронизацию.');
  }
  return async function sync() {
    const versions = await catalog();
    const ids = new Set([...versions.keys(),...(await store.rows()).map(row=>row.id)]);
    let failures=0;
    for (const id of ids) {
      try {await syncOne(id,versions.get(id));} catch {failures++;}
    }
    if (failures) throw Error('Билеты, ожидающие синхронизации: '+failures);
  };
}
