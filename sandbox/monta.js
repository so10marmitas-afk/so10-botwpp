'use strict';
// node sandbox/monta.js <arquivo>: junta o robo de verdade na pagina de ensaio.
const fs = require('fs'), path = require('path'), R = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const mods = ['taxa', 'parser', 'duvidas', 'flow', 'notifier'].map((n) => `MOD['${n}'] = function (module, exports, require) {\n${R('../' + n + '.js').replace(/<\/script/gi, '<\\/script')}\n};`).join('\n');
fs.writeFileSync(process.argv[2], R('pagina.html').replace('/*MODULOS*/', () => mods + `\nreq('./taxa').carrega({});\n(async () => { const b = Uint8Array.from(atob('${fs.readFileSync(path.join(__dirname, '../ruas.bin')).toString('base64')}'), (c) => c.charCodeAt(0)); req('./taxa').carrega(JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text())); })();`));
