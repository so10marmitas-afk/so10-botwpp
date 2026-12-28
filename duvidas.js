'use strict';
// DUVIDAS: responde pergunta de cliente (horario, cardapio de qualquer dia, preco, entrega, endereco, pagamento...) antes do fluxo de pedido.
// Assunto novo: acrescente a frase em perguntas.js, rode "node test-perguntas.js" e ajuste aqui.
const WD = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const norm = (t) => ' ' + String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  .replace(/\b(vcs?|voce|ces)\b/g, 'voces').replace(/\b(oq|oque)\b/g, 'o que').replace(/\bq\b/g, 'que').replace(/\b(hj|oje)\b/g, 'hoje').replace(/\b(qto|qnto|qt|qnt|quantu)\b/g, 'quanto').replace(/\b(ta|tao|estao)\b/g, 'esta').replace(/\b(pra|p)\b/g, 'para').replace(/\b(amn|amanhan)\b/g, 'amanha').replace(/\bmarmit(a|as|ex|exes|inha|inhas)\b/g, 'marmita').replace(/\bcar[a-z]*d[a-z]*p+i?o+s?\b/g, 'cardapio').replace(/\bque (que )?(tem|vai)\b/g, 'que $2') + ' ';
// dia citado na frase: 0 a 6, ou null
function dayOf(x, today) {
  if (/ depois de amanha /.test(x)) return (today + 2) % 7; if (/ (amanha|manana) /.test(x)) return (today + 1) % 7;
  const i = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'].findIndex((d) => x.includes(' ' + d + ' ')); return i < 0 ? null : i;
}
const T = {
  equipe: / (evento|eventos|festa|convenio|nota fiscal|emite nota|fornecedor|fornecem?|vaga|vagas|emprego|contratando|curriculo|alergia|alergico|alergica|fiado|orcamento|desconto|cabelo|estragad[oa]|reclamacao) | (comida|marmita|pedido) (veio|chegou|nao veio) | (veio|chegou) so | veio (errado|trocado|incompleto|aberto|virado) | nao veio | errar(am|ao) (o |a )?(meu|minha|no) | (esperando|espero|aguardando) (faz|ha|a|tem|ja) .*(hora|horas|minutos|min|tempo) | parceria | contrato | faltou | cobra(ram|do) errado | trabalhar (com|ai) | pedido de ontem | (falar|conversar) com (o |a )?(responsavel|gerente|dono|dona) | (veio|chegou) (tudo )?(errad[oa]|fri[oa]|faltando|sem) | nao chegou | para (a |minha |nossa )*empresa | atendem? empresa/,
  local: / comer (ai|no local|la|dentro)|(tem|voces tem) (mesa|mesas|lugar|salao)|consumir no local|almocar ai /,
  talher: / (talher|talheres|garfo|faca|colher|descartaveis) /,
  vem: / o que (vem (na|dentro|junto|com|nela|nele)|vem $|tem (na marmita|dentro))|o que vem | acompanhamentos? | acompanha |vem (com |o |a |um |uma |so )*(?!rapido|logo|hoje|quando|que horas|para|aqui|ai )[a-z]+ | inclui |marmita (e )?complet[ao]|tem (arroz|feijao|macarrao|farofa)( junto)? $/,
  conteudo: / vegetarian[oa]s? | vegan[oa]s? | (fit|light|low carb|sem gluten|sem lactose|diabetic[oa]|integral|caseir[oa]|feita na hora|fresc[oa]s?|congelad[oa]s?|tempero|apimentad[oa]) /,
  aviso: / (vou pedir|eu peco|eu chamo|eu volto|eu compro|eu passo|eu falo|eu ligo|peco|chamo voces) .*(amanha|segunda|terca|quarta|quinta|sexta|depois) | (amanha|segunda|terca|quarta|quinta|sexta|depois) (eu |a gente )?(peco|chamo|volto|compro|passo|falo|ligo|vou pedir) |^ (blz |ok |beleza )?ate (amanha|segunda|logo|mais) $/,
  semana: / (cardapio|menu|pratos?) (da |dessa |desta |toda |completo|inteiro|de toda )/,
  cardapio: / (ten|tem|hay|que hay|que tem) para (hoje|oye|oy|hoy) | (cardapio|menu|sabor(es)? (da |das |de )?marmita|(ver|mostra|mostrar) (o |os |as )?marmita|misturas?|opcoes|o que (que )?(voces )?(tem|vai ter|teria|teremos)|tem o que|vai ter o que|(quais|que) pratos|(quais sao )?os pratos|pratos? do dia|qual (vai ser |e |sera )*o (prato|almoco)|qual (e )?a de|(quais|que) (tipos?|sabores|sabor|carnes?|marmita)( de marmita| tem)?|(qual|que) (a |e a )?comida|voces tem o que|que (que )?tem|vai ser o que|hoje e o que|e o que hoje|vai ter|vai ser|o que (vai ser|voces fizeram|fizeram|sera)|o de (hoje|amanha|segunda|terca|quarta|quinta|sexta)) /,
  horas: / (voces ja )?(voltaram|voltou) (a )?(trabalhar|atender|funcionar|abrir) | (horarios?|que horas?|abrem?|abrir|abrirem|abert[oa]s?|abriu|abriram|fecham?|fechou|fechad[oa]s?|funcionam?|funcionando|funcionamento|atendem?|atendendo|atendimento|trabalham?|(quais|que|qual) dias?|fim de semana|feriados?|quando (voces )?(volta|voltam|reabre|reabrem|abre|abrem)|expediente|encerram?|todo dia|todos os dias|segunda a (segunda|sexta|sabado|domingo)|janta|jantar|a noite|de noite|(da|ainda da) tempo|noturno) /,
  chave: / (chave|qual (e |seria )?o pix|numero do pix|(passa|manda|envia|me da|quero|fala) (o |seu )?pix) /,
  cartao: / (cartao|debito|credito|maquininha|maquina|vr|va|vale|ticket|alelo|voucher|sodexo|pluxee|picpay|mercado pago|boleto|transferencia|ted|caju|formas? de pagamento|formas? de pagar) /,
  pagar: / (como (e que |eu |posso |que |se |faco para )*pag\w+|pag\w+ (como|quando)|so (o )?(pix|dinheiro)|aceitam? (o )?que|recebem? (o )?(pix|dinheiro)|aceitam? (o )?(pix|dinheiro)|pagar (em|no|na|com|por|quando)|pagamento) /,
  outraBebida: / (refri|refrigerantes?|coca|cocacola|guarana|fanta|pepsi|cerveja|agua) (?!fria )/,
  bebida: / (sucos?|bebidas?|beber|sabores) /,
  entrega: / (entregas?|entregam|entregar|delivery|frete|taxas?|bairros?|regiao|motoboy|motoqueiro|entregador|levam? (em|na|no|ate|aqui)|trazem?) /,
  onde: / (onde|localizacao|local|ponto de referencia|(que|qual) rua|que lugar|(qual|passa|manda|me da|envia|fala|diz) (o |a |me o )?(endereco|rua)|endereco (de voces|da loja|por favor|pf|pfv|ai)|(buscar|retirar|pegar|retirada|retira) (ai|no local|na loja|com voces)|(posso|da para|pode|tem como) (ir |passar )?(ai )?(para )?(buscar|retirar|pegar)) |^ (o )?endereco $/,
  tamanho: / (tamanhos?|gramas?|pesos?|pesa|grande|pequen[oa]|media|1 ?kg|um quilo|meio quilo|quantos quilos?|500g?|para (duas|2|tres|3|uma|1) pessoas?|m e g|p m g|p m e g|tem (a )?(p|g|m)|bastante (comida)?|bem servida|enche|serve quantas) /,
  preco: / (quanto|precos?|valor|valores|custa|quantos reais|cobram?|aumentou) |^ (e|ainda e|ta|continua|a marmita (e|ta|esta)|marmita e) .*(10|dez)( reais| mesmo| conto)? /,
  site: / (site|ifood|i food|instagram|insta|aplicativo|app|link) /,
  pedir: / bora pedir | (como (eu |que |se |e que )*(faco|faz|fazer|peco|pede|pedir|funciona)|(quero|queria|gostaria de|vou|posso|da para|pode|consigo) (fazer |realizar )?(um |o |meu )?(pedido|pedir)) /,
  oi: /^ (oi+e*|ola+|alo+|opa+|hey|e ai|eai|bom dia+|boa tarde+|boa noite+)( (oi+|ola+|bom dia+|boa tarde+|boa noite+|tudo (bem|bom|certo)|esta tudo bem|td bem|gente|pessoal|moca|moco|amigo|amiga))* $/
};
const ASK = /^ (e |entao |oi |ola |opa |bom dia |boa tarde |boa noite |moca |moco |por favor |me (diz|fala|informa) )*(quanto|quantos|quantas|qual|quais|que|o que|onde|quando|como|tem|voces|aceitam?|passa|cobram?|faz|fazem|entregam?|posso|pode|da para|abrem?|abriu|ainda|ja|vai|vao|a partir|ate|esta|e|vem|serve|funcionam?|atendem?|vende|vendem|emitem?) /;

