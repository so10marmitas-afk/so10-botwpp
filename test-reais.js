'use strict';
// jeito que os clientes escreveram de verdade na semana de observacao (nomes, ruas e telefones inventados)
const { makeBot } = require('./flow'), R = require('./rascunho'); let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FALHOU', n, v ? '' : JSON.stringify(x)); };
const dishes = [['carne', 'Carne moída com batata'], ['frango', 'Frango assado'], ['toscana', 'Toscana assada'], ['omelete', 'Omelete'], ['calabresa', 'Calabresa acebolada']].map(([slug, name]) => ({ slug, name, price_cents: 1000 })), drinks = ['goiaba', 'manga'].map((k) => ({ slug: k, name: 'Suco de ' + k, price_cents: 300, pair_price_cents: 500 })), extras = [{ slug: 'ovo', name: 'Ovo', price_cents: 200 }];
const conversa = async (L) => { let t = Date.now(); const ord = [], hand = [], out = [], b = makeBot({ now: () => t, menu: async () => ({ open: true, dishes, drinks, extras, sold: {} }), handoff: async (x) => hand.push(x.reason), lastOrder: async () => null, createOrder: async (o) => { ord.push(o); return { order_id: 1, number: 1, total_cents: 1000 }; } });
  for (const x of L) { t += 30e3; const m = typeof x === 'string' ? { text: x, kind: 'text' } : { text: x[1] || '', kind: x[0] }; out.push((await b.onMessage({ phone: '11900000001', name: 'Ana', ...m })).replies.join('\n')); } return { out, ord, hand, u: out[out.length - 1] }; };
