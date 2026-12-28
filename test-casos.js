'use strict';
// Roda a biblioteca de casos. "node test-casos.js arquivo.json" tambem grava as conversas.
const N = require('./notifier'), { makeBot } = require('./flow'), casos = require('./casos');
const mk = (l) => l.map(([slug, name]) => ({ slug, name, price_cents: 1000 }));
const dishes = mk([['feijao-preto-bisteca', 'Feijão preto com bisteca'], ['frango-ao-molho', 'Frango ao molho'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete'], ['calabresa-acebolada', 'Calabresa acebolada']]);
const drinks = [{ slug: 'goiaba', name: 'Suco de goiaba', price_cents: 300, pair_price_cents: 500 }, { slug: 'manga', name: 'Suco de manga', price_cents: 300, pair_price_cents: 500 }];
const nameOf = (id) => [...dishes, ...drinks].find((x) => x.slug === id).name;
const total = (it) => it.reduce((a, i) => a + (i.kind === 'dish' ? i.qty * 1000 : 0), 0) + ((n) => Math.floor(n / 2) * 500 + (n % 2) * 300)(it.reduce((a, i) => a + (i.kind === 'drink' ? i.qty : 0), 0));
const J = (o) => JSON.stringify(Object.entries(o || {}).sort());
async function run(fala) {
  const x = { t: 1e12, orders: [], hand: [], n: 10, chat: [], last: '' };
  const put = (o, p) => Object.assign(o, { items: p.items, order_items: p.items.map((i) => ({ name: nameOf(i.id), qty: i.qty })), subtotal_cents: total(p.items), total_cents: total(p.items), is_delivery: p.is_delivery, address: p.address, pay_method: p.pay_method, cash_change_for_cents: p.cash_change_for_cents, notes: p.notes, fee_pending: p.is_delivery });
  const bot = makeBot({ now: () => x.t, joinMinutes: 90, menu: async () => x.fechado ? { open: false, dishes: [], drinks, sold: {}, next: { in: 1, weekday: 1, dishes: ['Frango ao molho', 'Omelete'] } } : ({ open: true, dishes, drinks, sold: { 'calabresa-acebolada': true }, pixKey: '11926680866' }), handoff: async (h) => x.hand.push(h.reason), lastAddress: async () => 'Rua Antiga 7', lastOrder: async () => (x.orders.length && x.orders.at(-1).status !== 'cancelado' ? JSON.parse(JSON.stringify(x.orders.at(-1))) : null),
    createOrder: async (p) => { const o = put({ id: x.n, number: ++x.n, created_at: new Date(x.t).toISOString(), status: 'novo', paid: false }, p); x.orders.push(o); return { number: o.number, total_cents: o.total_cents, fee_pending: o.fee_pending }; },
    requestChange: async (p) => { const o = x.orders.find((y) => y.id === p.order_id); if (!['novo', 'preparando'].includes(o.status)) throw new Error('order_locked'); if (p.withdraw) { o.change_state = null; return { number: o.number }; } Object.assign(o, { change_req: JSON.parse(JSON.stringify(p)), change_state: 'pedido', change_at: x.t }); return { number: o.number }; } });
  // a tela da cozinha: aprova ou recusa; o robo avisa o cliente
  const kitchen = (ok) => { const o = x.orders.at(-1), prev = N.stateKey({ ...o }); if (o.change_state !== 'pedido') throw new Error('nada para aprovar'); const p = o.change_req, was = o.total_cents, paid = o.paid; o.change_state = ok ? 'aprovada' : 'recusada'; o.cancel = p.cancel; if (ok && p.cancel) o.status = 'cancelado'; else if (ok) { put(o, p); o.change_due = paid ? o.total_cents - was : 0; if (o.change_due > 0) o.paid = false; } return N.message(o, prev, '11926680866'); };
  for (const f of fala) {
    if (f.espera) { x.t += f.espera * 60e3; x.chat.push(['nota', f.espera + ' minutos depois']); continue; }
    if (f.fechado) { x.fechado = true; x.chat.push(['nota', 'loja fechada (domingo)']); continue; }
    if (f.cozinha) { x.orders.at(-1).status = f.cozinha; x.chat.push(['nota', { em_entrega: 'saiu para entrega', entregue: 'o cliente retirou' }[f.cozinha]]); continue; }
    if (f.aprova !== undefined) { x.chat.push(['nota', f.aprova ? 'a cozinha tocou em Aprovar' : 'a cozinha tocou em Não dá']); x.last = kitchen(f.aprova); x.chat.push(['robo', x.last]); continue; }
    if (f.pago) { x.orders.at(-1).paid = true; x.chat.push(['nota', 'a equipe confirmou o Pix']); continue; }
    const kind = f.figurinha ? 'figurinha' : f.localizacao ? 'localizacao' : f.foto ? 'image' : f.audio ? 'audio' : 'text';
    x.t += f.logo ? 5e3 : 20e3; const h0 = x.hand.length, r = await bot.onMessage({ phone: '11911112222', name: 'Ana', text: kind === 'text' ? f : '', kind });
    x.chat.push(['cliente', kind === 'text' ? f : { figurinha: '[figurinha]', localizacao: '[localização]', image: '[foto do comprovante]', audio: '[áudio]' }[kind]]);
    x.last = r.replies[0] || ''; r.replies.forEach((t) => x.chat.push(['robo', t])); x.hand.slice(h0).forEach((h) => x.chat.push(['equipe', h]));
  }
  return x;
}
(async () => {
  let bad = 0, n = 0; const out = [];
  for (const [g, L] of casos) { const og = [g, []]; out.push(og);
    for (const [t, fala, fim] of L) {
      n++; const x = await run(fala), o = x.orders.at(-1) || {}, e = [];
      if (x.orders.length !== fim.pedidos) e.push('pedidos ' + x.orders.length);
      if (fim.itens && J(Object.fromEntries((o.items || []).map((i) => [i.id, i.qty]))) !== J(fim.itens)) e.push('itens ' + JSON.stringify(o.items));
      if (fim.equipe && !x.hand.some((h) => fim.equipe.test(h))) e.push('equipe ' + JSON.stringify(x.hand)); if (!fim.equipe && x.hand.length && !fala.some((f) => f.foto)) e.push('chamou a equipe: ' + x.hand);
      if (fim.diz && !fim.diz.test(x.last)) e.push('disse ' + x.last); if (fim.nao && fim.nao.test(x.last)) e.push('nao devia dizer ' + x.last);
      if (fim.obs && !fim.obs.test(o.notes || '')) e.push('obs ' + o.notes); if (fim.onde && o.address !== fim.onde) e.push('endereco ' + o.address); if (fim.retirada && o.is_delivery) e.push('continua entrega'); if (fim.paga && o.pay_method !== fim.paga) e.push('paga ' + o.pay_method);
      if (e.length) { bad++; console.log('FALHOU [' + t + '] ' + e.join(' | ') + '\n' + x.chat.map((c) => '    ' + c[0] + ': ' + c[1].replace(/\n/g, ' / ')).join('\n')); }
      og[1].push([t, x.chat]);
    } }
  if (process.argv[2]) require('fs').writeFileSync(process.argv[2], JSON.stringify(out));
  console.log(bad ? `${bad} de ${n} casos FALHARAM` : `${n} casos: TUDO OK`); process.exit(bad ? 1 : 0);
})();
