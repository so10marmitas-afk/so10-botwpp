'use strict';
// Comanda em ESC/POS para impressora termica de 58 mm (32 colunas). Usa a letra da propria impressora: nitida e sem corte.
const fs = require('fs'), path = require('path');
const COLS = 32;
const plain = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ºª]/g, '.').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7e\n]/g, '').replace(/ +/g, ' ').trim();
const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
function wrap(text, n = COLS) {
  const out = []; let l = '';
  for (let w of plain(text).split(/\s+/)) {
    while (w.length > n) { if (l) { out.push(l); l = ''; } out.push(w.slice(0, n)); w = w.slice(n); }
    if (!l) l = w; else if ((l + ' ' + w).length <= n) l += ' ' + w; else { out.push(l); l = w; }
  }
  if (l) out.push(l); return out;
}
const lr = (a, b, n = COLS) => { a = plain(a); b = plain(b); return a.slice(0, Math.max(0, n - b.length - 1)).padEnd(n - b.length) + b; };
const CHAN = { whatsapp: 'WhatsApp', link: 'Site', balcao: 'Balcao', empresa: 'Empresa' };
const hhmm = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const SEP = '-'.repeat(COLS);

// linhas: { t, size: 0 normal | 1 alta | 2 dupla, bold, center }
function lines(o) {
  const L = [], add = (t, x = {}) => L.push({ t, ...x });
  add('PEDIDO #' + o.number, { size: 2, bold: true, center: true });
  if (o.amended_at) { add('ALTERADO ' + hhmm(o.amended_at), { size: 2, bold: true, center: true }); add('JOGUE FORA A ANTERIOR', { bold: true, center: true }); String(o.amend_note || '').split('; ').filter(Boolean).forEach((n) => wrap(n).forEach((t) => add(t, { size: 1, bold: true }))); add(SEP); }
  add(hhmm(o.created_at) + ' - ' + (CHAN[o.channel] || plain(o.channel)), { center: true });
  add(SEP);
  (o.order_items || []).forEach((i) => wrap(i.qty + 'x ' + i.name).forEach((t) => add(t, { size: 1, bold: true })));
  (o.extras || []).forEach((i) => wrap('+ ' + i.qty + 'x ' + i.name).forEach((t) => add(t, { size: 1, bold: true })));
  const obs = require('./taxa').semNota(o.notes); if (obs) { add(''); wrap('OBS: ' + obs).forEach((t) => add(t, { size: 1, bold: true })); }
  add(SEP);
  if (o.is_delivery) { add('ENTREGA', { bold: true }); wrap(o.address || 'SEM ENDERECO').forEach((t) => add(t, { size: 1, bold: true })); }
  else add('RETIRADA NO BALCAO', { bold: true });
  if (o.customer_name) wrap(o.customer_name).forEach((t) => add(t, { size: 1, bold: true }));
  if (o.phone) add(plain(o.phone).replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3'), { size: 1, bold: true });
  add(SEP);
  add(lr('Subtotal', brl(o.subtotal_cents)));
  if (o.is_delivery) add(lr('Taxa de entrega', o.fee_pending ? 'A DEFINIR' : brl(o.delivery_fee_cents || 0)));
  add(lr('TOTAL', brl(o.total_cents)), { size: 1, bold: true });
  add(SEP);
  if (o.pay_method === 'pix') add(o.paid ? 'PIX - PAGO' : 'PIX - NAO PAGO', { size: 1, bold: true });
  else if (o.paid) add('DINHEIRO - PAGO', { size: 1, bold: true });
  else {
    add('DINHEIRO - COBRAR', { size: 1, bold: true });
    if (o.cash_change_for_cents) { add(lr('Troco para', brl(o.cash_change_for_cents)), { bold: true }); add(lr('Devolver', brl(Math.max(0, o.cash_change_for_cents - o.total_cents))), { bold: true }); }
    else add('Sem troco', { bold: true });
  }
  return L;
}
let LOGO = null; const logo = () => { if (LOGO === null) { try { LOGO = fs.readFileSync(path.join(__dirname, 'logo.bin')); } catch (e) { LOGO = Buffer.alloc(0); } } return LOGO; };
function encode(L, withLogo = true) {
  const B = [Buffer.from([0x1b, 0x40, 0x1c, 0x2e])]; // reinicia; desliga caracteres chineses
  if (withLogo && logo().length) B.push(Buffer.from([0x1b, 0x61, 1]), logo(), Buffer.from('\n'));
  for (const l of L) B.push(Buffer.from([0x1b, 0x61, l.center ? 1 : 0, 0x1b, 0x45, l.bold ? 1 : 0, 0x1d, 0x21, l.size === 2 ? 0x11 : l.size === 1 ? 0x01 : 0]), Buffer.from(l.t + '\n', 'latin1'));
  B.push(Buffer.from([0x1d, 0x21, 0, 0x1b, 0x45, 0, 0x1b, 0x64, 4]));
  return Buffer.concat(B);
}
const ticket = (o) => encode(lines(o));
const testOrder = () => ({ number: 0, created_at: new Date(), channel: 'whatsapp', is_delivery: true, address: 'Rua Mendonça Júnior, 555, Vila dos Andrades', customer_name: 'TESTE DE IMPRESSAO', phone: '11999999999', subtotal_cents: 2500, delivery_fee_cents: 200, total_cents: 2700, pay_method: 'dinheiro', paid: false, cash_change_for_cents: 5000, order_items: [{ qty: 2, name: 'Feijão preto com bisteca' }, { qty: 2, name: 'Suco de goiaba' }] });
module.exports = { ticket, lines, testOrder, wrap, lr, COLS };
