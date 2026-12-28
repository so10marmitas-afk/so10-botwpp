'use strict';
// Tela local do programa (so neste computador): QR code do WhatsApp, impressora e situacao.
const http = require('http');
const PORT = +process.env.PORTA || 3210;
const PAGE = `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Programa SÓ 10</title><style>
body{margin:0;background:#fff8e1;color:#1f1a12;font:17px/1.45 "Segoe UI",Arial,sans-serif}header{background:#d61f26;color:#ffd60a;padding:16px 24px;font-size:26px;font-weight:800;border-bottom:4px solid #ffd60a}
main{max-width:920px;margin:0 auto;padding:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}section{background:#fff;border:1px solid #e6d9a8;border-radius:14px;padding:20px}h2{margin:0 0 8px;color:#b3141a}
.s{font-weight:700;font-size:19px}.ok{color:#15803d}.bad{color:#b3141a}.wait{color:#8a5b00}button,select{font:inherit;padding:11px 16px;border-radius:10px;border:1px solid #c9a400;background:#ffd60a;font-weight:700;cursor:pointer;max-width:100%}select{background:#fff;font-weight:400;width:100%;margin:8px 0}
#qr svg{width:100%;max-width:300px;display:block;margin:10px auto}ol{padding-left:22px}small{color:#5d5444}a{color:#b3141a}</style><header>Programa SÓ 10</header><main>
<section><h2>WhatsApp</h2><p class="s" id="wa">Ligando…</p><div id="qr"></div><p id="rec"></p></section>
<section><h2>Impressora</h2><p class="s" id="imp">Procurando…</p><select id="sel" aria-label="Impressora"></select><button id="tst">Imprimir teste</button><p id="msg" role="status"></p></section>
<section><h2>Robô</h2><p class="s" id="modo"></p><p>Para trocar entre observar e atender, use a tela <b>Conversas</b> do sistema.</p></section>
<section><h2>Divulgar</h2><p>Avise os clientes do cardápio de hoje, aos poucos.</p><p><a href="/divulgar">Abrir a tela Divulgar</a></p></section>
<section><h2>Sistema</h2><p class="s" id="bco"></p><p><a href="https://so10marmitas.com.br/equipe/conversas.html">Abrir as conversas</a></p><small>Pode fechar esta janela: o programa continua ligado.<br><span id="ver"></span></small></section></main><script>
const $=i=>document.getElementById(i),set=(i,t,c)=>{$(i).textContent=t;$(i).className='s '+(c||'')};let lq='',ls='';
const post=(u,b)=>fetch(u,{method:'POST',headers:{'x-so10':'1'},body:JSON.stringify(b||{})}).then(async r=>{const t=await r.text();if(!r.ok)throw Error(t);return t});
async function go(){let d;try{d=await(await fetch('/estado')).json()}catch(e){set('wa','Programa desligado. Reinicie o computador.','bad');return}
const W={conectado:['Conectado','ok'],qr:['Falta conectar: leia o código abaixo','wait'],ligando:['Ligando…','wait'],outro:['Já existe outro robô ligado. Desligue o robô da VPS; este entra sozinho em até 2 minutos.','bad'],reconectando:['Reconectando…','wait'],erro:['Sem conexão: '+(d.erro||''),'bad']}[d.whatsapp];if(d.dois&&d.whatsapp==='conectado'){W[0]='Conectado, mas há DOIS robôs ligados. Desligue o da VPS.';W[1]='bad'}set('wa',W[0],W[1]);
if(d.svg!==lq){lq=d.svg;$('qr').innerHTML=d.svg?d.svg+'<ol><li>No celular da loja, abra o WhatsApp.</li><li>Toque em <b>Aparelhos conectados</b>.</li><li>Toque em <b>Conectar aparelho</b> e aponte para o código.</li></ol>':''}
$('rec').textContent=d.whatsapp==='conectado'?'Mensagens recebidas desde que ligou: '+d.recebidas+(d.ilegiveis?' ('+d.ilegiveis+' chegaram sem dar para ler)':''):'';
set('imp',d.impressora?(d.erroImpressao?'Erro: '+d.erroImpressao:'Pronta: '+d.impressora):(d.erroImpressao||'Procurando…'),d.impressora&&!d.erroImpressao?'ok':'bad');
const s=JSON.stringify(d.impressoras)+d.escolhida;if(s!==ls){ls=s;$('sel').replaceChildren(...[{nome:''}].concat(d.impressoras).map(p=>{const o=new Option(p.nome||'Escolher sozinho',p.nome);o.selected=p.nome===(d.escolhida||'');return o}))}
set('modo',d.modo==='atender'?'Atendendo os clientes':'Só observando',d.modo==='atender'?'ok':'wait');$('ver').textContent='Versão '+(d.versao||'inicial')+'. Atualiza sozinho pela internet.'+(d.atualizacao?' Última tentativa: '+d.atualizacao:'');set('bco',d.banco==='ok'?'Ligado ao sistema':'Sem ligação com o sistema: '+(d.banco||'…'),d.banco==='ok'?'ok':'bad')}
$('tst').onclick=()=>{$('msg').textContent='Enviando…';post('/teste').then(()=>$('msg').textContent='Enviado. Confira o papel.').catch(e=>$('msg').textContent='Não imprimiu: '+e.message)};
$('sel').onchange=e=>post('/impressora',{nome:e.target.value}).then(go);go();setInterval(go,2000)</script></html>`;
function start(ctx, onReady) {
  const { stat } = ctx; let last = null, svg = '';
  const srv = http.createServer(async (q, r) => {
    const out = (c, t, type = 'text/plain') => { r.writeHead(c, { 'Content-Type': type + (/^image/.test(type) ? '' : '; charset=utf-8'), 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' }); r.end(t); };
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(q.headers.host || '')) return out(403, 'negado');
    try {
      if (q.method === 'GET' && q.url === '/') return out(200, PAGE, 'text/html');
      if (q.method === 'GET' && q.url === '/estado') {
        if (stat.qr !== last) { last = stat.qr; svg = last ? await require('qrcode').toString(last, { type: 'svg', margin: 2 }) : ''; }
        const { qr, ...s } = stat; return out(200, JSON.stringify({ ...s, svg, modo: ctx.getMode(), escolhida: ctx.cfg.impressora || '', v: ctx.version }), 'application/json');
      }
      if (q.method === 'GET' && q.url === '/divulgar') return out(200, require('./divulga').PAGINA, 'text/html');
      if (q.method === 'GET' && q.url === '/divulga/estado') return out(200, JSON.stringify(ctx.divulga.estado()), 'application/json');
      if (q.method === 'GET' && q.url.startsWith('/divulga/imagem')) { const i = ctx.divulga.imagem(); return i ? out(200, Buffer.from(i.jpg, 'base64'), 'image/jpeg') : out(404, 'sem imagem'); }
      if (q.method === 'GET' && q.url === '/divulga/textos') return out(200, JSON.stringify(await ctx.textos()), 'application/json');
      if (q.method === 'POST' && q.headers['x-so10'] === '1') {
        let b = ''; for await (const c of q) { b += c; if (b.length > (q.url === '/divulga/imagem' ? 3e6 : 30000)) return out(413, 'grande demais'); } b = JSON.parse(b || '{}');
        if (q.url === '/divulga/comecar') return out(200, String(ctx.divulga.comecar(b)));
        if (q.url === '/divulga/imagem') { ctx.divulga.poeImagem(b); return out(200, 'ok'); }
        if (q.url === '/divulga/parar') { ctx.divulga.parar(); return out(200, 'ok'); }
        if (q.url === '/divulga/nunca') { ctx.divulga.nunca(String(b.k || '')); return out(200, 'ok'); }
        if (q.url === '/divulga/buscar') { await ctx.buscar(); return out(200, 'ok'); }
        if (q.url === '/teste') { await ctx.test(); return out(200, 'ok'); }
        if (q.url === '/impressora') { await ctx.setPrinter(String(b.nome || '')); return out(200, 'ok'); }
      }
      out(404, 'nada aqui');
    } catch (e) { out(500, e.message); }
  });
  srv.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'O programa ja esta aberto neste computador.' : e.message); process.exit(e.code === 'EADDRINUSE' ? 3 : 1); });
  srv.listen(PORT, '127.0.0.1', onReady); return srv;
}
module.exports = { start };
