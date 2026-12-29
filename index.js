'use strict';
// Programa SO 10: robo do WhatsApp + impressao das comandas. Roda no computador da loja (Windows) ou num servidor.
const fs = require('fs'), path = require('path');
(function loadEnv() { try { fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach((l) => { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]; }); } catch (e) {} })();
const WIN = process.platform === 'win32';
const DATA = process.env.SO10_DATA = process.env.SO10_DATA || (WIN ? path.join(__dirname, '..', 'dados') : '/data');
fs.mkdirSync(DATA, { recursive: true });
const pino = require('pino');
const api = require('./api'), { makeBot } = require('./flow'), N = require('./notifier'), { makeHandler, textOf } = require('./mensagens'), P = require('./impressora'), C = require('./comanda');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (n) => path.join(DATA, n);
const readJ = (n, d) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch (e) { return d; } };
const writeJ = (n, v) => { try { fs.writeFileSync(file(n) + '.tmp', typeof v === 'string' ? v : JSON.stringify(v)); fs.renameSync(file(n) + '.tmp', file(n)); } catch (e) { console.error('disco', e.message); } };

const cfg = readJ('config.json', {});
const stat = { recebidas: 0, ilegiveis: 0, ultima: null, erro: null, whatsapp: 'ligando', qr: null, banco: null, impressora: null, impressoras: [], impressas: 0, erroImpressao: null };
let sock = null, ready = false, mode = 'observar';
const active = () => mode === 'atender';
const jids = readJ('contatos.json', {});

const bot = makeBot({ get observe() { return !active(); }, now: Date.now, menu: api.menu, lastOrder: api.lastOrder, createOrder: api.createOrder, requestChange: api.requestChange, lastAddress: api.lastAddress, joinMinutes: 90, handoff: api.handoff });
try { bot.restore(fs.readFileSync(file('conversas.json'), 'utf8')); } catch (e) {}

let B = null; // biblioteca do WhatsApp
async function send(jid, text, mine, staff, img) { // staff: a equipe escreveu na tela, vale mesmo com o robo so observando
  if (!ready || (!active() && !staff)) throw new Error('WhatsApp desligado');
  const messageId = B.generateMessageIDV2(sock.user && sock.user.id); if (mine) mine.add(messageId); // marca ANTES de enviar, para o robo nao se confundir com a equipe
  await sock.sendPresenceUpdate('composing', jid).catch(() => {}); await sleep(staff ? 400 : 900 + Math.random() * 1300);
  await sock.sendMessage(jid, img ? { image: Buffer.from(img.jpg, 'base64'), caption: text, mimetype: 'image/jpeg', jpegThumbnail: img.mini || '', ...(img.w && img.h ? { width: img.w, height: img.h } : {}) } : { text }, { messageId }); await sock.sendPresenceUpdate('paused', jid).catch(() => {});
}
const divulga = require('./divulga')({ ler: () => readJ('clientes.json', null), gravar: (d) => writeJ('clientes.json', d), pronto: () => ready, texto: (m) => textOf(B.normalizeMessageContent(m.message) || {}), bloqueado: (f) => api.isBlocked(f), falouHoje: (f) => api.falouHoje(f), numero: async (lid) => { const pn = await sock.signalRepository.lidMapping.getPNForLID(lid).catch(() => null); return pn ? B.jidNormalizedUser(pn) : null; }, enviar: (jid, t, img) => send(jid, t, H.mine, true, img) });
setInterval(() => divulga.passo().catch((e) => console.error('divulgacao', e.message)), 3000);
const envia = require('./envia')({ api }); setInterval(() => { if (!waiting) envia.passo().catch((e) => console.error('envio sozinho', e.message)); }, 20000);
const H = makeHandler({
  divulga,
  api, bot, ensaio: require('./ensaio')(api), active, stat, wait: 6000, now: Date.now, send,
  normalize: (m) => (m ? B.normalizeMessageContent(m) : null),
  pnOf: async (lid) => { const pn = await sock.signalRepository.lidMapping.getPNForLID(lid); return pn ? B.jidNormalizedUser(pn) : null; },
  remember: (phone, jid) => { if (jids[phone] !== jid) { jids[phone] = jid; writeJ('contatos.json', jids); } },
  saved: () => writeJ('conversas.json', bot.dump()),
  media: async (msg, name, type, de) => {
    const s = sock; let buf = null;
    for (let i = 0; i < 3 && !buf; i++) { try { buf = await B.downloadMediaMessage(msg, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: s.updateMediaMessage }); } catch (e) { if (i === 2) throw e; await sleep(1500 * (i + 1)); } }
    if (buf && buf.length && buf.length <= 5e6) { await api.saveMedia(name, type, buf); if (de && de.kind === 'audio' && !de.meu && de.age < 6 * 3600e3) return api.ouvir(de.phone, name).catch((e) => { console.error('transcricao', e.message); return ''; }); }
  }
});
async function jidFor(phone) {
  if (jids[phone]) return jids[phone]; if (/^id/.test(phone)) return null;
  const r = await sock.onWhatsApp((/^\d{10,11}$/.test(phone) ? '55' : '') + phone); return r && r[0] && r[0].exists ? r[0].jid : null;
}
setInterval(() => { if (ready) H.outbox(jidFor).catch((e) => console.error('respostas', e.message)); }, 2000);
setTimeout(() => api.cleanMedia().catch((e) => console.error('limpeza', e.message)), 120e3); setInterval(() => api.cleanMedia().catch(() => {}), 12 * 3600e3);

