'use strict';
// "node test-perguntas.js" roda todas as perguntas em cada situacao. "-v" mostra as respostas.
const { makeBot } = require('./flow'), G = require('./perguntas');
const mk = (l) => l.map(([slug, name]) => ({ slug, name, price_cents: 1000 }));
const seg = mk([['frango-ao-molho', 'Frango ao molho'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete']]), drinks = [{ slug: 'goiaba', name: 'Suco de goiaba', price_cents: 300, pair_price_cents: 500 }, { slug: 'manga', name: 'Suco de manga', price_cents: 300, pair_price_cents: 500 }];
const week = { 1: seg.map((d) => d.name), 2: ['Omelete de terça'], 3: ['Bisteca'], 4: ['Carne moída'], 5: ['Feijoada'] };
const base = { drinks, sold: {}, pixKey: '11926680866', week };
const SIT = { aberta: () => ({ ...base, open: true, today: 1, dishes: seg }), fechada: () => ({ ...base, open: false, today: 0, dishes: [], next: { in: 1, weekday: 1, dishes: week[1] } }) };
(async () => {
  let n = 0, bad = 0; const V = process.argv[2] === '-v';
  for (const [g, exp, L] of G) for (const sit of ['aberta', 'fechada']) for (const antes of [null, 'oi']) for (const q of L) {
    n++; const hand = []; let t = 1e12; const bot = makeBot({ now: () => t, joinMinutes: 90, menu: async () => SIT[sit](), handoff: async (h) => hand.push(h.reason), lastAddress: async () => null, lastOrder: async () => null, createOrder: async () => { throw new Error('criou pedido'); } });
    const say = async (x) => { t += 15e3; return (await bot.onMessage({ phone: '11911112222', name: 'Ana', text: x, kind: 'text' })).replies.join('\n'); };
    let r, e = ''; try { if (antes) await say(antes); r = await say(q); } catch (x) { r = 'ERRO ' + x.message; e = r; }
    const w = sit === 'aberta' ? exp.a : exp.f;
    if (!e) { if (w === 'equipe') { if (!hand.length) e = 'nao chamou a equipe'; else if (!r) e = 'mudo'; } else { if (hand.length) e = 'chamou a equipe a toa: ' + hand; else if (w && !r) e = 'MUDO'; else if (w && !w.test(r)) e = 'resposta errada'; } }
    if (e) bad++; if (e || V) console.log((e ? 'FALHOU ' : 'ok ') + `[${g} | ${sit}${antes ? ' | depois do oi' : ''}] "${q}" ${e} => ${String(r).replace(/\n/g, ' / ').slice(0, 130)}`);
  }
  console.log(bad ? `${bad} de ${n} FALHARAM` : `${n} perguntas: TUDO OK`); process.exit(bad ? 1 : 0);
})();
