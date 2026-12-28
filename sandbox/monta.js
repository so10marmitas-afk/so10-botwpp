'use strict';
// node sandbox/monta.js <arquivo>: junta o robo de verdade na pagina de ensaio.
const fs = require('fs'), path = require('path'), R = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const mods = ['parser', 'duvidas', 'flow', 'notifier'].map((n) => `MOD['${n}'] = function (module, exports, require) {\n${R('../' + n + '.js').replace(/<\/script/gi, '<\\/script')}\n};`).join('\n');
fs.writeFileSync(process.argv[2], R('pagina.html').replace('/*MODULOS*/', () => mods));
