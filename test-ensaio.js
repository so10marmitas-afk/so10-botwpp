'use strict';
// #ensaio pelo WhatsApp e o lembrete de ate 2 minutos
const { makeHandler } = require('./mensagens'), { makeBot } = require('./flow'); let ligado = true, bad = 0, t = Date.now(); const ok = (n, v, x) => { if (!v) { bad++; console.log('FALHOU', n, x || ''); } };
const it = [['frango-assado', 'Frango assado'], ['omelete', 'Omelete']].map(([slug, name]) => ({ slug, name, price_cents: 1000 })), dr = ['goiaba', 'manga'].map((k) => ({ slug: k, name: 'Suco de ' + k, price_cents: 300, pair_price_cents: 500 }));
(async () => {
  const sent = [], real = { orders: 0 }, menu = async () => ({ open: false, today: 0, week: { 1: ['Frango assado', 'Omelete'] }, dishes: [], drinks: dr, sold: {}, next: { in: 1, weekday: 1, dishes: ['Frango assado', 'Omelete'], items: it }, pixKey: 'REAL' });
  const api = { menu, log: async () => {}, touchCustomer: async () => {}, isBlocked: async () => false, withStaff: async () => false, createOrder: async () => { real.orders++; } }, ensaio = require('./ensaio')(api, () => t);
  const bot = makeBot({ now: () => t, menu, lastOrder: async () => null, handoff: async () => {}, createOrder: api.createOrder });
  const H = makeHandler({ api, bot, ensaio, active: () => ligado, stat: { recebidas: 0 }, wait: 5, now: () => t, send: async (j, x, q, staff) => { if (!ligado && !staff) throw new Error('WhatsApp desligado'); sent.push(x); }, normalize: (m) => m, remember: () => {}, pnOf: async () => null }); let n = 0;
  const say = async (x) => { const k = sent.length; t += 10e3; await H.upsert({ messages: [{ key: { id: 'a' + ++n, remoteJid: '5511911112222@s.whatsapp.net' }, message: { conversation: x }, messageTimestamp: Math.floor(t / 1000) }] }); await new Promise((r) => setTimeout(r, 40)); return sent.slice(k).join('\n'); };
  ok('fechado de verdade', /fechados/.test(await say('oi'))); ok('liga', /Ensaio ligado/.test(await say('#ensaio')));
  let r = await say('oi'); ok('ve aberto', /Hoje tem.*Frango assado/s.test(r), r); r = await say('2 frango'); ok('oferece suco', /suco também/.test(r), r);
  const tick = async (ms) => { const k = sent.length; t += ms; await H.sweep(() => 'j'); return sent.slice(k).join('\n'); };
  ok('1 min: ainda espera', (await tick(60e3)) === ''); r = await tick(50e3); ok('antes de 2 min pergunta sem suco', /Posso confirmar \*2 marmitas de Frango assado\*, sem suco\?/.test(r), r); ok('uma vez so', (await tick(60e3)) === '');
  r = await say('sim'); ok('sim segue', /^A gente entrega ou você/.test(r), r); r = await say('Dário Ribeiro 560'); ok('pagamento', /^Pix ou dinheiro/.test(r), r); r = await say('dinheiro'); ok('total antes do troco', /R\$ 24.*troco/s.test(r), r);
  r = await say('50'); ok('confere', /troco para R\$ 50/.test(r), r); r = await tick(100e3); ok('lembra de confirmar', /Posso confirmar seu pedido/.test(r), r); r = await say('1'); ok('pedido de mentira', /#901.*R\$ 24/s.test(r), r);
  r = await say('mais 1 omelete'); r = await say('1'); ok('mudanca', /cozinha aprovou.*R\$ 34/s.test(r), r); r = await say('quero falar com atendente'); ok('equipe', /equipe seria chamada/.test(r), r); r = await say('oi'); ok('continua', /Hoje tem/.test(r), r);
  ligado = false; ok('robo desligado: ensaio continua', /Hoje tem/.test(await say('oi'))); ok('sai', /terminado/.test(await say('#sair'))); ok('desligado: cliente normal sem resposta', (await say('oi')) === ''); ok('religa ensaio desligado', /Ensaio ligado/.test(await say('#ensaio'))); ok('nenhum pedido real', real.orders === 0); console.log(bad ? bad + ' FALHAS' : 'ensaio: TUDO OK'); process.exit(bad ? 1 : 0);
})();
