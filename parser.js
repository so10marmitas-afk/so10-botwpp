'use strict';
// Interpreta mensagens de pedido em portugues. Sem IA: regras + cardapio do dia.
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/r\$\s*/g, ' rs ').replace(/(\d)[,.](\d)/g, '$1_$2').replace(/[^a-z0-9_\/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

const NUM = { uno: 1, una: 1, cuatro: 4, siete: 7, ocho: 8, nueve: 9, diez: 10, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, quinze: 15, vinte: 20 };
const SKIP = new Set(['jugo', 'jugos', 'almuerzo', 'almuerzos', 'platos', 'plato', 'porcion', 'de', 'da', 'do', 'das', 'dos', 'marmita', 'marmitas', 'marmitex', 'marmitex', 'x', 'com', 'a', 'o', 'e', 'suco', 'sucos', 'prato', 'pratos', 'quentinha', 'quentinhas']);
const STOP = new Set(['com', 'ao', 'de', 'da', 'do', 'e', 'a', 'o']);
// apelidos uteis por prato (slug -> palavras)
const ALIAS = {
  'feijao-preto-bisteca': ['bisteca', 'feijao', 'feijoada', 'bistec', 'frijol', 'frijoles'],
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

// acha mencoes: devolve [{pos, len, kind, id}]
function findMentions(tokens, dishes) {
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

function parse(text, ctx) {
  // ctx: { dishes:[{slug,name}], drinks:[{slug,name}] }
  const raw = String(text || '');
  const n = norm(raw);
  const tokens = n.split(' ').filter(Boolean);
  const out = { items: {}, drinks: {}, unassigned: 0, ambiguous: [], delivery: null, pay: null, change: undefined, address: null, name: null, yes: false, no: false, wantsHuman: false, greeting: false, menu: false, status: false, cancel: false };

  const { hits, ambiguous } = findMentions(tokens, ctx.dishes);
  // mesma mencao com duas palavras ("bisteca com feijao") conta uma vez
  const merged = [];
  hits.forEach((h) => { const l = merged[merged.length - 1]; if (l && l.kind === h.kind && l.id === h.id && h.pos - (l.pos + l.len) <= 2 && tokens.slice(l.pos + l.len, h.pos).every((t) => SKIP.has(t))) return; merged.push(h); });
  merged.forEach((h) => {
    let q = qtyFor(tokens, h.pos);
    if (q == null) q = 1;
    if (h.kind === 'dish') out.items[h.id] = (out.items[h.id] || 0) + q;
    else out.drinks[h.id] = (out.drinks[h.id] || 0) + q;
  });
  // "suco" sem sabor
  const sucoIdx = tokens.findIndex((t) => t === 'suco' || t === 'sucos' || t === 'jugo' || t === 'jugos');
  if (sucoIdx >= 0 && !Object.keys(out.drinks).length) { out.drinks.__any = qtyFor(tokens, sucoIdx) || 1; }
  out.ambiguous = ambiguous.map((a) => ({ word: a.word, options: a.options, qty: qtyFor(tokens, a.pos) || 1 }));
  // "3 marmitas" sem prato
  if (!hits.length && !ambiguous.length) {
    const m = n.match(/(?:^| )(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) (?:marmita|marmitas|marmitex|quentinha|quentinhas|pratos?)/);
    if (m) out.unassigned = /^\d/.test(m[1]) ? +m[1] : NUM[m[1]];
  }

  if (/\b(entrega|entregar|entregue|delivery|manda|mandar|levar|leva|traz|trazer|domicilio|envio|enviar|llevar|traer|envian|envias)\b/.test(n)) out.delivery = true;
  if (/\b(retirar|retiro|retirada|busco|buscar|balcao|vou ai|vou buscar|pego ai|pegar|recoger|recojo|paso a buscar|voy a buscar|mostrador|voy para alla)\b/.test(n)) out.delivery = false;
  if (/\bpix\b/.test(n)) out.pay = 'pix';
  if (/\b(dinheiro|especie|cash|em maos|efectivo|plata)\b/.test(n)) out.pay = 'dinheiro';
  if (/\b(cartao|credito|debito|tarjeta)\b/.test(n)) out.card = true;
  let m = n.match(/(?:troco|cambio|vuelto) (?:para|pra|p|de)? ?(?:rs )?(\d{1,3})/) || n.match(/(?:nota de|de) (?:rs )?(\d{2,3}) ?(?:reais)? ?(?:de troco)?/);
  if (/\b(sem troco|nao precisa de troco|nao preciso de troco|certinho|exato|trocado|sin cambio|sin vuelto|sin troco|justo)\b/.test(n)) out.change = 0;
  else if (/troco|cambio|vuelto/.test(n) && m) out.change = +m[1] * 100;
  else if (m && out.pay === 'dinheiro' && /troco|cambio|vuelto/.test(n)) out.change = +m[1] * 100;

  // endereco (usa o texto original para manter numeros e acentos)
  const am = raw.match(/\b(?:rua|r\.|avenida|av\.?|travessa|tv\.|alameda|estrada|largo|pra[cç]a|beco|viela|calle)\s[^\n;]{3,120}/i) || raw.match(/(?:endere[cç]o|direcci[oó]n)[:\s]+([^\n;]{5,140})/i);
  if (am) out.address = (am[1] || am[0]).trim().split(/[,;.]?\s+(?:pago|paga|pagar|pagamento|no pix|em dinheiro|no dinheiro|pix|dinheiro|sem troco|troco)\b/i)[0].replace(/[\s,.;]+(pix|dinheiro|entrega|sem troco|troco.*)$/i, '').replace(/[\s,.;]+$/, '').trim();

  const nm = raw.match(/(?:meu nome [eé]|me chamo|sou (?:o|a)|aqui [eé] (?:o|a)|mi nombre es|me llamo|soy)\s+([A-Za-zÀ-ÿ]{2,20})/i);
  if (nm) out.name = nm[1][0].toUpperCase() + nm[1].slice(1).toLowerCase();

  out.yes = /^(sim|si|claro|dale|listo|correcto|s|isso|isso mesmo|pode|pode ser|confirmo|confirma|confirmado|ok|okay|certo|correto|fechado|fechou|beleza|blz|bora|manda ai|positivo)( .*)?$/.test(n);
  out.no = /^(nao|no|n|errado|trocar|mudar|alterar|corrigir|cancela|cancelar)( .*)?$/.test(n);
  out.cancel = /\b(cancela|cancelar|desisti|desistir|deixa pra la|olvidalo|ya no)\b/.test(n);
  out.wantsHuman = /\b(atendente|humano|pessoa|alguem|gerente|dono|dona|reclamacao|reclamar|ligar|falar com|persona|asesor|ayuda|hablar con|alguien|queja)\b/.test(n);
  out.greeting = /^(hola+|buenas|buen dia|buenos dias|buenas tardes|buenas noches|oi+|ola+|opa|bom dia|boa tarde|boa noite|e ai|eai|hey|hello|salve)\b/.test(n);
  out.menu = /\b(cardapio|menu|que tem|o que tem|tem o que|opcoes|hoje|que hay|hay hoy|carta|hoy)\b/.test(n);
  out.status = /\b(cade|status|onde esta|demora|ja saiu|meu pedido|quanto tempo|donde esta|cuanto demora|mi pedido|cuanto tarda)\b/.test(n);
  out.es = /\b(quiero|quisiera|queria un|hola|gracias|pollo|jugo|efectivo|domicilio|recoger|por favor|cuanto|buenas|calle|papa|huevo|frijol|guayaba|mango|tortilla|necesito|almuerzo|almuerzos|pedido para|cambio|si)\b/.test(n) && !/\b(voce|obrigado|obrigada|quero|marmita|dinheiro|entrega na)\b/.test(n);
  out.hasOrderData = Object.keys(out.items).length + Object.keys(out.drinks).length + out.unassigned + out.ambiguous.length > 0;
  return out;
}
module.exports = { parse, norm };
