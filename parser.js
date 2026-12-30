'use strict';
// Interpreta mensagens de pedido em portugues. Sem IA: regras + cardapio do dia.
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/r\$\s*/g, ' rs ').replace(/(\d)[,.](\d)/g, '$1_$2').replace(/[^a-z0-9_\/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

const NUM = { uno: 1, una: 1, cuatro: 4, siete: 7, ocho: 8, nueve: 9, diez: 10, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, quinze: 15, vinte: 20 };
const SKIP = new Set(['jugo', 'jugos', 'almuerzo', 'almuerzos', 'platos', 'plato', 'porcion', 'de', 'da', 'do', 'das', 'dos', 'marmita', 'marmitas', 'marmitex', 'marmitex', 'x', 'com', 'a', 'o', 'e', 'suco', 'sucos', 'prato', 'pratos', 'quentinha', 'quentinhas']);
const STOP = new Set(['com', 'ao', 'de', 'da', 'do', 'e', 'a', 'o']);
// apelidos uteis por prato (slug -> palavras)
const ALIAS = {
  'feijao-preto-bisteca': ['bisteca', 'feijao', 'bistec', 'frijol', 'frijoles'],
  'frango-ao-molho': ['molho', 'pollo', 'salsa'],
  'carne-moida-batata': ['moida', 'carne', 'batata', 'molida', 'papa'],
  'frango-assado': ['pollo', 'horno'],
  'toscana-assada': ['toscana', 'linguica', 'chorizo'],
  'omelete': ['ovo', 'ovos', 'omelete', 'omeleta', 'huevo', 'huevos', 'tortilla'],
  'calabresa-acebolada': ['calabresa', 'cebolla']
};
const DRINK_WORDS = { goiaba: 'goiaba', guayaba: 'goiaba', manga: 'manga', mango: 'manga' };

function dishKeys(d) {
  const toks = norm(d.name).split(' ').filter((t) => t && !STOP.has(t));
  const al = (ALIAS[d.slug] || []).map(norm);
  return { phrase: norm(d.name), toks, al };
}

// erro de digitacao: "toscada", "fango", "calabreza". So palavra longa, mesma inicial, 1 letra errada (2 nas bem longas)
const NAOERRO = new Set(['barata', 'frente', 'franco', 'franca', 'batida', 'assado', 'assada', 'feijoada', 'bebida']);
function longe(a, b) { // distancia de edicao, contando letra trocada de lugar como 1
  const D = [...Array(a.length + 1)].map((_, i) => [i]); for (let j = 0; j <= b.length; j++) D[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) D[i][j] = Math.min(D[i][j], D[i - 2][j - 2] + 1); }
  return D[a.length][b.length];
}
function corrige(tokens, dishes) {
  const certas = new Map(Object.keys(DRINK_WORDS).map((k) => [k, DRINK_WORDS[k]])); dishes.forEach((d) => { const k = dishKeys(d); new Set([...k.toks, ...k.al]).forEach((t) => certas.set(t, (certas.get(t) || '') + d.slug)); });
  const alvo = [...certas.keys()].filter((t) => t.length >= 6 && !NAOERRO.has(t));
  return tokens.map((t) => { if (t.length < 5 || certas.has(t) || NAOERRO.has(t) || /\d/.test(t)) return t; const c = alvo.filter((k) => k[0] === t[0] && longe(t, k) <= (k.length >= 8 ? 2 : 1)); return c.length && new Set(c.map((k) => certas.get(k))).size === 1 ? c[0] : t; });
}

// acha mencoes: devolve [{pos, len, kind, id}]
function findMentions(tokens, dishes) {
  { const kn = new Set(dishes.flatMap((d) => { const k = dishKeys(d); return [...k.toks, ...k.al]; })); // "tres carnes moidas" = carne moida; "um melete" = omelete
    tokens = tokens.map((t) => (!kn.has(t) && t.length > 4 && t.endsWith('s') && kn.has(t.slice(0, -1)) ? t.slice(0, -1) : /^(?:a|o|al)?m[ei]letes?$/.test(t) && kn.has('omelete') ? 'omelete' : t)); }
  tokens = corrige(tokens, dishes);
  const hits = [];
  const keys = dishes.map((d) => ({ d, k: dishKeys(d) }));
  // 1) frase completa ou par de palavras distintivas ("frango assado")
  const used = new Array(tokens.length).fill(false);
  for (const { d, k } of keys) {
    for (let i = 0; i < tokens.length; i++) {
      if (used[i]) continue;
      // todas as palavras distintivas do prato presentes numa janela curta
      if (k.toks.length > 1 && k.toks[0] === tokens[i]) {
        let j = i, need = 1, last = i;
        for (let w = i + 1; w < Math.min(tokens.length, i + 5) && need < k.toks.length; w++) if (tokens[w] === k.toks[need]) { need++; last = w; }
        if (need === k.toks.length) { hits.push({ pos: i, len: last - i + 1, kind: 'dish', id: d.slug }); for (let u = i; u <= last; u++) used[u] = true; }
      }
    }
  }
  // 2) palavra unica que identifica so UM prato do dia
  const cand = {};
  keys.forEach(({ d, k }) => { new Set([...k.toks, ...k.al]).forEach((t) => { (cand[t] = cand[t] || new Set()).add(d.slug); }); });
  const amb = [];
  for (let i = 0; i < tokens.length; i++) {
    if (used[i]) continue;
    const t = tokens[i];
    if (DRINK_WORDS[t]) { hits.push({ pos: i, len: 1, kind: 'drink', id: DRINK_WORDS[t] }); used[i] = true; continue; }
    const c = cand[t];
    if (c && c.size === 1) { hits.push({ pos: i, len: 1, kind: 'dish', id: [...c][0] }); used[i] = true; }
    else if (c && c.size > 1) amb.push({ pos: i, word: t, options: [...c] });
  }
  return { hits: hits.sort((a, b) => a.pos - b.pos), ambiguous: amb };
}

function qtyFor(tokens, pos) {
  // numero imediatamente antes (pulando palavras de ligacao), senao 1
  let i = pos - 1, skipped = 0;
  while (i >= 0 && skipped <= 3 && SKIP.has(tokens[i]) && !(tokens[i] in NUM)) { i--; skipped++; }
  if (i >= 0) {
    const t = tokens[i].replace(/x$/, '');
    if (/^\d{1,2}$/.test(t)) return +t;
    if (tokens[i] in NUM) return NUM[tokens[i]];
  }
  return null;
}

// "tira o suco", "troca o frango por omelete", "frango sem feijao": o que fazer com cada mencao
const REM = new Set(['tira', 'tirar', 'tire', 'remove', 'remover', 'remova', 'cancela', 'cancelar', 'quita', 'quitar']);
const SWAP = new Set(['troca', 'trocar', 'troque', 'substitui', 'substituir', 'muda', 'mudar', 'mude', 'altera', 'alterar', 'cambia', 'cambiar']);
const ADD = new Set(['coloca', 'colocar', 'coloque', 'poe', 'por', 'pelo', 'pela', 'bota', 'adiciona', 'acrescenta', 'inclui', 'quero', 'mais', 'manda', 'agora', 'e_sim']);
function modes(tokens) {
  let m = 'add'; return tokens.map((t, i) => {
    if (t === 'nao' && /^(e|era|eh)$/.test(tokens[i + 1] || '')) m = 'from'; // "nao e goiaba, e manga"
    else if (m === 'from' && (t === 'pra' || t === 'para' || (/^(e|era|eh)$/.test(t) && tokens[i - 1] !== 'nao'))) m = 'to';
    else if (REM.has(t) || ((t === 'quero' || t === 'precisa') && tokens[i - 1] === 'nao' && tokens[i + 1] !== 'mais')) m = 'rem';
    else if (t === 'mais' && tokens[i - 1] === 'quero' && tokens[i - 2] === 'nao') m = 'rem';
    else if (SWAP.has(t) || (t === 'vez' && tokens[i + 1] === 'de') || t === 'inves') m = 'from';
    else if (ADD.has(t)) m = m === 'from' || m === 'to' ? 'to' : 'add';
    return m;
  });
}
const YES = new Set(['sim', 'si', 'claro', 'dale', 'listo', 'correcto', 's', 'ss', 'isso', 'pode', 'confirmo', 'confirma', 'confirmado', 'confirmar', 'ok', 'okay', 'certo', 'certinho', 'correto', 'fechado', 'fechou', 'fecha', 'beleza', 'blz', 'bora', 'positivo', 'perfeito', 'show', 'uhum', 'aham', 'yes']);
const FILL = new Set(['mesmo', 'ser', 'manda', 'mandar', 'ai', 'ta', 'esta', 'tudo', 'por', 'favor', 'pfv', 'pf', 'obrigado', 'obrigada', 'obg', 'gracias', 'valeu', 'vlw', 'o', 'e', 'eh', 'meu', 'pedido', 'cozinha', 'pra', 'para', 'a', 'moco', 'moca', 'amigo', 'amiga', 'querida', 'querido', 'so', 'fazer', 'fazendo', 'preparar', 'lancar', 'bien', 'esta_bien', 'asi', 'es', 'to', 'de', 'acordo', 'aguardo', 'aguardando', 'ja']);

// OBSERVACOES ("pouco arroz", "capricha no feijao") e ADICIONAIS ("mistura extra", "com ovo frito"). Tira do texto o que achou, para nao virar outra marmita.
const ACO = '(?:arroz|feijao|macarrao|farofa|molho|caldo|sal|batata|cebola|salada|pimenta|tempero)', NQ = '(?:(\\d|uma?|dois|duas|tres) )?', EXI = '(arroz|feijao|macarrao|farofa|salada|mistura|carne|proteina|bife|ovo)s?';
const extDe = (EXI) => [ // o ultimo grupo e o que foi pedido; o outro, a quantidade
  new RegExp(`\\b(?:(?:com|mais|e|quero|manda) )*${NQ}${EXI} (?:frito |cozido )?(?:extra|a mais|adicional|dobrad[oa]|em dobro)s?\\b`),
  new RegExp(`\\b(?:(?:com|mais|e|quero|manda|o) )*(?:dobro|dobrad[oa]|dupla|duas) (?:de |da |do )?(mistura|carne|proteina)s?\\b(?! moida| assada| seca| de panela)`),
  new RegExp(`\\b(?:com )?mais ${NQ}(mistura|proteina|bife)s?\\b`),
  new RegExp(`\\b(?:(?:com|mais|e|quero|manda) )*${NQ}(?:adicional|adicionais|acrescimo|porcao|porcoes|extra)(?: extra)? (?:de |do |da )?${EXI}\\b`)];
// com a lista de adicionais da loja (ovo, linguica, omelete), "frango com omelete" e uma marmita com adicional, nao duas marmitas
const raiz = (nome) => norm(nome).split(' ')[0], CACHE = {};
function regras(lista) {
  const ks = (lista || []).map((x) => raiz(x.name)).filter((k) => k.length > 2), id = ks.join('|'); if (CACHE[id]) return CACHE[id];
  const tod = ks.filter((k) => !['mistura', 'ovo', 'arroz', 'feijao', 'macarrao', 'farofa', 'salada', 'carne'].includes(k)).map((k) => (k === 'linguica' ? 'linguicas? toscana|linguica|toscana' : k));
  const com = ks.filter((k) => k !== 'ovo').map((k) => (k === 'linguica' ? 'linguicas? toscana|linguica|toscana' : k)).join('|');
  return (CACHE[id] = { lig: com ? new RegExp(`\\b(com ${NQ.replace('(\\d', '(?:\\d')}(?:ovo|${com})s?(?: fritos?)?) e (?=(?:ovo|${com})s?\\b)`) : null, ext: extDe(tod.length ? EXI.replace('ovo)', 'ovo|' + tod.join('|') + ')') : EXI), com: com ? [new RegExp(`\\b(?:e )?com ${NQ}(${com})s?\\b(?! assad| aceb)`)] : [] });
}
const OVO = [new RegExp(`\\b(?:e )?(?:com|mais) ${NQ}(ovo)s?(?: frito| cozido| estalado| por cima| em cima)s?\\b`), new RegExp(`\\bcom ${NQ}(ovo)s?\\b`), new RegExp(`\\b(?:e |mais )?${NQ}(ovo)s? (?:frito|estalado|cozido)s?\\b`)];
const LIV = [
  new RegExp(`\\b(?:um pouco (?:mais|menos)|um pouquinho mais|pouc[oa]|pouquinh[oa]|menos|bastante|muit[oa]|mais|capricha\\w*(?: bem)?|reforca\\w*) (?:de |do |da |no |na |nos |o |a )?${ACO}\\b(?! (?:preto|carioca|gordo|com ))`, 'g'),
  new RegExp(`\\b(?:${ACO}|mistura|carne) (?:bem )?(?:separad[oa]|a parte|por cima|por baixo|do lado|em cima|embaixo)\\b`, 'g'), new RegExp(`\\bsepara(?:d[oa])? (?:o |a )?(?:${ACO}|mistura|carne)\\b`, 'g'),
  /\b(?:bem|mal|mais|menos) (?:passad|assad|frit|torrad)[a-z]+\b/g, /\bcaprich[a-z]+ (?:na|nessa) (?:mistura|carne|marmita|comida)\b/g];
const bonito = (t) => t.replace(/macarrao/g, 'macarrão').replace(/feijao/g, 'feijão').replace(/linguica/g, 'linguiça').replace(/\ba parte\b/g, 'à parte');
const nq = (t) => (!t ? 1 : /^\d/.test(t) ? +t : NUM[t] || 1);
function observa(raw, dishes, lista) {
  const G = regras(lista);
  const r = { obs: [], ext: [], n: norm(raw), q: /\?/.test(raw) }, ach = (t) => new Set(findMentions(t.split(' ').filter(Boolean), dishes).hits.map((h) => h.id));
  const semExt = /\b(?:sem|tira|tirar|cancela|nao quero) (?:mais )?(?:o |a |os |esse |essa )?(?:adicional|adicionais|extra|(?:mistura|carne|ovo) extra)\b/; if (semExt.test(r.n)) { r.semExt = true; r.n = r.n.replace(semExt, ' '); }
  const corta = (re) => { let m; for (let i = 0; i < 5 && (m = re.exec(r.n)); i++) { const g = m.slice(1), k = g[g.length - 1]; r.ext.push({ k: /carne|proteina|bife/.test(k) ? 'mistura' : /linguica|toscana/.test(k) ? 'linguica' : k, q: g.length > 1 ? nq(g[0]) : 1 }); r.n = r.n.slice(0, m.index) + ' ' + r.n.slice(m.index + m[0].length); } };
  if (G.lig) for (let i = 0; i < 3; i++) { const m = G.lig.exec(r.n); if (m && ach(r.n.slice(0, m.index)).size) r.n = r.n.replace(G.lig, '$1 com '); } // "com ovo e linguica"
  G.ext.forEach((re) => { const m = re.exec(r.n); if (!m || !/omelete|linguica|toscana/.test(m[0]) || /adicional|acrescimo|porc/.test(m[0]) || r.q || ach(r.n.slice(0, m.index)).size || !dishes.length) corta(re); });
  G.com.forEach((re) => { const m = re.exec(r.n); if (m && ach(r.n.slice(0, m.index)).size) corta(re); }); // ovo so e adicional quando ja tem outro prato na frase; sozinho e a marmita de omelete
  OVO.forEach((re) => { const m = re.exec(r.n); if (m && ach(r.n.slice(0, m.index)).size) corta(re); });
  if (r.q && !/\b(quero|manda|coloca|poe|me ve)\b/.test(r.n)) { r.duv = r.ext; r.ext = []; } // "tem mistura extra?" e pergunta
  const todos = ach(r.n), segs = String(raw).split(/\n|[,;]|\.\s|\s+e\s+(?=(?:\d|uma?|dois|duas|tr[eê]s)\s)/i).map(norm).filter((x) => x.trim()); let ant = '';
  segs.forEach((sg, i) => {
    const l = [], so = sg.match(new RegExp(`\\b(?:so|somente|apenas) (?:com )?(?:o |a )?(macarrao|arroz|feijao|farofa|mistura)\\b`));
    let c = sg; if (!r.duv) LIV.forEach((re) => { (c.match(re) || []).forEach((x) => { l.push(x); r.n = r.n.replace(x, ' '); }); c = c.replace(re, ' '); });
    if (so) l.push('só ' + so[1]);
    (c.match(/(?:\b(?:uma?|\d|dois|duas) )?\bsem (?!troco|taxa|pressa|problema|entrega|suco|nada|querer|demora|internet|dinheiro|pix|duvida|adicional|extra)(?:o |a )?[a-z]{3,}(?: (?:e|nem) (?:sem )?(?!troco|pix|\d)[a-z]{4,}(?= |$))?/g) || []).forEach((x) => l.push(x.replace(/^(?:uma?) /, '1 ').replace(/^dois |^duas /, '2 ')));
    const h = [...ach(c)]; if (h.length === 1) ant = h[0]; else if (h.length) ant = '';
    if (!l.length) return;
    const de = h.length === 1 ? h[0] : !h.length && ant && segs.slice(i + 1).some((x) => ach(x).size) ? ant : '', qt = de && h.length ? (/^\D*?\b(\d|uma?|dois|duas|tres)\b/.exec(sg) || [])[1] : '';
    r.obs.push(bonito((de && todos.size > 1 ? (qt ? nq(qt) + 'x ' : '') + dishes.find((d) => d.slug === de).name + ': ' : '') + l.join(', ')));
  });
  return r;
}
// adicional com preco cadastrado em Ajustes entra na conta; sem preco, a equipe combina
function precoExtras(p, lista) {
  const tem = (k) => (lista || []).find((x) => norm(x.name).includes(norm(k))), out = {}; let falta = [], nao = false;
  (p.extras || []).forEach((e) => { const x = tem(e.k) || (/toscana|linguica/i.test(e.k) && tem('linguica')) || (e.prato && tem('mistura')); if (!x && e.k === 'mistura' && (lista || []).length) nao = true; else if (x) out[x.slug] = (out[x.slug] || 0) + e.q; else falta.push(e); });
  return { tem: out, nao, falta: falta.map((e) => (e.q > 1 ? e.q + ' ' : '') + 'adicional de ' + bonito(e.k)).join(', '), acha: tem };
}
// "Frango ao molho 2": quantidade no fim. So quando a linha e apenas o nome do prato (de 2 a 9: 10 pode ser o preco)
function qtdNoFim(l, dishes) {
  const m = /^\s*([^\d\n]{4,45}?)\s*[-:x]?\s*([2-9])\s*(?:por favor|pfv|pf)?[.!]*\s*$/i.exec(l); if (!m) return l;
  const kn = new Set(dishes.flatMap((d) => { const k = dishKeys(d); return [...k.toks, ...k.al]; })), t = corrige(norm(m[1]).split(' '), dishes);
  return t.some((x) => kn.has(x)) && t.every((x) => kn.has(x) || /^(con|com|ao|de|da|do|marmitas?|marmitex)$/.test(x)) ? m[2] + ' ' + m[1] : l;
}
function parse(text, ctx) {
  // ctx: { dishes:[{slug,name}], drinks:[{slug,name}] }
  text = String(text || '').replace(/\b(?:e\s+|com\s+)?(?:(?:um|o|aquele)\s+)?zoi(?:[aã]o|udo|nho)(?![\wà-ú])/gi, 'com ovo').replace(/(^|\n|[.,]\s*)R(?:\.\s*|\s+)(?=[A-ZÀ-Ý][^\n;]*\d)/g, '$1Rua '); // zoiao = ovo; "R Fulano, 41" = Rua
  text = text.replace(/,?\s*por favor,?\s*(?=com\s)/gi, ' '); // "feijao preto, por favor, com bisteca" e um prato so
  text = text.replace(/\bfeij[oó]n(?:es)?\b/gi, 'feijão').replace(/\bcon (?=bistec)/gi, 'com ');
  text = text.split('\n').map((l) => qtdNoFim(l, ctx.dishes || [])).join('\n');
  const lns = String(text || '').split('\n'), had = new Set(); // a mesma linha mandada duas vezes conta uma vez
  const raw = lns.filter((l) => { const k = norm(l); if (k.length > 3 && had.has(k)) return false; had.add(k); return true; }).join('\n');
  const O = observa(raw, ctx.dishes || [], ctx.extras), n = O.n.replace(/ +/g, ' ');
  const tokens = n.split(' ').filter(Boolean);
  const out = { items: {}, drinks: {}, unassigned: 0, ambiguous: [], removed: {}, swapFrom: [], obs: '', extras: [], said: 0, more: false, only: false, hold: false, thanks: false, delivery: null, pay: null, change: undefined, address: null, name: null, yes: false, no: false, wantsHuman: false, greeting: false, menu: false, status: false, cancel: false };

  const { hits, ambiguous } = findMentions(tokens, ctx.dishes);
  // mesma mencao com duas palavras ("bisteca com feijao") conta uma vez
  const merged = [];
  hits.forEach((h) => { const l = merged[merged.length - 1]; if (l && l.kind === h.kind && l.id === h.id && h.pos - (l.pos + l.len) <= 2 && tokens.slice(l.pos + l.len, h.pos).every((t) => SKIP.has(t))) return; merged.push(h); });
  const md = modes(tokens), dishHits = [], bare = [];
  // "2 marmitas, frango e omelete": o 2 e o total, nao "2 frango"
  const saidAt = tokens.findIndex((t, i) => /^(marmitas?|marmitex|quentinhas?|pratos|almuerzos)$/.test(t) && (/^\d{1,2}$/.test(tokens[i - 1]) || tokens[i - 1] in NUM));
  const said = saidAt < 0 ? 0 : /^\d/.test(tokens[saidAt - 1]) ? +tokens[saidAt - 1] : NUM[tokens[saidAt - 1]];
  const totalOf = merged.filter((h) => h.kind === 'dish' && md[h.pos] !== 'rem' && md[h.pos] !== 'from' && tokens[h.pos - 1] !== 'sem');
  const spread = said >= 2 && totalOf.length >= 2 && totalOf[0].pos > saidAt && totalOf.slice(1).every((h) => qtyFor(tokens, h.pos) == null);
  merged.forEach((h) => {
    if (tokens[h.pos - 1] === 'sem' || (tokens[h.pos - 2] === 'sem' && /^(o|a)$/.test(tokens[h.pos - 1]))) return; // "sem feijao" e observacao, nao prato
    const bf = tokens.slice(Math.max(0, h.pos - 3), h.pos).join(' '); // "calabresa com adicional de omelete": e acrescimo, nao outra marmita
    if (h.kind === 'dish' && /(?:^| )(adicional|adicionais|acrescimo|porcao extra)( de| do| da)?$/.test(bf)) { out.extras.push({ k: ctx.dishes.find((d) => d.slug === h.id).name, q: 1, prato: true }); return; }
    let q = qtyFor(tokens, h.pos); const mode = md[h.pos];
    if (mode === 'rem') { out.removed[h.id] = q || 0; return; }
    if (mode === 'from') { out.swapFrom.push({ id: h.id, qty: q || 0, kind: h.kind }); return; }
    if (spread && h === totalOf[0]) q = null;
    if (mode === 'to' && q == null) { const f = out.swapFrom.find((x) => x.kind === h.kind); if (f) { out.swapTo = { id: h.id, kind: h.kind, qty: f.qty }; return; }
      out.swapTo = { id: h.id, kind: h.kind, qty: 0, any: true }; return; }
    if (q == null) { q = 1; bare.push(h); (out.solto = out.solto || {})[h.id] = true; } else if (out.solto) delete out.solto[h.id];
    if (h.kind === 'dish') { out.items[h.id] = (out.items[h.id] || 0) + q; dishHits.push(h); }
    else out.drinks[h.id] = (out.drinks[h.id] || 0) + q;
  });
  // corrigindo: "errei, e omelete", "o suco e de manga", "manga em vez de goiaba"
  out.fix = /\b(na verdade|errei|me enganei|enganei|corrig\w*|corrij\w*|digo|quis dizer|era pra ser|em vez|ao inves|no lugar)\b|\bsuco (e|eh|era|seria|vai ser) (de )?(goiaba|manga)\b|\bsabor\b/.test(n);
  out.edits = false;
  if (out.fix && bare.length === 1 && !out.swapTo && !/\bmais\b|\btambem\b/.test(n)) {
    const h = bare[0], f = out.swapFrom.find((x) => x.kind === h.kind), box = h.kind === 'dish' ? out.items : out.drinks;
    if (out.swapFrom.length ? f : Object.keys(out.items).length + Object.keys(out.drinks).length === 1) { delete box[h.id]; out.swapTo = { id: h.id, kind: h.kind, qty: f ? f.qty : 0, any: !f }; }
  }
  if (spread) out.said = said;
  out.obs = O.obs.join(', '); out.extras = out.extras.concat(O.ext); if (O.duv && O.duv.length) out.extraQ = O.duv; if (O.semExt) out.semExt = true;
  // "suco" sem sabor
  const sucoIdx = tokens.findIndex((t) => t === 'suco' || t === 'sucos' || t === 'jugo' || t === 'jugos');
  const drinkOp = merged.some((h) => h.kind === 'drink'), noJuice = sucoIdx >= 0 && (md[sucoIdx] === 'rem' || tokens[sucoIdx - 1] === 'sem');
  // "troca o sabor", "muda o suco": falta dizer qual
  if (!drinkOp && !Object.keys(out.items).length && !noJuice && ((sucoIdx >= 0 && md[sucoIdx] === 'from') || (/\bsabor\b/.test(n) && (out.fix || md.includes('from')) && /troc|mud|alter|errei|errad/.test(n)))) out.flavorSwap = true;
  if (out.flavorSwap) { /* pergunta o sabor */ }
  else if (noJuice && !drinkOp) out.removed.__suco = 0;
  else if (sucoIdx >= 0 && !drinkOp) { out.drinks.__any = qtyFor(tokens, sucoIdx) || 1; }
  out.ambiguous = ambiguous.map((a) => ({ word: a.word, options: a.options, qty: qtyFor(tokens, a.pos) || 1 }));
  // "3 marmitas" sem prato
  if (!hits.length && !ambiguous.length) {
    const m = n.match(/(?:^| )(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) (?:marmita|marmitas|marmitex|quentinha|quentinhas|pratos?)/);
    if (m) out.unassigned = /^\d/.test(m[1]) ? +m[1] : NUM[m[1]];
  }

  if (/\b(entrega|entregar|entregue|delivery|levar|leva|traz|trazer|domicilio|envio|enviar|llevar|traer|envian|envias)\b/.test(n)) out.delivery = true;
  if (/\b(retirar|retiro|retirada|busco|buscar|balcao|vou ai|vou buscar|pego ai|pegar|recoger|recojo|paso a buscar|voy a buscar|mostrador|voy para alla)\b/.test(n)) out.delivery = false;
  if (/\bpix\b/.test(n)) out.pay = 'pix';
  if (/\b(dinheiro|especie|cash|em maos|efectivo|plata)\b/.test(n)) out.pay = 'dinheiro';
  if (/\b(cartao|credito|debito|tarjeta|vr|ticket|alelo|sodexo|vale refeicao|vale alimentacao|picpay|maquininha)\b/.test(n)) out.card = true;
  let m = n.match(/(?:troco|cambio|vuelto) (?:para|pra|p|de)? ?(?:rs )?(\d{1,3})/) || n.match(/(?:nota de|de) (?:rs )?(\d{2,3}) ?(?:reais)? ?(?:de troco)?/);
  if (/\b(sem troco|nao precisa de troco|nao preciso de troco|certinho|exato|trocado|sin cambio|sin vuelto|sin troco|justo)\b/.test(n)) out.change = 0;
  else if (/troco|cambio|vuelto/.test(n) && m) out.change = +m[1] * 100;
  else if (m && out.pay === 'dinheiro' && /troco|cambio|vuelto/.test(n)) out.change = +m[1] * 100;

  if (out.change !== undefined && !out.pay && !out.card) { out.pay = 'dinheiro'; out.payTroco = true; } // falou de troco: e dinheiro

  // endereco (usa o texto original para manter numeros e acentos)
  const vias = raw.match(/\b(?:rua|r\.|avenida|av\.?|travessa|tv\.|alameda|estrada|largo|pra[cç]a|beco|viela|calle)\s[^\n;]{1,120}/gi), via = vias && (vias.find((x) => /\d/.test(x)) || vias[0]); // com duas linhas de rua, vale a que tem numero
  const am = (via && [via]) || raw.match(/(?:endere[cç]o|direcci[oó]n)[:\s]+(?!(?:de|do|da) (?:voc|vc|loja|restaurante|ustedes)|errad|nov|por favor|para|pra)([^\n;?]{5,140})(?!\?)$/im);
  if (am) out.address = (am[1] || am[0]).trim().split(/[,;.]?\s+(?:pago|paga|pagar|pagamento|no pix|em dinheiro|no dinheiro|pix|dinheiro|sem troco|troco)\b/i)[0].replace(/[\s,.;]+(pix|dinheiro|entrega|sem troco|troco.*)$/i, '').replace(/[\s,.;]+$/, '').trim();

  const nm = raw.match(/(?:meu nome [eé]|me chamo|sou (?:o|a)|aqui [eé] (?:o|a)|mi nombre es|me llamo|soy)\s+([A-Za-zÀ-ÿ]{2,20})/i);
  if (nm) out.name = nm[1][0].toUpperCase() + nm[1].slice(1).toLowerCase();

  // so vale como SIM se a mensagem for SO isso: "sim, e mais um suco" nao confirma nada
  const emoji = !n && /^[\s\u{1F44D}\u{1F44C}\u2705\u{1F3FB}-\u{1F3FF}\uFE0F]+$/u.test(raw) && raw.trim().length > 0;
  out.yes = emoji || (tokens.length > 0 && tokens.length <= 9 && tokens.some((t) => YES.has(t)) && tokens.every((t) => YES.has(t) || FILL.has(t)));
  out.saidYes = out.yes || YES.has(tokens[0]);
  out.more = /\b(mais|tambem|adiciona|acrescenta|inclui|outro|outra|coloca|bota|poe|otro|otra|tambien|agrega)\b/.test(n.replace(/\b(uma? .{3,40}?) (?:e )?(?:a |o )?outr[ao]\b/, '$1')); // "uma de X e a outra de Y" e lista, nao acrescimo
  out.only = /\b(so|somente|apenas|solo)\b/.test(n) && !/\bso isso\b/.test(n) && !/\b(?:so|somente|apenas) (?:com )?(?:o |a )?(macarrao|arroz|feijao|farofa|mistura)\b/.test(n);
  // "vai ser tudo frango": todas as marmitas sao desse prato
  { const ks = Object.keys(out.items); if (ks.length === 1 && bare.length && /\b(tudo|todas|todos)\b/.test(n) && !/\btudo (bem|bom|certo|joia|em paz)\b/.test(n)) { out.all = ks[0]; if (said) out.said = said; } }
  out.hold = /\b(espera|espere|pera|perai|calma|um momento|um minuto|um minutinho|1 minuto|ja volto|ja te (?:falo|digo|respondo)|vou ver|vou perguntar|deixa eu ver|ainda nao|nao terminei|to vendo|estou vendo|momentinho|pensando|un momento)\b/.test(n);
  out.thanks = tokens.length > 0 && tokens.length <= 8 && /\b(obrigad[oa]|obg|brigad[oa]|valeu|vlw|gracias|deus abencoe)\b/.test(n);
  out.no = /^(nao|no|n|errado|trocar|mudar|alterar|corrigir|cancela|cancelar)( .*)?$/.test(n);
  out.cancel = /\b(cancela|cancelar|desisti|desistir|deixa pra la|olvidalo|ya no|nao quero mais)\b/.test(n) && !Object.keys(out.removed).length;
  out.wantsHuman = /\b(atendente|humano|pessoa|alguem|gerente|dono|dona|reclamacao|reclamar|ligar|falar com|persona|asesor|ayuda|hablar con|alguien|queja)\b/.test(n);
  out.greeting = /^(hola+|buenas|buen dia|buenos dias|buenas tardes|buenas noches|oi+|ola+|opa|bom dia|boa tarde|boa noite|e ai|eai|hey|hello|salve)\b|^boa$/.test(n);
  out.menu = /\b(cardapio|menu|que tem|o que tem|tem o que|opcoes|hoje|que hay|hay hoy|carta|hoy)\b/.test(n);
  out.status = /\b(?:deu certo|(?:pedido|pedi) .*(?:confirmou|foi confirmado|ta confirmado|entrou|caiu ai|registrou)|(?:chegou|recebeu|receberam) (?:o )?meu pedido)\b/.test(n) || /\b(cade|status|onde esta|demora|ja saiu|meu pedido|quanto tempo|vai demorar|donde esta|cuanto demora|mi pedido|cuanto tarda)\b/.test(n);
  out.es = /\b(quiero|quisiera|queria un|hola|gracias|pollo|jugo|efectivo|domicilio|recoger|cuanto|buenas|calle|papa|huevo|frijol|guayaba|mango|tortilla|necesito|almuerzo|almuerzos|pedido para|cambio|si)\b/.test(n) && !/\b(voce|obrigado|obrigada|quero|marmita|dinheiro|entrega na)\b/.test(n);
  out.edits = Object.keys(out.removed).length + out.swapFrom.length > 0 || !!out.swapTo || !!out.flavorSwap;
  const HM = '(\\d{1,2})\\s*(?:h(?:s|rs|oras?)?\\s*(\\d{2})?|:\\s*(\\d{2})\\s*(?:h|hs|hrs|horas?)?)';
  // horario pedido vai como observacao: "para 12h30", "pra meio dia"
  const hr = raw.match(new RegExp('^\\s*(?:(?:la |lá )?(?:pelas|pras|pra|para|às|as|ás|umas|por volta das?)\\s+)?(?:as |às )?' + HM + '(?:\\s*(?:por favor|pf|pfv|pode ser|ta bom|blz|ok|tá bom))?\\s*[.!]*\\s*$', 'im')) || raw.match(/\b(?:para|pra|às|as|ás|lá pelas|por volta das?)\s+(?:as |às )?(\d{1,2})\s*(?:h(?:s|rs|oras?)?\s*(\d{2})?|:(\d{2}))(?![\w])/i), md2 = /\b(?:pra|para|ao|por volta do) meio dia\b/.test(n);
  if (hr || md2) { const t = hr ? 'para ' + hr[1] + 'h' + (hr[2] || hr[3] || '') : 'para meio-dia'; out.obs = (out.obs ? out.obs + ', ' : '') + t; }
  // pergunta, nao pedido: "tem suco?", "quanto e o frango?"
  out.question = (/\?\s*$/.test(raw.trim()) || /^(tem|voces tem|vcs tem|ainda tem|hoje tem|quanto|qual|quais|que sabor|sabores)\b/.test(n)) && /\b(tem|quanto|qual|quais|que|sabor|sabores|vem|valor|preco|sobrou|acabou|hay|cuanto)\b/.test(n) && !/\b(quero|queria|manda|me ve|vou querer|pode ser|\d+)\b/.test(n);
  out.otherDay = /\b(amanha|depois de amanha|semana que vem|proxima semana|segunda feira|terca feira|quarta feira|quinta feira|sexta feira|manana|(?:para|pra) (?:a |o )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?! (?:casa|rua|porta|travessa|entrada|viela|andar|vila)))\b/.test(n) && !/\bobrigad|ate amanha\b/.test(n);
  out.special = /\b(fiado|pago depois|pagar depois|pendura|desconto|encomendas?|encomendar(?! (?:uma?|1|duas|2|tres|3) marmit\w* (?:pra|para) hoje)|evento|metade|meio a meio|dividir o pagamento|orcamento|nota fiscal)\b/.test(n);
  out.sameAddr = /\b(mesmo (endereco|lugar|local)|endereco de sempre|de sempre|misma direccion)\b/.test(n);
  out.hasOrderData = Object.keys(out.items).length + Object.keys(out.drinks).length + out.unassigned + out.ambiguous.length > 0;
  return out;
}
// Junta a mensagem nova no pedido em andamento. Repetir "2 frango" continua 2; so soma com "mais", "tambem", "outro"...
// cart: { items, drinks }. Usado pelo robo e pela tela Conversas.
function apply(cart, p) {
  const I = cart.items, D = cart.drinks, box = (id) => (id in I ? I : id in D ? D : null);
  Object.entries(p.removed || {}).forEach(([id, q]) => {
    if (id === '__suco') { Object.keys(D).forEach((k) => delete D[k]); return; }
    const b = box(id); if (!b) return; if (q && b[id] > q) b[id] -= q; else delete b[id];
  });
  (p.swapFrom || []).forEach((f) => {
    const b = box(f.id), had = b ? b[f.id] : 0, q = f.qty && had > f.qty ? f.qty : had;
    if (b) { if (had > q) b[f.id] -= q; else delete b[f.id]; }
    if (p.swapTo && p.swapTo.kind === f.kind) { const t = f.kind === 'dish' ? I : D; t[p.swapTo.id] = (t[p.swapTo.id] || 0) + (q || f.qty || 1); }
  });
  if (p.swapTo && p.swapTo.any) { const t = p.swapTo.kind === 'dish' ? I : D, ks = Object.keys(t).filter((k) => k !== '__any'); // so um prato/suco no pedido: troca todos
    if (ks.length === 1) { const q = t[ks[0]]; delete t[ks[0]]; t[p.swapTo.id] = q; } else if (!ks.length) t[p.swapTo.id] = 1; else if (!(p.swapTo.id in t)) cart.which = p.swapTo; }
  if (p.only && Object.keys(p.items).length && !p.edits) Object.keys(I).forEach((k) => delete I[k]);
  const put = (b, k, v) => { if (p.solto && p.solto[k] && b[k] && !p.more && !p.only) return; b[k] = p.more && !p.only ? (b[k] || 0) + v : v; };
  if (p.all) { const t = Math.max(p.said || 0, cart.said || 0, Object.values(I).reduce((a, b) => a + b, 0), 1); Object.keys(I).forEach((k) => delete I[k]); I[p.all] = t; }
  else Object.entries(p.items).forEach(([k, v]) => put(I, k, v));
  Object.entries(p.drinks).forEach(([k, v]) => { if (k !== '__any') put(D, k, v); });
}
// pediu "frango assado" em dia de frango ao molho (ou o contrario): devolve { quis, tem } para avisar, em vez de trocar calado
function outroFrango(text, p, dishes) {
  const t = norm(text), d = dishes.find((x) => p.items[x.slug] && /^frango/.test(norm(x.name))); if (!d) return null; const n = norm(d.name);
  const quis = /\bfrang[oa]s? (?:a |ao |no |com |de )?molho\b/.test(t) ? 'ao molho' : /\bfrang[oa]s? assad[oa]s?\b/.test(t) ? 'assado' : null; if (!quis || n.includes(quis) || dishes.some((x) => norm(x.name) === 'frango ' + quis)) return null;
  return { quis, tem: d.name };
}
module.exports = { outroFrango, parse, norm, apply, precoExtras };
