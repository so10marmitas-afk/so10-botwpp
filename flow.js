'use strict';
const { parse } = require('./parser');
const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
const ESN = { 'feijao-preto-bisteca': 'Frijol negro con bistec', 'frango-ao-molho': 'Pollo en salsa', 'carne-moida-batata': 'Carne molida con papa', 'frango-assado': 'Pollo al horno', 'toscana-assada': 'Chorizo toscano al horno', 'omelete': 'Tortilla de huevo', 'calabresa-acebolada': 'Calabresa con cebolla', goiaba: 'Jugo de guayaba', manga: 'Jugo de mango' };
const L = (s, pt, es) => (s.lang === 'es' ? es : pt);
const HUMAN_MUTE_MS = 2 * 3600 * 1000;
// deps.observe: modo observador — nunca silencia o robo (para comparar com o atendimento humano)

// deps: { menu(), createOrder(p), lastOrder(phone), handoff({phone,name,reason,text}), now() }
function makeBot(deps) {
  const S = new Map();
  const fresh = () => ({ items: {}, drinks: {}, delivery: null, address: null, pay: null, change: undefined, name: null, unassigned: 0 });
  const st = (phone) => { if (!S.has(phone)) S.set(phone, { d: fresh(), step: 'idle', fails: 0, mutedUntil: 0, pending: null, amb: [] });
    const s = S.get(phone), now = deps.now();
    if (s.at && now - s.at > 3 * 3600e3) { s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = []; s.fails = 0; s.pixProof = null; s.ck = null; } // conversa antiga nao mistura com pedido novo
    s.at = now; return s; };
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
    if (d.delivery === null) { s.pending = 'delivery'; return L(s, 'É para *entrega* ou você vai *retirar* aqui?', '¿Es para *entrega a domicilio* o vas a *recoger* aquí?'); }
    if (d.delivery && !d.address) { s.pending = 'address'; return L(s, 'Qual o endereço? (rua, número e bairro)', '¿Cuál es la dirección? (calle, número y barrio)'); }
    if (!d.pay && s.pixProof && deps.now() - s.pixProof < 3 * 3600e3) d.pay = 'pix';
    if (!d.pay) { s.pending = 'pay'; return L(s, 'Vai pagar no *Pix* ou em *dinheiro*?', '¿Vas a pagar con *Pix* o en *efectivo*?'); }
    if (d.pay === 'dinheiro' && d.change === undefined) { s.pending = 'change'; return L(s, 'Precisa de troco? Diga *sem troco* ou para quanto (ex: _troco para 50_).', '¿Necesitas cambio? Di *sin cambio* o para cuánto (ej: _cambio para 50_).'); }
    const { lines, sub } = summary(m, d, s);
    s.pending = 'confirm'; s.step = 'confirming';
    return L(s, '*Confere seu pedido:*\n', '*Revisa tu pedido:*\n') + lines.map((l) => '• ' + l).join('\n') + L(s, `\n\nMarmitas e sucos: ${brl(sub)}\n`, `\n\nAlmuerzos y jugos: ${brl(sub)}\n`) +
      (d.delivery ? L(s, `Entrega: R$ 2 a R$ 5 (a cozinha confirma pelo endereço)\n📍 ${d.address}\n`, `Entrega: R$ 2 a R$ 5 (la cocina lo confirma según la dirección)\n📍 ${d.address}\n`) : L(s, 'Retirada no balcão (sem taxa)\n', 'Recoger en el mostrador (sin costo)\n')) +
      (d.pay === 'pix' ? L(s, 'Pagamento: Pix\n', 'Pago: Pix\n') : L(s, 'Pagamento: dinheiro' + (d.change ? ` (troco para ${brl(d.change)})` : ' (sem troco)') + '\n', 'Pago: efectivo' + (d.change ? ` (cambio para ${brl(d.change)})` : ' (sin cambio)') + '\n')) +
      L(s, '\nEstá certo? Responda *SIM* para confirmar ou me diga o que mudar.', '\n¿Está bien? Responde *SÍ* para confirmar o dime qué cambiar.');
  }

  function merge(s, p, text) {
    const d = s.d;
    if (s.pending === 'address' && !p.address && text.trim().length >= 5 && !p.yes && !p.no) p.address = text.trim();
    if (s.pending === 'flavor') {
      const g = /goiaba|guayaba/i.test(text), mg = /manga|mango/i.test(text);
      if (g || mg) { const q = d.drinks.__any || 1; delete d.drinks.__any; if (g) d.drinks.goiaba = (d.drinks.goiaba || 0) + (mg ? 1 : q); if (mg) d.drinks.manga = (d.drinks.manga || 0) + (g ? 1 : q); p.drinks = {}; }
    }
    if (s.pending === 'change' && p.change === undefined) { const n = text.match(/(\d{1,3})/); if (n) p.change = +n[1] * 100; }
    if (s.pending === 'pay' && !p.pay) { if (/pix/i.test(text)) p.pay = 'pix'; }
    if (s.amb.length && Object.keys(p.items).length) s.amb.shift();
    for (const [k, v] of Object.entries(p.items)) d.items[k] = (d.items[k] || 0) + v;
    for (const [k, v] of Object.entries(p.drinks)) { if (k === '__any') d.drinks.__any = v; else d.drinks[k] = (d.drinks[k] || 0) + v; }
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
    if (fromMe) { if (!deps.observe) s.mutedUntil = now + HUMAN_MUTE_MS; return { replies: [] }; }
    if (now < s.mutedUntil) return { replies: [] };
    const hand = async (reason, msg) => {
      await deps.handoff({ phone, name, reason, text });
      if (!deps.observe) s.mutedUntil = now + HUMAN_MUTE_MS; s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = [];
      return { replies: [msg || L(s, 'Já chamei alguém da equipe para te atender. Aguarde um instante, por favor! 🙏', 'Ya llamé a alguien del equipo para atenderte. Espera un momento, por favor. 🙏')], handoff: reason };
    };
    if (kind === 'image' || kind === 'document') {
      s.pixProof = now;
      await deps.handoff({ phone, name, reason: 'Imagem/comprovante recebido (conferir o Pix)', text });
      return { replies: [L(s, 'Recebi seu comprovante, obrigado! 🙏 A equipe vai conferir o Pix. Agora me diga o que você quer pedir.', '¡Recibí tu comprobante, gracias! 🙏 El equipo va a verificar el Pix. Ahora dime qué quieres pedir.')], handoff: 'comprovante' };
    }
    if (kind !== 'text') return hand('Mensagem de ' + (kind === 'audio' ? 'áudio' : kind), kind === 'audio' ? L(s, 'Recebi seu áudio! Vou chamar alguém da equipe para te responder. Se preferir, pode escrever o pedido aqui. 🙏', '¡Recibí tu audio! Voy a llamar a alguien del equipo para responderte. Si prefieres, puedes escribir tu pedido aquí. 🙏') : null);
    const m = await deps.menu();
    const p = parse(text, { dishes: m.dishes, drinks: m.drinks });
    const nt = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/\b(paguei|ja paguei|pagamento feito|fiz o pix|pix feito|enviei o pix|mandei o pix|comprovante|ya pague|pague|hice el pix|ya hice el pago|transferi)\b/.test(nt)) {
      s.pixProof = now;
      if (!p.hasOrderData) {
        await deps.handoff({ phone, name, reason: 'Cliente diz que pagou o Pix (conferir)', text });
        s.lang = p.es ? 'es' : s.lang;
        return { replies: [L(s, 'Obrigado! 🙏 A equipe vai conferir o Pix. Agora me diga o que você quer pedir.', '¡Gracias! 🙏 El equipo va a verificar el Pix. Ahora dime qué quieres pedir.')], handoff: 'comprovante' };
      }
    }
    if (p.es) s.lang = 'es'; else if (/\b(voce|obrigad[oa]|quero|marmita|dinheiro|oi|ola)\b/i.test(text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) s.lang = 'pt';

    if (p.wantsHuman) return hand('Cliente pediu atendente');
    if (p.cancel && s.step !== 'idle') { s.d = fresh(); s.step = 'idle'; s.pending = null; s.amb = []; return { replies: [L(s, 'Pedido cancelado. Quando quiser pedir de novo é só chamar! 👍', 'Pedido cancelado. ¡Cuando quieras pedir de nuevo, solo escríbenos! 👍')] }; }
    if (p.card) return { replies: [L(s, 'Aqui a gente só aceita *Pix* ou *dinheiro*, tudo bem?', 'Aquí solo aceptamos *Pix* o *efectivo*, ¿está bien?')] };
    if (p.status && !p.hasOrderData) {
      const o = await deps.lastOrder(phone);
      if (o) { const T = s.lang === 'es' ? { novo: 'recibido, va a entrar a la cocina', preparando: 'en preparación', pronto: 'listo' + (o.is_delivery ? ', ya sale a entrega' : ', puedes recogerlo'), em_entrega: 'en camino', entregue: 'entregado', cancelado: 'cancelado' } : { novo: 'recebido, vai entrar na cozinha', preparando: 'sendo preparado', pronto: 'pronto' + (o.is_delivery ? ', já já sai para entrega' : ', pode retirar'), em_entrega: 'a caminho', entregue: 'entregue', cancelado: 'cancelado' }; return { replies: [L(s, `Seu pedido *#${o.number}* está ${T[o.status] || o.status}.`, `Tu pedido *#${o.number}* está ${T[o.status] || o.status}.`) + (o.pay_method === 'pix' && !o.paid ? L(s, '\nAinda não identificamos o Pix.', '\nTodavía no identificamos el Pix.') : '')] }; }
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

    if (s.step === 'confirming' && p.yes) {
      const v = validate(m, s.d);
      if (v && v.big) return hand('Pedido grande (15+ marmitas)', L(s, 'Pedido grande! Vou chamar alguém da equipe para combinar prazo e entrega. 🙏', '¡Pedido grande! Voy a llamar a alguien del equipo para acordar plazo y entrega. 🙏'));
      if (v && v.sold) { const nm = m.dishes.find((x) => x.slug === v.sold).name; delete s.d.items[v.sold]; s.step = 'collecting'; return { replies: [L(s, `Poxa, *${nm}* acabou hoje. Quer trocar por outro prato?`, `Lo sentimos, *${ESN[v.sold] || nm}* se terminó hoy. ¿Quieres cambiar por otro plato?`)] }; }
      const d = s.d, items = [];
      Object.entries(d.items).forEach(([id, qty]) => items.push({ kind: 'dish', id, qty }));
      Object.entries(d.drinks).forEach(([id, qty]) => items.push({ kind: 'drink', id, qty }));
      try {
        s.ck = s.ck || `wa-${phone}-${now}`;
        const r = await deps.createOrder({ client_key: s.ck, channel: 'whatsapp', is_delivery: !!d.delivery, address: d.address || '', phone, name: d.name || name || '', pay_method: d.pay, cash_change_for_cents: d.pay === 'dinheiro' && d.change ? d.change : null, items, notes: (s.pixProof && d.pay === 'pix') ? 'Cliente enviou comprovante Pix antes do pedido' : '' });
        s.d = fresh(); s.step = 'idle'; s.pending = null; s.fails = 0; s.amb = []; s.ck = null;
        let msg = L(s, `✅ Pedido *#${r.number}* recebido!\n`, `✅ ¡Pedido *#${r.number}* recibido!\n`);
        const hadProof = !!s.pixProof; s.pixProof = null;
        if (r.fee_pending) msg += L(s, 'Estamos confirmando a taxa de entrega e já te aviso o valor total' + (d.pay === 'pix' ? ' e a chave Pix' : '') + '.', 'Estamos confirmando el costo de entrega y te aviso el total' + (d.pay === 'pix' ? ' y la clave Pix' : '') + '.');
        else msg += `Total: *${brl(r.total_cents)}*.` + (d.pay === 'pix' && m.pixKey && !hadProof ? L(s, `\nChave Pix: *${m.pixKey}*\nDepois de pagar, me mande o comprovante.`, `\nClave Pix: *${m.pixKey}*\nDespués de pagar, envíame el comprobante.`) : '');
        return { replies: [msg], order: r };
      } catch (e) {
        return hand('Erro ao criar pedido: ' + (e && e.message), L(s, 'Não consegui registrar agora. Já chamei alguém da equipe para finalizar com você. 🙏', 'No pude registrarlo ahora. Ya llamé a alguien del equipo para terminar contigo. 🙏'));
      }
    }

    merge(s, p, text);
    const understood = p.hasOrderData || p.delivery !== null || p.address || p.pay || p.change !== undefined || p.name || (s.step !== 'idle');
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
    return { replies: [ask(m, s)] };
  }
  // guarda as conversas em andamento, para nao perder o pedido se o computador reiniciar
  const dump = () => JSON.stringify([...S].filter(([, v]) => deps.now() - (v.at || 0) < 6 * 3600e3));
  const restore = (txt) => { try { JSON.parse(txt).forEach(([k, v]) => S.set(k, v)); } catch (e) {} };
  return { onMessage, forget: (p) => S.delete(p), dump, restore, _state: S };
}
module.exports = { makeBot };
