'use strict';
/* ---------- reads an Odoo database backup (dump.sql from the backup zip), read only ----------
 * Odoo's backup is a plain PostgreSQL dump: every table is a block
 *     COPY public.res_partner (id, name, ...) FROM stdin;
 *     <one tab separated row per line>
 *     \.
 * This reader streams the file line by line (no database needed, any size) and hands every row to a callback.
 * It never connects to Odoo and never writes anything. */
const fs = require('fs'), readline = require('readline');

/* PostgreSQL COPY text format: \N is null, and \t \n \r \b \f \v \\ and \ooo \xHH are escapes */
function unescapeCopy(s) {
  if (s === '\\N') return null;
  if (s.indexOf('\\') < 0) return s;
  return s.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/g, (m, c) => {
    switch (c[0]) {
      case 'n': return '\n'; case 't': return '\t'; case 'r': return '\r'; case 'b': return '\b'; case 'f': return '\f'; case 'v': return '\v';
      case 'x': return String.fromCharCode(parseInt(c.slice(1), 16));
      default: return /^[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8)) : c;
    }
  });
}
const COPY_RE = /^COPY (?:"?([\w]+)"?\.)?"?([\w]+)"? \(([^)]*)\) FROM stdin;$/;

/* scan(file, handlers): handlers.table(name, cols) returns true to receive the rows of that table (false skips them quickly);
   handlers.row(name, rowObject) is called for each wanted row. Resolves { tables: { name: rowCount }, order: [names] } (counts cover every table). */
async function scan(file, handlers) {
  handlers = handlers || {};
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  const tables = {}, order = []; let cur = null, cols = null, want = false;
  for await (const line of rl) {
    if (cur === null) {
      if (line.charCodeAt(0) !== 67 /* C */) continue;
      const m = COPY_RE.exec(line); if (!m) continue;
      cur = m[2]; cols = m[3].split(',').map(x => x.trim().replace(/^"|"$/g, ''));
      if (!(cur in tables)) { tables[cur] = 0; order.push(cur); }
      want = handlers.table ? !!handlers.table(cur, cols) : false;
      continue;
    }
    if (line === '\\.') { cur = null; cols = null; want = false; continue; }
    tables[cur]++;
    if (want && handlers.row) {
      const parts = line.split('\t'), o = {};
      for (let i = 0; i < cols.length; i++) o[cols[i]] = parts[i] === undefined ? null : unescapeCopy(parts[i]);
      handlers.row(cur, o);
    }
  }
  return { tables, order };
}

/* the files of the filestore folder: store_fname ("ab/abcdef...") -> exists */
function filestoreHas(dir, fname) { try { return fs.statSync(dir + '/' + fname).isFile(); } catch (e) { return false; } }

module.exports = { scan, unescapeCopy, filestoreHas };
