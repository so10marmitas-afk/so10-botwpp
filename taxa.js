'use strict';
// Taxa provavel pelo mapa guardado no programa (ruas.bin: rua -> a cada 100 numeros, posicao em relacao a loja em dezenas de metros e o quanto varia, dados abertos da Overture Maps).
// Nenhum endereco sai do computador. E so sugestao: quem define a taxa e a cozinha.
let R = null, IDX = null;
const TIPO = { rua: 'rua', r: 'rua', avenida: 'avenida', av: 'avenida', travessa: 'travessa', tv: 'travessa', trav: 'travessa', alameda: 'alameda', al: 'alameda', praca: 'praca', pca: 'praca', estrada: 'estrada', largo: 'largo', viela: 'viela', beco: 'beco' };
const FORA = new Set('professor prof professora profa doutor dr doutora dra dona padre pe coronel cel general gen capitao cap engenheiro eng vereador major tenente ten sargento de da do dos das e a o na no em ali aqui eh moro entrega entregar para pra numero num n casa'.split(' '));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ZONAS = [[1000, 200], [1800, 300], [2400, 400], [3000, 500]], VOLTA = 1.3; // caminho de rua e uns 30% maior que a linha reta
function carrega(o) { R = o; IDX = Object.keys(o).map((k) => { const t = k.split(' '); return { k, tipo: TIPO[t[0]], w: t.filter((x, i) => !(i === 0 && TIPO[x]) && !FORA.has(x)) }; }).filter((x) => x.w.length); }
function dados() { if (!R) { try { carrega(JSON.parse(require('zlib').gunzipSync(require('fs').readFileSync(require('path').join(__dirname, 'ruas.bin'))).toString('utf8'))); } catch (e) { carrega({}); } } return R; }
// ruas em que a equipe ja cobrou: vale mais que a conta do mapa
const COBRADO = { 'madalena madureira': 200, 'joao santos abreu': 200, 'domiciano ribeiro': 200 };
const igual = (a, b) => { if (a === b) return true; if (a.length < 5 || b.length < 5 || a[0] !== b[0] || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); };
// { km, taxa } | { km, longe: true } | null (nao achou, ou ficou em duvida)
function estima(endereco) {
  dados(); let t = norm(endereco).split(' '); if (/^\d{1,5}$/.test(t[0]) && /[a-z]{3}/.test(t[1] || '')) t = [...t.slice(1), t[0]]; // "954 Joao dos Santos"
  let num = null, w = [], tipo = null;
  for (const x of t) { if (/^\d{1,5}$/.test(x) && w.some((y) => /[a-z]{3}/.test(y))) { num = +x; break; } if (!w.length && TIPO[x]) tipo = TIPO[x]; else if (!FORA.has(x)) w.push(x); }
  if (num === null || !w.length || w.length > 9) return null;
  const tem = (l, x) => l.some((y) => igual(x, y)); let best = 0, c = [];
  for (const e of IDX) { const a = w.every((x) => tem(e.w, x)), b = e.w.every((x) => tem(w, x)); const n = a && b ? 1000 : a && w.join('').length >= 5 ? 500 : b && e.w.join('').length >= 7 ? 100 + e.w.join('').length : 0; if (n > best) { best = n; c = [e]; } else if (n && n === best) c.push(e); }
  if (tipo && c.some((e) => e.tipo === tipo)) c = c.filter((e) => e.tipo === tipo);
  const res = c.map((e) => { if (typeof R[e.k] === 'number') return { m: R[e.k], s: 0 }; const [h, ...v] = R[e.k]; if (h) return null; let m = null; for (let i = 0; i < v.length; i += 4) { const d = Math.abs(v[i] - Math.floor(num / 100)); if (!m || d < m.d) m = { d, x: v[i + 1] * 10, y: v[i + 2] * 10, m: Math.hypot(v[i + 1], v[i + 2]) * 10, s: v[i + 3] * 10 }; } return m && m.d <= 3 && m.s <= 900 ? m : null; });
  if (!res.length || res.some((x) => !x)) return null;
  const real = COBRADO[w.join(' ')];
  const perto = / (andrades|imirim|cachoeirinha|casa verde|limao|mandaqui|lauzane|almanara|vila amelia|vila prado|penteado|jardim peri|santa teresinha) /.test(' ' + norm(endereco) + ' ');
  const f = res.map((x) => { const m = x.m * VOLTA, z = ZONAS.find(([lim]) => m <= lim); return { km: Math.round(m / 100) / 10, ...(x.x === undefined ? {} : { x: x.x, y: x.y }), ...(z ? { taxa: z[1] } : x.m > 3000 ? { longe: true } : { taxa: 500 }) }; });
  if (perto && f.some((x) => x.longe)) return null; // rua de nome repetido: a pessoa disse um bairro daqui
  if (real) return { ...f.sort((x, y) => x.km - y.km)[0], longe: undefined, taxa: real };
  return f.every((x) => x.taxa === f[0].taxa) ? f.sort((x, y) => x.km - y.km)[0] : null;
}
// rua falada quase certa ("Domiciliano" = Domiciano): so troca se achar uma unica rua parecida, e perto da loja
function lev(a, b) { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
function corrige(endereco) {
  const e0 = estima(endereco); if (e0 && !e0.longe) return ''; const m = /^(.*?[a-zà-ú][^\d]*?)[\s,]*(?:n[uú]mero\s*)?(\d{1,5})\b(.*)$/i.exec(String(endereco)); if (!m) return '';
  const w = norm(m[1]).split(' ').filter((x, i) => !(i === 0 && TIPO[x]) && !FORA.has(x)); if (!w.length || w.join('').length < 6) return '';
  const ok = new Map(); for (const e of IDX) { if (e.w.length !== w.length || !e.w.every((x, i) => lev(x, w[i]) <= (x.length >= 8 ? 2 : x.length >= 5 ? 1 : 0))) continue; const r = estima(e.k + ' ' + m[2]); if (r && !r.longe) ok.set(e.w.join(' '), e.k); }
  if (ok.size !== 1) return ''; return [...ok.values()][0].split(' ').map((x) => (/^(de|da|do|dos|das|e)$/.test(x) ? x : x[0].toUpperCase() + x.slice(1))).join(' ') + ', ' + m[2] + m[3];
}
const nota = (e) => (e ? `Mapa: ${e.longe ? 'LONGE' : 'R$ ' + e.taxa / 100} (${String(e.km).replace('.', ',')} km)` : ''), semNota = (t) => String(t || '').replace(/(?:\. )?Mapa: (?:LONGE|R\$ \d) \([\d,]+ km\)/g, '').replace(/^\. /, '');
module.exports = { corrige, nota, semNota, estima, carrega };
