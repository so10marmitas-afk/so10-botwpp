'use strict';
// Liga o bot ao WhatsApp (Baileys, API nao oficial) e ao Supabase.
const fs = require('fs');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, jidNormalizedUser, Browsers } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const pino = require('pino');
const api = require('./api'); const { makeBot } = require('./flow'); const N = require('./notifier');

// OBSERVE=1 (padrao): le e analisa as conversas, mas NAO responde, NAO cria pedido e NAO abre atendimento.
const OBSERVE = process.env.OBSERVE !== '0';
const safe = (p) => p.catch((e) => console.error('log', e.message));
let curPhone = null;
const bot = makeBot({
  observe: OBSERVE, now: Date.now, menu: api.menu, lastOrder: api.lastOrder,
  createOrder: OBSERVE ? async () => ({ number: 'SIMULADO', total_cents: 0, fee_pending: true }) : api.createOrder,
  handoff: OBSERVE ? async (h) => { await safe(api.log({ phone: h.phone, dir: 'note', text: 'ROBO CHAMARIA ATENDENTE: ' + h.reason })); } : api.handoff
});
const DELAY = () => 1200 + Math.random() * 1800; // pausa humana antes de responder
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stat = { events: 0, lastType: null, lastAt: null };
let sock, ready = false; const sentIds = new Set();

const phoneOf = (jid) => String(jid).split('@')[0].split(':')[0].replace(/^55/, '');
const textOf = (m) => m.conversation || (m.extendedTextMessage && m.extendedTextMessage.text) || (m.buttonsResponseMessage && m.buttonsResponseMessage.selectedDisplayText) || '';
function kindOf(m) {
  if (m.audioMessage) return 'audio'; if (m.imageMessage) return 'imagem'; if (m.videoMessage) return 'vídeo'; if (m.documentMessage) return 'documento';
  if (m.stickerMessage) return 'figurinha'; if (m.locationMessage) return 'localização'; if (m.contactMessage) return 'contato'; return 'text';
}
async function send(jid, text) {
  if (OBSERVE) return; // modo observador: nunca envia
  await sock.sendPresenceUpdate('composing', jid); await sleep(DELAY()); const sent = await sock.sendMessage(jid, { text }); if (sent && sent.key) { sentIds.add(sent.key.id); if (sentIds.size > 500) sentIds.delete(sentIds.values().next().value); } await sock.sendPresenceUpdate('paused', jid); }