let retry = 0;
async function connect() {
  B = B || await import('@whiskeysockets/baileys');
  const { state, saveCreds } = await B.useMultiFileAuthState(file('whatsapp'));
  const ver = await B.fetchLatestBaileysVersion().catch(() => null);
  const s = sock = B.makeWASocket({ ...(ver && ver.version ? { version: ver.version } : {}), auth: state, logger: pino({ level: 'error' }), browser: B.Browsers.windows('Chrome'), markOnlineOnConnect: false, syncFullHistory: false, shouldSyncHistoryMessage: ({ syncType }) => syncType !== B.proto.HistorySync.HistorySyncType.FULL });
  s.ev.on('messaging-history.set', (h) => { try { divulga.historico(h); console.log('historico', (h.chats || []).length); } catch (e) { console.error('historico', e.message); } });
  s.ev.on('contacts.upsert', (l) => divulga.contatos(l)); s.ev.on('contacts.update', (l) => divulga.contatos(l));
  s.ev.on('creds.update', saveCreds);
  s.ev.on('messages.upsert', H.upsert);
  s.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (s !== sock) return;
    if (qr) { stat.qr = qr; stat.whatsapp = 'qr'; console.log('Aguardando leitura do QR code'); if (process.env.QR_TERMINAL) require('qrcode').toString(qr, { type: 'terminal', small: true }).then(console.log); }
    if (connection === 'open') { ready = true; retry = 0; stat.qr = null; stat.whatsapp = 'conectado'; console.log('WhatsApp conectado. Modo ' + mode); beat(); }
    if (connection === 'close') {
      ready = false; stat.qr = null;
      const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output && lastDisconnect.error.output.statusCode;
      console.log('conexao fechada', code, lastDisconnect && lastDisconnect.error && lastDisconnect.error.message);
      stat.whatsapp = 'reconectando'; let wait = Math.min(60000, 3000 * 2 ** retry++);
      if (code === B.DisconnectReason.loggedOut) { fs.rmSync(file('whatsapp'), { recursive: true, force: true }); wait = 3000; }
      else if (code === B.DisconnectReason.restartRequired) wait = 500;
      else if (code === B.DisconnectReason.connectionReplaced) wait = 60000;
      setTimeout(again, wait); beat();
    }
  });
}
// um robo so: se houver outro ligado (VPS ou outro computador), este espera
const ID = cfg.id || (cfg.id = require('crypto').randomUUID()); writeJ('config.json', cfg);
const otherRobot = (h) => !!(h && h.connected && h.id !== ID && Date.now() - Date.parse(h.at) < 100e3 && Date.now() - Date.parse(h.at) > -600e3);
let waiting = false;
async function start() {
  const h = await api.setting('bot_heartbeat').catch(() => null);
  if (otherRobot(h)) { waiting = true; stat.whatsapp = 'outro'; if (stat.outro !== h.at) console.log('Outro robo ligado: esperando'); stat.outro = h.at; return setTimeout(start, 20000); }
  waiting = false; stat.outro = null; stat.whatsapp = 'ligando'; again();
}
const again = () => connect().catch((e) => { stat.whatsapp = 'erro'; stat.erro = e.message; console.error('whatsapp', e.message); setTimeout(again, 20000); });

// modo (observar/atender) vem da tela Ajustes
async function readMode() { try { const v = await api.setting('bot_mode'); mode = v === 'atender' ? 'atender' : 'observar'; stat.banco = 'ok'; } catch (e) { stat.banco = e.message; } }
setInterval(readMode, 10000);

// avisos de status do pedido
let notifying = false;
setInterval(async () => {
  if (!ready || !active() || notifying) return; notifying = true;
  try {
    const m = await api.menu();
    for (const o of await api.toNotify()) {
      const key = N.stateKey(o); if (o.wa_notified === key) continue;
      const jid = jids[o.phone];
      await api.markNotified(o.id, key);
      if (o.wa_notified == null || !jid) continue; // primeiro registro, ou cliente que nunca conversou com este numero
      const text = N.message(o, o.wa_notified, m.pixKey);
      if (text) { await send(jid, text, H.mine); await api.log({ phone: o.phone, dir: 'bot', kind: 'text', text }); }
    }
  } catch (e) { console.error('avisos', e.message); } finally { notifying = false; }
}, 10000);

