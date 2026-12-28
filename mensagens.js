'use strict';
// Recebe as mensagens do WhatsApp, guarda na conversa (tela Conversas) e, se o robo estiver atendendo, responde e cria o pedido.
const digits = (j) => String(j).split('@')[0].split(':')[0].replace(/\D/g, '');
// 55 11 91234-5678 -> 11912345678. Numero antigo sem o 9 ganha o 9, para bater com o cadastro. Estrangeiro fica inteiro.
function phoneOf(jid) {
  let d = digits(jid); if (/@lid$/.test(jid)) return 'id' + d;
  if (/^55\d{10,11}$/.test(d)) d = d.slice(2); else return d;
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2);
  return d;
}
const textOf = (m) => m.conversation || (m.extendedTextMessage && m.extendedTextMessage.text) || (m.buttonsResponseMessage && m.buttonsResponseMessage.selectedDisplayText) || (m.listResponseMessage && m.listResponseMessage.title) || (m.templateButtonReplyMessage && m.templateButtonReplyMessage.selectedDisplayText) || (m.imageMessage && m.imageMessage.caption) || (m.documentMessage && m.documentMessage.caption) || '';
// null = nao e conversa (reacao, aviso interno, enquete...)
function kindOf(m) {
  if (m.audioMessage) return 'audio'; if (m.imageMessage) return 'image'; if (m.videoMessage || m.ptvMessage) return 'video'; if (m.documentMessage || m.documentWithCaptionMessage) return 'document';
  if (m.stickerMessage) return 'figurinha'; if (m.locationMessage || m.liveLocationMessage) return 'localizacao'; if (m.contactMessage || m.contactsArrayMessage) return 'contato';
  return textOf(m) ? 'text' : null;
}
// so guarda o que a tela sabe abrir com seguranca
const MIDIA = { audio: { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' }, image: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }, document: { 'application/pdf': 'pdf' } };
function mediaOf(kind, m) {
  const x = kind === 'audio' ? m.audioMessage : kind === 'image' ? m.imageMessage : kind === 'document' ? m.documentMessage || (m.documentWithCaptionMessage && m.documentWithCaptionMessage.message && m.documentWithCaptionMessage.message.documentMessage) : null;
  const type = x && String(x.mimetype || '').split(';')[0].trim().toLowerCase(), ext = x && MIDIA[kind][type]; return ext && secs(x.fileLength) <= 5e6 ? { type, ext } : null;
}
const secs = (t) => Number(t && t.low !== undefined ? t.low : t) || 0;

const R = require('./rascunho');
// deps: { api, bot, active(), normalize(content), pnOf(lid), send(jid,text), remember(phone,jid), wait, stat, now() }
function makeHandler(deps) {
  const { api, bot, stat } = deps, seen = new Set(), mine = new Set(), buf = new Map(), chain = new Map();
  // enxurrada: mais de 30 mensagens em 5 minutos do mesmo numero, o robo para de responder; mais de 80, nem registra
  const rate = new Map();
  const hits = (phone) => { const n = deps.now(), a = (rate.get(phone) || []).filter((t) => n - t < 5 * 60e3); a.push(n); rate.set(phone, a.slice(-100)); if (rate.size > 3000) rate.delete(rate.keys().next().value); return a.length; };
  const safe = (p) => Promise.resolve(p).catch((e) => { stat.erro = e.message; console.error('registro', e.message); });
  const cap = (s) => { if (s.size > 3000) s.delete(s.values().next().value); };
  const inOrder = (phone, fn) => { const p = (chain.get(phone) || Promise.resolve()).then(fn).catch((e) => { stat.erro = e.message; console.error('mensagem', e.message); }); chain.set(phone, p); p.then(() => { if (chain.get(phone) === p) chain.delete(phone); }); return p; };

  async function answer(b) { // b: { phone, jid, name, text, kind }
    const te = deps.ensaio && b.kind === 'text' ? await deps.ensaio.msg(b) : null; // #ensaio: conversa de teste, sem pedido
    if (te) { for (const r of te) { await deps.send(b.jid, r, mine, true); await safe(api.log({ phone: b.phone, dir: 'bot', kind: 'text', text: r })); } return; }
    const dv = deps.divulga && b.kind === 'text' ? deps.divulga.resposta(b.jid, b.text) : null; // respondeu a divulgacao
    if (dv && dv.primeira) await safe(api.log({ phone: b.phone, dir: 'note', kind: 'text', text: 'Respondeu a divulgação' }));
    if (dv && dv.diz) { await deps.send(b.jid, dv.diz, mine, true); await safe(api.log({ phone: b.phone, dir: 'bot', kind: 'text', text: dv.diz })); }
    if (dv && dv.fim) return; if (dv && dv.texto) b.text = dv.texto;
    if (!deps.active()) return;
    if (/^id/.test(b.phone)) return safe(api.log({ phone: b.phone, dir: 'note', kind: 'text', text: 'O WhatsApp não mostrou o número deste cliente. Responda por aqui e peça o telefone.' }));
    if (await api.isBlocked(b.phone)) return;
    const who = api.owner ? await api.owner(b.phone) : { staff: await api.withStaff(b.phone) }; if (who.back) bot.release(b.phone, who.back);
    if (who.staff) { bot.forget(b.phone); return; } // equipe assumiu: esquece o pedido pela metade, para nao duplicar
    let falou = ''; // audio curto e claro vale como texto; o resto o robo pede para escrever
    if (b.kind === 'audio' && b.ouviu && api.menu) { const t = await Promise.race([b.ouviu, new Promise((r) => setTimeout(r, 20e3, ''))]); if (typeof t === 'string' && t) { const c = await api.menu().catch(() => null); if (c && c.open && R.simples(t, c)) falou = t; } }
    const res = await bot.onMessage({ phone: b.phone, name: b.name, text: falou ? R.frases(falou).replace(/\n/g, ' ') : b.text, kind: falou ? 'text' : b.kind });
    if (falou && res.replies[0]) res.replies[0] = '🎤 Ouvi seu áudio. Confere se é isso. Da próxima, *escrever* é mais rápido 😉\n\n' + res.replies[0];
    if (res.order) await safe(api.log({ phone: b.phone, dir: 'note', kind: 'text', text: 'Pedido #' + res.order.number + ' criado pelo robô', meta: { order: res.order.number } }));
    if (res.asked) await safe(api.log({ phone: b.phone, dir: 'note', kind: 'text', text: 'Pedido #' + res.asked.number + ': cliente pediu para mudar, esperando a cozinha. ' + res.change, meta: { order: res.asked.number } }));
    for (const r of res.replies) { await deps.send(b.jid, r, mine); await safe(api.log({ phone: b.phone, dir: 'bot', kind: 'text', text: r })); }
    if (deps.saved) deps.saved();
  }
  function queue(b) { // junta "oi" + "quero 2 frango" + "entrega" mandados em seguida numa resposta so
    const old = buf.get(b.phone);
    if (old) { clearTimeout(old.t); if (old.kind === 'text' && b.kind === 'text') b.text = old.text + '\n' + b.text; else flush(b.phone); }
    b.t = setTimeout(() => flush(b.phone), deps.wait); buf.set(b.phone, b);
  }
  function flush(phone) { const b = buf.get(phone); if (!b) return; clearTimeout(b.t); buf.delete(phone); return inOrder(phone, () => answer(b)); }

  async function one(msg) {
    const key = msg.key || {}, id = key.id;
    let jid = key.remoteJid; if (!jid || /@(g\.us|newsletter|broadcast)$/.test(jid) || jid === 'status@broadcast') return;
    if (mine.has(id) || seen.has(id)) return;
    const m = deps.normalize(msg.message);
    if (!m) { if (!key.fromMe) stat.ilegiveis++; return; } // ainda nao decifrada: o WhatsApp reenvia
    const kind = kindOf(m); if (!kind) return;
    seen.add(id); cap(seen); cap(mine);
    let num = jid;
    if (jid.endsWith('@lid')) num = (key.remoteJidAlt && /@s\.whatsapp\.net$/.test(key.remoteJidAlt) && key.remoteJidAlt) || (await Promise.resolve(deps.pnOf(jid)).catch(() => null)) || jid;
    const phone = phoneOf(num), at = secs(msg.messageTimestamp) * 1000 || deps.now(), age = deps.now() - at;
    if (age > 24 * 3600e3) return; // historico antigo nao interessa
    const n = key.fromMe ? 0 : hits(phone); if (n > 80) return;
    deps.remember(phone, jid); if (deps.divulga) deps.divulga.visto({ jid: num, lid: jid, meu: !!key.fromMe, at, texto: textOf(m), nome: key.fromMe ? null : msg.pushName });
    const row = { phone, kind, text: textOf(m).slice(0, 2000), at: new Date(at).toISOString() };
    const md = deps.media && n <= 30 && mediaOf(kind, m), file = md && new Date(at).toISOString().slice(0, 10) + '/' + require('crypto').randomUUID() + '.' + md.ext;
    const ouviu = md && deps.media(msg, file, md.type, { phone, kind, meu: !!key.fromMe, age }).catch((e) => { stat.erro = e.message; console.error('midia', e.message); return ''; }); // baixa em paralelo, nao atrasa a conversa
    if (key.fromMe) { // alguem da equipe respondeu pelo celular: robo se cala nessa conversa
      clearTimeout((buf.get(phone) || {}).t); buf.delete(phone);
      await safe(api.log({ ...row, dir: 'human', ...(md ? { meta: { media: file } } : {}) })); if (age < 10 * 60e3 && api.phoneReply) await safe(api.phoneReply(phone)); if (age < 10 * 60e3) await inOrder(phone, () => bot.onMessage({ phone, fromMe: true })); return;
    }
    stat.recebidas++; stat.ultima = new Date(deps.now()).toISOString();
    await safe(api.log({ ...row, dir: 'in', meta: { name: msg.pushName || null, ...(md ? { media: file } : {}) } }));
    if (/^\d{10,11}$/.test(phone)) await safe(api.touchCustomer(phone, msg.pushName));
    if (age > 10 * 60e3) return; // chegou enquanto o computador estava desligado: fica na tela, o robo nao responde atrasado
    if (n > 30) { if (n === 31) await safe(api.log({ phone, dir: 'note', kind: 'text', text: 'Mensagens demais em pouco tempo: o robô parou de responder este número por alguns minutos.' })); return; }
    queue({ phone, jid, name: msg.pushName, text: textOf(m), kind, ouviu: kind === 'audio' ? ouviu : null });
  }
  // lembretes de pedido parado (chamado a cada 30 s)
  async function sweep(jidOf) {
    if (deps.ensaio) for (const t of await deps.ensaio.tick()) { const j = jidOf(t.phone); if (j && !buf.has(t.phone)) await inOrder(t.phone, async () => { await deps.send(j, t.text, mine, true); await safe(api.log({ phone: t.phone, dir: 'bot', kind: 'text', text: t.text })); }); }
    if (!deps.active()) return;
    for (const t of await bot.tick()) {
      if (buf.has(t.phone) || chain.has(t.phone) || !jidOf(t.phone) || await api.isBlocked(t.phone)) continue;
      if (await api.withStaff(t.phone)) { bot.forget(t.phone); continue; }
      await inOrder(t.phone, async () => { await deps.send(jidOf(t.phone), t.text, mine); await safe(api.log({ phone: t.phone, dir: 'bot', kind: 'text', text: t.text })); });
    }
    if (deps.saved) deps.saved();
  }
  // manda o que a equipe escreveu na tela Conversas (chamado a cada 2 s)
  let sending = false;
  async function outbox(jidOf) {
    if (sending) return; sending = true;
    try {
      for (const o of await api.outbox()) {
        if (deps.now() - new Date(o.at) > 5 * 60e3) { await api.outboxState(o.id, 'fila', 'erro', 'O programa da loja estava desligado'); continue; } // nao manda resposta velha
        if (!(await api.outboxState(o.id, 'fila', 'enviando'))) continue;
        clearTimeout((buf.get(o.phone) || {}).t); buf.delete(o.phone); bot.forget(o.phone);
        try {
          const jid = await jidOf(o.phone); if (!jid) throw new Error('Este número não tem WhatsApp');
          await inOrderThrow(o.phone, () => deps.send(jid, o.text, mine, true));
          await safe(api.log({ phone: o.phone, dir: 'human', kind: 'text', text: o.text, meta: { out: o.id } })); await api.outboxState(o.id, 'enviando', 'enviada');
        } catch (e) { await safe(api.outboxState(o.id, 'enviando', 'erro', e.message.slice(0, 200))); }
      }
    } finally { sending = false; }
  }
  const inOrderThrow = (phone, fn) => new Promise((res, rej) => { inOrder(phone, () => fn().then(res, rej)); });
  return { sweep, outbox, upsert: async ({ messages }) => { for (const m of messages || []) { try { await one(m); } catch (e) { stat.erro = e.message; console.error('mensagem', e.message); } } }, flush, mine };
}
module.exports = { mediaOf, makeHandler, phoneOf, kindOf, textOf };
