'use strict';
// RASCUNHO: le a conversa de um cliente com a equipe e monta o pedido. Usado pelas telas e pelo robo (envio sozinho).
// ctx: { dishes, drinks, pix, address }
var sum = function (o) { return Object.keys(o).reduce(function (a, k) { return a + o[k]; }, 0); };
// msgs: [{dir,text,at,meta}] em ordem; ctx: {dishes, drinks}. So conta o que veio depois do ultimo pedido fechado.
// since: hora do ultimo pedido deste cliente no sistema (o que veio antes ja foi lancado)
function build(msgs, ctx, since) {
  var P = require('./parser'), start = 0, dia = new Date(); dia.setHours(0, 0, 0, 0); var limit = Math.max(Date.now() - 12 * 3600e3, dia.getTime());
  msgs.forEach(function (m, i) { if ((m.meta && (m.meta.order || m.meta.skip)) || (since && new Date(m.at) <= new Date(since))) start = i + 1; });
  var f = { dishes: {}, drinks: {}, delivery: null, address: '', name: '', pay: null, change: null, obs: '', ext: {}, warn: [], first: 0, mark: 0, markAt: '', lastAt: '' }, loose = '', menu = {}, ask = '', amb = false, pr = 0;
  var tr = {}, velho = false; msgs.forEach(function (m) { if (m.kind === 'transcricao' && m.meta && m.meta.de) tr[m.meta.de] = m.text; });
  msgs.slice(start).forEach(function (m) {
    var voz = m.kind === 'audio' && m.dir === 'in' && (m.tr || (m.meta && tr[m.meta.media])), ini = null; if (voz) m = Object.assign({}, m, { kind: 'text', text: voz });
    if (m.dir !== 'note') f.lastAt = m.at;
    if (m.dir === 'human') { // a equipe mandou a chave Pix e o total ("12"): o pedido esta combinado
      if (new Date(m.at).getTime() < limit) return; menu = {}; ask = ''; f.team = true;
      if (/\b(sem|mais|fora) (a )?(taxa|entrega)\b/i.test(m.text || '')) f.taxaFora = true;
      var ht = String(m.text || '').trim(), hv = /^(?:(?:o )?(?:total|valor|fica|ficou|deu|d[aá]|s[aã]o|vai dar)\s*:?\s*)?(?:r\$\s*)?(\d{2,3})(?:[,.](\d\d))?\s*(?:reais)?[.!]*$/i.exec(ht);
      if (/\b11 ?9?2668-?0866\b/.test(ht) || (ctx.pix && ht.replace(/\D/g, '').indexOf(ctx.pix) >= 0)) { f.key = true; f.mark = m.id; f.markAt = m.at; if (!f.pay) f.pay = 'pix'; }
      else if (hv && +hv[1] >= 10) { f.total = +hv[1] * 100 + +(hv[2] || 0); f.mark = m.id; f.markAt = m.at; f.ok = false; }
      return;
    } // depois da equipe, numero solto nao e mais opcao do robo
    if (m.dir === 'bot') { menu = {}; ask = String(m.text || ''); if (/está fechado|não está atendendo|estamos cerrados/i.test(ask)) { f.dishes = {}; f.drinks = {}; f.un = f.any = f.said = 0; f.obs = ''; f.ext = {}; f.warn = []; } // loja fechada: aquele pedido nao valeu
      ask.replace(/^\*?(\d)\*? - (.+)$/gm, function (_, n, t) { menu[n] = t; }); return; } // opcoes 1, 2, 3 que o robo ofereceu
    if (m.dir !== 'in' || new Date(m.at).getTime() < limit) return;
    if (!f.first) f.first = m.id; f.ok = true; // o cliente falou depois do total
    if (m.meta && m.meta.name && !f.name) f.name = m.meta.name;
    if (m.kind && m.kind !== 'text') { if (m.kind === 'audio') { f.audio = f.semTexto = true; f.warn.push('Tem áudio: ouça antes de lançar.'); } if (m.kind === 'image' || m.kind === 'document') { f.proof = true; f.mark = m.id; f.markAt = m.at; } if (!m.text) return; }
    if (voz && !simples(voz, ctx)) { // audio dificil: nao arrisca montar, a pessoa ouve
      f.voz = (f.voz ? f.voz + ' / ' : '') + voz; if (COMIDA.test(voz)) { f.dificil = f.audio = true; f.warn.push('Áudio difícil: ouça antes de lançar.'); } return;
    }
    if (voz) { f.voz = (f.voz ? f.voz + ' / ' : '') + voz; m.text = frases(voz); ini = { d: Object.assign({}, f.dishes), s: Object.assign({}, f.drinks), x: Object.assign({}, f.ext) }; f.dishes = {}; f.drinks = {}; f.ext = {}; }
    else if (velho && !/\b(mais|tamb[eé]m|acrescenta|adiciona|e um|e uma)\b/i.test(m.text || '') && Object.keys(P.parse(String(m.text || ''), ctx).items).length) { f.dishes = {}; f.drinks = {}; f.ext = {}; f.said = f.un = f.any = 0; velho = false; f.vozItens = false; f.dobro = false; } // falou e depois escreveu: vale o escrito
    if (!voz && f.dificil && Object.keys(P.parse(String(m.text || ''), ctx).items).length) { f.dificil = false; f.audio = f.semTexto; } // falou dificil e depois escreveu: vale o escrito
    var ls = String(m.text || '').split('\n').filter(function (l) { return l.trim(); }), comQ = ls.filter(function (l) { return /^\s*(\d{1,2}|uma?|dois|duas|tr[eê]s|quatro|cinco)\s+[a-zà-ú]/i.test(l) && Object.keys(P.parse(l, ctx).items).length; });
    if (comQ.length > 1 && !voz) ls = [comQ.join('\n')].concat(ls.filter(function (l) { return comQ.indexOf(l) < 0; })); // lista com quantidade em cada linha: soma tudo junto
    ls.forEach(function (line) {
      if (!line.trim()) return;
      var pick = /^\s*(\d)[\uFE0F\u20E3]*\s*[-.)]*\s*$/.exec(line); if (pick && menu[pick[1]]) line = /^(um de cada|uno de cada)/i.test(menu[pick[1]]) ? 'goiaba e manga' : menu[pick[1]].replace(/^(sim|sí|não|no),.*/i, 'ok');
      else if (/troco|cambio/i.test(ask) && /^\s*(r\$)?\s*\d{1,3}(,00)?\s*(reais)?\s*$/i.test(line)) line = 'troco para ' + line.match(/\d+/)[0];
      var p = P.parse(line, ctx);
      if (p.cancel) { f.dishes = {}; f.drinks = {}; }
      var of = P.outroFrango(line, p, ctx.dishes); if (of) { f.fora = true; f.warn.push('Pediu frango ' + of.quis + ', mas hoje é ' + of.tem + '. Combine com o cliente.'); }
      var any = p.drinks.__any, cart = { items: f.dishes, drinks: f.drinks }; delete p.drinks.__any;
      if (f.any && Object.keys(p.drinks).length === 1) { var k1 = Object.keys(p.drinks)[0]; if (p.drinks[k1] === 1) p.drinks[k1] = f.any; }
      if (Object.keys(p.drinks).length) f.any = 0;
      var k0 = Object.keys(p.items); if (f.un > 1 && !p.said && !sum(f.dishes) && k0.length) { if (k0.length === 1 && p.solto && p.solto[k0[0]]) p.all = k0[0]; else if (sum(p.items) < f.un) f.said = f.un; }
      if (p.all && f.un && !p.said) p.said = f.un; cart.said = f.said; P.apply(cart, p); if (p.all) p.said = f.said = 0; if (any) f.any = any; if (p.removed.__suco === 0) f.any = 0;
      if (p.said) f.said = p.said;
      if (p.semExt) { f.ext = {}; f.obs = f.obs.split(', ').filter(function (x) { return !/adicional/.test(x); }).join(', '); }
      if (p.extras.length && !p.question) { var xe = P.precoExtras(p, ctx.extras); if (xe.nao) f.warn.push('Pediu mistura extra, que a loja não vende. Combine com o cliente.'); Object.keys(xe.tem).forEach(function (k) { f.ext[k] = (f.ext[k] || 0) + xe.tem[k]; }); if (xe.falta) p.obs = (p.obs ? p.obs + ', ' : '') + xe.falta; }
      if (p.obs && f.obs.indexOf(p.obs) < 0) f.obs += (f.obs ? ', ' : '') + p.obs;
      line.split('\n').forEach(function (l) { l = l.trim(); if (/\ss\/\s?[a-z]/i.test(l) && f.obs.indexOf(l) < 0) f.obs += (f.obs ? ', ' : '') + l; }); // "1 toscana s/m": vai como o cliente escreveu
      var rf = !f.address && !p.address && /^\s*aqui (?:n[ao]|em) (.{4,50})$/i.exec(line); if (rf && !/\b(empresa|firma|casa|trabalho|servi[cç]o|obra|frente|porta|portaria|esquina|fila|rua)(?![\wà-ú])|\?/i.test(line)) f.ref = rf[1].trim();
      p.ambiguous.forEach(function (a) { amb = true; f.warn.push('“' + a.word + '” pode ser mais de um prato.'); });
      if (p.unassigned && !sum(f.dishes)) f.un = p.unassigned;
      if (p.delivery !== null) { f.delivery = p.delivery; f.retDepois = p.delivery === false && !!f.address; }
      if (p.address && /\d/.test(f.address) && !/\d/.test(p.address)) { if (f.address.indexOf(p.address) < 0) f.address = (f.address + ', ' + p.address).slice(0, 190); } // ja tinha rua com numero: isto e referencia
      else if (p.address) { f.address = p.address; if (p.delivery === null) f.retDepois = false; }
      else if (f.address && !p.hasOrderData && !p.pay && !/\?/.test(line) && !/\bavisa/i.test(line) && /\b(ap|apto|apartamento|bloco|casa|port[aã]o|fundos|n[uú]mero|torre|bl|andar|sala|condom[ií]nio|galp[aã]o)(?![\wà-ú])/i.test(line) && f.address.indexOf(line.trim()) < 0) f.address = (f.address + ', ' + line.trim()).slice(0, 190);
      else if (!p.hasOrderData && !p.edits && !p.obs && !p.pay && p.change === undefined && /[a-zà-ÿ]{4,}.*\b\d{1,5}\b/i.test(line) && !/\?|\b(certeza|reais|horas?|minutos?|troco|pix|r\$|eu|pago|pagar|km|dia|dias|at[eé]|n[aã]o|avisa|fechad\w*|marmitas?)(?![\wà-ú])/i.test(line) && !/\d\/\d|:\s*\d/.test(line)) loose = line.trim();
      if (p.pay && !(p.payTroco && f.pay)) f.pay = p.pay;
      if (p.change !== undefined) f.change = p.change;
      if (p.name) f.name = p.name;
      if (voz) { [['dishes', 'd'], ['drinks', 's'], ['ext', 'x']].forEach(function (k) { var o = ini['v' + k[1]] = ini['v' + k[1]] || {}; Object.keys(f[k[0]]).forEach(function (q) { o[q] = Math.max(o[q] || 0, f[k[0]][q]); }); f[k[0]] = {}; }); } // na fala a pessoa repete: conta uma vez so
    });
    if (voz) { // junta com o que ja tinha; se falou de prato de novo, alguem confere a quantidade
      var tem = Object.keys(ini.vd || {}).length || Object.keys(ini.vs || {}).length; if (tem && (sum(ini.d) || (Object.keys(ini.vs || {}).length && sum(ini.s)))) f.dobro = true;
      [['dishes', 'd'], ['drinks', 's'], ['ext', 'x']].forEach(function (k) { var o = ini[k[1]], v = ini['v' + k[1]] || {}; Object.keys(v).forEach(function (q) { o[q] = Math.max(o[q] || 0, v[q]); }); f[k[0]] = o; });
      if (tem) { velho = true; f.vozItens = true; }
      // falou de algo que nao tem hoje (frango ao molho, bisteca, coca): nao deixa sumir calado
      var hoje = ctx.dishes.concat(ctx.extras || []).map(function (d) { return d.name; }).join(' ').toLowerCase(), fora = (voz.toLowerCase().match(/ao molho|bisteca|parmegiana|strogonoff|estrogonofe|feijoada|costela|peixe|lasanha|coca|refri\w*|guaran[aá]|[aá]gua/g) || []).filter(function (w, i, a) { return hoje.indexOf(w) < 0 && a.indexOf(w) === i; });
      if (fora.length) { f.fora = true; f.warn.push('Falou em “' + fora.join('”, “') + '”, que não tem hoje. Confira com o cliente.'); }
      var nm = /\b(\d{1,2}|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s+marmit/i.exec(voz), N = { duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 }; if (tem && nm) { nm = +nm[1] || N[nm[1].toLowerCase()]; if (nm > sum(f.dishes)) f.said = nm; }
    }
  });
  if (!f.address && loose && f.delivery !== false) f.address = loose;
  if (!f.address && f.ref && f.delivery !== false) f.address = f.ref; else f.ref = '';
  if (f.address && f.delivery === null) f.delivery = true;
  if (f.proof && f.team && !f.pay) f.pay = 'pix';
  if (f.vozItens) f.warn.push('Pedido falado no áudio: confira antes de enviar.'); if (f.dobro) f.warn.push('Falou do pedido mais de uma vez: confira a quantidade.');
  if (f.any) f.warn.push('Pediu ' + f.any + ' suco(s) sem dizer o sabor.');
  if (f.un && !sum(f.dishes)) f.warn.push('Pediu ' + f.un + ' marmita(s) sem dizer o prato.');
  if (f.said > sum(f.dishes)) f.warn.push('Falou em ' + f.said + ' marmitas, só entendi ' + sum(f.dishes) + '.');
  if (f.obs) f.warn.push('Observação do cliente: ' + f.obs + '.');
  f.count = sum(f.dishes) + sum(f.drinks);
  // combinado no WhatsApp: a equipe passou o total ou a chave, ou respondeu e ja se sabe o que e e como paga
  f.deal = (f.count || !start) && !!(f.total || (f.key && (f.count || f.audio)) || (f.proof && f.team && (f.count || (f.audio && !since))) || (f.team && f.count && f.pay) || (f.vozItens && sum(f.dishes)) || f.dificil);
  if (f.total && f.count) { // o total que a equipe falou diz quanto e a entrega
    ctx.dishes.forEach(function (d) { pr += (f.dishes[d.slug] || 0) * d.price_cents; }); var nd = sum(f.drinks) + (f.any || 0), d0 = ctx.drinks[0]; if (nd) pr += Math.floor(nd / 2) * ((d0 && d0.pair_price_cents) || 500) + (nd % 2) * ((d0 && d0.price_cents) || 300);
    (ctx.extras || []).forEach(function (x) { pr += (f.ext[x.slug] || 0) * x.price_cents; });
    var fee = f.total - pr;
    if (fee > 0 && fee <= 500 && f.delivery !== false) { f.fee = fee; if (/adicional/.test(f.obs)) { f.fee = null; f.warn.push('Tem adicional no pedido: confira quanto é a entrega.'); } }
    else if (!fee && f.delivery === true && !f.taxaFora && !/adicional/.test(f.obs)) f.fee = 0; // a equipe fechou sem cobrar entrega
    else if (!fee && f.delivery === false && f.retDepois) f.semTaxa = true; // total bate sem entrega: vem buscar mesmo
    else if (fee) f.warn.push('A equipe falou R$ ' + (f.total / 100).toFixed(2).replace('.', ',') + ', mas os itens dão R$ ' + (pr / 100).toFixed(2).replace('.', ',') + '. Confira.');
  }
  if (f.deal && !f.count && !f.dificil) f.warn.push('Não entendi os itens: escolha os pratos olhando a conversa.');
  if (f.proof) f.warn.push('Mandou foto ou comprovante: confira se o Pix caiu.');
  f.warn = f.warn.filter(function (w, i, a) { return a.indexOf(w) === i; });
  // completo: da para mandar para a cozinha sem ninguem mexer. Se faltar algo, f.falta diz o que
  var q = f.falta = [], ad = String(f.address || ctx.address || '').trim();
  if (f.fee && f.delivery === null) f.delivery = true;
  if (f.delivery !== false && !f.address && ctx.address && f.delivery) { f.address = ad; f.addrOld = true; }
  if (!sum(f.dishes)) q.push('os pratos'); if (f.any) q.push('o sabor do suco'); if (f.audio) q.push('ouvir o áudio'); if (f.dobro) q.push('conferir a quantidade'); if (f.fora) q.push('ver o que não tem hoje'); if (/adicional/.test(f.obs)) q.push('o valor do adicional');
  if (f.said > sum(f.dishes)) q.push('conferir a quantidade'); if (amb) q.push('qual prato é');
  if (f.delivery === null || (f.delivery === false && !f.semTaxa && (loose || f.address))) q.push('se é entrega ou retirada'); if (f.delivery && (f.ref || !/[a-zà-ú]{3}/i.test(f.address))) q.push('o endereço'); if (!f.pay) q.push('o pagamento');
  if (f.delivery && f.fee == null) q.push('a taxa'); if (f.total && f.count && f.total !== pr + (f.fee || 0)) q.push('o total não bate');
  f.ready = !!f.deal && !q.length;
  // sozinho, o robo so manda se a equipe digitou o total, a conta fecha e o cliente seguiu (comprovante no Pix)
  f.auto = f.ready && !f.voz && !!f.total && f.team && (f.pay === 'pix' ? !!f.proof : !!f.ok);
  return f;
}
// a transcricao vem corrida: separa em frases para o leitor de pedidos
function frases(t) { return String(t).replace(/([.!?…]+)\s+/g, '$1\n'); }
var COMIDA = /marmit|suco|frango|carne|mo[ií]d|toscan|calabres|melet|bistec|feij|lingui[cç]|\bovos?\b|zoi[aã]o|macarr|farofa/i;
// audio simples = pedido curto, direto, em que todo o texto faz sentido. Na duvida, nao e simples: a pessoa ouve
var CONFUSO = /\b(sem (?!troco)\S+|pouc\w*|mais|menos|bastante|capricha\w*|outr\w*|numa|nas?|cada|metade|normal|normais|troca\w*|ali[aá]s|verdade|melhor|cancel\w*|peraí|adicion\w*|acrescent\w*|coloca\w*|p[oõ]e|tem|tiver|sempre|ontem|amanh[aã]|feijoada|parmegiana|strogonoff|estrogonofe|costela|peixe|lasanha|coca\w*|refri\w*|guaran\S*|ovos?|zoi\S*|lingui\S*|mistura|quanto|cad[eê] (?!o pix)|marido|mulher|cobr\w*|esquec\w*)(?![\wà-ú])/i;
var SOLTAS = /^(o|a|os|as|um|uma|uns|umas|e|de|do|da|dos|das|com|pra|para|por|me|mim|n[oó]s|eu|a[ií]|l[aá]|aqui|[oó]|[oô]|oi|ol[aá]|opa|fala|bom|boa|dia|tarde|noite|tudo|bem|beleza|t[aá]|tranquilo|favor|obrigad[oa]|valeu|brigad[oa]|deus|aben[cç]oe|vou|vai|ser|querer|quero|queria|gostaria|manda|mandar|mandou|pode|podemos|deixar|deixa|separa|separar|v[eê]|ver|pedir|pedido|marmit\w*|suco|sucos|hoje|ent[aã]o|s[oó]|mesmo|isso|s[aã]o|[eé]|meu|minha|mano|irm[aã]o|amig[oa]|querid[oa]|chefe|pix|dinheiro|cart[aã]o|pagar|pago|no|em|troco|entrega|entregar|retirar|retirada|buscar|j[aá]|ao|cad[eê]|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|meia|d[uú]zia|\d{1,2})$/i;
function simples(voz, ctx) {
  var t = String(voz || '').trim(); if (!t || t.length > 220 || CONFUSO.test(t) || /\d{3}/.test(t)) return false;
  var card = ctx.dishes.map(function (d) { return d.name; }).join(' / ').toLowerCase(), pede = t.toLowerCase(); // o prato falado tem que existir hoje com esse nome
  if ([[/frang\w*\s+assad/, /frango assad/], [/molh/, /molho/], [/bistec/, /bisteca/], [/feij/, /feij/]].some(function (k) { return k[0].test(pede) && !k[1].test(card); })) return false;
  var P = require('./parser'), p = P.parse(frases(t), ctx), any = p.drinks.__any; if (any || p.cancel || p.ambiguous.length || p.extras.length || p.obs || (p.edits && !Object.keys(p.items).length)) return false;
  var n = sum(p.items), s = 0; Object.keys(p.drinks).forEach(function (k) { s += p.drinks[k]; }); if (!n && !s) return false;
  var nomes = ctx.dishes.concat(ctx.drinks).map(function (d) { return d.name; }).join(' ').toLowerCase().split(/\s+/), w = t.toLowerCase().replace(/[^a-zà-ú0-9\s]/g, ' ').split(/\s+/).filter(Boolean), perto = function (x) { return nomes.some(function (y) { return y.slice(0, 5) === x.slice(0, 5); }) || /^(melete|omelet\w*|calabres\w*|toscan\w*|frang\w*|carnes?|mo[ií]d\w*|batat\w*|assad\w*|molho|bistecas?|preto)$/.test(x); };
  if (w.filter(function (x) { return !SOLTAS.test(x) && !perto(x); }).length > 3) return false; // sobrou assunto que nao entendi
  var N = { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 }, q = w.map(function (x) { return N[x] || (/^\d+$/.test(x) ? +x : 0); }).filter(function (x) { return x > 1; }), tot = q.reduce(function (a, b) { return a + b; }, 0);
  var fala = Object.keys(p.items).length + Object.keys(p.drinks).length; if (tot && tot > n + s && !(fala > 1 && q[0] === n && tot === n + tot - q[0])) return false; if (!tot && n + s > fala) return false;
  return !['frango', 'mo[ií]d', 'toscana', 'calabresa', 'melete', 'goiaba', 'manga'].some(function (k) { return (t.toLowerCase().match(new RegExp(k, 'g')) || []).length > 1; }); // falou duas vezes do mesmo prato: pode ser correcao
}
function summary(f, ctx) {
  var l = []; ctx.dishes.forEach(function (d) { if (f.dishes[d.slug]) l.push(f.dishes[d.slug] + 'x ' + d.name); }); ctx.drinks.forEach(function (d) { if (f.drinks[d.slug]) l.push(f.drinks[d.slug] + 'x ' + d.name); });
  (ctx.extras || []).forEach(function (x) { if (f.ext && f.ext[x.slug]) l.push('+ ' + f.ext[x.slug] + 'x ' + x.name + ' (adicional)'); }); if (f.obs) l.push('Obs: ' + f.obs);
  if (f.delivery === true) l.push('Entrega' + (f.address ? ': ' + f.address : ' (falta o endereço)')); if (f.delivery === false) l.push('Retirada'); if (f.pay) l.push(f.pay === 'pix' ? 'Pix' : 'Dinheiro' + (f.change ? ', troco para R$ ' + f.change / 100 : ''));
  return l.join(' · ');
}
// pedido no formato do sistema. A chave e a mesma em qualquer tela e no robo: o mesmo combinado nunca vira dois pedidos
function order(f, phone, name) {
  var it = []; Object.keys(f.dishes).forEach(function (k) { it.push({ kind: 'dish', id: k, qty: f.dishes[k] }); }); Object.keys(f.drinks).forEach(function (k) { it.push({ kind: 'drink', id: k, qty: f.drinks[k] }); });
  return { client_key: key(f, phone), channel: 'whatsapp', is_delivery: !!f.delivery, address: f.delivery ? f.address : '', delivery_fee_cents: f.delivery ? f.fee : null, phone: phone, name: name || f.name || '', pay_method: f.pay, cash_change_for_cents: f.pay === 'dinheiro' && f.change ? f.change : null, items: it, extras: Object.keys(f.ext || {}).map(function (k) { return { id: k, qty: f.ext[k] }; }), notes: [f.obs, f.delivery && f.addrOld ? 'Endereço do cadastro: confirme' : ''].filter(Boolean).join('. ') };
}
function key(f, phone) { return 'cv-' + phone + '-' + f.first; }
module.exports = { simples, frases, build, summary, order, key };