// ---- impressao ----
const PRINT = P.WIN && process.env.IMPRIMIR !== '0';
async function findPrinter() { if (!PRINT) return; try { stat.impressoras = await P.list(); const p = P.choose(stat.impressoras, cfg.impressora); stat.impressora = p ? p.nome : null; if (!p) stat.erroImpressao = 'Nenhuma impressora encontrada'; else if (stat.erroImpressao === 'Nenhuma impressora encontrada') stat.erroImpressao = null; } catch (e) { stat.erroImpressao = e.message; } }
const fails = {}; let printing = false;
async function pump() {
  if (!PRINT || printing || !stat.impressora || cfg.pausar) return; printing = true;
  try {
    const fila = await api.toPrint(), off = fila.length ? await api.setting('print_off') : null; // sem conseguir ler, nao imprime agora: tenta de novo em 4 segundos
    for (const o of fila) {
      if (!P.deve(o, off) || (!o.printed_at && Date.now() - new Date(o.created_at) > 3 * 3600e3) || (fails[o.id] || 0) >= 5) continue;
      if (!(await api.claimPrint(o.id))) continue;
      try { await P.print(stat.impressora, C.ticket(o)); stat.impressas++; stat.erroImpressao = null; console.log('comanda #' + o.number); }
      catch (e) { fails[o.id] = (fails[o.id] || 0) + 1; stat.erroImpressao = e.message; console.error('impressao', e.message); await api.unclaimPrint(o.id, o.printed_at); break; }
    }
  } catch (e) { console.error('fila de impressao', e.message); } finally { printing = false; }
}

// sinal de vida para as etiquetas do topo das telas
async function beat() {
  if (!waiting) { const h = await api.setting('bot_heartbeat').catch(() => null); stat.dois = otherRobot(h); }
  if (!waiting) api.heartbeat({ id: ID, two: !!stat.dois, ver: stat.versao, upd: stat.atualizacao, at: new Date().toISOString(), connected: ready, observe: !active(), envia: 1, recv: stat.recebidas, unread: stat.ilegiveis, last_recv: stat.ultima, err: stat.erro, where: WIN ? 'pc' : 'servidor', v: 2 }).catch((e) => { stat.banco = e.message; });
  if (PRINT) api.printBeat({ at: new Date().toISOString(), ok: !!stat.impressora && !stat.erroImpressao && !cfg.pausar, printer: stat.impressora, err: stat.erroImpressao }).catch(() => {});
}

// backup diario depois do expediente
let lastBackup = '';
setInterval(async () => {
  const h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit' }).format(new Date()), day = api.today();
  if (h < 15 || lastBackup === day) return; lastBackup = day;
  try { console.log('backup', await require('./backup').run(api.rest, day)); } catch (e) { lastBackup = ''; console.error('backup falhou', e.message); }
}, 5 * 60000);

// ---- atualizacao automatica: fora do horario de movimento, sem conversa em andamento ----
const U = require('./atualiza'), BASE = process.env.SO10_ATUALIZA || (WIN ? 'https://so10marmitas.com.br/robo/' : ''); stat.versao = U.versao(__dirname); stat.atualizacao = null;
const calmo = (urgente) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value])), rush = !/Sat|Sun/.test(p.weekday) && +p.hour >= 10 && +p.hour < 15; return !divulga.rodando() && (urgente || !rush) && (!stat.ultima || Date.now() - Date.parse(stat.ultima) > 120e3); };
let updating = false;
async function update() {
  if (!BASE || updating) return; updating = true;
  try { const r = await U.atualiza({ dir: __dirname, data: DATA, base: BASE, podeAgora: calmo }); stat.atualizacao = null; if (r) { console.log('Atualizado para a versao ' + r.v + '. Reiniciando.'); writeJ('conversas.json', bot.dump()); setTimeout(() => process.exit(0), 500); return; } }
  catch (e) { stat.atualizacao = e.message.slice(0, 150); console.error('atualizacao', e.message); }
  updating = false;
}
setTimeout(update, +process.env.SO10_ATUALIZA_MS || 60e3); setInterval(update, 10 * 60e3); setTimeout(() => U.deuCerto(DATA), +process.env.SO10_ATUALIZA_MS || 90e3);

process.on('unhandledRejection', (e) => { console.error('erro', e && e.message); });
require('./painel').start({
  stat, getMode: () => mode, cfg, version: 2, divulga,
  buscar: async () => { if (!ready) throw new Error('O WhatsApp não está conectado.'); await sock.logout(); },
  textos: async () => { const m = await api.menu().catch(() => ({})); return require('./divulga').textos((m.dishes || []).filter((x) => !(m.sold || {})[x.slug]).map((x) => x.name)); },
  setPrinter: async (n) => { cfg.impressora = n || undefined; writeJ('config.json', cfg); await findPrinter(); beat(); },
  test: async () => { if (!stat.impressora) await findPrinter(); if (!stat.impressora) throw new Error('Nenhuma impressora encontrada'); await P.print(stat.impressora, C.ticket(C.testOrder())); stat.erroImpressao = null; beat(); }
}, async () => { // so liga se nao houver outro programa igual aberto
  await readMode(); await start(); await findPrinter(); setInterval(findPrinter, 60000); setInterval(pump, 4000); beat(); setInterval(beat, 30000);
  setInterval(() => { if (ready) H.sweep((p) => jids[p]).catch((e) => console.error('lembrete', e.message)); }, 30000);
});
