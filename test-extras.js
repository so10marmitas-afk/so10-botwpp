'use strict';
const P = require('./parser');
// adicionais com preco, suco que acabou e observacoes que chegam na cozinha
const { makeBot } = require('./flow'), R = require('./rascunho'), C = require('./comanda');
let bad = 0; const eq = (n, a, b) => { const o = JSON.stringify(a) === JSON.stringify(b); if (!o) bad++; console.log(o ? 'ok  ' : 'FALHOU', n, o ? '' : JSON.stringify(a) + ' esperado ' + JSON.stringify(b)); };
const D = [['frango-assado', 'Frango assado'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete']].map(([slug, name]) => ({ slug, name, price_cents: 1000 }));
const K = ['goiaba', 'manga'].map((s) => ({ slug: s, name: 'Suco de ' + s, price_cents: 300, pair_price_cents: 500 })), EX = [{ slug: 'mistura-extra', name: 'Mistura extra', price_cents: 500 }, { slug: 'ovo-frito', name: 'Ovo frito', price_cents: 200 }];
async function fala(msgs, o = {}) {
  const off = o.off || [], x = { orders: [], hand: [], chg: [] }, bot = makeBot({ now: Date.now, joinMinutes: 90, menu: async () => ({ open: true, today: 1, dishes: D, drinks: K.filter((k) => !off.includes(k.slug)), drinksOff: K.filter((k) => off.includes(k.slug)), sold: {}, week: {}, extras: o.ex || (o.semPreco ? [] : EX), pixKey: '1' }), handoff: async (h) => x.hand.push(h.reason), lastAddress: async () => null, lastOrder: async () => o.last || null, createOrder: async (p) => { x.orders.push(p); return { number: 1, total_cents: 1 }; }, requestChange: async (p) => { x.chg.push(p); return { number: 1 }; } });
  for (const t of msgs) { if (process.env.V) console.log('>', t); x.r = (await bot.onMessage({ phone: '11911112222', text: t, kind: 'text' })).replies.join('\n'); if (process.env.V) console.log(x.r); } return x;
}
(async () => {
  let x = await fala(['1 frango com mistura extra', 'sem suco', 'retirar', 'pix']); eq('soma o adicional', /1x Mistura extra \(adicional\)[\s\S]*Total: R\$ 15\*/.test(x.r), true); eq('nao chama a equipe', x.hand, []);
  x = await fala(['1 frango com mistura extra', 'sem suco', 'retirar', 'pix', 'sim']); eq('adicional vai no pedido', x.orders[0].extras, [{ id: 'mistura-extra', qty: 1 }]); eq('uma marmita so', x.orders[0].items, [{ kind: 'dish', id: 'frango-assado', qty: 1 }]);
  x = await fala(['1 frango com 2 ovos fritos', 'sem suco', 'retirar', 'pix']); eq('dois ovos', /2x Ovo frito \(adicional\)[\s\S]*Total: R\$ 14\*/.test(x.r), true);
  x = await fala(['1 frango com ovo frito', 'sem suco', 'retirar', 'pix', 'tira o adicional']); eq('tira o adicional', /Ovo/.test(x.r) || !/Total: R\$ 10\*/.test(x.r), false);
  x = await fala(['1 frango', 'sem suco', 'retirar', 'pix', 'coloca mistura extra']); eq('adicional no fim', /Total: R\$ 15\*/.test(x.r) && /Posso mandar/.test(x.r), true);
  x = await fala(['1 frango', 'tem mistura extra?']); eq('pergunta o preco', /Mistura extra\* sai por \*R\$ 5/.test(x.r), true);
  x = await fala(['1 frango', 'tem mistura extra?'], { semPreco: true }); eq('sem preco: chama a equipe', x.hand.length, 1);
  x = await fala(['1 frango com mistura extra', 'sem suco', 'retirar', 'pix', 'sim'], { semPreco: true }); eq('sem preco: vai como observacao', /adicional de mistura/.test(x.orders[0].notes) && !x.orders[0].extras.length && x.hand.length === 1, true);
  const last = { id: 7, number: 7, status: 'novo', created_at: new Date().toISOString(), total_cents: 1500, delivery_fee_cents: 0, is_delivery: false, pay_method: 'pix', order_items: [{ name: 'Frango assado', qty: 1 }], extras: [{ id: 'mistura-extra', name: 'Mistura extra', qty: 1, price_cents: 500 }] };
  x = await fala(['mais 1 omelete', 'sim'], { last }); eq('mudar o pedido nao perde o adicional', x.chg[0] && x.chg[0].extras, [{ id: 'mistura-extra', qty: 1 }]);
  x = await fala(['1 frango e 1 suco de goiaba'], { off: ['goiaba'] }); eq('suco acabou', /goiaba\* acabou hoje[\s\S]*manga/.test(x.r) && !/2\* - Goiaba/.test(x.r), true);
  x = await fala(['1 frango'], { off: ['goiaba', 'manga'] }); eq('sem suco nenhum: nem oferece', /suco/i.test(x.r), false);
  x = await fala(['tem suco?'], { off: ['goiaba', 'manga'] }); eq('pergunta de suco', /sucos acabaram/i.test(x.r), true); x = await fala(['1 frango e 1 suco'], { off: ['goiaba', 'manga'] }); eq('pede suco', /sucos acabaram/i.test(x.r) && /entrega ou voc/.test(x.r), true);
  x = await fala(['tem suco de que?'], { off: ['manga'] }); eq('so goiaba', /goiaba/.test(x.r) && !/manga/.test(x.r), true);
  const L3 = [['ovo', 'Ovo', 200], ['linguica', 'Linguiça', 200], ['omelete', 'Omelete', 500]].map(([slug, name, price_cents]) => ({ slug, name, price_cents })), F = ['sem suco', 'retirar', 'pix', 'sim'];
  for (const [t, ext, n, tot] of [['1 frango com omelete', { omelete: 1 }, 1, 15], ['1 frango com linguiça', { linguica: 1 }, 1, 12], ['1 frango com ovo', { ovo: 1 }, 1, 12], ['2 frango e 1 omelete', {}, 3, 30], ['1 frango e 1 toscana', {}, 2, 20], ['1 omelete com ovo', { ovo: 1 }, 1, 12], ['1 frango com adicional de linguiça', { linguica: 1 }, 1, 12], ['1 frango com adicional de omelete', { omelete: 1 }, 1, 15], ['1 omelete', {}, 1, 10], ['1 toscana com 2 ovos', { ovo: 2 }, 1, 14], ['1 frango com ovo e linguiça', { ovo: 1, linguica: 1 }, 1, 14], ['1 linguiça toscana', {}, 1, 10], ['1 frango com mistura extra', {}, 1, 10]]) {
    x = await fala([t, ...F.slice(0, 3)], { ex: L3 }); const tt = +(/Total: R\$ (\d+)/.exec(x.r) || [])[1]; x = await fala([t, ...F], { ex: L3 }); const o = x.orders[0] || { items: [], extras: [] };
    eq('loja: ' + t, [Object.fromEntries(o.extras.map((e) => [e.id, e.qty]).sort((a, b) => (b[0] > a[0] ? 1 : -1))), o.items.reduce((a, b) => a + b.qty, 0), tt, x.hand.length], [ext, n, tot, 0]);
  }
  x = await fala(['1 frango com mistura extra'], { ex: L3 }); eq('mistura extra nao vende', /a gente não faz\. De adicional temos: \*Ovo\* R\$ 2, \*Linguiça\* R\$ 2, \*Omelete\* R\$ 5/.test(x.r) && /1x Frango/.test(x.r), true);
  x = await fala(['tem mistura extra?'], { ex: L3 }); eq('pergunta mistura extra', /a gente não faz/.test(x.r) && !x.hand.length, true); x = await fala(['quanto é o adicional de ovo?'], { ex: L3 }); eq('pergunta o ovo', /Ovo\* sai por \*R\$ 2/.test(x.r), true);
  x = await fala(['tem adicional?'], { ex: L3 }); eq('quais adicionais', /De adicional temos/.test(x.r), true);
  for (const [t, q] of [['manda três carnes moídas', 3], ['2 carnes moidas', 2], ['pode ser um melete', 1], ['duas toscanas assadas', 2], ['3 calabresas aceboladas', 3], ['2 omeletes', 2], ['2 frangos assados', 2]]) { const v = Object.values(P.parse(t, { dishes: [['carne-moida-batata', 'Carne moída com batata'], ['frango-assado', 'Frango assado'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete'], ['calabresa-acebolada', 'Calabresa acebolada']].map(([slug, name]) => ({ slug, name })), drinks: [] }).items); eq('plural: ' + t, v, [q]); }
  let i = 0; const M = (l) => l.map(([dir, text, kind]) => ({ id: ++i, dir, text, kind: kind || 'text', at: new Date(Date.now() - 6e5 + i * 1e3).toISOString() })), ctx = (e) => ({ dishes: D, drinks: K, pix: '11926680866', extras: e });
  const conv = [['in', '1 frango com mistura extra, sem farofa'], ['in', 'vou buscar'], ['human', '11926680866'], ['human', '15'], ['in', '', 'image']]; let f = R.build(M(conv), ctx(EX));
  eq('rascunho fecha com adicional', [f.ready, f.auto, f.ext, f.obs], [true, true, { 'mistura-extra': 1 }, 'sem farofa']); eq('pedido do rascunho', R.order(f, '1').extras, [{ id: 'mistura-extra', qty: 1 }]);
  f = R.build(M(conv), ctx([])); eq('adicional sem preco nunca vai sozinho', [f.auto, f.falta.includes('o valor do adicional')], [false, true]);
  const o = { ...C.testOrder(), notes: 'sem farofa', extras: [{ qty: 1, name: 'Mistura extra' }] }, t = C.lines(o).map((l) => l.t).join('\n'); eq('comanda', /\+ 1x Mistura extra/.test(t) && /OBS: sem farofa/.test(t), true);
  console.log(bad ? bad + ' FALHARAM' : 'adicionais: TUDO OK'); process.exit(bad ? 1 : 0);
})();
