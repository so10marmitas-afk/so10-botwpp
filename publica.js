'use strict';
// node publica.js <pasta> [urgente]: monta a pasta /robo do site com a versao nova.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const F = ['api', 'atualiza', 'backup', 'comanda', 'divulga', 'duvidas', 'ensaio', 'envia', 'flow', 'impressora', 'index', 'mensagens', 'notifier', 'painel', 'parser', 'rascunho', 'taxa'].map((x) => x + '.js').concat('impressora.ps1', 'logo.bin', 'ruas.bin'), to = process.argv[2];
fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true }); const arquivos = {};
for (const n of F) { const b = fs.readFileSync(path.join(__dirname, n)); arquivos[n] = sha(b); fs.writeFileSync(path.join(to, n), b); }
const v = +new Date().toISOString().replace(/\D/g, '').slice(0, 12);
fs.writeFileSync(path.join(to, 'versao.json'), JSON.stringify({ v, urgente: process.argv[3] === 'urgente', deps: sha(JSON.stringify(require('./package.json').dependencies)), arquivos })); console.log('robo versao', v);