let wipes = 0;
async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('/data/auth');
  const { version } = await fetchLatestBaileysVersion();
  let pairAsked = false;
  sock = makeWASocket({ version, auth: state, logger: pino({ level: 'warn' }), browser: Browsers.ubuntu('Chrome'), markOnlineOnConnect: false });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && process.env.PAIR_PHONE && !state.creds.registered) {
      if (!pairAsked) {
        pairAsked = true;
        sock.requestPairingCode(process.env.PAIR_PHONE.replace(/\D/g, '')).then((c) => {
          console.log('\n=====================================');
          console.log('CODIGO PARA CONECTAR: ' + c);
          console.log('No WhatsApp: Aparelhos conectados > Conectar aparelho > Conectar com numero de telefone, e digite o codigo.');
          console.log('=====================================\n');
        }).catch((e) => { pairAsked = false; console.log('Falha ao gerar codigo: ' + e.message); });
      }
    } else if (qr) { console.log('Escaneie o QR code no WhatsApp (Aparelhos conectados):'); qrcode.generate(qr, { small: true }); }
    if (connection === 'open') { ready = true; console.log('WhatsApp conectado. Modo ' + (OBSERVE ? 'OBSERVADOR (nao responde ninguem)' : 'ATIVO')); }
    if (connection === 'close') {
      ready = false; const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output && lastDisconnect.error.output.statusCode;
      const why = lastDisconnect && lastDisconnect.error && lastDisconnect.error.message;
      console.log('[conexao fechada] codigo=' + code + ' motivo=' + why);
      if (code === DisconnectReason.loggedOut) {
        wipes++;
        try { require('fs').rmSync('/data/auth', { recursive: true, force: true }); } catch (e) {}
        if (wipes > 3) { console.log('Sessão recusada 3 vezes (codigo ' + code + '). Parando para nao insistir no WhatsApp. Me mande este log.'); process.exit(1); }
        console.log('Sessão antiga apagada. Tentando de novo em 15s (' + wipes + '/3)...');
        return setTimeout(start, 15000);
      }
      setTimeout(start, 3000);
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    stat.events++; stat.lastType = type; stat.lastAt = new Date().toISOString();
    console.log('[recebido] tipo=' + type + ' qtd=' + messages.length + ' ' + messages.map((m) => (m.key.remoteJid || '?') + (m.key.fromMe ? '(eu)' : '')).join(','));
    for (const msg of messages) {
      try {
        const ts = Number(msg.messageTimestamp && msg.messageTimestamp.low !== undefined ? msg.messageTimestamp.low : msg.messageTimestamp) || 0;
        if (type !== 'notify' && !(ts && Date.now() / 1000 - ts < 180)) continue; // 'append' so vale se for recente
        let jid = msg.key.remoteJid;
        if (jid && jid.endsWith('@lid') && msg.key.remoteJidAlt) jid = msg.key.remoteJidAlt; // WhatsApp novo manda o numero por ID interno
        if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter') || !msg.message) continue;
        const phone = phoneOf(jid);
        if (msg.key.fromMe) { if (sentIds.has(msg.key.id)) continue; await bot.onMessage({ phone, fromMe: true }); if (OBSERVE) await safe(api.log({ phone, dir: 'human', kind: kindOf(msg.message), text: textOf(msg.message) })); continue; } // equipe respondeu: bot se cala
        if (await api.isBlocked(phone)) { await safe(api.log({ phone, dir: 'note', kind: 'text', text: 'Número na lista "não atender": robô ignorou.' })); continue; }
        await safe(api.touchCustomer(phone, msg.pushName));
        const m = msg.message, kind = kindOf(m);
        const txt = textOf(m);
        if (OBSERVE) await safe(api.log({ phone, dir: 'in', kind, text: txt, meta: { name: msg.pushName || null } }));
        const res = await bot.onMessage({ phone, name: msg.pushName, text: txt, kind });
        for (const r of res.replies) { if (OBSERVE) await safe(api.log({ phone, dir: 'bot', text: r })); else await send(jid, r); }
      } catch (e) { console.error('erro na mensagem', e.message); }
    }
  });
}

// avisos de status
setInterval(async () => {
  if (!ready || OBSERVE) return;
  try {
    const m = await api.menu();
    for (const o of await api.toNotify()) {
      const key = N.stateKey(o);
      if (o.wa_notified == null) { await api.markNotified(o.id, key); continue; } // primeiro registro: so memoriza
      if (o.wa_notified === key) continue;
      const text = N.message(o, o.wa_notified, m.pixKey);
      await api.markNotified(o.id, key);
      if (text) await send('55' + o.phone + '@s.whatsapp.net', text);
    }
  } catch (e) { console.error('notificador', e.message); }
}, 10000);

// batimento: avisa a equipe que o robo esta ligado (tambem mantem o Supabase ativo)
const beat = () => api.heartbeat({ at: new Date().toISOString(), connected: ready, observe: OBSERVE, recv: stat.events, last_type: stat.lastType, last_recv: stat.lastAt }).catch((e) => console.error('heartbeat', e.message));
setInterval(beat, 60000); beat();
// backup diario depois do expediente (15h, horario de Sao Paulo)
let lastBackup = '';
setInterval(async () => {
  const sp = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const day = api.today();
  if (sp.getHours() >= 15 && lastBackup !== day) {
    lastBackup = day;
    try { const r = await require('./backup').run(api.rest, day); console.log('backup ok', r); } catch (e) { lastBackup = ''; console.error('backup falhou', e.message); }
  }
}, 5 * 60000);

start();
