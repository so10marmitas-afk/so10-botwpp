'use strict';
// Liga o programa. Se a ultima atualizacao caiu 3 vezes seguidas, volta para a versao anterior. Este arquivo so muda pelo instalador.
const fs = require('fs'), path = require('path');
const prog = path.join(__dirname, 'programa'), ant = path.join(__dirname, 'anterior'), f = path.join(process.env.SO10_DATA || path.join(__dirname, 'dados'), 'atualiza.json');
const readJ = (x) => { try { return JSON.parse(fs.readFileSync(x, 'utf8')); } catch (e) { return {}; } };
try {
  const S = readJ(f);
  if (S.para && !S.ok && readJ(path.join(prog, 'versao.json')).v === S.para) {
    S.tent = (S.tent || 0) + 1;
    if (S.tent > 3 && fs.existsSync(path.join(ant, 'index.js'))) { for (const n of fs.readdirSync(ant)) fs.copyFileSync(path.join(ant, n), path.join(prog, n)); console.log('A versao ' + S.para + ' nao funcionou. Voltei para a anterior.'); fs.writeFileSync(f, JSON.stringify({ bloq: S.para })); }
    else fs.writeFileSync(f, JSON.stringify(S));
  }
} catch (e) { console.error('iniciar', e.message); }
require(path.join(prog, 'index.js'));
