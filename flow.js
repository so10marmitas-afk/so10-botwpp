'use strict';
const { parse, apply } = require('./parser');
const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
const ESN = { 'feijao-preto-bisteca': 'Frijol negro con bistec', 'frango-ao-molho': 'Pollo en salsa', 'carne-moida-batata': 'Carne molida con papa', 'frango-assado': 'Pollo al horno', 'toscana-assada': 'Chorizo toscano al horno', 'omelete': 'Tortilla de huevo', 'calabresa-acebolada': 'Calabresa con cebolla', goiaba: 'Jugo de guayaba', manga: 'Jugo de mango' };
const L = (s, pt, es) => (s.lang === 'es' ? es : pt);
const HUMAN_MUTE_MS = 2 * 3600 * 1000;
// deps.observe: modo observador — nunca silencia o robo (para comparar com o atendimento humano)

// deps: { menu(), createOrder(p), lastOrder(phone), handoff({phone,name,reason,text}), now() }
function makeBot(deps) {
  const S = new Map();
  const fresh = () => ({ items: {}, drinks: {}, delivery: null, address: null, pay: null, change: undefined, name: null, unassigned: 0, obs: '' });
  const st = (phone) => { if (!S.has(phone)) S.set(phone, { d: fresh(), step: 'idle', fails: 0, mutedUntil: 0, pending: null, amb: [] });
    const s = S.get(phone), now = deps.now();
    if (s.at && now - s.at > 3 * 3600e3) { s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = []; s.fails = 0; s.pixProof = null; s.ck = null; s.known = null; } // conversa antiga nao mistura com pedido novo
    s.at = now; s.nudged = s.warned = false; return s; };
  const reset = (s) => { s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = []; s.fails = 0; s.ck = null; s.known = null; s.addrTry = false; };
  const has = (s) => Object.keys(s.d.items).length + Object.keys(s.d.drinks).length > 0;
  // pedido que este cliente fez ha pouco (90 min) e ainda esta na cozinha
  const recent = async (phone) => { try { const o = await deps.lastOrder(phone); return o && o.created_at && deps.now() - new Date(o.created_at) < 90 * 60e3 && !['entregue', 'cancelado', 'em_entrega'].includes(o.status) ? o : null; } catch (e) { return null; } };
  const same = (m, d, o) => { const a = {}; Object.entries(d.items).forEach(([k, q]) => { const x = m.dishes.find((y) => y.slug === k); a[x ? x.name : k] = q; }); Object.entries(d.drinks).forEach(([k, q]) => { const x = m.drinks.find((y) => y.slug === k); a[x ? x.name : k] = q; });
    const b = {}; (o.order_items || []).forEach((i) => { b[i.name] = (b[i.name] || 0) + i.qty; }); const ks = Object.keys(a); return ks.length > 0 && ks.length === Object.keys(b).length && ks.every((k) => a[k] === b[k]); };
  const drinkTotal = (n, u, p) => Math.floor(n / 2) * p + (n % 2) * u;

  function summary(m, d, s) {
    const names = Object.fromEntries(m.dishes.map((x) => [x.slug, x]));
    let sub = 0; const lines = [];
    for (const [slug, q] of Object.entries(d.items)) { lines.push(`${q}x ${s.lang === 'es' ? (ESN[slug] || names[slug].name) : names[slug].name}`); sub += q * names[slug].price_cents; }
    let dn = 0;
    for (const [slug, q] of Object.entries(d.drinks)) { const dr = m.drinks.find((x) => x.slug === slug); lines.push(`${q}x ${s.lang === 'es' ? ESN[slug] : dr.name}`); dn += q; }
    const u = m.drinks[0] ? m.drinks[0].price_cents : 300, p = m.drinks[0] ? m.drinks[0].pair_price_cents : 500;
    return { lines, sub: sub + drinkTotal(dn, u, p) };
  }
  function menuText(m, s) {
    if (!m.open && m.reason === 'hours') return L(s, 'Agora a gente está fechado. Atendemos de *segunda a sexta, das 10h30 às 14h30*. 😉', 'Ahora estamos cerrados. Atendemos de *lunes a viernes, de 10h30 a 14h30*. 😉');
    if (!m.open) return L(s, 'Hoje a gente não está atendendo. Volta no próximo dia útil! 😉', 'Hoy no atendemos. ¡Vuelve el próximo día hábil! 😉');
    const nm = (d) => (s.lang === 'es' ? (ESN[d.slug] || d.name) : d.name);
    return L(s, '*Cardápio de hoje* (marmita R$ 10):\n', '*Menú de hoy* (almuerzo R$ 10):\n') + m.dishes.map((d) => `• ${nm(d)}${m.sold[d.slug] ? L(s, ' (esgotado)', ' (agotado)') : ''}`).join('\n') +
      L(s, '\n• Suco natural de goiaba ou manga: R$ 3 (2 por R$ 5)', '\n• Jugo natural de guayaba o mango: R$ 3 (2 por R$ 5)');
  }
  const HOWTO = (s) => L(s, 'Pode me mandar o pedido do seu jeito, por exemplo:\n_"2 frango assado e 1 suco de manga, entrega na Rua das Flores 120, pix"_', 'Puedes enviarme tu pedido como quieras, por ejemplo:\n_"2 pollo al horno y 1 jugo de mango, a domicilio en Rua das Flores 120, pix"_');

  function ask(m, s) {
    const d = s.d;
    if (d.drinks.__any) { s.pending = 'flavor'; return L(s, `Qual sabor de suco: *goiaba* ou *manga*? (${d.drinks.__any}x)`, `¿Qué sabor de jugo: *guayaba* o *mango*? (${d.drinks.__any}x)`); }
    if (d.unassigned && !Object.keys(d.items).length) { s.pending = 'which'; return L(s, `Quais pratos você quer nas ${d.unassigned} marmitas?\n`, `¿Qué platos quieres para los ${d.unassigned} almuerzos?\n`) + menuText(m, s); }
    while (s.amb.length) {
      const a = s.amb[0]; const opts = a.options.map((slug) => m.dishes.find((x) => x.slug === slug)).filter(Boolean);
      if (opts.length) { s.pending = 'amb'; return L(s, `"${a.word}" pode ser: ${opts.map((o) => '*' + o.name + '*').join(' ou ')}. Qual deles?`, `"${a.word}" puede ser: ${opts.map((o) => '*' + (ESN[o.slug] || o.name) + '*').join(' o ')}. ¿Cuál de ellos?`); }
      s.amb.shift();
    }
    if (!Object.keys(d.items).length && !Object.keys(d.drinks).length) { s.pending = null; return HOWTO(s); }
    const cnt = Object.values(d.items).reduce((a, b) => a + b, 0);
    if (d.said > cnt) { s.pending = 'rest'; return L(s, `Você falou ${d.said} marmitas, mas só anotei ${cnt}: ${summary(m, { items: d.items, drinks: {} }, s).lines.join(', ')}. O que vai nas outras? Se for só isso, responda *só isso*.`, `Dijiste ${d.said} almuerzos, pero anoté ${cnt}: ${summary(m, { items: d.items, drinks: {} }, s).lines.join(', ')}. ¿Qué va en los otros? Si es solo eso, responde *solo eso*.`); }
    if (d.delivery === null) { s.pending = 'delivery'; return L(s, 'É para *entrega* ou você vai *retirar* aqui?', '¿Es para *entrega a domicilio* o vas a *recoger* aquí?'); }
    if (d.delivery && !d.address) { s.pending = 'address'; return L(s, 'Qual o endereço? (rua, número e bairro)', '¿Cuál es la dirección? (calle, número y barrio)'); }
    if (!d.pay && s.pixProof && deps.now() - s.pixProof < 3 * 3600e3) d.pay = 'pix';
    if (!d.pay) { s.pending = 'pay'; return L(s, 'Vai pagar no *Pix* ou em *dinheiro*?', '¿Vas a pagar con *Pix* o en *efectivo*?'); }
    if (d.pay === 'dinheiro' && d.change === undefined) { s.pending = 'change'; return L(s, 'Precisa de troco? Diga *sem troco* ou para quanto (ex: _troco para 50_).', '¿Necesitas cambio? Di *sin cambio* o para cuánto (ej: _cambio para 50_).'); }
    const { lines, sub } = summary(m, d, s);
    s.pending = 'confirm'; s.step = 'confirming';
    return L(s, '*Confere seu pedido:*\n', '*Revisa tu pedido:*\n') + lines.map((l) => '• ' + l).join('\n') + (d.obs ? '\n📝 ' + d.obs : '') + L(s, `\n\nMarmitas e sucos: ${brl(sub)}\n`, `\n\nAlmuerzos y jugos: ${brl(sub)}\n`) +
      (d.delivery ? L(s, `Entrega: R$ 2 a R$ 5 (a cozinha confirma pelo endereço)\n📍 ${d.address}\n`, `Entrega: R$ 2 a R$ 5 (la cocina lo confirma según la dirección)\n📍 ${d.address}\n`) : L(s, 'Retirada no balcão (sem taxa)\n', 'Recoger en el mostrador (sin costo)\n')) +
      (d.pay === 'pix' ? L(s, 'Pagamento: Pix\n', 'Pago: Pix\n') : L(s, 'Pagamento: dinheiro' + (d.change ? ` (troco para ${brl(d.change)})` : ' (sem troco)') + '\n', 'Pago: efectivo' + (d.change ? ` (cambio para ${brl(d.change)})` : ' (sin cambio)') + '\n')) +
      L(s, '\n*Ainda não foi para a cozinha.* Está tudo certo? Responda só *SIM* e eu mando. Faltou algo ou quer mudar? É só escrever.', '\n*Todavía no fue a la cocina.* ¿Está todo bien? Responde solo *SÍ* y lo envío. ¿Falta algo o quieres cambiar? Escríbelo.');
  }

  const askDup = (s, o) => {
    s.pending = 'addnew'; const min = Math.max(1, Math.round((deps.now() - new Date(o.created_at)) / 60e3));
    return s.dup ? L(s, `Você já fez um pedido igual a esse há ${min} min: o *#${o.number}*, que já está na cozinha. Quer *OUTRO* igual? Responda *OUTRO* para fazer mais um ou *NÃO* se foi repetido.`, `Ya hiciste un pedido igual hace ${min} min: el *#${o.number}*, que ya está en la cocina. ¿Quieres *OTRO* igual? Responde *OTRO* para hacer uno más o *NO* si fue repetido.`)
      : L(s, `Você já tem o pedido *#${o.number}* na cozinha. É para *JUNTAR* nele ou é um pedido *NOVO*?`, `Ya tienes el pedido *#${o.number}* en la cocina. ¿Es para *JUNTAR* con ese o es un pedido *NUEVO*?`);
  };

  function merge(s, p, text) {
    const d = s.d;
    if (s.pending === 'address' && !p.address && text.trim().length >= (s.addrTry ? 1 : 5) && !p.yes && !p.no && !p.hasOrderData && !p.edits && !p.obs && !p.pay && !/\?\s*$/.test(text)) { const t = text.trim().replace(/\s*\n\s*/g, ', '); if (/\d|s\/n|sem numero/i.test(t) || s.addrTry) { p.address = (s.addrTry && s.addrTry !== true ? s.addrTry + ', ' : '') + t; s.addrTry = false; } else s.addrTry = t; }
    else if (d.address && !p.address && !p.hasOrderData && /\b(ap|apto|apartamento|bloco|casa|portao|fundos|referencia|perto|em frente|ao lado|numero|complemento)\b/i.test(text)) d.address = (d.address + ', ' + text.replace(/^\s*(sim|ok|isso|certo)[\s,.!]*/i, '').trim()).slice(0, 190);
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
    apply(d, p); if (p.drinks.__any) d.drinks.__any = p.drinks.__any;
    if (p.said) d.said = p.said;
    if (p.obs && !d.obs.includes(p.obs)) d.obs = (d.obs ? d.obs + ', ' : '') + p.obs;
    if (p.unassigned) d.unassigned = p.unassigned;
    if (p.ambiguous.length && !Object.keys(p.items).length) s.amb = s.amb.concat(p.ambiguous);
    if (p.delivery !== null) d.delivery = p.delivery;
    if (p.address) { d.address = p.address; if (d.delivery === null) d.delivery = true; }
    if (p.pay) d.pay = p.pay;
    if (p.change !== undefined) d.change = p.change;
    if (p.name) d.name = p.name;
    if (Object.keys(d.items).length) d.unassigned = 0;
  }

  function validate(m, d) {
    for (const slug of Object.keys(d.items)) if (m.sold[slug]) return { sold: slug };
    if (Object.values(d.items).reduce((a, b) => a + b, 0) >= 15) return { big: true };
    return null;
  }

  async function onMessage({ phone, name, text = '', kind = 'text', fromMe = false }) {
    const s = st(phone), now = deps.now();
    if (fromMe) { if (!deps.observe) { s.mutedUntil = now + HUMAN_MUTE_MS; reset(s); } return { replies: [] }; } // a equipe assumiu: o pedido pela metade fica com ela
    if (now < s.mutedUntil) return { replies: [] };
    const hand = async (reason, msg) => {
      await deps.handoff({ phone, name, reason, text });
      if (!deps.observe) s.mutedUntil = now + HUMAN_MUTE_MS; reset(s);
      return { replies: [msg || L(s, 'Já chamei alguém da equipe para te atender. Aguarde um instante, por favor! 🙏', 'Ya llamé a alguien del equipo para atenderte. Espera un momento, por favor. 🙏')], handoff: reason };
    };
    if (kind === 'image' || kind === 'document') {
      const o = has(s) ? null : await recent(phone); if (!o) s.pixProof = now;
      await deps.handoff({ phone, name, reason: (o ? `Pedido #${o.number}: ` : '') + 'Imagem/comprovante recebido (conferir o Pix)', text });
      if (o) return { replies: [L(s, `Recebi! 🙏 A equipe vai conferir o Pix do pedido *#${o.number}*.`, `¡Recibido! 🙏 El equipo va a verificar el Pix del pedido *#${o.number}*.`)], handoff: 'comprovante' };
      if (has(s)) { const mm = await deps.menu(); if (mm.open) return { replies: [L(s, 'Recebi a imagem! 🙏 A equipe vai conferir.\n\n', '¡Recibí la imagen! 🙏 El equipo la va a verificar.\n\n') + ask(mm, s)], handoff: 'comprovante' }; }
      return { replies: [L(s, 'Recebi seu comprovante, obrigado! 🙏 A equipe vai conferir o Pix. Agora me diga o que você quer pedir.', '¡Recibí tu comprobante, gracias! 🙏 El equipo va a verificar el Pix. Ahora dime qué quieres pedir.')], handoff: 'comprovante' };
    }
    if (kind !== 'text') return hand('Mensagem de ' + (kind === 'audio' ? 'áudio' : kind), kind === 'audio' ? L(s, 'Recebi seu áudio! Vou chamar alguém da equipe para te responder. Se preferir, pode escrever o pedido aqui. 🙏', '¡Recibí tu audio! Voy a llamar a alguien del equipo para responderte. Si prefieres, puedes escribir tu pedido aquí. 🙏') : null);
    const m = await deps.menu();
    const p = parse(text, { dishes: m.dishes, drinks: m.drinks });
    const nt = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/\b(paguei|ja paguei|pagamento feito|fiz o pix|pix feito|enviei o pix|mandei o pix|comprovante|ya pague|pague|hice el pix|ya hice el pago|transferi)\b/.test(nt)) {
      const o = has(s) || p.hasOrderData ? null : await recent(phone); if (!o) s.pixProof = now;
      if (o) { await deps.handoff({ phone, name, reason: `Pedido #${o.number}: cliente diz que pagou o Pix (conferir)`, text }); return { replies: [L(s, `Obrigado! 🙏 A equipe vai conferir o Pix do pedido *#${o.number}*.`, `¡Gracias! 🙏 El equipo va a verificar el Pix del pedido *#${o.number}*.`)], handoff: 'comprovante' }; }
      if (!p.hasOrderData && !has(s)) {
        await deps.handoff({ phone, name, reason: 'Cliente diz que pagou o Pix (conferir)', text });
        s.lang = p.es ? 'es' : s.lang;
        return { replies: [L(s, 'Obrigado! 🙏 A equipe vai conferir o Pix. Agora me diga o que você quer pedir.', '¡Gracias! 🙏 El equipo va a verificar el Pix. Ahora dime qué quieres pedir.')], handoff: 'comprovante' };
      }
    }
    if (p.es) s.lang = 'es'; else if (/\b(voce|obrigad[oa]|quero|marmita|dinheiro|oi|ola)\b/i.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) s.lang = 'pt';

    if (p.wantsHuman) return hand('Cliente pediu atendente');
    if (p.cancel && s.step !== 'idle') { reset(s); return { replies: [L(s, 'Pedido cancelado. Quando quiser pedir de novo é só chamar! 👍', 'Pedido cancelado. ¡Cuando quieras pedir de nuevo, solo escríbenos! 👍')] }; }
    if (p.card) return { replies: [L(s, 'Aqui a gente só aceita *Pix* ou *dinheiro*, tudo bem?', 'Aquí solo aceptamos *Pix* o *efectivo*, ¿está bien?')] };
    if (p.status && !p.hasOrderData) {
      const o = await deps.lastOrder(phone);
      if (o) { const T = s.lang === 'es' ? { novo: 'recibido, va a entrar a la cocina', preparando: 'en preparación', pronto: 'listo' + (o.is_delivery ? ', ya sale a entrega' : ', puedes recogerlo'), em_entrega: 'en camino', entregue: 'entregado', cancelado: 'cancelado' } : { novo: 'recebido, vai entrar na cozinha', preparando: 'sendo preparado', pronto: 'pronto' + (o.is_delivery ? ', já já sai para entrega' : ', pode retirar'), em_entrega: 'a caminho', entregue: 'entregue', cancelado: 'cancelado' }; return { replies: [L(s, `Seu pedido *#${o.number}* está ${T[o.status] || o.status}.`, `Tu pedido *#${o.number}* está ${T[o.status] || o.status}.`) + (o.pay_method === 'pix' && !o.paid ? L(s, '\nAinda não identificamos o Pix.', '\nTodavía no identificamos el Pix.') : '')] }; }
    }
    const active = s.step !== 'idle';
    if (!active) { // mensagem depois de um pedido ja feito
      const plain = !p.hasOrderData && !p.greeting && !p.menu;
      const after = plain && (p.cancel || p.yes || p.thanks || p.edits || p.address || p.pay || p.change !== undefined || p.delivery !== null || p.obs || p.no) ? await recent(phone) : null;
      if (after && (p.cancel || p.edits || p.address || p.pay || p.change !== undefined || p.delivery !== null || p.obs)) return hand((p.cancel ? 'QUER CANCELAR o pedido #' : 'Quer MUDAR o pedido #') + after.number, L(s, `O pedido *#${after.number}* já está na cozinha. Vou avisar a equipe agora e já te respondem por aqui. 🙏`, `El pedido *#${after.number}* ya está en la cocina. Aviso al equipo ahora y te responden por aquí. 🙏`));
      if ((after && p.yes) || (p.thanks && !p.hasOrderData)) return { replies: p.thanks ? [L(s, 'Por nada! 😉', '¡De nada! 😉')] : [] };
    }
    if (p.hold && !p.hasOrderData && active) return { replies: [L(s, 'Sem pressa! 😉 Nada vai para a cozinha até você confirmar.', '¡Sin prisa! 😉 Nada va a la cocina hasta que confirmes.')] };
    // ja tem pedido na cozinha: junta, faz outro ou foi repetido?
    if (s.pending === 'addnew') {
      const o = s.known, novo = /\b(novo|outro|outra|separado|nuevo|otro)\b/.test(nt) || (s.dup && p.yes), junta = /\b(junta|juntar|junto|mesmo|soma|somar|acrescenta|acrescentar|adiciona|juntalo|mismo)\b/.test(nt) && !novo;
      if (p.no && !novo && !junta) { reset(s); return { replies: [L(s, `Beleza! Fica só o pedido *#${o.number}*. 👍`, `¡Listo! Queda solo el pedido *#${o.number}*. 👍`)] }; }
      if (junta) { const list = summary(m, s.d, s).lines.join(', '); return hand(`JUNTAR no pedido #${o.number}: ${list}`, L(s, `Certo! Vou pedir para a equipe juntar no *#${o.number}*: ${list}. Já te confirmam por aqui. 🙏`, `¡Listo! Pido al equipo que lo sume al *#${o.number}*: ${list}. Te confirman por aquí. 🙏`)); }
      if (!novo && !p.hasOrderData && !p.edits) return { replies: [askDup(s, o)] };
      if (novo) { s.pending = null; s.okDup = o.number; if (!p.hasOrderData) { s.step = 'collecting'; return { replies: [ask(m, s)] }; } }
    }
    if (!m.open) { // fechado: avisa uma vez a cada 6 horas, para nao ficar repetindo
      if (s.closedAt && now - s.closedAt < 6 * 3600e3) return { replies: [] };
      s.closedAt = now; return { replies: [menuText(m, s)] };
    }
    if (!p.hasOrderData && !p.yes && !p.no) {
      const again = s.step !== 'idle' ? '\n\n' + ask(m, s) : '';
      let faq = null;
      if (/\b(quanto (custa|e|fica|sai)|preco|valor)\b/.test(nt) && !/entrega|taxa|frete/.test(nt)) faq = 'A marmita (½ kg) é *R$ 10*. Suco natural R$ 3 (2 por R$ 5).';
      else if (/\b(taxa|frete)\b|entrega.*(quanto|valor|custa)|quanto.*entrega/.test(nt)) faq = 'A entrega é de *R$ 2 a R$ 5*, conforme o endereço. A cozinha confirma o valor.';
      else if (/horario|que horas|ate que horas|abre|fecha|funciona|aberto/.test(nt)) faq = 'Atendemos de *segunda a sexta, das 10h30 às 14h30*.';
      else if (/endereco|onde (fica|voces|e)|localiza/.test(nt)) faq = 'Estamos na *Rua Verso, 29 B, Vila dos Andrades*.';
      if (faq) return { replies: [faq + again] };
    }
    if (p.unassigned && !Object.keys(p.items).length && !p.drinks.__any && !Object.keys(p.drinks).length && !/marmit|prato|comida|refei|almo|quentinha|hoje|cardapio/.test(nt)) {
      return { replies: [L(s, 'Esse prato não temos hoje 😅 Olha o que tem:\n', 'Ese plato no lo tenemos hoy 😅 Mira lo que hay:\n') + menuText(m, s)] };
    }
    if (s.step === 'idle' && (p.greeting || p.menu) && !p.hasOrderData) return { replies: [L(s, 'Oi! Aqui é o *SÓ 10* 🍱\n', '¡Hola! Aquí es *SÓ 10* 🍱\n') + menuText(m, s) + '\n\n' + HOWTO(s)] };

    if (s.step === 'confirming' && p.no && !p.hasOrderData && !p.edits && !p.address && !p.pay && p.delivery === null && p.change === undefined && !p.obs && nt.replace(/[^a-z ]/g, '').trim().split(' ').length <= 4) return { replies: [L(s, 'Sem problema, ainda não mandei. O que você quer mudar?', 'Sin problema, todavía no lo envié. ¿Qué quieres cambiar?')] };
    if (s.step === 'confirming' && s.pending === 'confirm' && p.yes) {
      const v = validate(m, s.d);
      if (v && v.big) return hand('Pedido grande (15+ marmitas)', L(s, 'Pedido grande! Vou chamar alguém da equipe para combinar prazo e entrega. 🙏', '¡Pedido grande! Voy a llamar a alguien del equipo para acordar plazo y entrega. 🙏'));
      if (v && v.sold) { const nm = m.dishes.find((x) => x.slug === v.sold).name; delete s.d.items[v.sold]; s.step = 'collecting'; return { replies: [L(s, `Poxa, *${nm}* acabou hoje. Quer trocar por outro prato?`, `Lo sentimos, *${ESN[v.sold] || nm}* se terminó hoy. ¿Quieres cambiar por otro plato?`)] }; }
      const prev = await recent(phone); // alguem ja lancou este pedido (site, balcao ou o proprio robo)?
      if (prev && prev.number !== s.okDup) { s.known = prev; s.dup = same(m, s.d, prev); return { replies: [askDup(s, prev)] }; }
      const d = s.d, items = [];
      Object.entries(d.items).forEach(([id, qty]) => items.push({ kind: 'dish', id, qty }));
      Object.entries(d.drinks).forEach(([id, qty]) => items.push({ kind: 'drink', id, qty }));
      try {
        s.ck = s.ck || `wa-${phone}-${now}`;
        const r = await deps.createOrder({ client_key: s.ck, channel: 'whatsapp', is_delivery: !!d.delivery, address: d.address || '', phone, name: d.name || name || '', pay_method: d.pay, cash_change_for_cents: d.pay === 'dinheiro' && d.change ? d.change : null, items, notes: [d.obs, s.pixProof && d.pay === 'pix' ? 'Cliente enviou comprovante Pix antes do pedido' : ''].filter(Boolean).join('. ') });
        reset(s); s.okDup = null;
        let msg = L(s, `✅ Pedido *#${r.number}* recebido e já na cozinha!\n`, `✅ ¡Pedido *#${r.number}* recibido y ya en la cocina!\n`);
        const hadProof = !!s.pixProof; s.pixProof = null;
        if (r.fee_pending) msg += L(s, 'Estamos confirmando a taxa de entrega e já te aviso o valor total' + (d.pay === 'pix' ? ' e a chave Pix' : '') + '.', 'Estamos confirmando el costo de entrega y te aviso el total' + (d.pay === 'pix' ? ' y la clave Pix' : '') + '.');
        else msg += `Total: *${brl(r.total_cents)}*.` + (d.pay === 'pix' && m.pixKey && !hadProof ? L(s, `\nChave Pix: *${m.pixKey}*\nDepois de pagar, me mande o comprovante.`, `\nClave Pix: *${m.pixKey}*\nDespués de pagar, envíame el comprobante.`) : '');
        return { replies: [msg], order: r };
      } catch (e) {
        return hand('Erro ao criar pedido: ' + (e && e.message), L(s, 'Não consegui registrar agora. Já chamei alguém da equipe para finalizar com você. 🙏', 'No pude registrarlo ahora. Ya llamé a alguien del equipo para terminar contigo. 🙏'));
      }
    }

    const wasIdle = s.step === 'idle'; const yesBut = s.step === 'confirming' && p.saidYes && !p.yes, before = JSON.stringify(s.d);
    merge(s, p, text);
    const understood = p.hasOrderData || p.delivery !== null || p.address || p.pay || p.change !== undefined || p.name || p.edits || p.obs || (s.step !== 'idle');
    if (!understood && /\b(quero|queria|queremos|vou querer|me ve|manda|tem)\b/.test(nt)) return { replies: [L(s, 'Esse prato não temos hoje 😅 Olha o que tem:\n', 'Ese plato no lo tenemos hoy 😅 Mira lo que hay:\n') + menuText(m, s)] };
    if (!understood) {
      s.fails++;
      if (s.fails >= 2) return hand('Bot não entendeu a mensagem');
      return { replies: [L(s, 'Não entendi 😅 ', 'No entendí 😅 ') + HOWTO(s) + L(s, '\nOu digite *atendente* para falar com uma pessoa.', '\nO escribe *asesor* para hablar con una persona.')] };
    }
    s.fails = 0;
    if (s.step === 'confirming' || s.step === 'idle') s.step = 'collecting';
    const v = validate(m, s.d);
    if (v && v.big) return hand('Pedido grande (15+ marmitas)', L(s, 'Pedido grande! Vou chamar alguém da equipe para combinar prazo e entrega. 🙏', '¡Pedido grande! Voy a llamar a alguien del equipo para acordar plazo y entrega. 🙏'));
    if (v && v.sold) { const nm = m.dishes.find((x) => x.slug === v.sold).name; delete s.d.items[v.sold]; return { replies: [L(s, `Poxa, *${nm}* acabou hoje. Quer trocar por outro prato?`, `Lo sentimos, *${ESN[v.sold] || nm}* se terminó hoy. ¿Quieres cambiar por otro plato?`)] }; }
    if (wasIdle && has(s)) { // comecou a pedir de novo com um pedido na cozinha
      const o = await recent(phone);
      if (o && o.number !== s.okDup) { s.known = o; s.dup = same(m, s.d, o); if (/\b(novo pedido|pedido novo|outro pedido|nuevo pedido|otro pedido)\b/.test(nt)) s.okDup = o.number; else return { replies: [askDup(s, o)] }; }
    }
    if (s.pending === 'address' && s.addrTry && !s.d.address) return { replies: [L(s, 'Qual o *número* da casa? Se não tiver, me diga um ponto de referência.', '¿Cuál es el *número* de la casa? Si no tiene, dime una referencia.')] };
    if (yesBut && JSON.stringify(s.d) === before) { s.step = 'confirming'; s.pending = 'confirm'; return { replies: [L(s, 'Ainda não mandei, porque você escreveu algo além do SIM e eu não entendi. Se está tudo certo, responda só *SIM*. Para falar com uma pessoa, digite *atendente*.', 'Todavía no lo envié, porque escribiste algo más y no entendí. Si está todo bien, responde solo *SÍ*. Para hablar con una persona, escribe *asesor*.')] }; }
    return { replies: [ask(m, s)] };
  }
  // pedido parado: lembra o cliente uma vez que ainda NAO foi para a cozinha; se nao responder, avisa a equipe
  async function tick() {
    const out = [], now = deps.now(); let m = null;
    for (const [phone, s] of S) {
      const age = now - (s.at || 0);
      if (s.step === 'idle' || !has(s) || now < s.mutedUntil || age < 5 * 60e3 || age > 60 * 60e3 || (s.nudged && (s.warned || age < 15 * 60e3))) continue;
      m = m || await deps.menu(); if (!m.open) break;
      if (!s.nudged) { s.nudged = true; const at = s.pending; out.push({ phone, text: L(s, '⏳ Seu pedido *ainda não foi para a cozinha*. ', '⏳ Tu pedido *todavía no fue a la cocina*. ') + (at === 'confirm' ? L(s, 'Posso mandar? Responda só *SIM*, ou me diga o que mudar.', '¿Lo envío? Responde solo *SÍ*, o dime qué cambiar.') : at === 'addnew' ? askDup(s, s.known) : L(s, 'Falta só isto:\n', 'Falta solo esto:\n') + ask(m, s)) }); }
      else { s.warned = true; const d = { items: s.d.items, drinks: Object.fromEntries(Object.entries(s.d.drinks).filter(([k]) => k !== '__any')) }; await deps.handoff({ phone, name: s.d.name, reason: 'Pedido parado, cliente não confirmou: ' + summary(m, d, s).lines.join(', '), text: '' }); }
    }
    return out;
  }
  // guarda as conversas em andamento, para nao perder o pedido se o computador reiniciar
  const dump = () => JSON.stringify([...S].filter(([, v]) => deps.now() - (v.at || 0) < 6 * 3600e3));
  const restore = (txt) => { try { JSON.parse(txt).forEach(([k, v]) => S.set(k, v)); } catch (e) {} };
  return { onMessage, tick, forget: (p) => S.delete(p), dump, restore, _state: S };
}
module.exports = { makeBot };
