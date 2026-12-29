'use strict';
const { duvida, partes, quer, OI, DEL } = require('./duvidas');
const { parse, apply, precoExtras, outroFrango } = require('./parser');
const T = require('./taxa');
const brl = (c) => 'R$ ' + (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : c / 100);
const ESN = { 'feijao-preto-bisteca': 'Frijol negro con bistec', 'frango-ao-molho': 'Pollo en salsa', 'carne-moida-batata': 'Carne molida con papa', 'frango-assado': 'Pollo al horno', 'toscana-assada': 'Chorizo toscano al horno', 'omelete': 'Tortilla de huevo', 'calabresa-acebolada': 'Calabresa con cebolla', goiaba: 'Jugo de guayaba', manga: 'Jugo de mango' };
const L = (s, pt, es) => (s.lang === 'es' ? es : pt);
const HUMAN_MUTE_MS = 2 * 3600 * 1000;
// deps.observe: modo observador — nunca silencia o robo (para comparar com o atendimento humano)

// deps: { menu(), createOrder(p), lastOrder(phone), handoff({phone,name,reason,text}), now() }
function makeBot(deps) {
  const S = new Map();
  const fresh = () => ({ items: {}, drinks: {}, delivery: null, address: null, pay: null, change: undefined, name: null, unassigned: 0, obs: '', ext: {}, juice: null });
  const st = (phone) => { if (!S.has(phone)) S.set(phone, { d: fresh(), step: 'idle', fails: 0, mutedUntil: 0, pending: null, amb: [] });
    const s = S.get(phone), now = deps.now();
    if (s.at && now - s.at > 3 * 3600e3) { s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = []; s.fails = 0; s.pixProof = null; s.ck = null; s.known = null; } // conversa antiga nao mistura com pedido novo
    s.at = now; s.nudged = s.warned = false; return s; };
  const reset = (s) => { s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = []; s.fails = 0; s.ck = null; s.known = null; s.addrTry = false; s.edit = null; s.dupP = null; s.swapWait = null; s.opt = null; };
  // qualquer mudanca depois de confirmado: so se o pedido ainda NAO SAIU e se a COZINHA APROVAR.
  // Se ninguem marcar a saida, depois de 90 min ja conta como outro pedido
  const JOIN = (deps.joinMinutes || 90) * 60e3;
  const has = (s) => Object.keys(s.d.items).length + Object.keys(s.d.drinks).length > 0;
  const latest = async (phone) => { try { const o = await deps.lastOrder(phone); return o && o.created_at ? o : null; } catch (e) { return null; } };
  const live = (o) => !!o && ['novo', 'preparando'].includes(o.status);
  // pedido que este cliente fez ha pouco (90 min) e ainda esta na cozinha
  const recent = async (phone) => { const o = await latest(phone); return live(o) && deps.now() - new Date(o.created_at) < 90 * 60e3 ? o : null; };
  const joinable = (o) => live(o) && deps.now() - new Date(o.created_at) < JOIN;
  const clean = (d) => { const x = {}; Object.entries(d).forEach(([k, v]) => { if (k !== '__any') x[k] = v; }); return x; };
  const cartOf = (m, o) => { const c = { items: {}, drinks: {} }; for (const i of o.order_items || []) { const d = m.dishes.find((x) => x.name === i.name), k = m.drinks.find((x) => x.name === i.name); if (d) c.items[d.slug] = (c.items[d.slug] || 0) + i.qty; else if (k) c.drinks[k.slug] = (c.drinks[k.slug] || 0) + i.qty; else return null; } return c; };
  const extDe = (o) => Object.fromEntries((o.extras || []).map((i) => [i.id, i.qty])), extIt = (d) => Object.entries(d.ext || {}).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
  // comeca a mexer num pedido que ja esta na cozinha: o rascunho parte do pedido como ele esta
  function openEdit(m, s, o, p) {
    const c = cartOf(m, o); if (!c) return false;
    s.edit = { id: o.id, number: o.number, status: o.status, paid: !!o.paid, total: o.total_cents, fee: o.fee_pending ? 0 : o.delivery_fee_cents || 0, notes: o.notes || '', req: !!(o.change_state === 'pedido' && o.change_req), delivery: !!o.is_delivery, address: o.address || null, pay: o.pay_method, items: { ...c.items }, drinks: { ...c.drinks }, ext: extDe(o) };
    s.d = { ...fresh(), items: c.items, drinks: c.drinks, ext: extDe(o), delivery: !!o.is_delivery, address: o.address || null, pay: o.pay_method, change: o.pay_method === 'dinheiro' ? o.cash_change_for_cents || 0 : undefined, name: o.customer_name || null };
    if (s.edit.req && !o.change_req.cancel) { // ja tem mudanca esperando a cozinha: a nova soma com ela
      const q = o.change_req, of = (k) => Object.fromEntries((q.items || []).filter((i) => i.kind === k).map((i) => [i.id, i.qty]));
      Object.assign(s.d, { items: of('dish'), drinks: of('drink'), ext: q.extras ? Object.fromEntries(q.extras.map((i) => [i.id, i.qty])) : s.d.ext, delivery: !!q.is_delivery, address: q.address || null, pay: q.pay_method || s.d.pay, obs: q.obs || '' });
      if (s.d.pay === 'dinheiro') s.d.change = q.cash_change_for_cents || 0;
    }
    s.step = 'collecting'; s.pending = null; s.ck = null; if (!p.fix) p.more = true; if (!p.fix) p.only = false; return true;
  }
  function diff(m, s) {
    const e = s.edit, d = s.d, nm = (k) => ((m.dishes.find((x) => x.slug === k) || m.drinks.find((x) => x.slug === k) || (m.extras || []).find((x) => x.slug === k) || {}).name || k), add = [], rem = []; let less = false;
    const cmp = (a, b, dish) => new Set([...Object.keys(a), ...Object.keys(b)]).forEach((k) => { const q = (b[k] || 0) - (a[k] || 0); if (k === '__any' || !q) return; if (q > 0) add.push(`${q}x ${nm(k)}`); else { rem.push(`${-q}x ${nm(k)}`); if (dish) less = true; } });
    cmp(e.items, d.items, true); cmp(e.drinks, d.drinks, false); new Set([...Object.keys(e.ext || {}), ...Object.keys(d.ext || {})]).forEach((k) => { const q = ((d.ext || {})[k] || 0) - ((e.ext || {})[k] || 0), x = (m.extras || []).find((y) => y.slug === k); if (q) (q > 0 ? add : rem).push(`${Math.abs(q)}x adicional ${x ? x.name : k}`); });
    const other = []; if (d.delivery !== e.delivery) other.push(d.delivery ? 'AGORA E ENTREGA: ' + d.address : 'AGORA E RETIRADA'); else if (d.delivery && d.address !== e.address) other.push('ENDERECO NOVO: ' + d.address);
    if (d.pay !== e.pay) other.push(d.pay === 'pix' ? 'AGORA PIX' : 'AGORA DINHEIRO'); if (d.obs) other.push('OBS: ' + d.obs);
    return { add, rem, less, where: d.delivery !== e.delivery || (d.delivery && d.address !== e.address), pay: d.pay !== e.pay, text: [...add.map((x) => '+ ' + x), ...rem.map((x) => 'TIRAR ' + x), ...other].join('; ') };
  }
  const same = (m, d, o) => { const a = {}; Object.entries(d.items).forEach(([k, q]) => { const x = m.dishes.find((y) => y.slug === k); a[x ? x.name : k] = q; }); Object.entries(d.drinks).forEach(([k, q]) => { const x = m.drinks.find((y) => y.slug === k); a[x ? x.name : k] = q; });
    const b = {}; (o.order_items || []).forEach((i) => { b[i.name] = (b[i.name] || 0) + i.qty; }); const ks = Object.keys(a); return ks.length > 0 && ks.length === Object.keys(b).length && ks.every((k) => a[k] === b[k]); };
  const drinkTotal = (n, u, p) => Math.floor(n / 2) * p + (n % 2) * u;

  // resposta da taxa quando a pessoa ja disse o endereco
  const taxaDe = (a) => { const e = a && T.estima(a); return !a ? '' : !e ? (/[a-z]{3}\D*\d/i.test(nt0(a)) ? 'A entrega custa de *R$ 2 a R$ 5*. Eu te falo o valor certo *antes de você pagar*.' : '') : e.taxa ? `Pra esse endereço a entrega fica uns *R$ ${e.taxa / 100}*.` : 'Esse endereço parece longe pra gente. Se quiser, eu vejo com a equipe se dá pra levar. Ou você pode *vir buscar*.'; };
  function summary(m, d, s) {
    const names = Object.fromEntries(m.dishes.map((x) => [x.slug, x]));
    let sub = 0; const lines = [];
    for (const [slug, q] of Object.entries(d.items)) { lines.push(`${q}x ${s.lang === 'es' ? (ESN[slug] || names[slug].name) : names[slug].name}`); sub += q * names[slug].price_cents; }
    let dn = 0;
    for (const [slug, q] of Object.entries(d.drinks)) { const dr = m.drinks.find((x) => x.slug === slug); lines.push(`${q}x ${s.lang === 'es' ? ESN[slug] : dr.name}`); dn += q; }
    for (const [k, q] of Object.entries(d.ext || {})) { const x = (m.extras || []).find((y) => y.slug === k); if (x) { lines.push(`+ ${q}x ${x.name} (adicional)`); sub += q * x.price_cents; } }
    const u = m.drinks[0] ? m.drinks[0].price_cents : 300, p = m.drinks[0] ? m.drinks[0].pair_price_cents : 500;
    return { lines, sub: sub + drinkTotal(dn, u, p) };
  }
  // "amanha (segunda-feira)", "hoje", "segunda-feira"
  const when = (m, s) => { if (!m.next) return ''; const d = L(s, ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'], ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'])[m.next.weekday]; return m.next.in === 0 ? L(s, 'hoje', 'hoy') : m.next.in === 1 ? L(s, 'amanhã', 'mañana') + ` (${d})` : m.next.in > 6 || (m.off || []).length ? `${d}, ${m.next.date}` : d; };
  const OFF = (m, s) => (m.off || []).filter((o) => o.in > (m.open ? 0 : m.next ? m.next.in : 0)).map((o) => L(s, `\nAtenção: *${['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][o.weekday]}, ${o.date}*, não abrimos.`, `\nAtención: el *${o.date}* no abrimos.`)).join('');
  const HOURS = (s) => L(s, 'Atendemos de *segunda a sexta, das 10h30 às 14h30*.', 'Atendemos de *lunes a viernes, de 10h30 a 14h30*.');
  const closedText = (m, s) => L(s, 'Agora estamos fechados. ', 'Ahora estamos cerrados. ') + (m.next ? L(s, `Voltamos *${when(m, s)}, a partir das 10h30*. 😉`, `Volvemos *${when(m, s)}, a partir de las 10h30*. 😉`) : HOURS(s));
  function menuText(m, s) {
    if (!m.open) return closedText(m, s);
    const nm = (d) => (s.lang === 'es' ? (ESN[d.slug] || d.name) : d.name);
    return L(s, '*Hoje tem:*\n', '*Hoy hay:*\n') + m.dishes.map((d) => `• ${nm(d)}${m.sold[d.slug] ? L(s, ' (acabou)', ' (se terminó)') : ''}`).join('\n') + L(s, '\n\nTodas as marmitas são *R$ 10*.', '\n\nTodos los almuerzos cuestan *R$ 10*.');
  }
  // com a loja fechada, entende os pratos do proximo dia
  const cardOf = (m) => (m.open ? m.dishes : (m.next && m.next.items) || []);
  // a conta do que a pessoa falou: "3x Toscana, 2x Frango: R$ 50,00"
  function conta(m, d, s) {
    const items = d.items || {}, drinks = clean(d.drinks || {}), n = Object.keys(items).length + Object.keys(drinks).length;
    if (!n) return d.unassigned ? `${d.unassigned} ${d.unassigned > 1 ? 'marmitas' : 'marmita'}: *${brl(d.unassigned * 1000)}*` : '';
    const x = summary({ ...m, dishes: cardOf(m) }, { items, drinks }, s); return `${x.lines.join(', ')}: *${brl(x.sub)}*`;
  }
  const SOMA = /\b(quanto|qto|qnto|total|valor|custa)\b/;
  const info = (m, s, text, p) => { const i = info0(m, s, text, p); if (i && /^(A entrega custa|Entregamos sim)/.test(i.say || '')) { const x = taxaDe(p.address || s.d.address || (/\d/.test(text) ? text.replace(/^.*\b(?:entrega|taxa|frete)\b/i, '') : '')); if (x) i.say = x; } return i; };
  const info0 = (m, s, text, p) => duvida(text, { m, p, active: s.step !== 'idle', pending: s.pending, HOURS: HOURS(s) + OFF(m, s), closedText: m.open ? '' : closedText(m, s), when: when(m, s), hello: 'oi', menuText: m.open ? menuText(m, s) : '' });
  const HOWTO = (s) => L(s, 'Me fala quais você quer e quantas. Exemplo: _2 frango e 1 omelete_', 'Dime cuáles y cuántos. Ejemplo: _2 pollo y 1 tortilla_');
  const PERSON = (s) => L(s, 'Para falar com uma pessoa, digite *0*.', 'Para hablar con una persona, marca *0*.');
  const ALTER = (s) => { s.opt = null; s.pending = 'alter'; s.step = 'collecting'; return L(s, 'O que você quer mudar? Exemplo: _troca o frango por omelete_', '¿Qué quieres cambiar? Escríbelo a tu manera. Ejemplos:\n_cambia el pollo por tortilla_\n_quita el jugo_'); };
  const list = (s, arr) => { s.opt = {}; return arr.map(([v, t], i) => { s.opt[i + 1] = v; return `*${i + 1}* - ${t}`; }).join('\n'); };

  const hello = (m, s) => { s.opt = m.open ? { 1: '__pedir' } : null; return L(s, 'Oi! Sou o robô do *SÓ 10* 🍱\n\n', '¡Hola! Soy el robot de *SÓ 10* 🍱\n\n') + menuText(m, s) + (m.open ? '\n' + HOWTO(s) + '\n\n' + PERSON(s) : ''); };
  // quanto fica ate aqui, com a entrega pelo mapa quando da
  function quanto(m, s) {
    const d = s.d, e = s.edit, sub = summary(m, { items: d.items, drinks: clean(d.drinks), ext: d.ext }, s).sub, same = e && e.delivery && d.delivery && e.address === d.address && e.fee, est = d.delivery && !same ? T.estima(d.address) : null, fee = same ? e.fee : est && est.taxa ? est.taxa : 0;
    return { sub, tot: sub + fee, fee, certo: !d.delivery || !!same, longe: !!(est && est.longe) };
  }
  const fica = (m, s) => { const q = quanto(m, s); return q.certo ? L(s, `Fica *${brl(q.tot)}*.`, `Son *${brl(q.tot)}*.`) : q.fee ? L(s, `Fica uns *${brl(q.tot)}*, já com a entrega.`, `Son unos *${brl(q.tot)}*, con la entrega.`) : L(s, `Fica *${brl(q.sub)}* mais a entrega`, `Son *${brl(q.sub)}* más la entrega`) + (q.longe ? L(s, '. Esse endereço parece longe. Vou ver com a equipe se dá pra levar.', '. Esa dirección parece lejos: la cocina va a confirmar.') : L(s, ' (R$ 2 a R$ 5).', ' (R$ 2 a R$ 5).')); };
  // "2 marmitas de Frango assado e 1 de Omelete"
  const falado = (m, s) => { const v = Object.entries(s.d.items).map(([k, q], i) => { const n = m.dishes.find((x) => x.slug === k).name; return s.lang === 'es' ? `${q}x ${ESN[k] || n}` : i ? `${q} de ${n}` : `${q} ${q > 1 ? 'marmitas' : 'marmita'} de ${n}`; }); return v.length > 1 ? v.slice(0, -1).join(', ') + L(s, ' e ', ' y ') + v[v.length - 1] : v[0] || anotado(m, s); };
  const anotado = (m, s) => summary(m, { items: s.d.items, drinks: clean(s.d.drinks), ext: s.d.ext }, s).lines.join(', ');

  function ask(m, s) {
    const d = s.d;
    s.opt = null; const nm = (k) => { const x = m.dishes.find((y) => y.slug === k) || m.drinks.find((y) => y.slug === k); return s.lang === 'es' ? ESN[k] || x.name : x.name; }, byName = (k) => (m.dishes.find((y) => y.slug === k) || m.drinks.find((y) => y.slug === k)).name;
    const dishes = (not) => m.dishes.filter((x) => !m.sold[x.slug] && x.slug !== not).map((x) => [x.name, nm(x.slug)]);
    if (s.swapWait) { s.pending = 'swap'; return L(s, `Trocar *${nm(s.swapWait.id)}* por qual?\n`, `¿Cambiar *${nm(s.swapWait.id)}* por cuál?\n`) + list(s, s.swapWait.kind === 'drink' ? m.drinks.filter((x) => x.slug !== s.swapWait.id).map((x) => [x.name, nm(x.slug)]) : dishes(s.swapWait.id)); }
    if (d.which) { s.pending = 'which2'; const ks = Object.keys(d.which.kind === 'dish' ? d.items : d.drinks).filter((k) => k !== '__any' && k !== d.which.id); return L(s, `Qual deles você quer trocar por *${nm(d.which.id)}*?\n`, `¿Cuál cambio por *${nm(d.which.id)}*?\n`) + list(s, ks.map((k) => [byName(k), nm(k)])); }
    if (d.drinks.__any) { s.pending = 'flavor'; return L(s, d.drinks.__any > 1 ? `Qual o sabor dos ${d.drinks.__any} sucos?\n` : 'Qual o sabor do suco?\n', '¿Qué sabor de jugo?\n') + list(s, m.drinks.map((x) => [x.slug, x.slug === 'goiaba' ? L(s, 'Goiaba', 'Guayaba') : x.slug === 'manga' ? L(s, 'Manga', 'Mango') : x.name]).concat(d.drinks.__any === 2 ? [['goiaba e manga', L(s, 'Um de cada', 'Uno de cada')]] : [])); }
    if (d.unassigned && !Object.keys(d.items).length) { s.pending = 'which'; return L(s, d.unassigned > 1 ? `Quais pratos nas ${d.unassigned} marmitas?\n\n` : 'Qual prato?\n\n', `¿Qué platos quieres para los ${d.unassigned} almuerzos? Escribe la cantidad de cada uno.\n`) + (s.menuAt && deps.now() - s.menuAt < 10 * 60e3 ? (d.unassigned > 1 ? L(s, 'Exemplo: _1 frango e 1 omelete_', 'Ejemplo: _1 pollo y 1 tortilla_') : L(s, 'É só escrever o nome.', 'Escribe el nombre.')) : menuText(m, s)); }
    while (s.amb.length) {
      const a = s.amb[0]; const opts = a.options.map((slug) => m.dishes.find((x) => x.slug === slug)).filter(Boolean);
      if (opts.length) { s.pending = 'amb'; return L(s, `Qual "${a.word}" você quer?\n`, `¿Cuál "${a.word}" quieres?\n`) + list(s, opts.map((o) => [(a.qty > 1 ? a.qty + ' ' : '') + o.name, nm(o.slug)])); }
      s.amb.shift();
    }
    if (!Object.keys(d.items).length && !Object.keys(d.drinks).length) { s.pending = null; return HOWTO(s); }
    const cnt = Object.values(d.items).reduce((a, b) => a + b, 0);
    if (d.said > cnt) { s.pending = 'rest'; const l = summary(m, { items: d.items, drinks: {} }, s).lines.join(', '); return L(s, `Você falou ${d.said} marmitas, mas só anotei ${cnt}: ${l}.\nQuais são as outras?\n`, `Dijiste ${d.said} almuerzos, pero anoté ${cnt}: ${l}.\nEscribe qué va en los otros, o marca:\n`) + list(s, [['so isso', L(s, 'É só isso mesmo', 'Es solo eso')]]); }
    const semSuco = m.drinks.length > 0 && cnt > 0 && !Object.keys(d.drinks).length && d.juice !== 'nao' && !s.edit;
    if (semSuco && !d.pay && !(d.delivery && !d.address)) { s.pending = 'juice'; return L(s, `Anotei: *${anotado(m, s)}*. Fica ${brl(summary(m, d, s).sub)}.\n\nQuer suco também? É *R$ 3* cada ou *2 por R$ 5*.\n`, `Anoté: *${anotado(m, s)}*. Son ${brl(summary(m, d, s).sub)}.\n\n¿Quieres jugo? Cuesta *R$ 3* o *2 por R$ 5*.\n`) + list(s, [...[['manga', 'Mango'], ['goiaba', 'Guayaba']].filter(([k]) => m.drinks.some((x) => x.slug === k)).map(([k, es]) => ['1 suco de ' + k, L(s, k[0].toUpperCase() + k.slice(1), es)]), ['sem suco', L(s, 'Sem suco', 'Sin jugo')]]); }
    if (d.delivery === null) { s.pending = 'delivery'; return L(s, 'A gente entrega ou você vem buscar?\n', '¿Entrega o recoger?\n') + list(s, [['entrega', L(s, 'Quero que entregue', 'Entrega a domicilio')], ['retirar', L(s, 'Vou buscar aí', 'Voy a recoger')]]); }
    if (d.delivery && !d.address) { s.pending = 'address'; return L(s, 'Qual o endereço? Me manda *rua, número e bairro*.', 'Escribe la dirección: *calle, número y barrio*.'); }
    if (!d.pay && s.pixProof && deps.now() - s.pixProof < 3 * 3600e3) d.pay = 'pix';
    if (!d.pay) { s.pending = 'pay'; return L(s, 'Pix ou dinheiro?\n', '¿Pix o efectivo?\n') + list(s, [['pix', 'Pix'], ['dinheiro', L(s, 'Dinheiro', 'Efectivo')]]); }
    if (d.pay === 'dinheiro' && d.change === undefined) { s.pending = 'change'; return fica(m, s) + L(s, '\n\nPrecisa de troco? Me fala pra quanto. Exemplo: _50_\n', '\n\n¿Necesitas cambio? Dime para cuánto. Ejemplo: _50_\n') + list(s, [['sem troco', L(s, 'Não preciso', 'No necesito')]]); }
    const { lines } = summary(m, d, s), Qt = quanto(m, s), tot = Qt.tot;
    if (d.pay === 'dinheiro' && d.change > 0 && d.change < tot) { const c = d.change; d.change = undefined; s.pending = 'change'; return L(s, `Seu pedido fica *${brl(tot)}*, então ${brl(c)} não dá.\nVocê vai pagar com quanto?\n`, `El pedido es *${brl(tot)}*, y pediste cambio para ${brl(c)}.\nEscribe el valor del billete, o marca:\n`) + list(s, [['sem troco', L(s, 'Vou pagar certinho', 'No necesito')]]); }
    s.pending = 'confirm'; s.step = 'confirming';
    if (s.edit) {
      const x = diff(m, s), w = (a) => a.join(', ');
      return L(s, `*Mudança no pedido #${s.edit.number}:*\n`, `*Cambio en el pedido #${s.edit.number}:*\n`) + [x.add.length && '➕ ' + w(x.add), x.rem.length && '➖ ' + w(x.rem), x.where && (d.delivery ? '📍 ' + d.address : L(s, '🏠 Você vem buscar', '🏠 Recoger en el mostrador')), x.pay && '💰 ' + (d.pay === 'pix' ? 'Pix' : L(s, 'Dinheiro', 'Efectivo')), d.obs && '📝 ' + d.obs].filter(Boolean).join('\n') +
        L(s, '\n\n*Fica assim:*\n', '\n\n*Queda así:*\n') + lines.map((l) => '• ' + l).join('\n') + `\nTotal: *${brl(Qt.certo ? tot : Qt.sub)}*` + (Qt.certo ? '' : L(s, ' + entrega', ' + entrega')) + (s.edit.paid && tot > s.edit.total ? L(s, ` (falta pagar ${brl(tot - s.edit.total)})`, ` (falta pagar ${brl(tot - s.edit.total)})`) : '') +
        L(s, '\n\n*Está certo?*\n', '\n\n*¿Está bien?*\n') + list(s, [['sim', L(s, 'Sim, pode mudar', 'Sí, pedir a la cocina')], ['nao', L(s, 'Não, deixa como estava', 'No, dejarlo como estaba')]]);
    }
    return L(s, '*Posso mandar pra cozinha?*\n\n', '*¿Lo mando a la cocina?*\n\n') + lines.join('\n') + (d.obs ? '\n📝 ' + d.obs : '') +
      (d.delivery ? L(s, `\n📍 ${d.address}`, `\n📍 ${d.address}`) : L(s, '\n🏠 Você vem buscar', '\n🏠 Vienes a recoger')) +
      (d.pay === 'pix' ? '\n💰 Pix' : L(s, '\n💰 Dinheiro' + (d.change ? `, troco para ${brl(d.change)}` : ', sem troco'), '\n💰 Efectivo' + (d.change ? `, cambio para ${brl(d.change)}` : ', sin cambio'))) +
      '\n\n' + (Qt.certo ? `*Total: ${brl(tot)}*` : Qt.fee ? L(s, `*Total: ${brl(tot)}*, com entrega de ${brl(Qt.fee)}. Se mudar, eu te aviso.`, `*Total: ${brl(tot)}*, con entrega de ${brl(Qt.fee)} (la cocina confirma)`) : fica(m, s)) +
      (semSuco ? L(s, '\n_Sem suco. Se quiser, é só pedir: R$ 3, ou 2 por R$ 5._', '\n_Sin jugo. Si quieres, pídelo: R$ 3, o 2 por R$ 5._') : '') + (d.obs || semSuco || Object.keys(d.ext || {}).length ? '' : L(s, '\n_Quer sem farofa ou com pouco arroz? É só escrever._', '')) + '\n\n' + list(s, [['sim', L(s, 'Sim, pode mandar', 'Sí, envíalo')], ['__alterar', L(s, 'Quero mudar', 'Quiero cambiar')]]);
  }

  const askDup = (s, o) => {
    s.pending = 'addnew'; const min = Math.max(1, Math.round((deps.now() - new Date(o.created_at)) / 60e3));
    return L(s, `Você já fez um pedido igual há ${min} min, o *#${o.number}*.\n`, `Ya hiciste un pedido igual hace ${min} min, el *#${o.number}*.\n`) + list(s, [['nao', L(s, 'Foi repetido, deixa só um', 'Fue repetido, deja solo uno')], ['mais um', L(s, 'Quero mais um igual', 'Quiero otro igual')]]);
  };

  const NAOEND = /\b(quanto|quantos|total|esse aqui|e esse|certo ne|comprovante|chave|paguei|mandei|manda|espera|ja vou|calma|obrigad[oa]|valeu)\b/; // conversa, nao endereco
  function merge(s, p, text) {
    const d = s.d;
    if (s.pending === 'swap' && s.swapWait) { const k = s.swapWait.kind === 'dish' ? p.items : p.drinks, id = Object.keys(k).find((x) => x !== '__any' && x !== s.swapWait.id); if (id) { p.swapFrom = [s.swapWait]; p.swapTo = { id, kind: s.swapWait.kind, qty: s.swapWait.qty }; delete k[id]; s.swapWait = null; } else if (p.no) s.swapWait = null; }
    else if (p.swapFrom.length === 1 && !p.swapTo && !Object.keys(p.swapFrom[0].kind === 'dish' ? p.items : p.drinks).length) { const w = p.swapFrom[0]; if (w.id in d.items || w.id in d.drinks) s.swapWait = w; p.swapFrom = []; }
    if (s.pending === 'which2' && d.which) { const k = d.which.kind === 'dish' ? p.items : p.drinks, all = Object.keys(k).concat(p.swapFrom.map((x) => x.id)), id = all.find((x) => x in (d.which.kind === 'dish' ? d.items : d.drinks)); if (id) { p.swapFrom = [{ id, kind: d.which.kind, qty: 0 }]; p.swapTo = { id: d.which.id, kind: d.which.kind, qty: 0 }; delete k[id]; } delete d.which; }
    if (p.newAddr) { d.delivery = true; d.address = null; }
    if (p.flavorSwap) { const n = Object.values(clean(d.drinks)).reduce((a, b) => a + b, 0); d.drinks = { __any: n || 1 }; }
    if (p.drinks.__any && !p.more && Object.values(clean(d.drinks)).reduce((a, b) => a + b, 0) >= p.drinks.__any) delete p.drinks.__any; // "e 1 suco" repetido
    // "Ali na Dario Ribeiro 560" quando a pergunta era entrega ou retirada: e entrega nesse endereco
    if (s.step === 'collecting' && has(s) && d.delivery === null && p.delivery === null && !p.address && !p.hasOrderData && !p.pay && !p.edits && !p.obs && p.change === undefined && !/\?/.test(text) && !/\d\s*(h\b|hs\b|hora|min|reais|:)|\b(balc[aã]o|dinheiro|m[aã]o|local|hoje|cart[aã]o)\b/i.test(text)) {
      const a = text.trim().match(/^(?:(?:[eé]|eh|ali|aqui|moro|fica|estou|to|t[oô]|pra|para|perto)\s+)*(?:na|no)\s+([a-zà-ú]{3,}[\s\S]{2,120})$/i) || text.trim().match(/^([a-zà-ú]{4,}(?:\s+[a-zà-ú.]{2,})+[\s,]+(?:n[ºo°.]*\s*)?\d{1,5}\b[\s\S]{0,60})$/i);
      if (a) { d.delivery = true; s.pending = 'address'; text = a[1]; }
    }
    if (s.pending === 'address' && !p.address && text.trim().length >= (s.addrTry ? 1 : 5) && !/\?{2,}/.test(text) && !NAOEND.test(nt0(text)) && !p.yes && !p.no && !p.hasOrderData && !p.edits && !p.obs && !p.pay && !/\?\s*$/.test(text) && !/\b(marmitas?|marmitex|manda so|so isso)\b/i.test(nt0(text))) { const t = text.trim().replace(/[\s,]*\bpor favor\b[.!]*/ig, '').replace(/\s*\n\s*/g, ', '); if (/\d|s\/n|sem numero/i.test(t) || s.addrTry) { p.address = (s.addrTry && s.addrTry !== true ? s.addrTry + ', ' : '') + t; s.addrTry = false; } else s.addrTry = t; }
    else if (d.address && !p.address && !p.hasOrderData && /\b(ap|apto|apartamento|bloco|casa|portao|fundos|referencia|perto|em frente|ao lado|n[uú]mero|complemento|torre|bl|quadra|lote|andar|sala|condom[ií]nio|galp[aã]o)(?![\wà-ú])/i.test(text) && !/\?/.test(text)) d.address = (d.address + ', ' + text.replace(/^\s*(sim|ok|isso|certo)[\s,.!]*/i, '').trim()).slice(0, 190);
    if (s.pending === 'flavor') {
      const g = /goiaba|guayaba/i.test(text), mg = /manga|mango/i.test(text);
      if (g || mg) { const q = d.drinks.__any || 1; delete d.drinks.__any; if (g) d.drinks.goiaba = (d.drinks.goiaba || 0) + (mg ? 1 : q); if (mg) d.drinks.manga = (d.drinks.manga || 0) + (g ? 1 : q); p.drinks = {}; }
    }
    if (s.pending === 'change' && p.change === undefined) { const n = text.match(/(\d{1,3})/); if (n) p.change = +n[1] * 100; }
    if (s.pending === 'change' && p.change === undefined && p.no) p.change = 0;
    if (s.pending === 'rest' && /\b(so isso|solo eso|so essas?|so esses?)\b/i.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) d.said = 0;
    if (s.pending === 'pay' && !p.pay) { if (/pix/i.test(text)) p.pay = 'pix'; }
    if (s.amb.length && Object.keys(p.items).length) s.amb.shift();
    if (s.pending === 'rest' && Object.keys(p.items).length) p.more = true; // esta completando as que faltavam
    if (d.unassigned > 1 && !p.said && !Object.keys(d.items).length) { // "5 marmitas" ... "de frango": sao as 5
      const ks = Object.keys(p.items), n = ks.reduce((a, k) => a + p.items[k], 0); if (ks.length === 1 && p.solto && p.solto[ks[0]]) p.all = ks[0]; else if (ks.length && n < d.unassigned && !p.all) { d.said = d.unassigned; }
    }
    if (p.all && d.unassigned && !d.said) p.said = d.unassigned;
    apply(d, p); if (p.all) d.said = 0; if (p.drinks.__any) d.drinks.__any = p.drinks.__any;
    if (p.said && !p.all) d.said = p.said;
    if (p.obs && !d.obs.includes(p.obs)) d.obs = (d.obs ? d.obs + ', ' : '') + p.obs;
    if (p.semExt) { d.ext = {}; d.obs = d.obs.split(', ').filter((x) => !/adicional/.test(x)).join(', '); }
    Object.entries(p.ext || {}).forEach(([k, q]) => { d.ext[k] = (d.ext[k] || 0) + q; });
    if (p.unassigned) { const c = Object.values(d.items).reduce((a, b) => a + b, 0); if (c) d.said = p.more ? c + p.unassigned : Math.max(p.unassigned, 0); else d.unassigned = p.unassigned; }
    if (p.ambiguous.length && !Object.keys(p.items).length) s.amb = s.amb.concat(p.ambiguous);
    if (p.delivery !== null) d.delivery = p.delivery;
    if (p.address) { d.address = p.address; if (d.delivery === null || (d.delivery === false && p.delivery === null && /\d/.test(p.address))) d.delivery = true; } // disse que buscava e depois mandou o endereco: e entrega
    if (p.pay) d.pay = p.pay;
    if (p.change !== undefined) d.change = p.change;
    if (p.name) d.name = p.name;
    if (Object.keys(d.items).length) d.unassigned = 0;
  }

  function validate(m, d, e) {
    for (const slug of Object.keys(d.items)) if (m.sold[slug] && d.items[slug] > (e && e.items[slug] || 0)) return { sold: slug };
    if (Object.values(d.items).reduce((a, b) => a + b, 0) >= 15) return { big: true };
    return null;
  }

  // suco marcado como "acabou": as frases prontas mudam sozinhas
  function falaSuco(t, m) {
    const n = m.drinks.map((x) => x.slug);
    if (n.length) return t.replace(/\*goiaba\* e \*manga\*/g, `*${n[0]}*`).replace('Temos manga e goiaba.', `Hoje só tem de ${n[0]}.`);
    return t.replace(/Temos suco de \*goiaba\* e \*manga\*[^\n]*?2 por R\$ 5\*\./g, 'Os sucos acabaram hoje.').replace(/\n\nSe quiser suco também[^\n]*/g, '').replace(/\n_Sem suco\. Se quiser[^\n]*/g, '');
  }
  // o numero so vale para a pergunta que acabou de ser mostrada
  // jeito que o cliente escreve de verdade -> jeito que o robo entende. Devolve outra mensagem, uma resposta pronta ou nada
  const CARDQ = /\b(trabalhand\w*|o ?q(ue)? (temos|tem|sobrou)|tem o ?q(ue)?|(temos|tem) (almoco|comida|marmita)( ainda| hoje)?|hoje tem ou|cheguei tarde|ainda tem( comida| almoco| marmita)?$)/; // so vale quando o resto nao entendeu
  const OLA = /^(boa+|bom|bo|oi+e?|ola|salve|opa|eai|e ai|fala)( (boa+|dia+|di|tard\w{0,2}|noit\w{0,2}|meu|minha|amig[oa]|irmao|mano|chefe|querid[oa]|bom|patrao|parceiro|tudo|bem))*$/;
  async function prepara(b) {
    const s = st(b.phone), now = deps.now(), kind = b.kind || 'text'; if (b.fromMe || now < s.mutedUntil || !b.text) return null;
    const m = await deps.menu(); if (!m.open) return null; const pz = (t) => parse(t, { dishes: cardOf(m), drinks: m.drinks, extras: m.extras });
    if (kind === 'image' || kind === 'document') { // foto com o pedido escrito na legenda
      const p = pz(b.text); return !has(s) && Object.keys(p.items).length && !p.question ? { ...b, kind: 'text' } : null;
    }
    if (kind !== 'text') return null; const nt = nt0(b.text).replace(/[^a-z0-9: ]/g, ' ').replace(/\s+/g, ' ').trim(), p = pz(b.text);
    if (s.sug && (now - s.sugAt > 15 * 60e3 || p.hasOrderData && Object.keys(p.items).length)) s.sug = null;
    if (s.sug && !has(s)) { // "Tem toscana?" "Tem sim, quantos?" "Vou querer uma"
      const d = m.dishes.find((x) => x.slug === s.sug), q = !/\d:\d|\d ?(h|hs|horas?|reais|min)\b|\d{3}/.test(nt) && /(?:^|\s)(uma?|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|[1-9]\d?)(?=\s|$)/.exec(nt), sim = /^(sim|quero|vou querer|vo querer|pode ser|pode mandar|pode|isso|manda|separa)( sim)?( por favor| pfv| pf)?$/.test(nt);
      if (d && !m.sold[d.slug] && nt.split(' ').length <= 12 && (q || sim) && !/\b(suco|sucos|nao)\b/.test(nt)) { s.sug = null; return { ...b, text: (q ? q[1] : '1') + ' ' + d.name + (/\b(entreg\w*|traz\w*)\b/.test(nt) ? '\npara entregar' : /\b(retir\w*|buscar|pegar)\b/.test(nt) ? '\nvou retirar' : '') }; }
    }
    if (!has(s) && /^(de nada|por nada|disponha|boas? vendas?|bom trabalho|bom descanso)( .{0,25})?$/.test(nt)) return { replies: [] };
    if (/^juice/.test(s.pending || '') && has(s) && /^(blz|beleza|demorou|ta bom|tranquilo|show|fechou|pode mandar|manda|so|so ela|caprichad[oa])$/.test(nt)) return { ...b, text: 'sem suco' };
    if (s.pending === 'confirm' && has(s) && s.pixProof && s.d.pay === 'pix' && /^((feito|isso|ta bom|certo|blz|beleza|ok|de nada|pronto|paguei|mandei|obg|obgd[oa]|obrigad[oa]|valeu|boas? vendas?)\s*)+$/.test(nt)) return { ...b, text: 'sim' }; // viu o resumo, pagou e disse "feito"
    if (s.step !== 'idle' && has(s) && /^((fica|ficou|deu|da) (quanto|quantos|qto)( tudo| no total)?|no total)$/.test(nt)) return { ...b, text: 'quanto fica' };
    return null;
  }
  async function onMessage(b) {
    const pr = await prepara(b); if (pr && pr.replies) return pr; const res = await answer(pr || b), s = S.get(b.phone), semS = res && res.replies && res.replies.some((r) => /suco|goiaba|manga/i.test(r)) ? await deps.menu() : null;
    if (semS && (semS.drinksOff || []).length) res.replies = res.replies.map((r) => falaSuco(r, semS));
    const last = res && res.replies && res.replies[res.replies.length - 1];
    { const q = s && last && /Tem sim: \*([^*,]+)\*[\s\S]*Quantos você quer/.exec(last), mm = q && await deps.menu(), d = mm && mm.dishes.find((x) => x.name === q[1]); if (d) { s.sug = d.slug; s.sugAt = deps.now(); } }
    if (s && last && !/\*1\* - /.test(last)) s.opt = null;
    if (s && (res && res.replies || []).some((r) => /\*(Hoje tem|Hoy hay):\*/.test(r))) s.menuAt = deps.now();
    return res;
  }
  const AUTOMSG = /em breve (te |lhe |vamos |iremos |voce )?\w*(atend|retorn|respond)|deixe (seu|o seu) nome|agradece(mos)? (o |a )?(seu|sua) (contato|mensagem)|mensagem automatica|\bcomunicado\b[\s\S]*(recesso|ferias|fechad)/;
  const PAPO = /^(?=.*\b(natal|ano novo|reveillon|churrasco|de boa|na paz|tmj|tranquilo|kk+|rsrs+|(ha){2,}\w*|meu querido)\b)(?!.*\b(marmitas?|pix|dinheiro|entrega\w*|retir\w*|rua|suco|frango|omelete|toscana|calabresa|carne|bisteca|cardapio|abre\w*|abert\w*|atende\w*|funciona\w*|quanto|horas?|fecha\w*|vai ter|troco|pedido|quero|queria|cancel\w*|hoje tem|cheguei tarde|almoco)\b)[a-z ]+$/;
  const nt0 = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  async function answer({ phone, name, text = '', kind = 'text', fromMe = false }, split = false) {
    const s = st(phone), now = deps.now();
    if (fromMe) { if (!deps.observe) { s.mutedUntil = now + HUMAN_MUTE_MS; s.byHand = false; reset(s); } return { replies: [] }; } // a equipe assumiu: o pedido pela metade fica com ela
    const muted = now < s.mutedUntil; if (muted && (!s.byHand || kind !== 'text')) return { replies: [] }; // chamou a equipe e ninguem assumiu ainda: continua tirando duvidas
    // menu: "1", "1)", "1 - sim", 1️⃣ valem a opcao da ultima pergunta; 0 chama uma pessoa
    let digit = null;
    if (kind === 'text') {
      const ls = text.replace(/[\uFE0F\u20E3]/g, '').split('\n').map((x) => x.trim()).filter(Boolean), g = ls[0] && /^(?:op[cç][aã]o |n[uú]mero )?(\d)(?:\s*[-.):]*\s*(?:sim|n[aã]o|pix|dinheiro|entrega|retirar|goiaba|manga|s[ií])?)?$/i.exec(ls[0]);
      if (g) {
        digit = +g[1]; const rest = ls.slice(1).filter((x) => x !== ls[0]).join('\n');
        if (s.opt && s.opt[digit]) { text = s.opt[digit] + (rest ? '\n' + rest : ''); digit = rest ? null : digit; }
        else if (digit === 0 && s.pending === 'change') text = 'sem troco';
        else if (digit === 0) text = 'atendente';
        else if (!rest && s.opt && s.pending !== 'change') digit = -1;
      }
      s.audio = 0;
    }
    const hand = async (reason, msg) => {
      await deps.handoff({ phone, name, reason, text });
      if (!deps.observe) { s.mutedUntil = now + HUMAN_MUTE_MS; s.byHand = true; } reset(s);
      return { replies: [msg || L(s, 'Certo! Chamei uma pessoa da equipe. Ela vai te responder por aqui. 🙏', '¡Listo! Llamé a una persona del equipo. Te responde por aquí. 🙏')], handoff: reason };
    };
    if (kind === 'image' || kind === 'document') {
      const o = has(s) ? null : await recent(phone); if (!o) s.pixProof = now;
      await deps.handoff({ phone, name, reason: (o ? `Pedido #${o.number}: ` : '') + 'Imagem/comprovante recebido (conferir o Pix)', text });
      if (o) return { replies: [L(s, `Recebi, obrigado! 🙏 Já vamos conferir o Pix do pedido *#${o.number}*.`, `¡Recibido! 🙏 El equipo va a verificar el Pix del pedido *#${o.number}*.`)], handoff: 'comprovante' };
      if (has(s)) { const mm = await deps.menu(); if (mm.open && !s.edit && /^juice/.test(s.pending || '')) s.d.juice = 'nao'; if (mm.open && !s.edit && !s.d.pay) s.d.pay = 'pix'; if (mm.open) return { replies: [L(s, 'Recebi a foto! 🙏 A equipe já vai ver.\n\n', '¡Recibí la imagen! 🙏 El equipo la va a verificar.\n\n') + ask(mm, s)], handoff: 'comprovante' }; }
      return { replies: [L(s, 'Recebi, obrigado! 🙏 Já vamos conferir o Pix. Agora me fala o que você quer pedir.', '¡Recibí tu comprobante, gracias! 🙏 El equipo va a verificar el Pix. Ahora dime qué quieres pedir.')], handoff: 'comprovante' };
    }
    if (kind === 'figurinha' || (kind === 'text' && text.trim() && !/[\p{L}\p{N}?]|\u{1F44D}|\u{1F44C}|\u2705/u.test(text))) return { replies: [] }; // so emoji
    if (kind === 'localizacao') return { replies: [L(s, 'Recebi a localização 📍 Me escreve também a *rua, número e bairro*, pra gente não errar.', 'Recibí la ubicación 📍 Escríbeme también la *calle, número y barrio*, para que salga bien.')] };
    if (kind !== 'text') { // audio e video: primeiro pede para escrever; se insistir, chama uma pessoa
      if (s.audio && now - (s.audioAt || 0) < 20e3) return { replies: [] }; // varios audios de uma vez: ele ainda nem leu o pedido para escrever
      s.audioAt = now; s.audio = (s.audio || 0) + 1; const what = kind === 'audio' ? 'áudio' : kind;
      if (s.audio >= 2) return hand('Mensagem de ' + what, L(s, 'Tudo bem! Chamei uma pessoa da equipe para te ouvir. Ela responde por aqui. 🙏', '¡Está bien! Llamé a una persona del equipo para escucharte. Responde por aquí. 🙏'));
      const mm = await deps.menu(), on = s.step !== 'idle' && mm.open;
      if (!mm.open) return { replies: [L(s, `🤖 Sou um robô e só entendo mensagem *escrita*. `, '🤖 Soy un robot y no puedo escuchar audios. ') + closedText(mm, s)] };
      return { replies: [L(s, `🤖 Sou um robô e só entendo mensagem *escrita*. Escreve pra mim, por favor?\n\n`, '🤖 Soy un robot y no puedo escuchar audios. ¿Puedes escribirlo, por favor?\n\n') + (on ? ask(mm, s) : HOWTO(s))] };
    }
    const m = await deps.menu();
    if (muted) { const d = info(m, s, text, parse(text, { dishes: cardOf(m), drinks: m.drinks, extras: m.extras })); return { replies: d && d.say && !d.team && !d.full && !d.fech ? [d.say] : [] }; }
    if (digit === -1 && m.open) return { replies: [L(s, 'Responde só com o número:\n\n', 'Marca solo uno de estos números:\n\n') + (s.pending === 'addnew' ? askDup(s, s.known) : s.step === 'idle' ? hello(m, s) : ask(m, s))] };
    if (digit > 0 && !s.opt && m.open && s.pending === 'confirm') return { replies: [ask(m, s)] };
    if (m.open && !s.edit && /\b(sem|n[aã]o quero|sin) (sucos?|jugos?)\b/i.test(text) && !Object.keys(s.d.drinks).length) { s.d.juice = 'nao'; text = text.replace(/,?\s*\b(e |mas )?(sem|n[aã]o quero|sin) (sucos?|jugos?)\b/i, '').replace(/^[\s,.;]+/, ''); if (!/[a-z0-9]/i.test(text) && has(s)) return { replies: [ask(m, s)] }; }
    if (m.open && /^juice/.test(s.pending || '') && has(s)) {
      const x = nt0(text).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(), nao = /^(nao|n|no|so isso|somente isso|so a marmita|so as marmitas|nada|nao precisa|dispenso|solo eso|fecho+|fechado|fechou|pode fechar)( quero)?( nao)?( mesmo| so isso| obrigad[oa]| obg| brigad[oa]| valeu| gracias)*$/.test(x), sim = /^(sim|s|si|isso|pode|pode sim|pode confirmar|confirma|ok|quero|quero sim|claro|aceito|pode ser|sim quero|quero suco|sim pode|certo|correto)( por favor| obrigad[oa])?$/.test(x);
      if (s.pending === 'juice2' && nao) return { replies: [ALTER(s)] };
      if (nao || (sim && s.pending === 'juice2' && !/suco|quero/.test(x))) { s.d.juice = 'nao'; s.step = 'collecting'; return { replies: [ask(m, s)] }; }
      if (sim) { s.d.drinks = { __any: 1 }; return { replies: [ask(m, s)] }; }
    }
    if (AUTOMSG.test(nt0(text))) return { replies: [] }; // resposta automatica de outra empresa
    if (PAPO.test(nt0(text).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim())) return { replies: [] }; // conversa fiada: nao repete a pergunta
    if (s.step !== 'idle' && has(s) && m.open && /^(muito )?(obrigad[oa]|obg|brigad[oa]|valeu|vlw|agradeco|gracias)( (moca|moco|amigo|amiga|querida|querido|viu))?$/.test(nt0(text).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim())) {
      if (s.pending === 'confirm' && s.pixProof && s.d.pay === 'pix') text = 'sim'; // viu o resumo, pagou e agradeceu: fechou
      else return { replies: [] };
    }
    text = text.replace(/\b(queria|quero|gostaria de) saber( se)?\b/gi, '').trim() || text;
    const P = split || text.startsWith('__') ? [] : partes(text);
    if (P.length > 1) {
      const says = [], rest = [];
      for (const t of P) {
        const pc = parse(t, { dishes: cardOf(m), drinks: m.drinks }), juice = Object.keys(pc.drinks).length && !Object.keys(pc.items).length && !pc.unassigned && !/\d|\bquero\b/.test(t), cart = Object.keys(pc.items).length || (Object.keys(pc.drinks).length && !juice) || pc.unassigned;
        const i = quer(t) && !cart && !/\d{2}/.test(pc.address || '') && !(pc.pay && /\b(posso|pode|vou)\b/i.test(t)) ? duvida(t, { m, p: juice ? { ...pc, question: true } : pc, active: false, HOURS: HOURS(s) + OFF(m, s), closedText: m.open ? '' : closedText(m, s), when: when(m, s), hello: 'oi', menuText: m.open ? menuText(m, s) : '' }) : null;
        if (i && i.say && !i.fech) { const v = i.full ? menuText(m, s) : i.say; if (!says.includes(v) && !(/^A entrega custa/.test(v) && says.some((y) => /^Entregamos sim/.test(y)))) says.push(v); } else rest.push(t);
      }
      const left = rest.filter((t) => !OI(t)).join('\n'), pr = left ? parse(left, { dishes: cardOf(m), drinks: m.drinks }) : null;
      if (says.length) {
        const goes = left && (s.step !== 'idle' || pr.hasOrderData || pr.address || pr.pay || pr.delivery !== null || pr.wantsHuman || pr.special || pr.otherDay || pr.cancel || pr.edits || pr.status);
        const total = pr && pr.hasOrderData && !pr.question && SOMA.test(nt0(text)) && !SOMA.test(nt0(left)) ? '\nquanto fica' : '', say = says.filter((x) => !(total && /^Todas as nossas marmitas/.test(x)));
        const res = goes ? await answer({ phone, name, text: left + total, kind }, true) : { replies: s.step !== 'idle' && m.open ? [ask(m, s)] : [] };
        const fim = /Quer suco também/.test(res.replies[0] || '') ? say.filter((x) => !/^Temos suco/.test(x)) : say;
        return { ...res, replies: [[...fim, ...res.replies.slice(0, 1)].join('\n\n'), ...res.replies.slice(1)].filter(Boolean) };
      }
    }
    if (text.startsWith('__pedir')) { s.opt = null; return { replies: [m.open ? HOWTO(s) : menuText(m, s)] }; }
    if (text === '__alterar') return { replies: [ALTER(s)] };
    if (text.startsWith('__alterar')) text = text.slice(10);
    { // "Hoje vamos de carne moida / Lucas: carne moida": a lista por nome e que vale
      const l = text.split('\n').filter((x) => x.trim()), dito = (x) => Object.keys(parse(x, { dishes: cardOf(m), drinks: m.drinks }).items), nomes = l.filter((x) => /^\s*[A-Za-zÀ-ÿ]{2,15}( [A-Za-zÀ-ÿ]{2,15})?\s*:\s*\S/.test(x) && dito(x).length), tem = nomes.flatMap(dito);
      if (nomes.length) text = l.filter((x) => { const i = dito(x); return nomes.includes(x) || !/\b(vamos|vou|iremos|vai ser)\b/i.test(x) || /\d/.test(x) || !i.length || !i.every((k) => tem.includes(k)); }).join('\n');
    }
    const p = parse(text, { dishes: cardOf(m), drinks: m.drinks, extras: m.extras });
    if (s.step !== 'idle' && has(s) && !p.hasOrderData && !p.address && !p.pay && !p.obs && /\b(avisa\w*|me liga\w*|interfone|campainha|port[aã]o|casa (?:[eé]|fica)|port[aã]ria|toca\w*)\b/i.test(text) && !/\?/.test(text)) p.obs = text.replace(/\s+/g, ' ').trim().slice(0, 120); // recado para o motoboy
    const nt = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/\b(paguei|ja paguei|pagamento feito|fiz o pix|pix feito|enviei o pix|mandei o pix|comprovante|ya pague|pague|hice el pix|ya hice el pago|transferi)\b/.test(nt)) {
      const o = has(s) || p.hasOrderData ? null : await recent(phone); if (!o) s.pixProof = now;
      if (o) { await deps.handoff({ phone, name, reason: `Pedido #${o.number}: cliente diz que pagou o Pix (conferir)`, text }); return { replies: [L(s, `Obrigado! 🙏 Já vamos conferir o Pix do pedido *#${o.number}*.`, `¡Gracias! 🙏 El equipo va a verificar el Pix del pedido *#${o.number}*.`)], handoff: 'comprovante' }; }
      if (!p.hasOrderData && !has(s)) {
        await deps.handoff({ phone, name, reason: 'Cliente diz que pagou o Pix (conferir)', text });
        s.lang = p.es ? 'es' : s.lang;
        return { replies: [L(s, 'Obrigado! 🙏 Já vamos conferir o Pix. Agora me fala o que você quer pedir.', '¡Gracias! 🙏 El equipo va a verificar el Pix. Ahora dime qué quieres pedir.')], handoff: 'comprovante' };
      }
    }
    if (p.es) s.lang = 'es'; else if (/\b(voce|obrigad[oa]|quero|marmita|dinheiro|oi|ola)\b/i.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) s.lang = 'pt';

    const LATER = m.open ? '' : closedText(m, s);
    if (p.wantsHuman) return hand('Cliente pediu atendente', m.open ? null : L(s, 'Avisei a equipe. ', 'Avisé al equipo. ') + LATER);
    const soma = SOMA.test(nt) && !/quanto tempo|quantas pessoas/.test(nt);
    if (soma && m.open && s.step !== 'idle' && has(s) && !p.hasOrderData && !/entrega|taxa|frete/.test(nt)) { const prox = ask(m, s); return { replies: [(/^(juice|change|confirm)$/.test(s.pending || '') ? '' : conta(m, s.d, s) + (s.d.delivery === false ? '.' : ', fora a entrega.') + '\n\n') + prox] }; }
    const inf = info(m, s, text, p);
    if (inf && inf.team) {
      if (inf.stop) return hand(inf.team, m.open ? null : 'Avisei a equipe, que te responde por aqui. ' + LATER);
      await deps.handoff({ phone, name, reason: inf.team, text }); return { replies: ['Boa pergunta! Vou confirmar com a equipe e já te respondem. ' + (m.open ? 'Enquanto isso, pode ir mandando o pedido. 😉' : LATER)], handoff: 'pergunta' };
    }
    if (inf) {
      s.fails = 0; if (!m.open) s.closedAt = now; if (inf.full) return { replies: [hello(m, s)] };
      return { replies: [inf.say + (s.step !== 'idle' && m.open ? '\n\n' + ask(m, s) : '')] };
    }
    if (p.otherDay) return hand('Pedido para OUTRO DIA');
    if (p.special) return hand('Pedido especial: ' + text.slice(0, 120));
    if (p.cancel && s.edit) return hand('QUER CANCELAR o pedido #' + s.edit.number + ' (estava alterando)', L(s, `Vou avisar a equipe agora sobre o pedido *#${s.edit.number}* e já te respondem por aqui. 🙏`, `Aviso al equipo ahora sobre el pedido *#${s.edit.number}* y te responden por aquí. 🙏`));
    if (p.cancel && s.step !== 'idle') { reset(s); return { replies: [L(s, 'Pedido cancelado. Quando quiser pedir de novo é só chamar! 👍', 'Pedido cancelado. ¡Cuando quieras pedir de nuevo, solo escríbenos! 👍')] }; }
    const acabou = (m.drinksOff || []).filter((x) => new RegExp('\\b' + x.slug + '\\b').test(nt)), pedeSuco = m.open && ((m.drinksOff || []).length && (acabou.length || (!m.drinks.length && p.drinks.__any)));
    if (pedeSuco) delete p.drinks.__any;
    let pre = pedeSuco ? (m.drinks.length ? `Suco de *${acabou[0].slug}* acabou hoje 😕 Só temos de *${m.drinks[0].slug}*.\n\n` : 'Os sucos acabaram hoje 😕\n\n') : p.card ? L(s, 'Aqui a gente só aceita *Pix* ou *dinheiro*, tá? 😉\n\n', 'Aquí solo aceptamos *Pix* o *efectivo*. 😉\n\n') : '';
    if (p.card && !p.hasOrderData && s.step === 'idle') return { replies: [L(s, 'Aqui a gente só aceita *Pix* ou *dinheiro*, tudo bem?', 'Aquí solo aceptamos *Pix* o *efectivo*, ¿está bien?')] };
    if (/^(tudo (em paz|bem|certo|joia|otimo)|eu que agradeco|imagina|amem|igualmente|bom trabalho|deus abencoe)\b[a-z ]*$/.test(nt.replace(/[^a-z ]/g, '').trim()) && !p.hasOrderData && !p.pay) return { replies: [] }; // so conversa: nao repete a pergunta
    if (p.status && !p.hasOrderData) {
      const o = await deps.lastOrder(phone);
      if (!o && !has(s) && /deu certo|confirm|entrou|caiu|registr|receb/.test(nt)) return hand('Cliente pergunta se o pedido entrou: ' + text.slice(0, 100), L(s, 'Não achei pedido no seu número. Chamei uma pessoa da equipe para conferir. 🙏', 'No encontré un pedido con tu número. Llamé a una persona del equipo para revisar. 🙏'));
      if (o) { const T = s.lang === 'es' ? { novo: 'en la cocina', preparando: 'en la cocina', pronto: 'listo' + (o.is_delivery ? ', ya sale a entrega' : ', puedes recogerlo'), em_entrega: 'en camino', entregue: 'entregado', cancelado: 'cancelado' } : { novo: 'na cozinha', preparando: 'na cozinha', pronto: 'pronto' + (o.is_delivery ? ', já já sai para entrega' : ', pode retirar'), em_entrega: 'a caminho', entregue: 'entregue', cancelado: 'cancelado' }; return { replies: [L(s, `Seu pedido *#${o.number}*${(o.order_items || []).length ? ' (' + o.order_items.map((i) => `${i.qty}x ${i.name}`).join(', ') + ')' : ''} está ${T[o.status] || o.status}.`, `Tu pedido *#${o.number}* está ${T[o.status] || o.status}.`) + (o.pay_method === 'pix' && !o.paid ? L(s, '\nO Pix ainda não apareceu aqui.', '\nTodavía no identificamos el Pix.') : '')] }; }
    }
    const active = s.step !== 'idle';
    p.newAddr = !p.address && /\b(muda|mudar|troca|trocar|errei|errado|corrig\w*|altera|alterar|outro)\b.*\b(endereco|entrega)\b|\bendereco (errado|novo)\b/.test(nt);
    const moves = p.newAddr || p.edits || p.address || p.pay || p.change !== undefined || p.delivery !== null || p.obs;
    if (p.status && !p.hasOrderData && !active && m.open) { await deps.handoff({ phone, name, reason: 'Pergunta sobre prazo de entrega', text }); return { replies: [L(s, 'Vou confirmar o tempo com a cozinha e já te falo. Se quiser, já pode ir mandando o pedido. 😉', 'Confirmo el tiempo con la cocina y te aviso. Si quieres, ya puedes enviar tu pedido. 😉')], handoff: 'pergunta' }; }
    if (p.question && m.open && !p.address && (p.hasOrderData || p.edits)) { // "tem suco?", "ainda tem frango?" e pergunta, nao pedido
      const ds = Object.keys(p.items), sk = ds.filter((k) => m.sold[k]), nm = (k) => m.dishes.find((x) => x.slug === k).name, again = active ? '\n\n' + ask(m, s) : '';
      const juice = Object.keys(p.drinks).length ? L(s, 'Temos suco de *goiaba* e *manga*: *R$ 3* cada ou *2 por R$ 5*.', 'Tenemos jugo de *guayaba* y *mango*: *R$ 3* o *2 por R$ 5*.') : '';
      if (ds.length || juice) return { replies: [[ds.length ? (sk.length ? L(s, `*${nm(sk[0])}* acabou hoje.`, `*${nm(sk[0])}* se terminó hoy.`) : L(s, `Tem sim: *${ds.map(nm).join(', ')}*. A marmita é R$ 10.`, `Sí hay: *${ds.map(nm).join(', ')}*. El almuerzo cuesta R$ 10.`)) : '', juice].filter(Boolean).join('\n') + (again || L(s, ' Quantos você quer?', ' ¿Cuántos quieres?'))] };
    }
    if (p.hold && !p.hasOrderData && active) s.hold = now;
    if (p.hold && !p.hasOrderData && active) return { replies: [L(s, 'Sem pressa! 😉 Me chama quando decidir.', '¡Sin prisa! 😉 Nada va a la cocina hasta que confirmes.')] };
    // mandou o mesmo pedido de novo
    let entered = false;
    if (s.pending === 'addnew') {
      const o = s.known;
      if (/\b(mais um|mais 1|outro|outra|igual|novo|otro|uno mas)\b/.test(nt) || p.yes) {
        const q = s.dupP, now2 = await latest(phone); reset(s);
        if (joinable(now2) && openEdit(m, s, now2, q)) { q.more = true; Object.assign(p, q, { yes: false, no: false, saidYes: false }); entered = true; }
        else { s.okDup = o.number; Object.assign(p, q, { yes: false, no: false, saidYes: false }); s.step = 'collecting'; entered = true; }
      } else if (p.no || p.thanks || !p.hasOrderData) { reset(s); return { replies: [L(s, `Beleza! Fica só o pedido *#${o.number}*. 👍`, `¡Listo! Queda solo el pedido *#${o.number}*. 👍`)] }; }
      else reset(s);
    }
    // ja fez pedido hoje: na sequencia mexe nele; passou o tempo ou ja saiu, vira outro
    if (s.step === 'idle' && !entered && (p.hasOrderData || moves || p.cancel || p.yes || p.no || p.thanks)) {
      const o = await latest(phone), near = o && !['entregue', 'cancelado'].includes(o.status) && (live(o) || now - new Date(o.created_at) < 90 * 60e3), waiting = near && o.change_state === 'pedido';
      if (waiting && !p.hasOrderData && !moves && (p.no || (p.cancel && !/pedido|cancel/.test(nt))) && deps.requestChange) { await deps.requestChange({ order_id: o.id, phone, withdraw: true }); return { replies: [L(s, `Certo! O pedido *#${o.number}* fica como estava. 👍`, `¡Listo! El pedido *#${o.number}* queda como estaba. 👍`)] }; }
      if (!p.hasOrderData && !moves && (p.thanks || (near && (p.yes || p.no)))) { if (!(near && p.cancel)) return { replies: p.thanks ? [L(s, 'Por nada! 😉', '¡De nada! 😉')] : [] }; }
      const team = (why) => hand(why + ' o pedido #' + o.number + ': ' + text.slice(0, 120), o.status === 'em_entrega' ? L(s, `O pedido *#${o.number}* já saiu. Vou avisar a equipe agora para ver o que dá para fazer. 🙏`, `El pedido *#${o.number}* ya salió. Aviso al equipo para ver qué se puede hacer. 🙏`) : L(s, `O pedido *#${o.number}* já está na cozinha. Vou avisar a equipe agora e já te respondem por aqui. 🙏`, `El pedido *#${o.number}* ya está en la cocina. Aviso al equipo ahora y te responden por aquí. 🙏`));
      if (near && p.cancel) {
        if (!live(o) || o.paid || !deps.requestChange) return team('QUER CANCELAR');
        try { await deps.requestChange({ order_id: o.id, phone, key: `wc-${phone}-${now}`, cancel: true, note: 'CANCELAR O PEDIDO' }); } catch (e) { return team('QUER CANCELAR'); }
        return { asked: { number: o.number }, change: 'cancelar', replies: [L(s, `Vou ver com a cozinha se ainda dá pra cancelar o pedido *#${o.number}*. Já te aviso aqui. ⏳`, `Pedí a la cocina cancelar el pedido *#${o.number}*. Te aviso aquí cuando respondan. ⏳`)] };
      }
      const flat = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const elsewhere = p.hasOrderData && p.address && o && o.is_delivery && !flat(o.address).includes(flat(p.address)) && !flat(p.address).includes(flat(o.address));
      const asNew = p.hasOrderData && !p.edits && (elsewhere || /\b(novo pedido|pedido novo|outro pedido|pedido separado|separado|nuevo pedido|otro pedido)\b/.test(nt));
      if (near && m.open && joinable(o) && !asNew) {
        const c = cartOf(m, o), full = c && same(m, { items: p.items, drinks: p.drinks }, o) && !p.more && !p.edits;
        if (full && !p.fix) { s.known = o; s.dupP = JSON.parse(JSON.stringify(p)); return { replies: [askDup(s, o)] }; }
        if (!openEdit(m, s, o, p)) return team('Quer MUDAR');
        entered = true;
      } else if (near && (p.edits || !p.hasOrderData) && moves) return team('Quer MUDAR'); // ja passou o tempo de mexer sozinho
      else if (o && p.hasOrderData && m.open) { // outro pedido; ja traz a entrega do anterior para o cliente nao repetir
        s.okDup = o.number;
        if (!asNew && o.is_delivery && o.address && p.delivery !== false && !p.address) { s.d.delivery = true; s.d.address = o.address; }
        if (near && !asNew) pre += live(o) ? L(s, `Já passou um tempo do pedido *#${o.number}*, então vou fazer um *pedido novo*.\n\n`, `Ya pasó un tiempo del pedido *#${o.number}*, así que este va como *pedido nuevo*.\n\n`) : L(s, `O pedido *#${o.number}* já saiu, então este vai como *pedido novo*.\n\n`, `El pedido *#${o.number}* ya salió, así que este va como *pedido nuevo*.\n\n`);
      }
    }
    if (!m.open) { // fechado: responde as duvidas; o aviso de fechado so repete se a pessoa perguntar ou pedir de novo
      const buy = p.hasOrderData || /\b(quero|queria|querer|gostaria|pedir|me ve|marmita|marmitex)\b/.test(nt), x = conta(m, p, s), road = p.address || (/[a-z]{4,}[^\d]*\b\d{1,5}\b/.test(nt) && !p.hasOrderData);
      const words = nt.split(/[^a-z0-9]+/).filter(Boolean).length, note = !buy && !/quanto tempo|demora/.test(nt) && !road && !p.thanks && !p.greeting && !p.yes && !p.no && (words >= 5 || (/\?/.test(text) && words > 2));
      let say = closedText(m, s);
      if (x) say = x + (Object.keys(p.items).length || p.unassigned ? ', fora a entrega' : '') + '.\n\n' + say;
      if (road) say = (taxaDe(p.address || text) || DEL.split(' Me manda')[0]) + '\n\n' + say;
      if (buy || road) say += L(s, '\nMe chama nesse dia que eu anoto o seu pedido.', '\nEscríbeme ese día y anoto tu pedido.');
      if (note) { // nao entendeu, mas tem recado: guarda para a equipe uma vez
        if (s.noteAt && now - s.noteAt < 2 * 3600e3) return { replies: [] }; s.noteAt = now;
        await deps.handoff({ phone, name, reason: 'Recado com a loja fechada: ' + text.slice(0, 120), text }); say = L(s, 'Deixei seu recado com a equipe. ', 'Dejé tu mensaje al equipo. ') + say;
      }
      const again = s.closedAt && now - s.closedAt < (buy || road || p.question || /\?/.test(text) ? 2 * 60e3 : 6 * 3600e3);
      if (again && (say === s.closedSay || !(buy || road || note))) return { replies: [] };
      s.closedAt = now; s.closedSay = say; return { replies: [say], ...(note ? { handoff: 'recado' } : {}) };
    }
    if (!p.hasOrderData && !p.yes && !p.no && !moves) {
      const again = s.step !== 'idle' ? '\n\n' + ask(m, s) : '';
    }
    if (p.unassigned && !Object.keys(p.items).length && !p.drinks.__any && !Object.keys(p.drinks).length && !/marmit|prato|comida|refei|almo|quentinha|hoje|cardapio/.test(nt)) {
      return { replies: [L(s, 'Esse prato não temos hoje 😅 Olha o que tem:\n', 'Ese plato no lo tenemos hoy 😅 Mira lo que hay:\n') + menuText(m, s)] };
    }
    if (s.step === 'idle' && (p.greeting || p.menu || digit !== null) && !p.hasOrderData) return { replies: [hello(m, s)] };

    if (s.edit && !entered && p.no && !p.hasOrderData && !moves) { const n = s.edit.number; reset(s); return { replies: [L(s, `Beleza! O pedido *#${n}* fica como estava. 👍`, `¡Listo! El pedido *#${n}* queda como estaba. 👍`)] }; }
    if (s.step === 'confirming' && p.no && !p.hasOrderData && !p.edits && !p.address && !p.pay && p.delivery === null && p.change === undefined && !p.obs && nt.replace(/[^a-z ]/g, '').trim().split(' ').length <= 4) return { replies: [ALTER(s)] };
    if (s.step === 'confirming' && s.pending === 'confirm' && p.yes) {
      const v = validate(m, s.d, s.edit);
      if (v && v.big) return hand('Pedido grande (15+ marmitas)', L(s, 'Opa, pedido grande! 🎉 Vou chamar a equipe pra combinar o horário e a entrega com você. 🙏', '¡Pedido grande! Voy a llamar a alguien del equipo para acordar plazo y entrega. 🙏'));
      if (v && v.sold) { const nm = m.dishes.find((x) => x.slug === v.sold).name; if (s.edit && s.edit.items[v.sold]) s.d.items[v.sold] = s.edit.items[v.sold]; else delete s.d.items[v.sold]; s.step = 'collecting'; return { replies: [L(s, `Poxa, *${nm}* acabou hoje. Quer trocar por outro prato?`, `Lo sentimos, *${ESN[v.sold] || nm}* se terminó hoy. ¿Quieres cambiar por otro plato?`)] }; }
      if (s.edit) {
        const e = s.edit, x = diff(m, s), d = s.d, o = await latest(phone);
        if (!x.text) { reset(s); return { replies: [L(s, `O pedido *#${e.number}* já está assim. 👍`, `El pedido *#${e.number}* ya está así. 👍`)] }; }
        const ask1 = () => hand(`Quer MUDAR o pedido #${e.number}: ${x.text}`, L(s, `Vou falar com a equipe pra mudar o pedido *#${e.number}*. Já te respondem aqui. 🙏`, `Pido al equipo que haga ese cambio en el *#${e.number}* y te confirman por aquí. 🙏`));
        if (!o || o.number !== e.number || !deps.requestChange) return ask1();
        const items = [...Object.entries(d.items).map(([id, qty]) => ({ kind: 'dish', id, qty })), ...Object.entries(clean(d.drinks)).map(([id, qty]) => ({ kind: 'drink', id, qty }))];
        try {
          s.ck = s.ck || `wa-${phone}-${now}`;
          const r = await deps.requestChange({ order_id: e.id, key: s.ck, phone, items, extras: extIt(d), is_delivery: !!d.delivery, address: d.address || '', pay_method: d.pay, cash_change_for_cents: d.pay === 'dinheiro' && d.change ? d.change : null, notes: [T.semNota(e.notes), d.obs, d.delivery ? T.nota(T.estima(d.address)) : ''].filter(Boolean).join('. '), obs: d.obs || '', note: x.text });
          reset(s);
          return { asked: r, change: x.text, replies: [L(s, `Vou ver com a cozinha se ainda dá pra mudar e já te aviso aqui. ⏳\nPor enquanto, o pedido *#${r.number}* segue como estava.`, `Pedí ese cambio a la cocina. Cuando lo aprueben, te aviso aquí. ⏳\nPor ahora, el pedido *#${r.number}* sigue como estaba.`)] };
        } catch (er) {
          if (/order_locked/.test(er && er.message) && x.add.length && !x.rem.length && !x.where && !x.pay && !d.obs) { // ficou pronto enquanto conversava: o que faltava vira outro pedido
            const more = { items: {}, drinks: {} }; Object.entries(d.items).forEach(([k, q]) => { const n = q - (e.items[k] || 0); if (n > 0) more.items[k] = n; }); Object.entries(clean(d.drinks)).forEach(([k, q]) => { const n = q - (e.drinks[k] || 0); if (n > 0) more.drinks[k] = n; });
            reset(s); s.d.items = more.items; s.d.drinks = more.drinks; s.d.delivery = d.delivery; s.d.address = d.address; s.d.pay = d.pay; s.okDup = e.number; s.step = 'collecting';
            return { replies: [L(s, `Não dá mais para mexer no pedido *#${e.number}*, então isso vai como *pedido novo*.\n\n`, `Ya no se puede cambiar el pedido *#${e.number}*, así que esto va como *pedido nuevo*.\n\n`) + ask(m, s)] };
          }
          return ask1();
        }
      }
      const prev = await recent(phone); // alguem ja lancou este pedido (site, balcao ou o proprio robo)?
      if (prev && prev.number !== s.okDup && same(m, s.d, prev)) { s.known = prev; s.dupP = parse('', { dishes: [], drinks: [] }); s.dupP.items = { ...s.d.items }; s.dupP.drinks = clean(s.d.drinks); return { replies: [askDup(s, prev)] }; }
      const d = s.d, items = [];
      Object.entries(d.items).forEach(([id, qty]) => items.push({ kind: 'dish', id, qty }));
      Object.entries(d.drinks).forEach(([id, qty]) => items.push({ kind: 'drink', id, qty }));
      try {
        s.ck = s.ck || `wa-${phone}-${now}`;
        const r = await deps.createOrder({ client_key: s.ck, channel: 'whatsapp', is_delivery: !!d.delivery, address: d.address || '', phone, name: d.name || name || '', pay_method: d.pay, cash_change_for_cents: d.pay === 'dinheiro' && d.change ? d.change : null, items, extras: extIt(d), notes: [d.obs, s.pixProof && d.pay === 'pix' ? 'Cliente enviou comprovante Pix antes do pedido' : '', d.delivery ? T.nota(T.estima(d.address)) : ''].filter(Boolean).join('. ') });
        reset(s); s.okDup = null;
        let msg = L(s, `✅ Pronto! Seu pedido já está na cozinha. O número é *#${r.number}*.\n`, `✅ ¡Pedido *#${r.number}* recibido y ya en la cocina!\n`);
        const hadProof = !!s.pixProof; s.pixProof = null;
        if (r.fee_pending) msg += L(s, (d.pay === 'pix' ? 'Já te falo o total com a entrega e mando a chave Pix.' : 'Já te falo o total com a entrega.'), 'Estamos confirmando el costo de entrega y te aviso el total' + (d.pay === 'pix' ? ' y la clave Pix' : '') + '.');
        else msg += `Total: *${brl(r.total_cents)}*.` + (d.pay === 'pix' && m.pixKey && !hadProof ? L(s, `\nChave Pix: *${m.pixKey}*\nDepois de pagar, me manda a foto do comprovante.`, `\nClave Pix: *${m.pixKey}*\nDespués de pagar, envíame el comprobante.`) : '');
        return { replies: [msg], order: r };
      } catch (e) {
        return hand('Erro ao criar pedido: ' + (e && e.message), L(s, 'Deu um probleminha aqui 😕 Já chamei a equipe pra terminar seu pedido com você. 🙏', 'No pude registrarlo ahora. Ya llamé a alguien del equipo para terminar contigo. 🙏'));
      }
    }

    const lisEx = () => 'De adicional temos: ' + m.extras.map((y) => `*${y.name}* ${brl(y.price_cents)}`).join(', ') + '.';
    if ((m.extras || []).length && !p.extraQ && !(p.extras || []).length && !p.hasOrderData && /\b(adicional|adicionais|acrescimos?)\b/.test(nt) && !p.semExt) return { replies: [lisEx() + ' É só falar que eu coloco no seu pedido. 😉'] };
    if (p.extraQ) { const x = precoExtras({ extras: p.extraQ }, m.extras); if (x.nao && !x.falta && !Object.keys(x.tem).length) return { replies: ['Mistura extra a gente não faz. ' + lisEx()] }; if (x.falta) return hand('Perguntou sobre ' + x.falta, 'Vou ver com a equipe e já te respondem aqui. 😉'); const l = Object.keys(x.tem).map((k) => m.extras.find((y) => y.slug === k)); return { replies: ['Tem sim! ' + l.map((y) => `*${y.name}* sai por *${brl(y.price_cents)}*`).join(' e ') + '. É só falar que eu coloco no seu pedido. 😉'] }; }
    if ((p.extras || []).length) { const x = precoExtras(p, m.extras); if (x.nao) pre += 'Mistura extra a gente não faz. ' + lisEx() + '\n\n'; p.ext = x.tem; p.extra = x.falta; if (x.falta) p.obs = (p.obs ? p.obs + ', ' : '') + x.falta; if (Object.keys(x.tem).length && !has(s) && !p.hasOrderData) { p.ext = {}; } }
    { const u = Object.keys(p.solto || {}); if (p.obs && u.length === 1 && Object.keys(p.items).length === 1 && Object.keys(s.d.items).length > 1 && !p.obs.includes(':')) p.obs = m.dishes.find((x) => x.slug === u[0]) ? m.dishes.find((x) => x.slug === u[0]).name + ': ' + p.obs : p.obs; } // de qual prato e o "sem arroz"
    if (p.obs && !p.extra && s.step !== 'idle' && !(s.step === 'confirming') && has(s) && (!p.hasOrderData || Object.keys(p.solto || {}).length)) pre += L(s, `Certo, _${p.obs}_. 👍\n\n`, `Listo, _${p.obs}_. 👍\n\n`);
    const yesBut = s.step === 'confirming' && p.saidYes && !p.yes, before = JSON.stringify(s.d);
    if (!p.address && !/\?|\d/.test(text) && !(s.d.address && !p.hasOrderData) && /\b(?:aqui|aq|la|ai|pro|pra|para o|no|na)\s+(?:(?:pro|pra|no|na|o|a)\s+)?(?:galpao|loja|deposito|oficina|trabalho|servico|empresa|salao|obra|firma|escritorio)\b/.test(nt) && p.delivery !== false) { p.delivery = true; p.sameAddr = true; } // lugar que a equipe conhece: usa o endereco do cadastro
    if (p.sameAddr && !s.d.address && deps.lastAddress) { const a = await deps.lastAddress(phone).catch(() => null); if (a) { p.address = a; p.obs = ''; } }
    if (/^juice/.test(s.pending || '') && (p.delivery !== null || p.address || p.pay)) s.d.juice = 'nao'; // seguiu em frente sem responder do suco
    const jz = /^juice/.test(s.pending || ''); merge(s, p, text); if (jz && s.d.delivery !== null) s.d.juice = 'nao';
    const understood = p.hasOrderData || p.delivery !== null || p.address || p.pay || p.change !== undefined || p.name || p.edits || p.obs || (p.extras || []).length || p.semExt || p.newAddr || (s.step !== 'idle');
    if (!understood && !p.question) { // ia dizer "nao entendi": antes ve se e um jeito comum de pedir o cardapio ou so um oi escrito errado
      const x = nt.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); if (OLA.test(x) || CARDQ.test(x)) { s.fails = 0; return { replies: [hello(m, s)] }; }
      if (/\b(a minha|o meu|de sempre|mesm[oa] (padrao|de|que|pedido)|padrao de|igual (a |ao )?(de )?ontem|de ontem)\b/.test(x)) { s.fails = 0; return { replies: [L(s, 'Boa! Qual você vai querer hoje?\n\n', '¡Bien! ¿Cuál vas a querer hoy?\n\n') + menuText(m, s)] }; }
    }
    if (!understood && /\b(quero|queria|queremos|vou querer|me ve|manda|tem)\b/.test(nt)) return { replies: [L(s, 'Isso eu não tenho aqui 😅 Olha o que tem:\n', 'Eso no lo tengo aquí 😅 Mira lo que hay:\n') + menuText(m, s) + '\n\n' + PERSON(s)] };
    if (!understood) {
      if (/\?\s*$/.test(text)) { await deps.handoff({ phone, name, reason: 'Pergunta do cliente: ' + text.slice(0, 120), text }); return { replies: [L(s, 'Boa pergunta! Vou confirmar com a equipe e já te respondem. Enquanto isso, pode ir mandando o pedido. 😉', '¡Buena pregunta! Confirmo con el equipo y te responden. Mientras tanto, puedes enviar tu pedido. 😉')], handoff: 'pergunta' }; }
      s.fails++;
      if (s.fails >= 3) return hand('Bot não entendeu a mensagem');
      return { replies: [L(s, 'Desculpa, não entendi 😅 ', '🤖 No entendí. ') + HOWTO(s) + '\n\n' + PERSON(s)] };
    }
    s.fails = 0;
    if (p.extra) { await deps.handoff({ phone, name, reason: 'Pediu ' + p.extra + ': acertar o valor com o cliente', text }); pre += 'Anotei o *' + p.extra + '*. A equipe já te fala quanto fica. 😉\n\n'; }
    if (s.step === 'confirming' || s.step === 'idle') s.step = 'collecting';
    const v = validate(m, s.d, s.edit);
    if (v && v.big) return hand('Pedido grande (15+ marmitas)', L(s, 'Opa, pedido grande! 🎉 Vou chamar a equipe pra combinar o horário e a entrega com você. 🙏', '¡Pedido grande! Voy a llamar a alguien del equipo para acordar plazo y entrega. 🙏'));
    if (v && v.sold) { const nm = m.dishes.find((x) => x.slug === v.sold).name; if (s.edit && s.edit.items[v.sold]) s.d.items[v.sold] = s.edit.items[v.sold]; else delete s.d.items[v.sold]; return { replies: [L(s, `Poxa, *${nm}* acabou hoje. Quer trocar por outro prato?`, `Lo sentimos, *${ESN[v.sold] || nm}* se terminó hoy. ¿Quieres cambiar por otro plato?`)] }; }
    if (s.edit && !s.swapWait && !(s.d.delivery && !s.d.address) && !s.d.which && !s.d.drinks.__any && !(s.d.said > Object.values(s.d.items).reduce((a, b) => a + b, 0))) {
      if (!has(s)) { const e = s.edit; reset(s); const why = () => hand(`QUER CANCELAR o pedido #${e.number} (tirou tudo)`); if (e.paid || !deps.requestChange) return why(); try { await deps.requestChange({ order_id: e.id, phone, key: `wc-${phone}-${now}`, cancel: true, note: 'CANCELAR O PEDIDO' }); } catch (x) { return why(); } return { asked: { number: e.number }, change: 'cancelar', replies: [L(s, `Assim não sobra nada no pedido. Vou pedir pra cozinha cancelar o *#${e.number}* e já te aviso. ⏳`, `Sin ningún ítem, el pedido se cancela. Pedí a la cocina cancelar el *#${e.number}* y te aviso aquí. ⏳`)] }; }
      const x = diff(m, s); if (!x.text) { const n = s.edit.number; if (s.edit.req) await deps.requestChange({ order_id: s.edit.id, phone, withdraw: true }).catch(() => {}); reset(s); return { replies: [L(s, `O pedido *#${n}* já está assim. 👍`, `El pedido *#${n}* ya está así. 👍`)] }; }
      if (s.edit.paid && (x.where || x.pay || summary(m, { items: s.d.items, drinks: s.d.drinks }, s).sub < summary(m, { items: s.edit.items, drinks: s.edit.drinks }, s).sub)) return hand(`Quer MUDAR o pedido #${s.edit.number}, que já está PAGO: ${x.text}`, L(s, `Como o pedido *#${s.edit.number}* já está pago, vou chamar a equipe para acertar com você. 🙏`, `Como el pedido *#${s.edit.number}* ya está pagado, llamo al equipo para resolverlo contigo. 🙏`));
    }
    if (s.pending === 'address' && s.addrTry && !s.d.address) return { replies: [L(s, 'Qual o *número* da casa? Se não tiver, me diga um ponto de referência.', '¿Cuál es el *número* de la casa? Si no tiene, dime una referencia.')] };
    if (yesBut && JSON.stringify(s.d) === before) { s.step = 'confirming'; s.pending = 'confirm'; return { replies: [L(s, 'Ainda não mandei pra cozinha, porque não entendi uma parte do que você escreveu 😅\n\n', '🤖 Todavía no lo envié: no entendí una parte.\n\n') + ask(m, s) + '\n' + PERSON(s)] }; }
    if (soma) { const x = conta(m, s.d, s), prox = ask(m, s); if (x && s.step !== 'confirming' && !/^(juice|change)$/.test(s.pending || '') && prox) pre += x + (s.d.delivery === false ? '.' : ', fora a entrega.') + '\n\n'; }
    return { replies: [pre + ask(m, s)] };
  }
  // pedido parado: lembra o cliente uma vez que ainda NAO foi para a cozinha; se nao responder, avisa a equipe
  async function tick() {
    const out = [], now = deps.now(); let m = null;
    for (const [phone, s] of S) {
      const age = now - (s.at || 0);
      if (s.step === 'idle' || !has(s) || now < s.mutedUntil || age < (s.hold && s.hold >= (s.at || 0) ? 10 * 60e3 : 90e3) || age > 60 * 60e3 || (s.nudged && (s.warned || age < 15 * 60e3))) continue;
      m = m || await deps.menu(); if (!m.open) break;
      if (!s.nudged) {
        s.nudged = true; const at = s.pending; let t;
        if (at === 'alter') t = ALTER(s); else if (at === 'addnew') t = askDup(s, s.known);
        else if (at === 'juice' || at === 'juice2') { s.pending = 'juice2'; t = L(s, `Posso confirmar *${falado(m, s)}*, sem suco?\n`, `¿Confirmo *${anotado(m, s)}*, sin jugo?\n`) + list(s, [['sem suco', L(s, 'Sim, sem suco', 'Sí, sin jugo')], ['quero suco', L(s, 'Quero suco', 'Quiero jugo')]]); }
        else if (at === 'confirm') { const a = ask(m, s); t = s.edit ? L(s, `A mudança no pedido *#${s.edit.number}* ainda não foi pra cozinha.\n\n`, `El cambio en el pedido *#${s.edit.number}* todavía no fue a la cocina.\n\n`) + a : a.replace('*Posso mandar pra cozinha?*', '*Posso confirmar seu pedido?* Ele ainda não foi pra cozinha.'); }
        else t = L(s, `Só falta isso pra eu fechar *${anotado(m, s) || 'seu pedido'}*:\n\n`, 'Solo falta esto para cerrar tu pedido:\n\n') + ask(m, s);
        out.push({ phone, text: t });
      }
      else { s.warned = true; const d = { items: s.d.items, drinks: Object.fromEntries(Object.entries(s.d.drinks).filter(([k]) => k !== '__any')) }; await deps.handoff({ phone, name: s.d.name, reason: (s.edit ? `Mudança no #${s.edit.number} parada` : 'Pedido parado') + ', cliente não confirmou: ' + summary(m, d, s).lines.join(', '), text: '' }); }
    }
    return out;
  }
  // guarda as conversas em andamento, para nao perder o pedido se o computador reiniciar
  const dump = () => JSON.stringify([...S].filter(([, v]) => deps.now() - (v.at || 0) < 6 * 3600e3));
  const restore = (txt) => { try { JSON.parse(txt).forEach(([k, v]) => S.set(k, v)); } catch (e) {} };
  const repete = async (b) => { // terceira vez seguida com a mesma pergunta: o robo nao esta ajudando, chama uma pessoa
    const r = await avisa(b), s = S.get(b.phone); if (!s || b.fromMe || !r || !r.replies || !r.replies.length) return r;
    const k = r.replies[r.replies.length - 1].slice(-220) + JSON.stringify([s.d.items, s.d.drinks, s.d.delivery, s.d.address, s.d.pay, s.d.obs]); if (r.order || r.asked || r.handoff || /Sou o robô|Soy el robot/.test(r.replies[0])) { s.rep = 0; s.repK = ''; return r; }
    if (k === s.repK) s.rep = (s.rep || 0) + 1; else { s.rep = 0; s.repK = k; } if (s.rep < 2) return r;
    s.rep = 0; s.repK = ''; const mm = await deps.menu(), it = has(s) ? anotado(mm, s) : '', reason = 'Robô parou na mesma pergunta: ' + String(b.text || '').slice(0, 100) + (it ? ' (tinha anotado: ' + it + ')' : ''); await deps.handoff({ phone: b.phone, name: b.name, reason, text: b.text || '' });
    if (!deps.observe) { s.mutedUntil = deps.now() + HUMAN_MUTE_MS; s.byHand = true; } reset(s); return { replies: [L(s, 'Chamei uma pessoa da equipe para te ajudar. Ela responde por aqui. 🙏', 'Llamé a una persona del equipo para ayudarte. Responde por aquí. 🙏')], handoff: reason };
  };
  const avisa = async (b) => { // o frango de hoje e outro: diz antes de anotar
    const r = await onMessage(b); if ((b.kind || 'text') !== 'text' || !b.text || !r || !r.replies || !r.replies[0] || r.order || r.handoff) return r;
    const m = await deps.menu(); if (!m.open) return r; const o = outroFrango(b.text, parse(b.text, { dishes: m.dishes, drinks: m.drinks, extras: m.extras }), m.dishes); if (!o) return r;
    const s = S.get(b.phone); if (!s || !Object.keys(s.d.items).length) return r;
    r.replies[0] = L(s, `⚠️ Hoje não tem frango ${o.quis}. O de hoje é *${o.tem}*. Se não quiser, é só falar outro prato.\n\n`, `⚠️ Hoy el pollo es *${ESN[(m.dishes.find((d) => d.name === o.tem) || {}).slug] || o.tem}*. Si no quieres, dime otro plato.\n\n`) + r.replies[0]; return r;
  };
  return { onMessage: repete, tick, forget: (p) => S.delete(p), release: (p, at) => { const s = S.get(p); if (s && s.mutedUntil && at > s.mutedUntil - HUMAN_MUTE_MS) s.mutedUntil = 0; }, dump, restore, _state: S };
}
module.exports = { makeBot };
