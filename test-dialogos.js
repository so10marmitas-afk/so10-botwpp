'use strict';
const { makeBot } = require('./flow'), D = require('./dialogos');
const mk = (l) => l.map(([slug, name]) => ({ slug, name, price_cents: 1000 })), A = mk([['frango-ao-molho', 'Frango ao molho'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete']]), F = mk([['frango-assado', 'Frango assado'], ['toscana-assada', 'Toscana assada'], ['omelete', 'Omelete']]);
const drinks = [{ slug: 'goiaba', name: 'Suco de goiaba', price_cents: 300, pair_price_cents: 500 }, { slug: 'manga', name: 'Suco de manga', price_cents: 300, pair_price_cents: 500 }], week = { 1: F.map((d) => d.name), 2: ['Omelete'] };
(async () => { let bad = 0;
  for (const [sit, falas, exp, o = {}] of D) {
    let t = 1e12; const log = [], hand = []; const m = sit === 'aberta' ? { open: true, today: 1, dishes: A } : { open: false, today: 0, dishes: [], next: { in: 1, weekday: 1, dishes: week[1], items: F } };
    const bot = makeBot({ now: () => t, joinMinutes: 90, menu: async () => ({ drinks, sold: {}, pixKey: '119', week, ...m }), handoff: async (h) => hand.push(h.reason), lastAddress: async () => null, lastOrder: async () => null, createOrder: async () => ({ number: 1, total_cents: 1 }) });
    let r = ''; for (const f of falas) { t += 25e3; r = (await bot.onMessage({ phone: '1', name: 'A', text: f, kind: 'text' })).replies.join('\n'); log.push('  > ' + f.replace(/\n/g, ' / '), '    ' + (r.replace(/\n/g, ' / ').slice(0, 420) || '(mudo)')); }
    const e = exp.filter((x) => !x.test(r)); if (o.mudo && r) e.push('devia ficar quieto'); if (e.length || process.argv[2]) { if (e.length) bad++; console.log((e.length ? 'FALHOU ' : 'ok ') + '[' + sit + '] falta ' + e.join(' ') + (hand.length ? ' EQUIPE: ' + hand : '') + '\n' + log.join('\n')); }
  }
  console.log(bad ? `${bad} de ${D.length} FALHARAM` : `${D.length} dialogos: TUDO OK`); process.exit(bad ? 1 : 0); })();
