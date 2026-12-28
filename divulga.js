'use strict';
// Divulgacao aos poucos para quem ja conversou com a loja. A lista vem do historico do WhatsApp e fica so neste computador.
// Travas: so um envio por pessoa a cada 7 dias, 100 por dia, das 9h as 14h, intervalo variado, para sozinho se 3 pessoas pedirem para sair.
const DIA = 24 * 3600e3, MAX_DIA = 100, SEMANA = 7 * DIA, RECENTE = 90 * DIA;
const nt = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const fone = (j) => { const m = /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(j || ''); return m ? m[1].replace(/^55(?=\d{10,11}$)/, '') : null; };
const sp = (t, o) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', ...o }).format(new Date(t));
const dia = (t) => sp(t, { year: 'numeric', month: '2-digit', day: '2-digit' }), hora = (t) => +sp(t, { hour: '2-digit', hourCycle: 'h23' });
const num = (v) => Number(v && v.low !== undefined ? v.low : v) || 0;
const NOME = (n) => { const p = String(n || '').trim().split(/\s+/)[0] || ''; return /^\p{L}{3,14}$/u.test(p) && !/^(foco|deus|jesus|amor|mae|mãe|pai|loja|cliente|marmita|sou|meu|minha|the|vida)$/i.test(p) ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ''; };
const SAIR = /^(sair|parar|pare|stop|remover|me (tira|remove|exclui).*|(nao|n) (quero|desejo) (mais )?(receber|mensagem|mensagens|propaganda).*|(nao|n) (me )?(manda|mande|envia|envie) mais.*|para de mandar.*)$/;
const SIM = /^((sim|s|quero|quero sim|pode|pode ser|claro|manda|manda uma|vou querer|separa|separa uma|opa|bora)( (por favor|pf|uma|1|sim|obrigad[oa]))*)$/, NAO = /^(nao|n|hoje nao|agora nao)( (quero|obrigad[oa]|obg|valeu|vou querer|hoje|mano|amigo|amiga|por enquanto))*$|^(ja (almocei|comi|pedi))( .*)?$/;

