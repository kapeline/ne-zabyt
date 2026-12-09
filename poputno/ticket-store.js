// Keep the original database and key so tickets saved by previous versions still open.
export function openTicketStore(indexedDB, vault) {
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('poputno-files-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tickets', {keyPath:'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.catch(() => {});
  async function transaction(mode, operation) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('tickets', mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || Error('Билет изменился. Открой список ещё раз.'));
      operation(tx.objectStore('tickets'), value => { result = value; }, tx);
    });
  }
  function get(id) {
    return transaction('readonly', (store, done) => {
      const req = store.get(id);
      req.onsuccess = () => done(req.result);
    });
  }
  async function metadata(record) {
    if (record.encrypted) return JSON.parse(await vault.openText(record.info));
    const {id, data, revision, ...info} = record;
    return info;
  }
  function rows() {
    return transaction('readonly', (store, done) => {
      const req = store.getAll();
      req.onsuccess = () => done(req.result);
    });
  }
  // A network round trip can overlap another tab editing the same ticket.
  function replace(expected, next) {
    return transaction('readwrite', (store, done) => {
      const req = store.get(next.id);
      req.onsuccess = () => {
        const current = req.result;
        if (Boolean(current) !== Boolean(expected) ||
            (current && (current.revision || 0) !== (expected.revision || 0))) { done(false); return; }
        store.put({...next, revision:(current?.revision || 0) + 1});
        done(true);
      };
    });
  }
  async function encryptLegacy(record) {
    const {name,type,created,eventId} = record;
    const raw = record.data instanceof ArrayBuffer ? record.data : await record.data.arrayBuffer();
    const secured = {id:record.id, encrypted:true, info:await vault.sealText(JSON.stringify({name,type,created,eventId})),
      data:await vault.sealBuffer(raw)};
    await replace(record, secured);
    return get(record.id);
  }
  async function list() {
    const records = await rows();
    const entries = [];
    for (let record of records) {
      if (record.deleted) continue;
      if (vault && !record.encrypted) record = await encryptLegacy(record);
      if (!record || record.deleted || Boolean(vault) !== Boolean(record.encrypted)) continue;
      try {
        entries.push({...await metadata(record), id:record.id, revision:record.revision || 0});
      } catch { /* This device may also hold files encrypted with a different key. */ }
    }
    return entries.sort((a,b) => b.created - a.created);
  }
  async function add(file, type, eventId) {
    const id = crypto.randomUUID();
    const info = {name:file.name, type, created:Date.now(), eventId};
    const record = vault
      ? {id, encrypted:true, info:await vault.sealText(JSON.stringify(info)), data:await vault.sealBuffer(await file.arrayBuffer())}
      : {id, ...info, data:file};
    await transaction('readwrite', store => store.add(record));
    return id;
  }
  // Crypto runs before the write transaction. Check revisions inside it, then commit
  // all selected associations together, without replacing or decrypting file bytes.
  async function assign(changes) {
    if (!changes.length) return;
    const updates = [];
    for (const {ticket, eventId} of changes) {
      const {id, revision, ...info} = ticket;
      info.eventId = eventId;
      updates.push({id, revision, fields:vault ? {info:await vault.sealText(JSON.stringify(info))} : {eventId}});
    }
    await transaction('readwrite', (store, done, tx) => {
      for (const item of updates) {
        const req = store.get(item.id);
        req.onsuccess = () => {
          const row = req.result;
          if (!row || row.deleted || (row.revision || 0) !== item.revision) { tx.abort(); return; }
          store.put({...row, ...item.fields, dirty:true, revision:item.revision + 1});
        };
      }
    });
  }
  async function file(ticket) {
    const row = await get(ticket.id);
    if (!row || row.deleted) throw Error('Билет удалён с устройства.');
    return new Blob([row.encrypted ? await vault.openBuffer(row.data) : row.data], {type:ticket.type});
  }
  function remove(id) {
    return transaction('readwrite', store => {
      if (!vault) {store.delete(id); return;}
      const req = store.get(id);
      req.onsuccess = () => {
        const row = req.result;
        if (row && !row.deleted) store.put({id, encrypted:true, deleted:true, dirty:true,
          cloudTag:row.cloudTag, revision:(row.revision || 0) + 1});
      };
    });
  }
  return {list, add, assign, file, remove, rows, get, replace};
}

export function filenameEvent(name, events, hints) {
  const normalize = text => String(text).toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\d]+/gu,' ').trim();
  const filename = ' '+normalize(name)+' ';
  const matches = events.filter(event => (hints?.[event.id] || []).some(hint => filename.includes(' '+normalize(hint)+' ')));
  return matches.length === 1 ? matches[0].id : null;
}
