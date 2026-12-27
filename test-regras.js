'use strict';
// Pedido repetido, confirmacao de verdade e pedido pela metade.
const { makeBot } = require('./flow'), { parse } = require('./parser');
const mk = (l) => l.map(([slug, name]) => ({ slug, name, price_cents: 1000 }));
const dishes = mk([['feijao-preto-bisteca', 'Feijão preto com bisteca'], ['frango-ao-molho', 'Frango ao molho'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete'], ['calabresa-acebolada', 'Calabresa acebolada']]);
const drinks = [{ slug: 'goiaba', name: 'Suco de goiaba', price_cents: 300, pair_price_cents: 500 }, { slug: 'manga', name: 'Suco de manga', price_cents: 300, pair_price_cents: 500 }];
const nameOf = (id) => [...dishes, ...drinks].find((x) => x.slug === id).name;
let fails = 0; const ok = (c, m, x) => { if (!c) { fails++; console.log('FALHOU', m, x === undefined ? '' : JSON.stringify(x)); } else console.log('ok  ', m); };
function rig() {
  const x = { t: 1e12, orders: [], hand: [], n: 10 };
  x.bot = makeBot({ now: () => x.t, menu: async () => ({ open: true, dishes, drinks, sold: {}, pixKey: '1' }), handoff: async (h) => x.hand.push(h.reason), lastOrder: async () => x.orders.at(-1) || null,
    createOrder: async (p) => { const o = { number: ++x.n, created_at: new Date(x.t).toISOString(), status: 'novo', order_items: p.items.map((i) => ({ name: nameOf(i.id), qty: i.qty })), p }; x.orders.push(o); return { number: o.number, total_cents: 1000, fee_pending: false }; } });
  x.say = async (t, o = {}) => { x.t += (o.min || 0.2) * 60e3; return ((await x.bot.onMessage({ phone: '11911112222', name: 'Ana', text: t, ...o })).replies[0]) || ''; };
  x.items = () => Object.fromEntries((x.orders.at(-1) || { p: { items: [] } }).p.items.map((i) => [i.id, i.qty]));
  return x;
}
const J = (o) => JSON.stringify(Object.entries(o).sort());
const eq = (a, b, m) => ok(J(a) === J(b), m, a);
const P = (t) => parse(t, { dishes, drinks });
(async () => {
  // o que vale como SIM
  for (const t of ['sim', 'Sim!', 'SIM pode mandar', 'ok', 'isso mesmo', 'pode mandar', 'tá certo', '👍', 'sim, obrigada', 'confirmo o pedido', 'sí']) ok(P(t).yes, 'vale SIM: ' + t);
  for (const t of ['sim, e mais um suco', 'ok mas troca o frango por omelete', 'pode esperar um pouco', 'sim, mas sem cebola', 'ok, qual o valor?', 'isso é muito', 'pode ser no cartão', '😅', 'sim\nna verdade 3 frango', 'obrigado']) ok(!P(t).yes, 'NAO vale SIM: ' + t);
  const B = '2 frango, retirar, pix'; let x = rig(), r;
  await x.say(B); r = await x.say('sim, e mais um suco de goiaba'); ok(!x.orders.length && /Confere/.test(r) && /1x Suco/.test(r), '"sim, e mais um suco": nao manda, mostra o resumo novo', r);
  await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2, goiaba: 1 }, 'depois do SIM vai completo');
  x = rig(); await x.say(B); r = await x.say('sim manda bem rapidinho'); ok(!x.orders.length && /só \*SIM\*/.test(r), 'sim com algo que nao entendeu: pergunta', r); await x.say('sim'); ok(x.orders.length === 1, 'e o SIM seguinte manda');
  // repetir nao dobra
  x = rig(); await x.say('2 frango'); await x.say('2 frango'); await x.say('quero 2 frango pra retirar no pix'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2 }, 'repetiu 2 frango: continua 2');
  x = rig(); await x.say('2 frango\n2 frango\nretirar\npix'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2 }, 'mesma linha enviada duas vezes');
  x = rig(); await x.say(B); await x.say('mais 1 frango'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 3 }, '"mais 1" soma');
  x = rig(); await x.say(B); await x.say('na verdade 1 frango'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 1 }, 'corrige quantidade');
  x = rig(); await x.say(B); await x.say('ok mas troca o frango por omelete'); ok(!x.orders.length, 'troca nao confirma'); await x.say('sim'); eq(x.items(), { omelete: 2 }, 'troca o frango por omelete');
  x = rig(); await x.say('2 frango e 1 suco de manga, retirar, pix'); await x.say('tira o suco'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2 }, 'tira o suco');
  x = rig(); await x.say('2 frango e 1 omelete, retirar, pix'); await x.say('nao quero mais o omelete'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2 }, 'nao quero mais o omelete');
  x = rig(); await x.say('1 frango sem feijão, retirar, pix'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 1 }, '"sem feijao" nao vira bisteca'); ok(/sem feijao/.test(x.orders[0] && x.orders[0].p.notes), 'e vai como observacao na comanda');
  eq(P('2 marmitas, frango e omelete').items, { 'frango-ao-molho': 1, omelete: 1 }, '2 marmitas, frango e omelete = 1 de cada'); eq(P('2 marmitas de frango e 1 omelete').items, { 'frango-ao-molho': 2, omelete: 1 }, '2 marmitas de frango e 1 omelete');
  x = rig(); r = await x.say('3 marmitas, frango e omelete, retirar, pix'); ok(/falou 3/.test(r), 'falou 3 e so disse 2: pergunta', r); r = await x.say('outro frango'); ok(/Confere/.test(r), 'completou'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2, omelete: 1 }, 'fecha 3');
  // nao terminou
  x = rig(); await x.say(B); r = await x.say('espera, vou ver com o pessoal'); ok(/Sem pressa/.test(r) && !x.orders.length, 'espera: nao manda', r); r = await x.say('não'); ok(/mudar/.test(r) && !x.orders.length, 'nao: pergunta o que mudar', r); await x.say('mais 1 omelete'); await x.say('sim'); eq(x.items(), { 'frango-ao-molho': 2, omelete: 1 }, 'terminou de pedir');
  x = rig(); await x.say('1 frango pix entrega'); r = await x.say('Rua das Flores'); r = r; ok(!/Confere/.test(r) || /Flores/.test(r), 'rua reconhecida'); x = rig(); await x.say('1 frango pix entrega'); r = await x.say('perto do mercado'); ok(/número/.test(r), 'endereco sem numero: pergunta', r); r = await x.say('120'); ok(/Confere/.test(r) && /mercado, 120/.test(r), 'completa o endereco', r);
  x = rig(); await x.say(B); x.t += 6 * 60e3; let k = await x.bot.tick(); ok(k.length === 1 && /ainda não foi/.test(k[0].text), 'parado 5 min: lembra', k); k = await x.bot.tick(); ok(!k.length, 'lembra uma vez so'); x.t += 10 * 60e3; await x.bot.tick(); await x.bot.tick(); ok(x.hand.length === 1 && /2x Frango/.test(x.hand[0]) && !x.orders.length, 'parado 15 min: avisa a equipe, nao manda', x.hand); await x.say('sim'); ok(x.orders.length === 1, 'SIM atrasado ainda vale');
  x = rig(); await x.say('1 frango pix entrega'); await x.say('sem cebola'); r = await x.say('Rua A 10'); ok(/Confere/.test(r) && /sem cebola/.test(r) && /📍 Rua A 10\n/.test(r), 'observacao no meio nao vira endereco', r);
  // duplicado
  x = rig(); await x.say(B); await x.say('sim'); r = await x.say('sim'); ok(x.orders.length === 1 && !r, 'SIM duas vezes: um pedido', r); r = await x.say('obrigado'); ok(/Por nada/.test(r), 'obrigado');
  r = await x.say(B); ok(/pedido igual/.test(r) && /#11/.test(r) && x.orders.length === 1, 'mesmo pedido de novo: pergunta', r); r = await x.say('não'); ok(/só o pedido \*#11/.test(r), 'foi repetido: fica um'); await x.say('sim'); ok(x.orders.length === 1, 'nada criado');
  await x.say(B); r = await x.say('outro'); ok(/Confere/.test(r), 'quer outro: mostra resumo', r); await x.say('sim'); ok(x.orders.length === 2, 'outro igual confirmado = 2 pedidos');
  x = rig(); await x.say(B); await x.say('sim'); r = await x.say('ah, mais um suco de manga'); ok(/JUNTAR/.test(r), 'item depois do pedido: junta ou novo?', r); r = await x.say('junta'); ok(x.orders.length === 1 && /JUNTAR no pedido #11: 1x Suco de manga/.test(x.hand[0]), 'junta: equipe recebe', x.hand);
  x = rig(); await x.say(B); await x.say('sim'); await x.say('1 omelete'); r = await x.say('pedido novo'); ok(/entrega/.test(r), 'novo: segue o pedido', r); await x.say('retirar pix'); await x.say('sim'); ok(x.orders.length === 2, 'segundo pedido criado');
  x = rig(); await x.say(B); await x.say('sim'); r = await x.say('cancela'); ok(/CANCELAR o pedido #11/.test(x.hand[0]) && /equipe/.test(r), 'cancelar depois de mandar: chama a equipe', x.hand);
  x = rig(); await x.say(B); await x.say('sim'); r = await x.say('', { kind: 'image' }); ok(/#11/.test(r) && !/quer pedir/.test(r), 'comprovante depois do pedido: nao pede para pedir de novo', r); r = await x.say('ja paguei'); ok(/#11/.test(r), 'ja paguei cita o pedido', r);
  x = rig(); await x.say(B); x.orders.push({ number: 50, status: 'novo', created_at: new Date(x.t).toISOString(), order_items: [{ name: 'Frango ao molho', qty: 2 }] }); r = await x.say('sim'); ok(/pedido igual/.test(r) && x.orders.length === 1, 'fez pelo site no meio: nao duplica', r);
  x = rig(); await x.say(B); await x.say('sim'); r = await x.say(B, { min: 120 }); ok(/Confere/.test(r), '2 horas depois: pedido normal', r);
  console.log(fails ? fails + ' FALHAS' : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