// deps: { ler(), gravar(d), enviar(jid, texto), pronto(), agora(), sorteio(), texto(msg), bloqueado(fone) }
module.exports = function (deps) {
  const d = Object.assign({ c: {}, lid: {}, hist: null, fila: [], textos: [], env: [], rodando: false, prox: 0, saiu: 0, motivo: '' }, deps.ler() || {}), now = deps.agora || Date.now, rnd = deps.sorteio || Math.random; let ocupado = false, sujo = false;
  const grava = () => { sujo = false; deps.gravar(d); };
  const chave = (jid) => { if (!jid || /@(g\.us|newsletter|broadcast)$/.test(jid)) return null; const f = fone(d.lid[jid] || jid); return f && /^\d{10,13}$/.test(f) ? f : /@lid$/.test(jid) ? jid : null; };
  const pega = (jid) => { const k = chave(jid); if (!k || k === '0') return null; const c = d.c[k] || (d.c[k] = { jid, ult: 0 }); return c; };
  function liga(lid, pn) { if (!lid || !pn || !fone(pn)) return; d.lid[lid] = pn; const v = d.c[lid], k = fone(pn); if (v) { delete d.c[lid]; d.c[k] = { ...v, ...(d.c[k] || {}), ult: Math.max(v.ult, (d.c[k] || {}).ult || 0), rec: v.rec || (d.c[k] || {}).rec, compra: v.compra || (d.c[k] || {}).compra }; } }
  const comprou = (t, meu) => (meu ? /11926680866|11 ?92668 ?0866|pedido anotado|saiu para entrega/i.test(t) : /marmit|omelete|calabresa|toscana|frango|bisteca|feijoada|carne moida|strogonoff|parmegiana/.test(nt(t)));
  function mensagem(jid, meu, at, t) { const c = pega(jid); if (!c) return; if (at > c.ult) c.ult = at; if (!meu) c.rec = Math.max(c.rec || 0, at); if (t && comprou(t, meu)) c.compra = true; sujo = true; }
  function contatos(l) { for (const x of l || []) { if (!x) continue; if (x.lid) liga(x.lid, x.phoneNumber || x.id); else if (/@lid$/.test(x.id || '')) liga(x.id, x.phoneNumber); const k = chave(x.id), c = k && d.c[k]; if (!c) continue; if (x.name) c.nome = x.name; if (x.notify) c.push = x.notify; sujo = true; } }
  function historico({ chats, contacts, messages, lidPnMappings }) {
    for (const m of lidPnMappings || []) liga(m.lid, m.pn);
    for (const c of chats || []) { if (!c || !c.id || !chave(c.id)) continue; const at = num(c.conversationTimestamp || c.lastMsgTimestamp) * 1000, x = pega(c.id); if (at > x.ult) x.ult = at; if (c.name) x.nome = c.name; }
    contatos(contacts);
    for (const m of messages || []) { const k = m && m.key; if (!k || !k.remoteJid) continue; let t = ''; try { t = deps.texto(m) || ''; } catch (e) {} mensagem(k.remoteJid, !!k.fromMe, num(m.messageTimestamp) * 1000, t); if (!k.fromMe && m.pushName) { const c = d.c[chave(k.remoteJid)]; if (c) c.push = m.pushName; } }
    d.hist = now(); grava();
  }
  const visto = (v) => { if (v.lid !== v.jid) liga(v.lid, v.jid); mensagem(v.jid, v.meu, v.at, v.texto); const c = d.c[chave(v.jid)]; if (c && v.nome) c.push = v.nome; };
  const hoje = () => d.env.filter((t) => dia(t) === dia(now())).length;
  const pode = (c) => !c.sair && !c.nunca && c.ult > now() - RECENTE && dia(c.ult) !== dia(now()) && !(c.env && now() - c.env < SEMANA);
  const lista = () => Object.entries(d.c).filter(([, c]) => pode(c)).map(([k, c]) => ({ k, nome: c.nome || c.push || '', fone: /@/.test(k) ? '' : k, ult: c.ult, compra: !!c.compra })).sort((a, b) => b.compra - a.compra || b.ult - a.ult).slice(0, 400);
  const estado = () => ({ hist: d.hist, lista: lista(), rodando: d.rodando, faltam: d.fila.length, hoje: hoje(), max: MAX_DIA, prox: d.prox, motivo: d.motivo, agora: now(), img: d.img && imagem() ? d.img.em : 0 });
  function comecar({ ids, textos }) {
    const t = (textos || []).map((x) => String(x).trim().slice(0, 600)).filter(Boolean), h = hora(now());
    if (d.rodando) throw new Error('Já está enviando.'); if (!t.length) throw new Error('Escreva a mensagem.'); if (h < 9 || h >= 14) throw new Error('Só dá para enviar das 9h às 14h.');
    const f = [...new Set(ids || [])].filter((k) => Object.hasOwn(d.c, k) && pode(d.c[k])).slice(0, MAX_DIA - hoje()); if (!f.length) throw new Error(hoje() >= MAX_DIA ? 'Já foram as ' + MAX_DIA + ' de hoje.' : 'Escolha pelo menos um cliente.');
    Object.assign(d, { fila: f, textos: t, rodando: true, prox: now() + 3000, saiu: 0, erros: 0, motivo: '', n: 0, comImg: !!imagem() }); grava(); return f.length;
  }
  // imagem que vai junto: vale so no dia em que foi escolhida, para nao mandar cardapio velho amanha
  const imagem = () => (d.img && dia(d.img.em) === dia(now()) ? d.img : null);
  function poeImagem(b) {
    if (!b || !b.jpg) { d.img = null; return grava(); }
    const x = Buffer.from(String(b.jpg), 'base64'); if (x.length < 100 || x.length > 2e6 || x[0] !== 0xff || x[1] !== 0xd8) throw new Error('Essa imagem não serve. Use uma foto JPG ou PNG.');
    d.img = { em: now(), jpg: x.toString('base64'), mini: String(b.mini || '').slice(0, 20000), w: +b.w || 0, h: +b.h || 0 }; grava();
  }
  const parar = (m) => { d.rodando = false; d.fila = []; d.motivo = m || 'Parado.'; grava(); };
  const nunca = (k) => { if (Object.hasOwn(d.c, k)) { d.c[k].nunca = true; d.fila = d.fila.filter((x) => x !== k); grava(); } };
  const monta = (t, c) => { const n = NOME(c.nome) || NOME(c.push); return (n ? t.replace(/\[nome\]/gi, n) : t.replace(/^\s*\[nome\][,!]?\s*(\p{L})?/iu, (a, l) => (l || '').toUpperCase()).replace(/,?\s*\[nome\]/gi, '')) + '\n\n_Não quer receber? Responda SAIR._'; };
  async function passo() { // chamado a cada poucos segundos
    if (sujo && !d.rodando) grava();
    if (!d.rodando || ocupado || now() < d.prox || !deps.pronto()) return; ocupado = true;
    try {
      if (hora(now()) >= 14 || hora(now()) < 9) return parar('Parou às 14h.'); if (hoje() >= MAX_DIA) return parar('Chegou no limite de ' + MAX_DIA + ' por dia.');
      let k; while ((k = d.fila.shift()) && !(d.c[k] && pode(d.c[k]))); // conversou hoje enquanto esperava: pula
      if (!k) return parar('Terminou.');
      if (/@lid$/.test(k)) { const pn = await deps.numero(k).catch(() => null); if (fone(pn)) { liga(k, pn); k = fone(pn); if (!pode(d.c[k])) { grava(); return; } } }
      const c = d.c[k]; let bl; try { bl = await deps.bloqueado(k); if (!bl && /^\d+$/.test(k) && await deps.falouHoje(k)) { c.ult = now(); bl = true; } if (!pode(c)) bl = true; } catch (e) { d.fila.unshift(k); d.prox = now() + 30e3; return; } // sem internet: espera
      if (bl) { grava(); return; }
      c.env = now(); c.resp = false; d.env = d.env.filter((t) => now() - t < 2 * DIA).concat(now()); d.n++; d.prox = now() + 42e3 + rnd() * 34e3 + (d.n % 5 === 0 ? rnd() * 40e3 : 0); grava(); // marca antes: na duvida nao manda duas vezes
      try { await deps.enviar(c.jid, monta(d.textos[Math.floor(rnd() * d.textos.length)], c), d.comImg ? imagem() : null); d.erros = 0; } catch (e) { if (++d.erros >= 3) return parar('Parou: o WhatsApp recusou 3 envios seguidos.'); }
      if (!d.fila.length) parar('Terminou.'); else grava();
    } finally { ocupado = false; }
  }
  // resposta de quem recebeu: { fim, diz } nao segue para o robo; { texto } segue com outro texto; null segue normal
  function resposta(jid, texto) {
    const c = d.c[chave(jid)], t = nt(texto); if (!c || !c.env || now() - c.env > SEMANA) return null;
    if (SAIR.test(t)) { if (!c.sair) { c.sair = true; d.saiu++; } grava(); if (d.rodando && d.saiu >= 3) parar('Parou: 3 pessoas pediram para não receber.'); return { fim: true, diz: 'Pronto, não mando mais. 👍' }; }
    if (c.resp || now() - c.env > DIA) return null; c.resp = true; grava();
    return SIM.test(t) ? { texto: 'quero uma marmita', primeira: true } : NAO.test(t) ? { fim: true, primeira: true } : { primeira: true };
  }
  return { imagem, poeImagem, historico, contatos, visto, estado, comecar, parar, nunca, passo, resposta, rodando: () => d.rodando };
};
module.exports.PAGINA = `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Divulgar</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff8e1;color:#1f1a12;font:17px/1.45 "Segoe UI",Arial,sans-serif}header{background:#d61f26;color:#ffd60a;padding:14px 24px;font-size:26px;font-weight:800;border-bottom:4px solid #ffd60a;display:flex;justify-content:space-between;align-items:center}header a{color:#fff;font-size:16px;font-weight:400}
main{max-width:1000px;margin:0 auto;padding:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px;align-items:start}section{background:#fff;border:1px solid #e6d9a8;border-radius:14px;padding:18px}h2{margin:0 0 8px;color:#b3141a;font-size:21px}button{font:inherit;padding:11px 16px;border-radius:10px;border:1px solid #c9a400;background:#ffd60a;font-weight:700;cursor:pointer}button:disabled{opacity:.5}
.big{width:100%;font-size:20px;padding:15px}.sec{background:#fff;font-weight:400;padding:6px 10px;font-size:15px}textarea{width:100%;font:inherit;border:1px solid #c9b98a;border-radius:10px;padding:10px;margin:6px 0;min-height:104px}#l{max-height:520px;overflow:auto;margin-top:10px}.p{display:flex;gap:10px;align-items:center;border-top:1px solid #efe5c0;padding:8px 2px}.p label{flex:1;display:flex;gap:10px;align-items:center;min-width:0;cursor:pointer}.p input{width:22px;height:22px;flex:none}.p span{overflow:hidden;text-overflow:ellipsis}#im{display:block;max-width:220px;max-height:280px;border-radius:10px;margin:10px 0}[hidden]{display:none!important}small{color:#5d5444}.s{font-weight:700}</style>
<header>Divulgar<a href="/">Voltar</a></header><main><section><h2>1. Clientes</h2><div id="b"></div><div id="t"></div><div id="l"></div></section><section><h2>2. Mensagem</h2><small>Uma das três é sorteada para cada cliente. [nome] vira o nome da pessoa.</small><textarea aria-label="Mensagem 1"></textarea><textarea aria-label="Mensagem 2"></textarea><textarea aria-label="Mensagem 3"></textarea><h2>3. Imagem</h2><small>Opcional. Vai junto com o texto e vale só para hoje.</small><input type="file" id="f" accept="image/*" hidden><img id="im" alt="Imagem que vai junto" hidden><p><button class="sec" id="fb">Escolher imagem</button> <button class="sec" id="fx" hidden>Tirar</button></p><h2>4. Enviar</h2><p class="s" id="st" role="status"></p><button class="big" id="go">Começar</button><p><small>Manda uma por vez, em intervalos variados: mais ou menos 5 a cada 5 minutos. No máximo 100 por dia, das 9h às 14h. Quem já conversou hoje fica de fora.</small></p></section></main><script>
const $=i=>document.getElementById(i),E=(t,x)=>{const e=document.createElement(t);if(x)e.textContent=x;return e};let sel=null,ls='',im=0,d=null,buscando=0;
const post=(u,b)=>fetch(u,{method:'POST',headers:{'x-so10':'1'},body:JSON.stringify(b||{})}).then(async r=>{const t=await r.text();if(!r.ok)throw Error(t);return t});
const ha=t=>{const n=Math.round((d.agora-t)/864e5);return n<2?'ontem':'há '+n+' dias'};
function conta(){const n=sel?sel.size:0,r=Math.max(0,d.max-d.hoje);$('go').textContent=d.rodando?'Parar':'Começar com '+Math.min(n,r);$('go').disabled=!d.rodando&&(!n||!r)}
function linhas(){$('l').replaceChildren(...d.lista.map(c=>{const p=E('div'),l=E('label'),i=E('input'),s=E('span',c.nome||c.fone||'Sem nome'),m=E('small',' '+(c.nome&&c.fone?c.fone+', ':'')+ha(c.ult)+(c.compra?', já pediu':'')),b=E('button','Nunca');p.className='p';i.type='checkbox';i.checked=sel.has(c.k);i.onchange=()=>{i.checked?sel.add(c.k):sel.delete(c.k);conta()};s.append(m);l.append(i,s);b.className='sec';b.title='Não mandar para esta pessoa: família, fornecedor';b.onclick=()=>{sel.delete(c.k);post('/divulga/nunca',{k:c.k}).then(go)};p.append(l,b);return p}))}
async function go(){try{d=await(await fetch('/divulga/estado')).json()}catch(e){$('st').textContent='Programa desligado.';return}
if(!d.hist){$('t').textContent=buscando?'':'Falta buscar as conversas recentes do WhatsApp da loja.';if(!$('b').firstChild){const b=E('button','Buscar clientes do WhatsApp');b.onclick=()=>{if(!confirm('O WhatsApp vai desconectar deste programa e pedir o QR code de novo. Tenha o celular da loja na mão. Continuar?'))return;b.disabled=true;buscando=1;post('/divulga/buscar').then(()=>{location.href='/'}).catch(e=>{b.disabled=false;alert(e.message)})};$('b').append(b)}}
else{$('b').replaceChildren();$('t').textContent=d.lista.length+' clientes dos últimos 90 dias. Tire família e fornecedores com "Nunca".'}
if(im!==d.img){im=d.img;$('im').hidden=$('fx').hidden=!im;if(im)$('im').src='/divulga/imagem?'+im;$('fb').textContent=im?'Trocar imagem':'Escolher imagem'}$('fb').disabled=$('fx').disabled=d.rodando;const k=d.lista.map(c=>c.k).join();if(k!==ls){ls=k;if(!sel||!sel.size)sel=new Set(d.lista.filter(c=>c.compra).slice(0,d.max-d.hoje).map(c=>c.k));else{const v=new Set(d.lista.map(c=>c.k));sel.forEach(x=>v.has(x)||sel.delete(x))}linhas()}
if(!sel)sel=new Set();const f=Math.max(0,Math.round((d.prox-d.agora)/1000));$('st').textContent=d.rodando?'Enviando. Faltam '+d.faltam+'. Próxima em '+(f>90?Math.round(f/60)+' minutos':f+' segundos')+'.':(d.motivo?d.motivo+' ':'')+'Enviadas hoje: '+d.hoje+' de '+d.max+'.';conta()}
$('go').onclick=()=>{const T=[...document.querySelectorAll('textarea')].map(x=>x.value);if(d.rodando)return post('/divulga/parar').then(go);const n=Math.min(sel.size,d.max-d.hoje);if(!confirm('Mandar para '+n+' clientes, aos poucos, '+(d.img?'COM a imagem':'SEM imagem')+'?'))return;$('go').disabled=true;post('/divulga/comecar',{ids:d.lista.map(c=>c.k).filter(k=>sel.has(k)),textos:T}).then(go).catch(e=>{alert(e.message);go()})};
$('fb').onclick=()=>$('f').click();$('fx').onclick=()=>post('/divulga/imagem',{}).then(go);
$('f').onchange=async()=>{const a=$('f').files[0];$('f').value='';if(!a)return;try{const b=await createImageBitmap(a),faz=(m,q)=>{const e=Math.min(1,m/Math.max(b.width,b.height)),c=E('canvas');c.width=Math.max(1,Math.round(b.width*e));c.height=Math.max(1,Math.round(b.height*e));const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(b,0,0,c.width,c.height);return{t:c.toDataURL('image/jpeg',q).split(',')[1],w:c.width,h:c.height}},g=faz(1350,.86),p=faz(100,.6);await post('/divulga/imagem',{jpg:g.t,mini:p.t,w:g.w,h:g.h});go()}catch(e){alert('Não consegui abrir essa imagem. Use uma foto JPG ou PNG.')}};
fetch('/divulga/textos').then(r=>r.json()).then(t=>document.querySelectorAll('textarea').forEach((x,i)=>x.value=t[i]||''));go();setInterval(go,3000)</script></html>`;
module.exports.textos = (pratos) => { const p = pratos.map((x) => x.toLowerCase()), l = p.length > 1 ? p.slice(0, -1).join(', ') + ' e ' + p[p.length - 1] : p[0] || 'marmita fresquinha'; return [`Oi, [nome]! Hoje no SÓ 10 tem ${l}. Marmita a *R$ 10* 🍱 Quer que eu separe a sua?`, `Bom dia, [nome]! As marmitas de hoje: ${l}. Todas *R$ 10*, e a gente entrega. Vai querer?`, `[nome], tudo bem? Aqui é do SÓ 10 😋 Hoje tem ${l}, *R$ 10* cada. Mando uma?`]; };