// c: { m, p, s, active, HOURS, closedText, hello, menuText, again }. Volta { say } | { team, say? } | null (segue o fluxo do pedido)
function duvida(text, c) {
  const { m, p, active } = c, x = norm(text), has = (k) => T[k].test(x), q = /\?\s*$/.test(String(text).trim()) || ASK.test(x) || p.question;
  if (x.trim() === '' || (p.extras || []).length || p.extraQ || p.semExt) return null; // adicional: quem responde e o fluxo do pedido
  if (p.edits || / (troca|trocar|muda|mudar|tira|tirar|errei|alterar|altera) /.test(x)) return (T.equipe.test(x) && !p.address && !p.edits) || (!active && !p.hasOrderData && !p.edits && q && !/ (pedido|endereco|entrega|suco|sabor) /.test(x)) ? { team: 'Assunto para a equipe: ' + text.slice(0, 120), stop: true } : null; // quer mexer no pedido
  const day = m.today === undefined ? null : dayOf(x, m.today), week = m.week || {}, num = / \d+ | (um|uma|dois|duas|tres|quatro|cinco) /.test(x), WANT = / (quero|queria|gostaria|manda|me ve|vou querer|pode ser|separa|coloca|anota|mais) /.test(x), order = p.hasOrderData && !p.question && !((q || / quanto /.test(x)) && !num && !WANT);
  // assunto que e da equipe, mesmo no meio do pedido
  if (!p.address && c.pending !== 'address' && has('equipe')) return { team: 'Assunto para a equipe: ' + text.slice(0, 120), stop: true };
  const move = p.edits || p.newAddr || p.pay || p.change !== undefined || p.delivery !== null || p.address || p.obs;
  if (!p.hasOrderData && !p.edits && (/ (taxas?|frete) /.test(x) || / (quanto|valor|preco|qual)( [a-z]+){0,4} (entregas?|entregar|delivery) /.test(x)) && (q || / (qual|quanto|valor|vai ser|taxa|frete) /.test(x)) && !/ (bairros?|regiao|voces|vcs) .*(entrega|entregam)/.test(x)) return { say: TAXA };
  if (active && (p.hasOrderData || move || p.yes || p.no) && !has('horas') && !(has('cardapio') && !order && !((p.pay || p.delivery !== null) && !/\?/.test(text))) && !(q && has('outraBebida')) && !(q && !num && has('vem'))) return null; // esta respondendo o pedido
  if (order && !has('tamanho')) return null;
  if (!order && has('aviso') && !/\?/.test(text)) return { say: 'Combinado! 😉 ' + c.HOURS };
  if (!order && has('local')) return { say: 'Aqui não tem lugar pra comer. Você pode *vir buscar* ou a gente *entrega*. 😉' };
  if (!order && has('talher')) return { say: 'Vai talher, sim! 😉' };
  if (!order && has('vem') && !has('conteudo') && !/ vem bastante /.test(x)) return { say: 'A marmita vem com *arroz, feijão, macarrão, farofa* e a *mistura* que você escolher. Vai talher também. 😉' };
  if (!order && has('conteudo')) return { team: 'Pergunta do cliente: ' + text.slice(0, 120) };
  if (!order && has('bebida') && !/ (sabor|sabores) .*marmita /.test(x) && (q || !p.hasOrderData) && !has('semana')) return { say: 'Temos suco de *goiaba* e *manga*: *R$ 3* cada ou *2 por R$ 5*.' };
  if (!order && has('outraBebida') && (q || !num || active)) return { say: 'Não temos essa bebida. 😅 Temos suco de *goiaba* e *manga*: *R$ 3* cada ou *2 por R$ 5*.' };
  // cardapio: da semana, de um dia, de hoje
  const just = /^ (e |entao |e para |e na |e no |na |no )*(amanha|depois de amanha|domingo|segunda|terca|quarta|quinta|sexta|sabado)( feira)? $/.test(x), menuQ = has('cardapio') || just || (p.question && p.hasOrderData && day !== null) || (day !== null && q && / (tem|vai ter|o que|qual) /.test(x) && !has('horas') && !has('preco') && !has('entrega') && !has('bebida'));
  if (menuQ && (has('semana') && / (semana|completo|inteiro) /.test(x)) && Object.keys(week).length) return { say: '*Cardápio da semana*\nTodas as marmitas são *R$ 10*.\n' + [1, 2, 3, 4, 5, 6, 0].filter((d) => week[d] && week[d].length).map((d) => `\n*${WD[d][0].toUpperCase() + WD[d].slice(1)}*\n` + week[d].map((n) => '• ' + n).join('\n')).join('\n') };
  if (menuQ && day !== null && !(day === m.today && m.open)) {
    const L = week[day], nm = WD[day], tom = day === (m.today + 1) % 7;
    if (!L || !L.length) return { say: `${/o$/.test(nm) ? 'No' : 'Na'} *${nm}* a gente não abre. ${c.HOURS}` };
    return { say: `Cardápio de *${tom ? `amanhã (${nm})` : nm}*:\n` + L.map((n) => '• ' + n).join('\n') + (m.open ? '\n\nPara hoje, é só me dizer o que você quer. 😉' : '\n\nMe chama nesse dia que eu anoto o seu pedido. 😉') };
  }
  if (menuQ && !order && !/ (vai ter|tem) marmita (hoje )?$/.test(x)) {
    if (m.open) return { say: active ? c.menuText : c.hello, full: !active };
    if (m.next && m.next.dishes && m.next.dishes.length) return { say: `Agora estamos fechados. O cardápio de *${c.when}* é este:\n` + m.next.dishes.map((n) => '• ' + n).join('\n') };
    return { say: c.closedText };
  }
  if (has('entrega') && / (bairros?|regiao) /.test(x)) return { say: DEL };
  if (m.open && !order && / (da|ainda da|deu|tem) tempo /.test(x) && !/ (que|quais|qual) /.test(x)) return { say: 'Dá sim! 😉 Atendemos hoje das *10h30 às 14h30*.' + (active ? '' : '\n\n' + c.menuText + '\nMe fala quais você quer e quantas.') };
  if (has('horas') && !/ como funciona /.test(x) && !/ que horas? (vai |que )?(chega|sai|fica|vem)/.test(x)) {
    if (!q && active) return null;
    const shut = day !== null && m.week && !(week[day] && week[day].length) ? `${/o$/.test(WD[day]) ? 'No' : 'Na'} *${WD[day]}* a gente não abre. ` : '', fer = / feriados? /.test(x) ? ' Em feriado pode mudar: confirme com a gente antes.' : '';
    return { say: (m.open ? shut + (!shut && / (hoje|aberto|abertos|aberta|abertas|agora|ja|atendendo|funcionando) /.test(x) ? (m.dishes && m.dishes.length && c.menuText && !active && !/ (que|quais|qual|ate|horarios?|horas?|sabado|domingo|amanha) /.test(x) ? (/ fech/.test(x) ? 'Hoje atendemos' : 'Sim! Atendemos hoje') + ' das *10h30 às 14h30*. 😉\n\n' + c.menuText + '\nMe fala quais você quer e quantas.' : 'Sim, estamos atendendo hoje! 😉 ' + c.HOURS) : c.HOURS) : shut + c.closedText + ' ' + c.HOURS) + fer };
  }
  if (p.status && !/ quanto (custa|e|fica) /.test(x)) return null; // prazo e "cade meu pedido" tem tratamento proprio
  if (active && move) return null;
  if (has('chave') && m.pixKey) return { say: `Chave Pix (celular): *${m.pixKey}*\nEspera eu te falar o total antes de pagar, tá? 😉` };
  if (has('cartao') || (has('pagar') && q)) return { say: 'Aceitamos *Pix* ou *dinheiro*. Cartão e vale, não. 😉' };
  if (has('entrega') && !/\d/.test(p.address || '') && (q || / (taxas?|frete) /.test(x))) return { say: DEL };
  if (has('onde') && !p.sameAddr && (q || !/ (vou|vamos) /.test(x))) return { say: 'Estamos na *Rua Verso, 29 B, Vila dos Andrades*. Pode pedir por aqui e vir buscar.' };
  if (has('tamanho') && (q || !p.hasOrderData)) return { say: 'É um tamanho só: *meio quilo*, por *R$ 10*.' };
  if (order) return null;
  if (has('preco')) return { say: PRE };
  if (/ (tem|ainda tem|vai ter) (marmita|almoco|comida) (hoje |ainda )?$/.test(x)) return m.open ? { say: active ? c.menuText : c.hello, full: !active } : { say: c.closedText };
  if (has('site')) return { say: 'Você pode pedir por aqui mesmo ou pelo site *so10marmitas.com.br*. 😉' };
  if (!active && (has('pedir') || has('oi')) && !p.hasOrderData && !p.otherDay) return m.open ? { say: c.hello, full: true } : { say: c.closedText, fech: true };
  if (!m.open && /\?/.test(text) && !/ (esta ai|ola|oi) /.test(x) && !order && !num && !p.otherDay && x.trim().split(' ').length > 1) return { team: 'Pergunta do cliente: ' + text.slice(0, 120) };
  return null;
}
// separa a mensagem por assunto: "2 frango, onde fica? aceita cartao?" -> ["2 frango", "onde fica?", "aceita cartao?"]
const Q = "(?:voc[eê]s?|vcs?|onde|aceitam?|o que|oq|qual|quais|quanto|qto|que horas|tem|vem|vai (?:talher|garfo)|demora|se (?:entregam?|tem|aceitam?|voc[eê]s?|vcs?)|d[aá] pra|passa|faz|fazem)(?![\\wà-ú])";
const partes = (t) => String(t).split(new RegExp('(?<=\\?)\\s+|\\n+|[,;.!]\\s+(?=' + Q + ')|\\s+(?:e|mas|tb|também)\\s+(?=' + Q + ')', 'i')).map((x) => x.trim()).filter(Boolean);
const OI = (t) => T.oi.test(norm(t)), quer = (t) => ASK.test(norm(t).replace(/^ se /, ' ')) || /\?\s*$/.test(t);
const PRE = 'Todas as nossas marmitas são *R$ 10*.\n\nSe quiser suco também, sai *R$ 3* cada ou *2 por R$ 5*. Temos manga e goiaba.';
const TAXA = 'A entrega custa de *R$ 2 a R$ 5*, depende da distância. Me manda a rua e o número que eu te falo quanto fica.';
const DEL = 'Entregamos sim, aqui na região! Custa de *R$ 2 a R$ 5*, depende da distância. Me manda a rua e o número que eu te falo quanto fica.';
module.exports = { partes, quer, OI, DEL, duvida, norm, dayOf };
