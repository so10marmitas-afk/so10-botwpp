'use strict';
// pedido falado: transcricoes parecidas com as reais (nomes e lugares inventados)
const R = require('./rascunho'); let bad = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) bad++; console.log(ok ? 'ok  ' : 'FALHOU', n, ok ? '' : JSON.stringify(a) + ' esperado ' + JSON.stringify(b)); };
const dishes = [['carne', 'Carne moída com batata'], ['frango', 'Frango assado'], ['toscana', 'Toscana assada'], ['omelete', 'Omelete'], ['calabresa', 'Calabresa acebolada']].map(([slug, name]) => ({ slug, name, price_cents: 1000 })), drinks = ['goiaba', 'manga'].map((k) => ({ slug: k, name: 'Suco de ' + k, price_cents: 300, pair_price_cents: 500 }));
const ctx = { dishes, drinks, pix: '11926680866', extras: [{ slug: 'ovo', name: 'Ovo', price_cents: 200 }] };
const conv = (L) => { const out = []; let id = 0, t = Date.now() - 6e5; L.forEach((x) => { const at = () => new Date(t += 1000).toISOString(); if (x.voz !== undefined) { const m = 'a' + ++id; out.push({ id, at: at(), dir: 'in', kind: 'audio', text: '', meta: { media: m } }); if (x.voz) out.push({ id: ++id, at: at(), dir: 'note', kind: 'transcricao', text: x.voz, meta: { de: m } }); } else out.push({ id: ++id, at: at(), dir: x[0], kind: x[2] || 'text', text: x[1], meta: null }); }); return R.build(out, ctx); };
const v = (t) => conv([{ voz: t }]);
for (const [t, d, s] of [
  ['Opa, bom dia, tudo bom? Vou querer uma marmita de omelete e um suco de manga, por favor.', { omelete: 1 }, { manga: 1 }], ['Manda três carnes moídas. E cadê o Pix pra mim mandar o Pix?', { carne: 3 }, {}],
  ['Quatro. Quatro marmitas de carne moída. Quer comer, pai? Quatro marmitas de batata com carne moída.', { carne: 4 }, {}], ['E aí, pode ser um melete, tem suco aí ainda? Pode mandar um melete.', { omelete: 1 }, {}],
  ['Bom dia, hoje eu quero uma marmitinha de frango. Pagar no dinheiro, por favor, tá?', { frango: 1 }, {}], ['Podemos mandar três calabresas então.', { calabresa: 3 }, {}], ['Valeu, obrigado, tamo junto.', {}, {}], ['Ele esqueceu os garfos. Vamos mandar os garfos para nós.', {}, {}]]) { const f = v(t); eq(t.slice(0, 50), [f.dishes, f.drinks, !!f.deal], [d, s, Object.keys(d).length > 0]); }
let f = v('Vai ser só as marmitas mesmo, quatro marmitas, uma toscana e uma carne moída sem macarrão e as outras duas normal.'); eq('quatro, so entendeu duas: nao libera', [f.ready, f.falta.includes('conferir a quantidade')], [false, true]);
const FIM = [['in', 'Rua Teste 100'], ['human', '11926680866'], ['human', '12'], ['in', '', 'image']];
f = conv([{ voz: 'Quero um frango assado, por favor.' }, ...FIM]); eq('falado e completo: libera o botao, robo nao envia', [f.ready, f.auto, f.dishes, f.voz], [true, false, { frango: 1 }, 'Quero um frango assado, por favor.']);
f = conv([{ voz: '' }, ...FIM]); eq('sem transcricao continua pedindo para ouvir', [f.ready, f.falta.includes('ouvir o áudio')], [false, true]);
f = conv([{ voz: 'Quero um frango assado.' }, ['in', '1 frango assado']]); eq('falou e escreveu: conta uma vez', f.dishes, { frango: 1 });
f = conv([{ voz: 'Quero um frango assado.' }, ['in', 'mais 1 omelete']]); eq('falou e somou', f.dishes, { frango: 1, omelete: 1 });
f = conv([{ voz: 'Então é um frango assado e uma omelete.' }, { voz: 'Traz dois frango assado e a omelete.' }, ...FIM]); eq('dois audios com pedido: nao libera', [f.ready, f.falta.includes('conferir a quantidade')], [false, true]);
f = conv([['in', '2 omelete'], { voz: 'O suco pode ser de manga.' }]); eq('suco no audio nao apaga o prato', [f.dishes, f.drinks], [{ omelete: 2 }, { manga: 1 }]);
f = conv([{ voz: 'Uma carne moída com ovo.' }]); eq('adicional falado', [f.dishes, f.ext], [{ carne: 1 }, { ovo: 1 }]);
f = conv([{ voz: 'O meu frango assado, o frango ao molho e a carne moída.' }, ...FIM]); eq('prato que nao tem hoje: avisa', [f.dishes, f.ready, f.falta.includes('ver o que não tem hoje')], [{ frango: 1, carne: 1 }, false, true]);
f = conv([{ voz: 'Um frango assado e duas coca-lata.' }]); eq('refrigerante: avisa', f.falta.includes('ver o que não tem hoje'), true);
console.log(bad ? bad + ' FALHARAM' : 'audio: TUDO OK'); process.exit(bad ? 1 : 0);
