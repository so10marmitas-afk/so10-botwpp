'use strict';
// Backup diario dos dados do restaurante em JSON (ultimos 30 dias), na VPS.
const fs = require('fs'), path = require('path');
const DIR = process.env.BACKUP_DIR || (process.env.SO10_DATA ? path.join(process.env.SO10_DATA, 'backups') : '/backups');
const TABLES = { customers: 'phone', orders: 'id', order_items: 'id', cash_closings: 'day', handoffs: 'id', bot_blocklist: 'phone', bot_log: 'id' };
async function all(rest, t, key) {
  const out = []; for (let off = 0; ; off += 1000) { const rows = await rest(`${t}?select=*&order=${key}.asc&limit=1000&offset=${off}`); if (!rows) break; out.push(...rows); if (rows.length < 1000) break; }
  return out;
}
async function run(rest, today) {
  fs.mkdirSync(DIR, { recursive: true });
  const data = { day: today, at: new Date().toISOString() };
  for (const [t, k] of Object.entries(TABLES)) data[t] = await all(rest, t, k);
  const f = path.join(DIR, `so10-backup-${today}.json`); fs.writeFileSync(f, JSON.stringify(data));
  fs.readdirSync(DIR).filter((x) => /^so10-backup-.*\.json$/.test(x)).sort().slice(0, -30).forEach((x) => fs.unlinkSync(path.join(DIR, x)));
  return { file: f, orders: data.orders.length, customers: data.customers.length };
}
module.exports = { run };
