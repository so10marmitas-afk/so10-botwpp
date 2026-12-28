'use strict';
// Acesso ao Supabase (REST). Usa a chave de servico: so no servidor, nunca no navegador.
const URL_ = process.env.SUPABASE_URL || 'https://qrotmbhaojzaqcieflkp.supabase.co';
// chave publica (a mesma do site). O robo entra com e-mail e senha de uma conta propria da equipe.
const ANON = process.env.SUPABASE_ANON_KEY || 'sb_publishable_FBUgUV31ZQamp7F3rvTYSA_VEBE2gll';
const SERVICE = process.env.SUPABASE_SERVICE_KEY && /^(sb_secret_|eyJ)/.test(process.env.SUPABASE_SERVICE_KEY) ? process.env.SUPABASE_SERVICE_KEY : '';
let tok = { v: '', exp: 0 };
async function token() {
  if (SERVICE) return SERVICE;
  if (tok.v && Date.now() < tok.exp) return tok.v;
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.BOT_EMAIL, password: process.env.BOT_PASSWORD }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('login do robo falhou: ' + (j.msg || j.error_description || r.status));
  tok = { v: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 300) * 1000 };
  return tok.v;
}
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const dow = (d) => new Date(d + 'T12:00:00').getDay();
async function rest(path, opt = {}) {
  const t = await token();
  const H = { apikey: SERVICE || ANON, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' };
  const r = await fetch(URL_ + '/rest/v1/' + path, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
  const txt = await r.text();
  if (!r.ok) { const e = new Error(txt.slice(0, 300)); e.status = r.status; throw e; }
  return txt ? JSON.parse(txt) : null;
}
let cache = { at: 0, v: null };
async function menu() {
  if (cache.v && Date.now() - cache.at < 30000) return cache.v;
  const day = today();
  const [sched, drinks, stock, cfg, items] = await Promise.all([
    rest('menu_schedule?select=weekday,menu_id,open'), rest('drinks?active=eq.true&order=name'),
    rest(`daily_stock?day=eq.${day}&select=dish_id,sold_out`), rest('settings?select=key,value'), rest('menu_items?select=menu_id,position,dishes(id,slug,name,price_cents)&order=position')]);
  const sc = sched.find((x) => x.weekday === dow(day)); const v = { open: !!(sc && sc.open && sc.menu_id), dishes: [], drinks, sold: {}, pixKey: null, today: dow(day), week: {} };
  const of = (id) => items.filter((x) => x.menu_id === id).map((x) => x.dishes).filter(Boolean);
  sched.forEach((x) => { if (x.open && x.menu_id) v.week[x.weekday] = of(x.menu_id).map((d) => d.name); });
  const S = Object.fromEntries((cfg || []).map((c) => [c.key, c.value]));
  v.pixKey = S.pix_key || null; { const ja = new Set(of((sc && sc.menu_id) || 0).map((d) => d.slug)); v.semana = []; sched.forEach((x) => { if (x.menu_id) of(x.menu_id).forEach((d) => { if (!ja.has(d.slug)) { ja.add(d.slug); v.semana.push({ slug: d.slug, name: d.name }); } }); }); } // pratos de outros dias
  v.extras = Array.isArray(S.extras) ? S.extras : []; // adicionais com preco (Ajustes)
  const semSuco = S.drinks_off && S.drinks_off.day === day ? S.drinks_off.slugs || [] : []; v.drinksOff = drinks.filter((x) => semSuco.includes(x.slug)); v.drinks = drinks.filter((x) => !semSuco.includes(x.slug));
  // dias fechados marcados em Ajustes (feriado, recesso)
  const offs = Array.isArray(S.closed_dates) ? S.closed_dates : [], add = (n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  v.off = []; for (let i = 0; i < 7; i++) { const d = add(i), w = (dow(day) + i) % 7; if (offs.includes(d) && v.week[w]) { v.off.push({ in: i, weekday: w, date: d.slice(8) + '/' + d.slice(5, 7) }); if (i) delete v.week[w]; } }
  if (offs.includes(day)) { v.open = false; v.reason = 'off'; }
  const mins = (t, d) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || d)); return +m[1] * 60 + +m[2]; };
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date());
  const now = mins(hm);
  if (v.open && (S.orders_closed_day === day || now < mins(S.order_open, '05:00') || now >= mins(S.order_close, '16:00'))) { v.open = false; v.reason = 'hours'; }
  if (!v.open) { // quando volta a abrir, e o cardapio desse dia
    for (let i = 0; i <= 45 && !v.next; i++) {
      if (offs.includes(add(i))) continue;
      const w = (dow(day) + i) % 7, n = sched.find((x) => x.weekday === w && x.open && x.menu_id);
      if (!n || (i === 0 && (S.orders_closed_day === day || now >= mins(S.order_open, '05:00')))) continue;
      const d = add(i); v.next = { in: i, weekday: w, date: d.slice(8) + '/' + d.slice(5, 7), dishes: of(n.menu_id).map((x) => x.name), items: of(n.menu_id) };
    }
  }
  if (v.open) {
    v.dishes = of(sc.menu_id);
    const byId = Object.fromEntries(v.dishes.map((d) => [d.id, d.slug]));
    stock.forEach((s) => { if (s.sold_out && byId[s.dish_id]) v.sold[byId[s.dish_id]] = true; });
  }
  cache = { at: Date.now(), v }; return v;
}
const createOrder = async (p) => { cache.at = 0; return rest('rpc/create_order', { method: 'POST', body: JSON.stringify({ p }) }); };
const lastOrder = async (phone) => (await rest(`orders?phone=eq.${phone}&day=eq.${today()}&status=neq.cancelado&select=*,order_items(name,qty)&order=created_at.desc&limit=1`))[0] || null;
const requestChange = async (p) => { cache.at = 0; return rest('rpc/request_change', { method: 'POST', body: JSON.stringify({ p }) }); };
const lastAddress = async (phone) => { const r = await rest(`customers?phone=eq.${phone}&select=address`); return r && r[0] ? r[0].address : null; };
const handoff = async ({ phone, name, reason, text }) => rest('handoffs', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ phone, name: name || null, reason, last_text: (text || '').slice(0, 500) }) });
const log = async (row) => rest('bot_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
const toNotify = async () => rest(`orders?day=eq.${today()}&channel=eq.whatsapp&phone=not.is.null&or=(status.neq.cancelado,change_state.eq.aprovada)&select=id,number,phone,status,change_state,change_at,change_due,cancel:change_req->cancel,paid,pay_method,is_delivery,fee_pending,total_cents,delivery_fee_cents,wa_notified`);
const markNotified = async (id, key) => rest(`orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ wa_notified: key }) });
let blk = { at: 0, set: new Set() };
async function isBlocked(phone) {
  if (Date.now() - blk.at > 15000) { try { blk = { at: Date.now(), set: new Set((await rest('bot_blocklist?select=phone')).map((x) => x.phone)) }; } catch (e) { blk.at = Date.now() - 50000; } }
  return blk.set.has(phone);
}
// todo contato que escreve vira cliente (sem autorizacao de propaganda); nao sobrescreve dados existentes
const touchCustomer = async (phone, name) => {
  await rest('customers?on_conflict=phone', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ phone, name: name || null, marketing_opt_in: false, source: 'whatsapp' }) });
  await rest(`customers?phone=eq.${phone}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_contact_at: new Date().toISOString() }) });
};
const heartbeat = async (v) => rest('settings?key=eq.bot_heartbeat', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ value: v }) });
const setting = async (key) => { const r = await rest('settings?key=eq.' + key + '&select=value'); return r && r[0] ? r[0].value : null; };
const printBeat = async (v) => rest('settings?key=eq.print_heartbeat', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ value: v }) });
// impressao: pega os pedidos sem comanda e "reserva" um por vez (dois computadores nunca imprimem o mesmo)
const toPrint = async () => rest(`orders?day=eq.${today()}&printed_at=is.null&status=neq.cancelado&select=*,order_items(*)&order=created_at`);
const claimPrint = async (id) => ((await rest(`orders?id=eq.${id}&printed_at=is.null&select=id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ printed_at: new Date().toISOString() }) })) || []).length > 0;
const unclaimPrint = async (id) => rest(`orders?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ printed_at: null }) });
// a equipe assumiu a conversa (ou lancou o pedido por ela) nas ultimas 2 horas?
// { staff: a equipe esta com a conversa, back: quando devolveu ao robo }
const owner = async (phone) => { const r = await rest(`bot_log?phone=eq.${phone}&dir=eq.note&meta->>by=not.is.null&at=gte.${new Date(Date.now() - 2 * 3600e3).toISOString()}&select=at,meta&order=id.desc&limit=1`), n = r && r[0]; return { staff: !!n && n.meta.by === 'equipe', back: n && n.meta.by === 'robo' ? +new Date(n.at) : 0 }; };
// respostas escritas na tela Conversas
const phoneReply = async (phone) => rest('rpc/phone_reply', { method: 'POST', body: JSON.stringify({ p_phone: phone }) });
const outbox = async () => rest('outbox?state=eq.fila&order=id&limit=20');
const outboxState = async (id, from, state, error) => ((await rest(`outbox?id=eq.${id}&state=eq.${from}&select=id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ state, error: error || null }) })) || []).length > 0;
// audio, foto e PDF
async function storage(path, opt = {}) { const t = await token(), r = await fetch(URL_ + '/storage/v1/' + path, { ...opt, headers: { apikey: SERVICE || ANON, Authorization: 'Bearer ' + t, ...(opt.headers || {}) } }); if (!r.ok) throw new Error('midia ' + r.status + ' ' + (await r.text()).slice(0, 150)); return r.json().catch(() => null); }
const saveMedia = async (name, type, buf) => storage('object/midia/' + name, { method: 'POST', headers: { 'Content-Type': type }, body: buf });
// texto do audio do cliente, feito fora deste computador. Vira uma nota: a equipe le e confere, o robo nunca envia pedido so por ela
const LIXO = /legendas? (?:pela|por)|amara\.org|obrigad[oa] por assistir|inscreva-se|pedido de marmita por whatsapp/i;
const COMIDA = /marmit|suco|frango|carne|mo[ií]d|toscan|calabres|melet|bistec|feij|lingui[cç]|\bovos?\b|zoi[aã]o|prato|de sempre|quero|querer|separa|me v[eê]/i;
// monta o pedido a partir da fala (duas IAs conferem uma a outra, no servidor do site)
async function entender(phone, media, texto) {
  const m = await menu(), li = (l) => (l || []).map((x) => ({ id: x.slug, nome: x.name })), r = await fetch((process.env.SITE_URL || 'https://so10marmitas.com.br') + '/api/entender', { method: 'POST', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ texto, cardapio: { pratos: li(m.dishes), semana: li(m.semana), sucos: li([...m.drinks, ...(m.drinksOff || [])]), adicionais: li(m.extras) } }), signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error('entender ' + r.status + ' ' + (await r.text()).slice(0, 100)); const ped = await r.json(); if (!Array.isArray(ped.marmitas)) return;
  [...m.semana, ...m.drinksOff].forEach((x) => { ped.nomes = ped.nomes || {}; if (JSON.stringify([ped.marmitas, ped.sucos]).includes('"' + x.slug + '"')) ped.nomes[x.slug] = x.name; });
  if (ped.endereco) { const c = require('./taxa').corrige(ped.endereco); if (c) { ped.ouvi = ped.endereco; ped.endereco = c; } }
  await log({ phone, dir: 'note', kind: 'pedido_voz', text: '', meta: { de: media, ped } });
}
async function ouvir(phone, media) {
  let e; for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 4000 * i));
    try {
      const r = await fetch((process.env.SITE_URL || 'https://so10marmitas.com.br') + '/api/ouvir', { method: 'POST', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ media }), signal: AbortSignal.timeout(40000) });
      const j = await r.json().catch(() => ({})); if (r.ok) { const t = String(j.text || '').trim(); if (t && !LIXO.test(t)) await log({ phone, dir: 'note', kind: 'transcricao', text: t, meta: { de: media } }); if (t && COMIDA.test(t)) await entender(phone, media, t).catch((x) => console.error('entender', x.message)); return t; }
      e = new Error('ouvir ' + r.status + ' ' + (j.error || '') + ' ' + (j.detalhe || '')); if (r.status < 500 && r.status !== 405) break; // 405: o site acabou de ser atualizado
    } catch (x) { e = x; }
  } throw e;
}
async function cleanMedia(days = 7) { // guarda uma semana
  const J = { 'Content-Type': 'application/json' }, lim = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10); let n = 0;
  for (const f of (await storage('object/list/midia', { method: 'POST', headers: J, body: JSON.stringify({ prefix: '', limit: 100 }) })) || []) {
    if (!/^\d{4}-\d\d-\d\d$/.test(f.name) || f.name >= lim) continue;
    const L = (await storage('object/list/midia', { method: 'POST', headers: J, body: JSON.stringify({ prefix: f.name + '/', limit: 1000 }) })) || [];
    if (L.length) { await storage('object/midia', { method: 'DELETE', headers: J, body: JSON.stringify({ prefixes: L.map((x) => f.name + '/' + x.name) }) }); n += L.length; }
  } return n;
}
const withStaff = async (phone) => { const r = await rest(`bot_log?phone=eq.${phone}&dir=eq.note&meta->>by=not.is.null&at=gte.${new Date(Date.now() - 2 * 3600e3).toISOString()}&select=meta&order=id.desc&limit=1`); return !!(r && r[0] && r[0].meta.by === 'equipe'); };
// pediu (site, balcao, WhatsApp) ou conversou hoje? Usado para nao mandar divulgacao
const falouHoje = async (phone) => {
  const [o, l] = await Promise.all([rest(`orders?phone=eq.${phone}&day=eq.${today()}&select=id&limit=1`), rest(`bot_log?phone=eq.${phone}&dir=in.(in,human)&at=gte.${today()}T00:00:00-03:00&select=id&limit=1`)]);
  return !!(o && o[0]) || !!(l && l[0]);
};
module.exports = { ouvir, entender, falouHoje, phoneReply, owner, outbox, outboxState, saveMedia, cleanMedia, requestChange, lastAddress, withStaff, setting, printBeat, toPrint, claimPrint, unclaimPrint, rest, heartbeat, isBlocked, touchCustomer, log, menu, createOrder, lastOrder, handoff, toNotify, markNotified, today };
