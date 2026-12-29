'use strict';
// Manda bytes direto para a impressora do Windows (sem Chrome, sem janela, sem driver mexendo no tamanho).
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process');
const WIN = process.platform === 'win32';
const ps = (args) => new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'impressora.ps1'), ...args], { windowsHide: true, timeout: 30000, encoding: 'utf8' }, (e, out, err) => (e ? rej(new Error((err || out || e.message).trim().split('\n')[0].slice(0, 200))) : res(out.trim()))));
async function list() { if (!WIN) return []; const t = await ps(['-Acao', 'listar']); const j = JSON.parse(t || '[]'); return Array.isArray(j) ? j : [j]; }
// escolhida na tela > nome de termica conhecida > padrao do Windows (nunca PDF/Fax/OneNote)
function choose(printers, wanted) {
  const ok = printers.filter((p) => !/pdf|xps|fax|onenote|anydesk/i.test(p.nome));
  return (wanted && printers.find((p) => p.nome === wanted)) || ok.find((p) => /pos-?\s?58|58\s?mm|thermal|termica|receipt/i.test(p.nome)) || ok.find((p) => p.padrao) || null;
}
async function print(name, buf) {
  const f = path.join(os.tmpdir(), 'so10-' + process.pid + '-' + Date.now() + '.bin'); fs.writeFileSync(f, buf);
  try { await ps(['-Acao', 'imprimir', '-Nome', name, '-Arquivo', f]); } finally { try { fs.unlinkSync(f); } catch (e) {} }
}
// print_off = { off, at }: desligada, so imprime o que alguem pediu na mao; religada, nao solta os pedidos de antes
const deve = (o, c) => !!o.printed_at || !(c && (c.off === true || (c.at && Date.parse(o.amended_at || o.created_at) < Date.parse(c.at))));
module.exports = { deve, list, choose, print, WIN };
