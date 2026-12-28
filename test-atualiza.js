'use strict';
// Ensaio da atualizacao automatica numa pasta temporaria, com o programa de verdade e um site de mentira.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawnSync, spawn } = require('child_process');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'so10at-')), P = path.join(T, 'programa'), W = path.join(T, 'site'), D = path.join(T, 'dados'); let bad = 0;
const ok = (n, v) => { if (!v) bad++; console.log((v ? 'ok   ' : 'FALHOU ') + n); }, J = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return {}; } };
spawnSync(process.execPath, [path.join(__dirname, 'publica.js'), P]); fs.copyFileSync(path.join(__dirname, 'package.json'), path.join(P, 'package.json')); fs.symlinkSync(process.env.SO10_NM || path.join(__dirname, 'node_modules'), path.join(P, 'node_modules')); fs.copyFileSync(path.join(__dirname, 'iniciar.js'), path.join(T, 'iniciar.js')); fs.mkdirSync(D);
const setV = (v) => fs.writeFileSync(path.join(P, 'versao.json'), JSON.stringify({ v })), site = (v, edit, o = {}) => { spawnSync(process.execPath, [path.join(__dirname, 'publica.js'), W, 'urgente']); const m = J(path.join(W, 'versao.json')), sha = (b) => require('crypto').createHash('sha256').update(b).digest('hex'); if (edit) { edit(); for (const n in m.arquivos) if (!o.adulterado) m.arquivos[n] = sha(fs.readFileSync(path.join(W, n))); } Object.assign(m, { v }, o.m); fs.writeFileSync(path.join(W, 'versao.json'), JSON.stringify(m)); };
const srv = http.createServer((q, r) => { const f = path.join(W, path.basename(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.end(fs.readFileSync(f)); });
const run = (ms) => new Promise((res) => { const c = spawn(process.execPath, ['iniciar.js'], { cwd: T, env: { PATH: process.env.PATH, HTTPS_PROXY: '', SO10_DATA: D, PORTA: '3219', IMPRIMIR: '0', SO10_ATUALIZA: 'http://127.0.0.1:8123/', SO10_ATUALIZA_MS: '700' } }); let o = ''; c.stdout.on('data', (d) => (o += d)); c.stderr.on('data', (d) => (o += d)); const t = setTimeout(() => c.kill(), ms); c.on('exit', (code) => { clearTimeout(t); res({ code, o }); }); });
const V = () => J(path.join(P, 'versao.json')).v, add = (s) => () => fs.appendFileSync(path.join(W, 'index.js'), s);
srv.listen(8123, '127.0.0.1', async () => {
  setV(1); site(2); let r = await run(9000); ok('versao nova: troca e reinicia', r.code === 0 && V() === 2); r = await run(2500); ok('liga na versao nova e confirma', V() === 2 && J(path.join(D, 'atualiza.json')).ok === true);
  site(3, add('\n// x'), { adulterado: true }); r = await run(3000); ok('arquivo adulterado: recusa', V() === 2 && /chegou diferente/.test(r.o));
  site(3, add('\nfuncao ((')); r = await run(3000); ok('arquivo com erro: recusa', V() === 2 && /com erro/.test(r.o));
  site(3, () => fs.writeFileSync(path.join(W, 'flow.js'), 'module.exports={}')); r = await run(3000); ok('robo quebrado: recusa', V() === 2 && /nao passou/.test(r.o));
  site(3, null, { m: { deps: 'x' } }); r = await run(3000); ok('precisa de instalador: avisa', V() === 2 && /instalador novo/.test(r.o));
  site(3, null, { m: { arquivos: { 'index.js': 'x', '../iniciar.js': 'x' } } }); r = await run(3000); ok('nome de arquivo perigoso: recusa', V() === 2 && /invalida/.test(r.o));
  site(4, () => fs.writeFileSync(path.join(W, 'index.js'), "throw new Error('cai ao ligar')")); r = await run(6000); ok('versao que cai ao ligar: entra', V() === 4);
  for (let i = 0; i < 3; i++) r = await run(2000); ok('continua caindo', r.code === 1); r = await run(3000); ok('na 4a vez volta para a anterior', V() === 2 && r.code !== 1 && J(path.join(D, 'atualiza.json')).bloq === 4); r = await run(3000); ok('nao tenta a versao ruim de novo', V() === 2);
  site(5); r = await run(8000); ok('versao corrigida entra depois', V() === 5);
  srv.close(); fs.rmSync(T, { recursive: true, force: true }); console.log(bad ? bad + ' FALHAS' : 'TUDO OK'); process.exit(bad ? 1 : 0);
});
