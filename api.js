'use strict';
// Acesso ao Supabase (REST). Usa a chave de servico: so no servidor, nunca no navegador.
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_KEY;
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const dow = (d) => new Date(d + 'T12:00:00').getDay();
async function rest(path, opt = {}) {
  const r = await fetch(URL_ + '/rest/v1/' + path, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
  const t = await r.text();
  if (!r.ok) { const e = new Error(t.slice(0, 300)); e.status = r.status; throw e; }
  return t ? JSON.parse(t) : null;
}
let cache = { at: 0, v: null };
async function menu() {
  if (cache.v && Date.now() - cache.at < 30000) return cache.v;
  const day = today();
  const [sched, drinks, stock, cfg] = await Promise.all([
    rest(`menu_schedule?weekday=eq.${dow(day)}&select=menu_id,open`), rest('drinks?active=eq.true&order=name'),
    rest(`daily_stock?day=eq.${day}&select=dish_id,sold_out`), rest('settings?select=key,value')]);
  const sc = sched[0]; const v = { open: !!(sc && sc.open && sc.menu_id), dishes: [], drinks, sold: {}, pixKey: null };
  (cfg || []).forEach((c) => { if (c.key === 'pix_key') v.pixKey = c.value; });
  if (v.open) {
    const mi = await rest(`menu_items?menu_id=eq.${sc.menu_id}&select=position,dishes(id,slug,name,price_cents)&order=position`);
    v.dishes = mi.map((x) => x.dishes).filter(Boolean);
    const byId = Object.fromEntries(v.dishes.map((d) => [d.id, d.slug]));
    stock.forEach((s) => { if (s.sold_out && byId[s.dish_id]) v.sold[byId[s.dish_id]] = true; });
  }
  cache = { at: Date.now(), v }; return v;
}
const createOrder = async (p) => { cache.at = 0; return rest('rpc/create_order', { method: 'POST', body: JSON.stringify({ p }) }); };
const lastOrder = async (phone) => (await rest(`orders?phone=eq.${phone}&day=eq.${today()}&status=neq.cancelado&order=created_at.desc&limit=1`))[0] || null;
const handoff = async ({ phone, name, reason, text }) => rest('handoffs', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ phone, name: name || null, reason, last_text: (text || '').slice(0, 500) }) });
const log = async (row) => rest('bot_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
const toNotify = async () => rest(`orders?day=eq.${today()}&channel=eq.whatsapp&phone=not.is.null&status=neq.cancelado&select=id,number,phone,status,paid,pay_method,is_delivery,fee_pending,total_cents,delivery_fee_cents,wa_notified`);
const markNotified = async (id, key) => rest(`orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ wa_notified: key }) });
let blk = { at: 0, set: new Set() };
async function isBlocked(phone) {
  if (Date.now() - blk.at > 60000) { try { blk = { at: Date.now(), set: new Set((await rest('bot_blocklist?select=phone')).map((x) => x.phone)) }; } catch (e) { blk.at = Date.now() - 50000; } }
  return blk.set.has(phone);
}
// todo contato que escreve vira cliente (sem autorizacao de propaganda); nao sobrescreve dados existentes
const touchCustomer = async (phone, name) => {
  await rest('customers?on_conflict=phone', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ phone, name: name || null, marketing_opt_in: false, source: 'whatsapp' }) });
  await rest(`customers?phone=eq.${phone}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_contact_at: new Date().toISOString() }) });
};
const heartbeat = async (v) => rest('settings?key=eq.bot_heartbeat', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ value: v }) });
module.exports = { rest, heartbeat, isBlocked, touchCustomer, log, menu, createOrder, lastOrder, handoff, toNotify, markNotified, today };