(async () => {
  let c = await conversa(['Tem de toscana?', 'Vo querer uma\nPor favor']); ok('tem toscana? vou querer uma', /1x Toscana/.test(c.u), c.out);
  c = await conversa(['Vocês têm a marmita de frango assado', 'Pode trazer duas para mim']); ok('pode trazer duas', /2x Frango|endereço/.test(c.u) , c.out); c = await conversa(['Tem toscana?', '10:30 mesmo']); ok('hora nao e quantidade', !/10x|30x/.test(c.u), c.out);
  c = await conversa(['Tem toscana?', '0']); ok('0 chama a equipe', c.hand.length === 1, c);
  c = await conversa(['Tem toscana?', 'Hoje não, obrigado']); ok('nao quero', !/Anotei/.test(c.u), c.out);
  c = await conversa([['image', 'Bom dia. Quero uma carne moída hj, tá bom?']]); ok('foto com pedido na legenda', /1x Carne/.test(c.u), c.out); c = await conversa([['document', 'Por favor, um frango assado. R Tal de Tal, 41']]); ok('documento com pedido', /1x Frango/.test(c.u), c.out);
  c = await conversa([['image', '']]); ok('foto sem legenda e comprovante', /conferir o Pix/.test(c.u), c.out);
  c = await conversa(['1 calabresa', ['image', '']]); ok('pagou: nao insiste no suco nem no pagamento', /entrega ou você vem/.test(c.u), c.out);
  c = await conversa(['Carne moída e zoiao']); ok('zoiao e ovo', /1x Ovo/.test(c.u) && /R\$ 12/.test(c.u), c.out);
  for (const t of ['Boa dia', 'Boa tardr', 'Boa meu amigo', 'Vcs esta trabalhando hj', 'Temos almoço ainda', 'O q temos ainda', 'Hoje tem ou cheguei tarde?kk']) { c = await conversa([t]); ok(t, /Hoje tem/.test(c.u), c.out); }
  c = await conversa(['Manda uma no mesmo padrão de ontem irmão']); ok('igual ontem', /Qual você vai querer/.test(c.u), c.out);
  c = await conversa(['2 marmitas de carne moída e 2 sucos de goiaba', 'Fica quantos me envia o pix por favor é para entregar', 'É esse aqui né', '????', 'Fica quantos']); ok('conversa nao vira endereco', !/📍/.test(c.out.join()) && /endereço/.test(c.out[1]), c.out);
  c = await conversa(['1 frango', 'Troco pra 100', 'Rua Teste 100']); ok('troco: e dinheiro', /Dinheiro, troco para R\$ 100|Dinheiro/.test(c.u) && !/Pix ou dinheiro/.test(c.u), c.out);
  c = await conversa(['1 frango', 'sem suco', 'Rua Teste 100', 'pix', ['image', ''], 'Feito\nIsso']); ok('viu o resumo, pagou e disse feito: fecha', c.ord.length === 1, c.out); c = await conversa(['1 frango', 'sem suco', 'Rua Teste 100', 'pix', 'Feito']); ok('sem comprovante nao fecha com feito', c.ord.length === 0, c.out);
  c = await conversa(['1 frango', 'aaa bbb', 'ccc ddd', 'eee fff']); ok('mesma pergunta 3 vezes: equipe', c.hand.length === 1, c); c = await conversa(['1 frango, retirar, pix, sem suco', 'aaa bbb', 'ccc ddd', 'eee fff', '1']); ok('chamou a equipe: 1 nao fecha pedido antigo', c.ord.length === 0, c.out); c = await conversa(['oi', 'bom dia', 'cardápio', 'cardápio']); ok('pedir cardapio de novo nao chama equipe', !c.hand.length, c.hand);
  const D = (L) => { const at = new Date().toISOString(); return R.build(L.map(([dir, text], i) => ({ id: i + 1, at, dir, kind: 'text', text })), { dishes, drinks, extras, pix: '11926680866' }); };
  let f = D([['in', '2 toscana mais 4 frango assado'], ['human', 'pix ou dinheiro'], ['in', 'Troco pra 100']]); ok('tela: troco e dinheiro', f.pay === 'dinheiro' && f.change === 10000, f); f = D([['in', '1 frango, pago no pix'], ['in', 'sem troco']]); ok('tela: pix continua pix', f.pay === 'pix', f.pay);
  f = D([['in', '1 omelete'], ['in', 'Rua Engenheiro Fulano 06\nNa rua do Quintal, em frente a praça.']]); ok('tela: rua com numero', /Fulano 06/.test(f.address), f.address); f = D([['in', 'Carne moída e zoiao']]); ok('tela: zoiao', f.ext.ovo === 1, f.ext);
  f = D([['in', '1 calabresa\n1 toscana\n3 sucos de manga'], ['in', 'Rua Teste 995'], ['in', 'Eu vou vir retirar'], ['human', '28']]); ok('tela: total sem taxa confirma retirada', f.delivery === false && !f.falta.includes('se é entrega ou retirada'), f.falta);
  // semana 2: jeito de escrever que o robo leu errado no teste de envio
  f = D([['in', 'Toscana 3'], ['in', 'Frango assado 2'], ['in', 'Av Teste 1000'], ['human', '50']]); ok('quantidade no fim', f.dishes.toscana === 3 && f.dishes.frango === 2 && f.fee === 0 && !f.falta.includes('a taxa'), [f.dishes, f.falta]);
  f = D([['in', 'Omelete 10']]); ok('10 no fim nao e quantidade', f.dishes.omelete === 1, f.dishes);
  f = D([['in', '1 toscana e um suco de manga'], ['in', 'Uma com toscana e a outra calabresa e o suco de manga']]); ok('repetiu o suco: um so', f.drinks.manga === 1, f.drinks);
  f = D([['in', '2 toscana'], ['human', '20'], ['in', 'Certeza que é 20 ?']]); ok('pergunta nao vira endereco', !f.address, f.address);
  f = D([['in', 'Manda duas de calabresa, por favor. R.Fulano de Tal,  41.']]); ok('R. colado', /^Rua Fulano de Tal/.test(f.address) && f.dishes.calabresa === 2, [f.address, f.dishes]);
  f = D([['in', '1 omelete com calabresa'], ['human', '11926680866'], ['human', '10'], ['in', 'ok']]); ok('total nao bate aparece sem saber a entrega', !f.dishes.calabresa || f.falta.includes('o total não bate'), [f.dishes, f.falta]);
  f = D([['in', '1 calabresa e um suco'], ['in', 'Rua Teste 100'], ['human', '15']]); ok('suco sem sabor entra na conta', f.fee === 200 && !f.falta.includes('o total não bate') && f.falta.includes('o sabor do suco'), [f.fee, f.falta]);
  f = D([['in', '1 toscana s/m\n1 frango assado']]); ok('s/m vai na observacao', f.obs === '1 toscana s/m', f.obs);
  f = D([['in', '1 toscana'], ['in', 'Aqui na borracharia do Teste'], ['human', '12']]); ok('lugar conhecido', f.address === 'borracharia do Teste' && f.falta.includes('o endereço'), [f.address, f.falta]);
  f = D([['in', '1 toscana'], ['in', 'Rua Teste 9'], ['human', 'Fica 10 sem taxa'], ['human', '10']]); ok('sem taxa: a taxa falta', f.falta.includes('a taxa'), f.falta);
  console.log(bad ? bad + ' FALHARAM' : 'reais: TUDO OK'); process.exit(bad ? 1 : 0);
})();
