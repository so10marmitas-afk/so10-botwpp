'use strict';
const { makeHandler, phoneOf } = require('./mensagens'), { makeBot } = require('./flow'), C = require('./comanda');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FALHOU ') + m); };
const dishes = [['feijao-preto-bisteca', 'Feijão preto com bisteca'], ['frango-ao-molho', 'Frango ao molho'], ['omelete', 'Omelete']].map(([slug, name]) => ({ slug, name, price_cents: 1000 }));
const drinks = [{ slug: 'goiaba', name: 'Suco de goiaba', price_cents: 300, pair_price_cents: 500 }];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function rig(on = true) {
  const x = { logs: [], sent: [], orders: [], hand: [], blocked: new Set(), on, stat: { recebidas: 0, ilegiveis: 0 } };
  const api = { log: async (r) => x.logs.push(r), touchCustomer: async () => {}, isBlocked: async (p) => x.blocked.has(p), withStaff: async () => !!x.staff };
  x.bot = makeBot({ get observe() { return !x.on; }, now: Date.now, menu: async () => ({ open: x.closed ? false : true, reason: 'hours', dishes, drinks, sold: {}, pixKey: '1' }), lastOrder: async () => null, handoff: async (h) => x.hand.push(h), createOrder: async (p) => { x.orders.push(p); return { number: 7, total_cents: 2300, fee_pending: p.is_delivery }; } });
  x.h = makeHandler({ api, bot: x.bot, active: () => x.on, stat: x.stat, wait: 25, now: Date.now, normalize: (m) => (m && m.ephemeralMessage ? m.ephemeralMessage.message : m), pnOf: async (l) => (l === '999@lid' ? '5511977776666@s.whatsapp.net' : null), remember() {},
    send: async (jid, t, mine) => { const id = 'BOT' + x.sent.length; mine.add(id); x.sent.push([jid, t]); await x.h.upsert({ type: 'append', messages: [{ key: { id, remoteJid: jid, fromMe: true }, message: { conversation: t }, messageTimestamp: Date.now() / 1000 }] }); } });
  let n = 0; x.msg = (jid, text, o = {}) => x.h.upsert({ type: 'notify', messages: [{ key: { id: 'M' + ++n, remoteJid: jid, fromMe: !!o.me, remoteJidAlt: o.alt }, message: o.message === undefined ? { conversation: text } : o.message, pushName: 'Ana', messageTimestamp: Math.floor((Date.now() - (o.ago || 0)) / 1000) }] });
  return x;
}
(async () => {
  ok(phoneOf('5511926680866@s.whatsapp.net') === '11926680866' && phoneOf('5511926680866:3@s.whatsapp.net') === '11926680866', 'numero com 9'); ok(phoneOf('553188887777@s.whatsapp.net') === '31988887777', 'numero antigo ganha o 9'); ok(phoneOf('351912345678@s.whatsapp.net') === '351912345678', 'estrangeiro inteiro');
  const J = '5511911112222@s.whatsapp.net'; let x = rig();
  await x.msg(J, 'oi'); await x.msg(J, 'quero 2 frango e 1 suco de goiaba'); await x.msg(J, 'vou retirar'); await wait(80);
  ok(x.sent.length === 1 && /Pix/.test(x.sent[0][1]), 'tres mensagens seguidas viram uma resposta');
  await x.msg(J, 'pix'); await wait(80); ok(/Confere/.test(x.sent[1][1]), 'mostra o resumo (robo nao se calou com a propria resposta)');
  await x.msg(J, 'sim'); await wait(80); ok(x.orders.length === 1 && x.orders[0].phone === '11911112222' && x.orders[0].items[0].qty === 2 && !!x.orders[0].client_key, 'vira pedido');
  ok(x.logs.some((l) => l.meta && l.meta.order === 7), 'conversa marca o numero do pedido');
  x = rig(); await x.msg('999@lid', '1 omelete'); await wait(60); ok(x.logs[0].phone === '11977776666' && x.sent[0][0] === '999@lid', 'ID interno vira telefone e responde no mesmo chat');
  x = rig(); await x.msg('1@lid', 'oi', { alt: '5511933334444@s.whatsapp.net' }); ok(x.logs[0].phone === '11933334444', 'telefone alternativo');
  x = rig(); await x.msg(J, '', { message: { ephemeralMessage: { message: { extendedTextMessage: { text: '1 omelete' } } } } }); await wait(60); ok(x.sent.length === 1, 'le mensagem temporaria');
  x = rig(); await x.msg(J, 'ja respondo', { me: true }); await x.msg(J, 'oi'); await wait(60); ok(x.sent.length === 0 && x.logs.length === 2, 'equipe respondeu: robo se cala, conversa fica registrada');
  x = rig(); await x.msg(J, '1 omelete, retirar, pix'); await wait(60); x.staff = true; await x.msg(J, 'sim'); await wait(60); x.staff = false; await x.msg(J, 'sim'); await wait(60); ok(x.orders.length === 0, 'equipe lancou o pedido: robo nao cria outro');
  x = rig(); for (let i = 0; i < 120; i++) await x.msg(J, 'spam ' + i); await wait(80); ok(x.sent.length <= 1 && x.logs.filter((l) => l.dir === 'in').length === 80, 'enxurrada: robo para de responder e de gravar'); await x.msg('5511955556666@s.whatsapp.net', '1 omelete'); await wait(60); ok(x.sent.some((y) => /5556666/.test(y[0])), 'outro cliente continua atendido');
  { let t = Date.now(); x = rig(); const real = Date.now; await x.msg(J, '1 omelete, retirar, pix'); await wait(60); const n0 = x.sent.length; Date.now = () => real() + 6 * 60e3; x.bot._state.get('11911112222').at = real(); const late = makeBot({ now: () => real() + 6 * 60e3, menu: async () => ({ open: true, dishes, drinks, sold: {} }), handoff: async () => {} }); late.restore(x.bot.dump()); Date.now = real;
    const st = { recebidas: 0, ilegiveis: 0 }, out = [], logs = []; let staff = false; const h = makeHandler({ api: { log: async (r) => logs.push(r), isBlocked: async () => false, withStaff: async () => staff }, bot: late, active: () => true, stat: st, wait: 5, now: real, normalize: (m) => m, pnOf: async () => null, remember() {}, send: async (j, m) => out.push([j, m]) });
    await h.sweep(() => J); await h.sweep(() => J); ok(n0 === 1 && out.length === 1 && out[0][0] === J && logs[0].dir === 'bot', 'pedido parado: um lembrete, registrado na conversa'); }
  x = rig(false); await x.msg(J, '1 omelete'); await wait(60); ok(x.sent.length === 0 && x.logs.length === 1, 'observando: registra e nao responde');
  x = rig(); x.blocked.add('11911112222'); await x.msg(J, '1 omelete'); await wait(60); ok(x.sent.length === 0 && x.logs.length === 1, 'cliente na lista: nao responde, mas aparece');
  x = rig(); await x.msg(J, '1 omelete', { ago: 3600e3 }); await wait(60); ok(x.sent.length === 0 && x.logs.length === 1, 'mensagem de quando estava desligado: so registra');
  x = rig(); await x.msg('123@g.us', 'oi'); await x.msg(J, '', { message: { reactionMessage: {} } }); await x.msg(J, '', { message: null }); ok(x.logs.length === 0 && x.stat.ilegiveis === 1, 'ignora grupo e reacao, conta ilegivel');
  x = rig(); await x.msg(J, '', { message: { imageMessage: {} } }); await wait(60); ok(/comprovante/.test(x.sent[0][1]), 'foto = comprovante');
  x = rig(); x.closed = true; await x.msg(J, 'oi'); await wait(60); await x.msg(J, 'ta ai?'); await wait(60); ok(x.sent.length === 1 && /10h30/.test(x.sent[0][1]), 'fechado: avisa uma vez so');
  x = rig(); await x.msg(J, '1 omelete para entrega'); await wait(60); const y = rig(); y.bot.restore(x.bot.dump()); await y.msg(J, 'Rua Verso 100, Vila dos Andrades'); await wait(60); ok(/Pix/.test(y.sent[0][1]), 'reiniciou o computador: continua o pedido');
  const L = C.lines({ ...C.testOrder(), address: 'Rua '.padEnd(90, 'x'), notes: 'sem cebola' }); ok(L.every((l) => l.t.length <= (l.size === 2 ? 16 : 32)), 'comanda cabe em 32 colunas');
  console.log(fails ? fails + ' FALHAS' : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
