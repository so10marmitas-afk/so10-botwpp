'use strict';
// ENSAIO no WhatsApp de verdade: quem mandar #ensaio conversa com o robo como se a loja estivesse aberta. Nenhum pedido e criado e nada imprime. #sair termina.
const { makeBot } = require('./flow');
module.exports = function (api, now = Date.now) {
  const on = new Map(), brl = (c) => 'R$ ' + (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : c / 100);
  const menu = async () => { const m = await api.menu(); if (m.open) return { ...m, pixKey: 'CHAVE-DE-TESTE' }; const it = m.next && m.next.items; return it && it.length ? { ...m, open: true, today: m.next.weekday, off: [], dishes: it, sold: {}, pixKey: 'CHAVE-DE-TESTE' } : m; };
  function novo() {
    const x = { orders: [], hand: [], at: now() }; let last = null;
    const put = (o, p) => { const nome = (i) => { const l = i.kind === 'dish' ? last.dishes : last.drinks; return l.find((y) => y.slug === i.id).name; }, q = (k) => p.items.filter((i) => i.kind === k).reduce((a, i) => a + i.qty, 0), d = q('drink'), t = /Mapa: R\$ (\d)/.exec(p.notes || ''), fee = p.is_delivery ? (t ? t[1] * 100 : 300) : 0;
      return Object.assign(o, { order_items: p.items.map((i) => ({ name: nome(i), qty: i.qty })), delivery_fee_cents: fee, total_cents: q('dish') * 1000 + Math.floor(d / 2) * 500 + (d % 2) * 300 + (p.extras || []).reduce((a, i) => a + i.qty * last.extras.find((y) => y.slug === i.id).price_cents, 0) + fee, extras: (p.extras || []).map((i) => ({ ...i, name: last.extras.find((y) => y.slug === i.id).name })), is_delivery: p.is_delivery, address: p.address, pay_method: p.pay_method, cash_change_for_cents: p.cash_change_for_cents, notes: p.notes, fee_pending: false }); };
    x.bot = makeBot({ now, joinMinutes: 90, menu: async () => (last = await menu()), handoff: async (h) => { x.hand.push(h.reason); }, lastAddress: async () => null, lastOrder: async () => { const o = x.orders[x.orders.length - 1]; return o && o.status !== 'cancelado' ? JSON.parse(JSON.stringify(o)) : null; },
      createOrder: async (p) => { const o = put({ id: x.orders.length + 1, number: 900 + x.orders.length + 1, created_at: new Date(now()).toISOString(), status: 'novo', paid: false }, p); x.orders.push(o); return o; },
      requestChange: async (p) => { const o = x.orders.find((y) => y.id === p.order_id); if (p.withdraw) return o; if (p.cancel) o.status = 'cancelado'; else put(o, p); x.aprovou = p.cancel ? `O pedido *#${o.number}* foi cancelado.` : `Pedido *#${o.number}* atualizado. Total: *${brl(o.total_cents)}*.`; return o; } });
    return x;
  }
  // null = nao e ensaio; senao as respostas
  async function msg(b) {
    const t = String(b.text || '').trim().toLowerCase(); let x = on.get(b.phone);
    if (x && now() - x.at > 60 * 60e3) { on.delete(b.phone); x = null; }
    if (/^#\s*ensaio$/.test(t)) { on.set(b.phone, novo()); return ['🧪 *Ensaio ligado.* A loja está "aberta" só para você. Nada vira pedido.\nPara terminar: *#sair*. Para recomeçar: *#ensaio*.\n\nAgora escreva como um cliente.']; }
    if (!x) return null; if (/^#\s*sair$/.test(t)) { on.delete(b.phone); return ['🧪 Ensaio terminado.']; }
    x.at = now(); const h = x.hand.length, r = await x.bot.onMessage({ phone: b.phone, name: b.name, text: b.text, kind: b.kind }), out = r.replies.slice();
    if (x.hand.length > h) { out.push('🧪 _A equipe seria chamada: ' + x.hand.slice(h).join('; ') + '_'); x.bot._state.forEach((s) => { s.mutedUntil = 0; }); }
    if (x.aprovou) { out.push('🧪 _A cozinha aprovou:_ ' + x.aprovou); x.aprovou = null; }
    return out.length ? out : ['🧪 _Aqui o robô não responderia nada._'];
  }
  async function tick() { const o = []; for (const [p, x] of on) { if (now() - x.at > 60 * 60e3) { on.delete(p); continue; } const h = x.hand.length; for (const t of await x.bot.tick()) o.push(t); if (x.hand.length > h) o.push({ phone: p, text: '🧪 _A equipe seria avisada: ' + x.hand.slice(h).join('; ') + '_' }); } return o; }
  return { msg, tick, ativo: (p) => on.has(p) };
};
