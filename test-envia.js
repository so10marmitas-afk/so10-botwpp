'use strict';
// envio sozinho: so o que esta completo, uma vez so, nunca pedido antigo
const mk = require('./envia'), R = require('./rascunho');
const DD = [['frango-assado', 'Frango assado'], ['omelete', 'Omelete'], ['toscana-assada', 'Toscana assada']].map(([slug, name]) => ({ slug, name, price_cents: 1000 })), DR = ['goiaba', 'manga'].map((k) => ({ slug: k, name: 'Suco de ' + k, price_cents: 300, pair_price_cents: 500 }));
const d0 = new Date(); d0.setHours(11, 0, 0, 0); const T = Math.min(+d0, Date.now()); let bad = 0; const eq = (n, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FALHOU', n, JSON.stringify(a), 'esperado', JSON.stringify(b)); } };
function mundo(falas, o = {}) {
  let clock = T, id = 0; const log = [], orders = o.orders || [], P = o.phone || '11911112222';
  const put = (dir, text, kind, meta) => { log.push({ id: ++id, at: new Date(clock).toISOString(), phone: P, dir, kind: kind || 'text', text: text || '', meta: meta || null }); };
  falas.forEach(([dir, text, kind, meta]) => { clock += 5e3; put(dir, text, kind, meta); });
  const cfg = 'cfg' in o ? o.cfg : { auto: true, at: new Date(T).toISOString() };
  const api = { today: () => 'd', setting: async () => cfg, isBlocked: async () => !!o.bloq, menu: async () => ({ open: !o.fechada, dishes: DD, drinks: DR, sold: o.sold || {}, pixKey: '11926680866' }), log: async (x) => put(x.dir, x.text, x.kind, x.meta),
    rest: async (p) => (/^bot_log/.test(p) ? log.filter((x) => x.id > +/id=gt\.(\d+)/.exec(p)[1]) : /^orders/.test(p) ? orders : [{ name: 'Ana', address: o.end || null }]),
    createOrder: async (p) => { if (o.erro) throw new Error('x'); const j = orders.find((x) => x.client_key === p.client_key); if (j) return { number: j.number, duplicate: true }; const n = { ...p, phone: p.phone, number: orders.length + 1, total_cents: 0, created_at: new Date(clock).toISOString() }; orders.push(n); return { number: n.number }; } };
  return { api, orders, put, anda: (ms) => { clock += ms; }, e: mk({ api, now: () => clock }) };
}
const OK = [['in', '1 frango assado'], ['in', 'Rua Verso 100'], ['human', '11926680866'], ['human', '12'], ['in', '', 'image']];
const quantos = async (falas, o = {}) => { const w = mundo(falas, o); w.anda(o.espera || 70e3); await w.e.passo(); await w.e.passo(); return w.orders.length - (o.ja || 0); };
(async () => {
  const w = mundo(OK); w.anda(20e3); await w.e.passo(); eq('espera a conversa parar', w.orders.length, 0); w.anda(50e3); await w.e.passo(); eq('manda', w.orders.length, 1);
  const p = w.orders[0]; eq('certo', [p.items, p.address, p.delivery_fee_cents, p.pay_method, p.is_delivery], [[{ kind: 'dish', id: 'frango-assado', qty: 1 }], 'Rua Verso 100', 200, 'pix', true]);
  w.anda(9e4); w.put('in', 'Obrigado'); w.put('in', '', 'image'); w.anda(9e4); await w.e.passo(); eq('agradeceu: nao repete', w.orders.length, 1);
  w.put('in', '2 omelete'); w.put('human', '22'); w.put('in', '', 'image'); w.anda(9e4); await w.e.passo(); eq('segundo pedido com endereco faltando nao vai', w.orders.length, 1);
  eq('desligado', await quantos(OK, { cfg: { auto: false } }), 0); eq('sem configuracao', await quantos(OK, { cfg: null }), 0); eq('fechada', await quantos(OK, { fechada: true }), 0); eq('bloqueado', await quantos(OK, { bloq: true }), 0); eq('acabou', await quantos(OK, { sold: { 'frango-assado': true } }), 0);
  eq('combinado antes de ligar', await quantos(OK, { cfg: { auto: true, at: new Date(T + 60e3).toISOString() } }), 0); eq('antigo', await quantos(OK, { espera: 40 * 60e3 }), 0);
  eq('sem comprovante', await quantos(OK.slice(0, 4)), 0); eq('sem total', await quantos([OK[0], OK[1], OK[2], OK[4]]), 0); eq('total nao bate', await quantos([OK[0], OK[1], OK[2], ['human', '30'], OK[4]]), 0); eq('com audio', await quantos([['in', '', 'audio'], ...OK]), 0);
  eq('sem endereco', await quantos(OK.filter((x) => x !== OK[1])), 0); eq('endereco do cadastro', await quantos(OK.filter((x) => x !== OK[1]), { end: 'Rua A 10' }), 1);
  eq('retirada e depois endereco: duvida', await quantos([['in', '1 frango assado'], ['in', 'vou buscar'], ['in', 'Rua Verso 100'], OK[2], ['human', '10'], OK[4]]), 0); eq('retirada', await quantos([['in', '1 frango assado'], ['in', 'vou buscar'], OK[2], ['human', '10'], OK[4]]), 1);
  eq('dinheiro, cliente seguiu', await quantos([['in', '1 frango assado'], ['in', 'Rua Verso 100'], ['in', 'dinheiro'], ['human', '12'], ['in', 'ok']]), 1); eq('dinheiro, sem resposta', await quantos([['in', '1 frango assado'], ['in', 'Rua Verso 100'], ['in', 'dinheiro'], ['human', '12']]), 0);
  eq('equipe escreve "Fica 12"', await quantos([OK[0], OK[1], OK[2], ['human', 'Fica 12'], OK[4]]), 1);
  eq('adicional', await quantos([['in', '1 frango assado com adicional de omelete'], ...OK.slice(1)]), 0); eq('marcado: nao e pedido', await quantos([...OK, ['note', 'x', 'text', { skip: true }]]), 0);
  eq('ja lancado sem telefone', await quantos(OK, { ja: 1, orders: [{ phone: null, total_cents: 1200, created_at: new Date(T + 40e3).toISOString() }] }), 0); eq('numero oculto', await quantos(OK, { phone: 'id99' }), 0);
  { const a = mundo(OK), f = R.build((await a.api.rest('bot_log?id=gt.0')), { dishes: DD, drinks: DR, pix: '11926680866' }); a.anda(7e4); await a.api.createOrder(R.order(f, '11911112222')); a.orders[0].created_at = new Date(T).toISOString(); a.orders[0].phone = null; await a.e.passo(); eq('funcionario e robo juntos: um so', a.orders.length, 1); }
  { const a = mundo(OK, { erro: true }); a.anda(7e4); for (let i = 0; i < 6; i++) await a.e.passo(); eq('erro nao trava', a.orders.length, 0); }
  console.log(bad ? bad + ' FALHARAM' : 'envio sozinho: TUDO OK'); process.exit(bad ? 1 : 0);
})();
