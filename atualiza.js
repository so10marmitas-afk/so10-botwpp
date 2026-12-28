'use strict';
// Atualizacao automatica: baixa a versao nova do site da loja, confere, troca os arquivos e reinicia.
// Se a versao nova nao ficar de pe, iniciar.js volta para a anterior.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const NOME = /^[a-z0-9-]+\.(js|ps1|bin)$/, sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const swap = (from, to) => { fs.copyFileSync(from, to + '.tmp'); fs.renameSync(to + '.tmp', to); };
const versao = (dir) => (readJ(path.join(dir, 'versao.json'), {}).v || 0);

// Volta: null (nada novo) | { v } trocou, precisa reiniciar. Erro: excecao com o motivo.
async function atualiza({ dir, data, base, podeAgora }) {
  const get = async (n, max) => { const r = await fetch(base + n + '?t=' + Date.now(), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('baixar ' + n + ': ' + r.status); const b = Buffer.from(await r.arrayBuffer()); if (b.length > max) throw new Error(n + ' grande demais'); return b; };
  const m = JSON.parse((await get('versao.json', 50000)).toString('utf8')), atual = versao(dir), st = path.join(data, 'atualiza.json'), S = readJ(st, {});
  if (!Number.isSafeInteger(m.v) || m.v <= atual || S.bloq === m.v) return null;
  const nomes = Object.keys(m.arquivos || {}); if (!nomes.includes('index.js') || nomes.length > 60 || nomes.some((n) => !NOME.test(n))) throw new Error('lista de arquivos invalida');
  if (m.deps !== sha(JSON.stringify(readJ(path.join(dir, 'package.json'), {}).dependencies || {}))) throw new Error('esta versao precisa do instalador novo');
  if (!podeAgora(!!m.urgente)) return null;
  const novo = path.join(dir, '..', 'novo'), ant = path.join(dir, '..', 'anterior');
  fs.rmSync(novo, { recursive: true, force: true }); fs.mkdirSync(novo, { recursive: true });
  for (const n of nomes) { const b = await get(n, 2e6); if (sha(b) !== m.arquivos[n]) throw new Error(n + ' chegou diferente'); fs.writeFileSync(path.join(novo, n), b); }
  for (const n of nomes.filter((x) => /\.js$/.test(x))) { const r = spawnSync(process.execPath, ['--check', path.join(novo, n)], { timeout: 20000, windowsHide: true }); if (r.status !== 0) throw new Error(n + ' com erro'); }
  const t = spawnSync(process.execPath, ['-e', "const {makeBot}=require(process.argv[1]);makeBot({now:Date.now,menu:async()=>({open:false,dishes:[],drinks:[],sold:{}}),lastOrder:async()=>null,handoff:async()=>{}}).onMessage({phone:'1',text:'oi',kind:'text'}).then(r=>process.exit(r.replies.length?0:1),()=>process.exit(1))", path.join(novo, 'flow.js')], { timeout: 20000, windowsHide: true });
  if (t.status !== 0) throw new Error('a versao nova nao passou no teste');
  fs.rmSync(ant, { recursive: true, force: true }); fs.mkdirSync(ant, { recursive: true });
  for (const n of [...nomes, 'versao.json']) if (fs.existsSync(path.join(dir, n))) fs.copyFileSync(path.join(dir, n), path.join(ant, n));
  fs.writeFileSync(st, JSON.stringify({ ...S, de: atual, para: m.v, tent: 0, ok: false }));
  for (const n of nomes) swap(path.join(novo, n), path.join(dir, n));
  fs.writeFileSync(path.join(dir, 'versao.json'), JSON.stringify({ v: m.v })); fs.rmSync(novo, { recursive: true, force: true });
  return { v: m.v };
}
const deuCerto = (data) => { const f = path.join(data, 'atualiza.json'), S = readJ(f, null); if (S && S.para && !S.ok) fs.writeFileSync(f, JSON.stringify({ ...S, ok: true })); };
module.exports = { atualiza, deuCerto, versao };
