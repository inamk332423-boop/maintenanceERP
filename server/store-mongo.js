'use strict';
/*
 * MongoDB storage for the ServicePro server. Used when MONGODB_URL is set; without it the server keeps files in DATA_DIR.
 *
 * The server works from memory and this module writes every change behind it, in order:
 *   1. the change itself (sp_changes), 2. the records it touched, 3. the revision reached (sp_meta).
 * If the server stops between those steps, the next start replays the changes after the saved revision.
 * flush() resolves when everything queued so far is in the database; the API waits for it before it answers "saved".
 *
 * Only ONE server may use a database at a time. A second one is detected when both write the same revision, and it stops.
 */
const { MongoClient, GridFSBucket, ObjectId, BSON } = require('mongodb');

const PREFIX = 'sp_';
const RETRY_MS = 2000;
const TRACK_DAYS = 120;
const MAX_CHANGE = 15 * 1024 * 1024;   // MongoDB refuses a document over 16 MB
const isDup = e => !!e && (e.code === 11000 || (Array.isArray(e.writeErrors) && e.writeErrors.some(w => w.code === 11000)));

module.exports = async function open({ url, dbName, log, sep, onFatal }) {
  const client = new MongoClient(url, { appName: 'servicepro', ignoreUndefined: true, serverSelectionTimeoutMS: 8000 });
  await client.connect();
  let fromUrl = ''; try { fromUrl = decodeURIComponent(new URL(url.replace(/^mongodb(\+srv)?:/, 'http:').replace(/,[^/@]*(?=\/|$)/, '')).pathname.slice(1)); } catch (e) {}
  const db = client.db(dbName || fromUrl || 'servicepro');
  await db.command({ ping: 1 });
  const col = n => db.collection(PREFIX + n);
  const C = { items: col('items'), changes: col('changes'), meta: col('meta'), auth: col('auth'), settings: col('settings'), audit: col('audit'), tracks: col('tracks') };
  await C.items.createIndex({ doc: 1, key: 1, id: 1 });
  await C.audit.createIndex({ month: 1, at: -1 });
  await C.tracks.createIndex({ day: 1, tid: 1, at: 1 });
  await C.tracks.createIndex({ ts: 1 }, { expireAfterSeconds: TRACK_DAYS * 86400 });
  const bucket = new GridFSBucket(db, { bucketName: PREFIX + 'photos' });
  const photoFiles = db.collection(PREFIX + 'photos.files'), photoChunks = db.collection(PREFIX + 'photos.chunks');

  const me = new ObjectId().toHexString();   // marks the changes this run wrote
  const fresh = () => ({ rev: null, changes: [], items: new Map(), auth: new Map(), settings: new Map(), audit: [], tracks: [], waiters: [] });
  let next = fresh(), inflight = null, dirty = false, running = false, down = false, closed = false;

  const put = (_id, doc) => ({ replaceOne: { filter: { _id }, replacement: doc, upsert: true } });
  const itemDoc = (p, it) => { const [doc, key, id] = p.split(sep); return { doc, key, id: id == null ? null : id, t: it.t, d: it.d, r: it.r, m: it.m }; };
  async function bulk(c, ops) { for (let i = 0; i < ops.length; i += 500) await c.bulkWrite(ops.slice(i, i + 500), { ordered: false }); }

  async function write(b) {
    /* "by" in the filter: rewriting our own change after a dropped connection is fine, another server's change is a duplicate key */
    try { await bulk(C.changes, b.changes.map(c => ({ replaceOne: { filter: { _id: c.rev, by: me }, replacement: { by: me, c }, upsert: true } }))); }
    catch (e) { if (isDup(e)) e.otherServer = true; throw e; }
    await bulk(C.items, [...b.items].map(([p, it]) => it ? put(p, itemDoc(p, it)) : { deleteOne: { filter: { _id: p } } }));
    await bulk(C.auth, [...b.auth].map(([id, a]) => put(id, a)));
    await bulk(C.settings, [...b.settings].map(([id, v]) => put(id, { v })));
    await bulk(C.audit, b.audit.map(x => put(x._id, x.doc)));
    await bulk(C.tracks, b.tracks.map(x => put(x._id, x.doc)));
    if (b.rev != null) await C.meta.updateOne({ _id: 'state' }, { $set: { rev: b.rev, at: new Date() } }, { upsert: true });
  }
  async function pump() {
    if (running) return; running = true;
    while ((inflight || dirty) && !closed) {
      if (!inflight) { inflight = next; next = fresh(); dirty = false; }
      try {
        await write(inflight);
        const done = inflight.waiters; inflight = null;
        if (down) { down = false; log('MongoDB is back, waiting changes are saved.'); }
        for (const w of done) w.resolve();
      } catch (e) {
        if (e.otherServer) { closed = true; onFatal('Another ServicePro server is writing to this database. Only one server may use it. This one stops.'); }
        if (!down) { down = true; log('MongoDB write failed, trying again every ' + RETRY_MS / 1000 + ' s:', e.message); }
        const err = Object.assign(new Error('The database is not available'), { code: 'DB_DOWN' });
        for (const w of inflight.waiters.splice(0).concat(next.waiters.splice(0))) w.reject(err);
        if (!closed) await new Promise(r => setTimeout(r, RETRY_MS));
      }
    }
    running = false;
  }
  const kick = () => { dirty = true; setImmediate(pump); };
  const flush = () => {
    if (!dirty && !inflight) return Promise.resolve();
    if (down || closed) return Promise.reject(Object.assign(new Error('The database is not available'), { code: 'DB_DOWN' }));
    return new Promise((resolve, reject) => (dirty ? next : inflight).waiters.push({ resolve, reject }));
  };

  const S = {
    name: db.databaseName,
    get down() { return down; },
    flush,

    /* null when this database has no ServicePro data yet */
    async load() {
      const meta = await C.meta.findOne({ _id: 'state' });
      if (!meta) return null;
      const items = [], auth = {}, settings = {};
      for await (const x of C.items.find()) items.push([x._id, { t: x.t, d: x.d, r: x.r, m: x.m }]);
      const replay = (await C.changes.find({ _id: { $gt: meta.rev } }).sort({ _id: 1 }).toArray()).map(x => x.c);
      for await (const { _id, ...a } of C.auth.find()) auth[_id] = a;
      for await (const x of C.settings.find()) settings[x._id] = x.v;
      return { rev: meta.rev, items, replay, auth, settings };
    },

    /* a reason why this change cannot be stored, or '' */
    refuse(c) { try { return BSON.calculateObjectSize({ c }, { ignoreUndefined: true }) > MAX_CHANGE || BSON.serialize({ c }, { ignoreUndefined: true }).length > MAX_CHANGE ? 'too large' : ''; } catch (e) { return e.message; } },

    change(c, path, item) { next.changes.push(structuredClone(c)); S.item(path, item, c.rev); },
    item(path, item, rev) { next.items.set(path, item ? structuredClone(item) : null); next.rev = Math.max(next.rev || 0, rev); kick(); },
    auth(id, a) { next.auth.set(id, { ...a }); kick(); },
    setting(id, v) { next.settings.set(id, structuredClone(v)); kick(); },
    audit(line, id) { next.audit.push({ _id: id || new ObjectId(), doc: Object.assign({ month: new Date(line.at).toISOString().slice(0, 7) }, line) }); kick(); },
    track(pt, id) { next.tracks.push({ _id: id || new ObjectId(), doc: Object.assign({ day: new Date(pt.at).toISOString().slice(0, 10), ts: new Date(pt.at) }, pt) }); kick(); },
    trimChanges: rev => C.changes.deleteMany({ _id: { $lte: rev } }),

    trackDay: (day, tid) => C.tracks.find({ day, tid }).sort({ at: 1 }).toArray(),
    async auditMonth(month, limit, match) {
      const out = [];
      for await (const { _id, month: _m, ...x } of C.audit.find({ month }).sort({ at: -1, _id: -1 })) { if (match(x)) out.push(x); if (out.length >= limit) break; }
      return out;
    },

    hasPhoto: async h => !!(await photoFiles.findOne({ _id: h }, { projection: { _id: 1 } })),
    async getPhoto(h) { if (!(await S.hasPhoto(h))) return null; const parts = []; for await (const b of bucket.openDownloadStream(h)) parts.push(b); return Buffer.concat(parts); },
    putPhoto(h, body) {
      if (uploads.has(h)) return uploads.get(h);
      const job = (async () => {
        if (await S.hasPhoto(h)) return;
        await photoChunks.deleteMany({ files_id: h });   // left over from an upload that was cut off
        await new Promise((resolve, reject) => { const w = bucket.openUploadStreamWithId(h, h); w.on('error', reject); w.on('finish', resolve); w.end(body); });
      })().finally(() => uploads.delete(h));
      uploads.set(h, job); return job;
    },
    async close() { try { await flush(); } finally { closed = true; await client.close(); } }
  };
  const uploads = new Map();
  return S;
};
