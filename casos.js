'use strict';
// BIBLIOTECA DE CASOS: situacoes que acontecem com cliente de verdade. Cada caso roda contra o robo.
// Para acrescentar: copie uma linha. "fala" sao as mensagens do cliente; { espera: 20 } passa 20 minutos; { cozinha: 'em_entrega' } muda o pedido; { pago: true }; { aprova: true ou false } e a resposta da cozinha.
// Numeros sao as opcoes do menu do robo.
// fim: { itens } do ultimo pedido, { pedidos } quantos existem, { equipe: /.../ } aviso para a equipe, { diz: /.../ } ultima resposta, { nao: /.../ }.
const F = '2 frango, retirar, pix', FE = '2 frango, entrega na Rua das Flores 120, Vila dos Andrades, pix', F2 = { 'frango-ao-molho': 2 };
module.exports = [
  ['Pelo menu, só com números', [
    ['Pedido completo', ['oi', '1', '2 frango e 1 suco', '2', '2', '1', '1'], { pedidos: 1, itens: { ...F2, manga: 1 } }],
    ['Entrega e dinheiro com troco', ['1 omelete', '3', '1', 'Rua das Flores 120, Vila dos Andrades', '2', '50', '1'], { pedidos: 1, itens: { omelete: 1 }, paga: 'dinheiro' }],
    ['Dinheiro sem troco', ['1 omelete', '3', '2', '2', '1', '1'], { pedidos: 1, itens: { omelete: 1 }, paga: 'dinheiro' }],
    ['Não está correto: escreve o que mudar', [F, '2', 'troca 1 frango por omelete', '1'], { pedidos: 1, itens: { 'frango-ao-molho': 1, omelete: 1 } }],
    ['Digita um número que não existe', [F, '7'], { pedidos: 0, diz: /só com o número.*Posso mandar pra cozinha/s }],
    ['Escreve em vez de digitar', ['1 omelete', 'vou retirar', 'no pix', 'pode mandar'], { pedidos: 1, itens: { omelete: 1 } }],
    ['Manda 1 depois de outro assunto: confere de novo', [F, 'espera, vou ver com o pessoal', '1'], { pedidos: 0, diz: /Posso mandar pra cozinha/ }],
    ['Digita "1 - sim"', [F, '1 - sim'], { pedidos: 1, itens: F2 }],
    ['Um suco de cada sabor', ['1 frango e 2 sucos, retirar, pix', '3', '1'], { pedidos: 1, itens: { 'frango-ao-molho': 1, goiaba: 1, manga: 1 } }],
    ['Mudança no pedido, pelo menu', [F, '1', 'mais 1 omelete', '1', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1 } }],
    ['Desiste da mudança, pelo menu', [F, '1', 'mais 1 omelete', '2'], { pedidos: 1, itens: F2 }],
    ['Pedido repetido, pelo menu', [F, '1', F, '1'], { pedidos: 1, itens: F2, diz: /Fica só/ }]
  ]],
  ['Pediu na sequência', [
    ['Lembrou do suco logo depois', [F, 'sim', 'ah, mais um suco de manga', 'sim', { aprova: true }], { pedidos: 1, itens: { ...F2, manga: 1 }, diz: /Deu certo.*#11/s }],
    ['Esqueceu de dizer o sabor', [F, 'sim', 'esqueci o suco, coloca um', 'goiaba', 'sim', { aprova: true }], { pedidos: 1, itens: { ...F2, goiaba: 1 } }],
    ['Mais uma marmita', [F, 'sim', { espera: 5 }, 'me vê mais um omelete', 'sim', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1 } }],
    ['Mais uma igual', [F, 'sim', 'mais 1 frango', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 3 } }],
    ['Só diz o prato', [F, 'sim', '1 omelete', 'sim', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1 } }],
    ['Junta duas vezes seguidas', [F, 'sim', 'mais 1 omelete', 'sim', { aprova: true }, 'e um suco de goiaba', 'sim', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1, goiaba: 1 } }],
    ['Fala do item novo mas desiste', [F, 'sim', 'mais 1 omelete', 'não, deixa'], { pedidos: 1, itens: F2, diz: /fica como estava/ }],
    ['Meia hora depois, mas ainda não saiu', [F, '1', { espera: 30 }, 'mais 1 omelete', '1', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1 } }]
  ]],
  ['A cozinha decide', [
    ['Nada muda antes de aprovar', [F, '1', 'mais 1 omelete', '1'], { pedidos: 1, itens: F2, diz: /ver com a cozinha se ainda dá pra mudar/ }],
    ['A cozinha não aprova', [F, '1', 'troca o frango por omelete', '1', { aprova: false }], { pedidos: 1, itens: F2, diz: /segue como estava/ }],
    ['Pede duas mudanças antes da resposta: vai tudo junto', [F, '1', 'mais 1 omelete', '1', 'e um suco de manga', '1', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1, manga: 1 } }],
    ['Desiste antes da resposta', [F, '1', 'mais 1 omelete', '1', 'não, deixa'], { pedidos: 1, itens: F2, diz: /fica como estava/ }],
    ['Volta atrás na troca antes da resposta', [F, '1', 'mais 1 omelete', '1', 'tira o omelete'], { pedidos: 1, itens: F2, diz: /já está assim/ }]
  ]],
  ['Já saiu ou passou muito tempo: outro pedido', [
    ['Pediu de novo 2 horas depois', [F, 'sim', { espera: 120 }, '1 omelete, retirar, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['O cliente já retirou', [F, 'sim', { cozinha: 'entregue' }, '1 omelete, retirar, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['O primeiro já saiu', [FE, 'sim', { cozinha: 'em_entrega' }, '1 omelete, pix'], { pedidos: 1, diz: /já saiu.*pedido novo/s }],
    ['Saiu enquanto o cliente escrevia', [FE, 'sim', 'mais 1 omelete', { cozinha: 'em_entrega' }, 'sim', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['Já saiu para entrega: não pergunta o endereço de novo', [FE, 'sim', { cozinha: 'em_entrega' }, 'mais 1 omelete no pix'], { pedidos: 1, diz: /pedido novo.*Rua das Flores 120/s }],
    ['Pedido para outro endereço', [FE, 'sim', '1 omelete, entrega na Rua Bela 45, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['Avisa que é pedido separado', [F, 'sim', 'outro pedido: 1 omelete, retirar, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }]
  ]],
  ['Trocou de ideia depois de confirmar', [
    ['Troca o sabor do suco', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'troca o suco pra manga', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }],
    ['Errou o sabor', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'errei, o suco é de manga', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }],
    ['Não é goiaba, é manga', ['1 frango e 2 sucos de goiaba, retirar, pix', 'sim', 'não é goiaba, é manga', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 2 } }],
    ['Quer trocar o sabor mas não diz qual', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'quero trocar o sabor do suco', 'manga', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }],
    ['Troca o prato', [F, 'sim', 'troca 1 frango por omelete', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 1, omelete: 1 } }],
    ['Troca o prato mas não diz por qual', [F, 'sim', 'quero trocar o frango', 'omelete', 'sim', { aprova: true }], { pedidos: 1, itens: { omelete: 2 } }],
    ['Troca o prato e o pedido já saiu', [FE, 'sim', { cozinha: 'em_entrega' }, 'troca o frango por omelete'], { pedidos: 1, itens: F2, equipe: /MUDAR o pedido #11/, diz: /já saiu/ }],
    ['Corrige a quantidade', [F, 'sim', 'na verdade 3 frango', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 3 } }],
    ['Tira o suco', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'tira o suco', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 1 } }],
    ['Pede sem cebola', [F, 'sim', 'sem cebola por favor', 'sim', { aprova: true }], { pedidos: 1, itens: F2, obs: /sem cebola/ }],
    ['Muda o endereço', [FE, 'sim', 'muda o endereço, Rua Bela 45', 'sim', { aprova: true }], { pedidos: 1, itens: F2, onde: 'Rua Bela 45' }],
    ['Quer mudar o endereço e não diz qual', [FE, 'sim', 'quero mudar o endereço', 'Rua Bela 45', 'sim', { aprova: true }], { pedidos: 1, itens: F2, onde: 'Rua Bela 45' }],
    ['Vai retirar em vez de entregar', [FE, 'sim', 'vou retirar aí', 'sim', { aprova: true }], { pedidos: 1, itens: F2, retirada: true }],
    ['Muda para dinheiro', [F, 'sim', 'vou pagar em dinheiro', 'troco pra 50', 'sim', { aprova: true }], { pedidos: 1, itens: F2, paga: 'dinheiro' }],
    ['Quer mudar 2 horas depois', [F, 'sim', { espera: 120 }, 'troca o frango por omelete'], { pedidos: 1, itens: F2, equipe: /MUDAR o pedido #11/ }],
    ['Cancela depois de confirmar', [F, 'sim', 'cancela o pedido', { aprova: true }], { pedidos: 1, diz: /foi cancelado/ }],
    ['Cancela, mas a cozinha já está fazendo', [F, 'sim', 'cancela o pedido', { aprova: false }], { pedidos: 1, itens: F2, diz: /Não deu pra cancelar/ }],
    ['Cancela e já tinha pago', [F, 'sim', { pago: true }, 'cancela o pedido'], { pedidos: 1, equipe: /CANCELAR/ }],
    ['Já pagou e pede mais um item', [F, 'sim', { pago: true }, 'mais 1 omelete', 'sim', { aprova: true }], { pedidos: 1, itens: { ...F2, omelete: 1 }, diz: /Falta pagar \*R\$ 10/ }],
    ['Já pagou e quer tirar um item', [F, 'sim', { pago: true }, 'tira 1 frango'], { pedidos: 1, itens: F2, equipe: /PAGO/ }]
  ]],
  ['Pedido repetido', [
    ['Mandou o mesmo pedido duas vezes', [F, 'sim', F, 'não'], { pedidos: 1, itens: F2, diz: /Fica só/ }],
    ['Queria mesmo mais um igual', [F, 'sim', F, 'mais um', 'sim', { aprova: true }], { pedidos: 1, itens: { 'frango-ao-molho': 4 } }],
    ['SIM duas vezes', [F, 'sim', 'sim'], { pedidos: 1, itens: F2 }],
    ['Repete antes de confirmar', ['2 frango', '2 frango', 'retirar pix', 'sim'], { pedidos: 1, itens: F2 }],
    ['Repete o pedido com suco', ['1 frango e 1 suco de manga', '1 frango e 1 suco', 'retirar pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }]
  ]],
  ['Ainda não terminou de pedir', [
    ['SIM com mais coisa junto', [F, 'sim, e mais um suco de goiaba'], { pedidos: 0, diz: /Posso mandar/ }],
    ['Pede para esperar', [F, 'espera, vou ver com o pessoal'], { pedidos: 0, diz: /Sem pressa/ }],
    ['Manda figurinha no meio', [F, { figurinha: true }, 'sim'], { pedidos: 1, itens: F2 }],
    ['Fala 3 marmitas e só diz duas', ['3 marmitas, frango e omelete, retirar, pix'], { pedidos: 0, diz: /falou 3/ }],
    ['Uma de cada', ['2 marmitas, frango e omelete, retirar, pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, omelete: 1 } }],
    ['Troca antes de confirmar', [F, 'ok mas troca o frango por omelete', 'sim'], { pedidos: 1, itens: { omelete: 2 } }],
    ['Cancela antes de confirmar', [F, 'deixa pra lá'], { pedidos: 0, diz: /cancelado/ }]
  ]],
  ['Mensagens de verdade, 28/12', [
    ['Horário sozinho', ['1 frango', '12 :00', 'não', 'retirar', 'pix', 'sim'], { pedidos: 1, obs: /para 12h/ }],
    ['Horário dito com educação', ['1 omelete', 'Por favor, se não for um incomodo para as 13h pode ser'], { pedidos: 0, diz: /Certo, _para 13h_/ }],
    ['11:00 depois do endereço', ['1 omelete', 'Rua domiciano Ribeiro 100', '11:00', 'pix', 'sim'], { pedidos: 1, onde: 'Rua domiciano Ribeiro 100', obs: /para 11h/ }],
    ['Recado para o motoboy', ['1 omelete', 'não', 'Rua domiciano Ribeiro 100', 'Vcs avisa quando estiver vindo pq a casa é lá em baixo', 'pix', 'sim'], { pedidos: 1, obs: /avisa quando/ }],
    ['Taxa que a equipe já cobrou', ['1 omelete', 'não', 'Rua domiciano Ribeiro 100', 'pix'], { pedidos: 0, diz: /R\$ 12\*, com entrega de R\$ 2/ }],
    ['Número antes da rua', ['1 omelete', 'não', 'entrega', '100 João dos Santos Abreu', 'pix'], { pedidos: 0, diz: /R\$ 12\*, com entrega de R\$ 2/ }],
    ['Mesmo prato na frase e na lista por nome', ['Bom dia\n\nHoje vamos de omelete\n\nLucas: omelete'], { pedidos: 0, diz: /1x Omelete\*/ }],
    ['Dois nomes, dois pratos iguais', ['Lucas: omelete\nAna: omelete'], { pedidos: 0, diz: /2x Omelete\*/ }],
    ['Só conversa não repete a pergunta', ['1 omelete', 'Tudo em paz gracas a Deus'], { pedidos: 0, nao: /Tudo/ }],
    ['Deu certo o pedido?', ['1 omelete', 'não', 'retirar', 'pix', 'sim', 'Eu pedi uma pelo robô n sei se deu certo'], { pedidos: 1, diz: /1x Omelete\) está na cozinha/ }],
    ['Aberto hoje? já mostra o cardápio', ['Bom dia ta funcionando hoje?'], { pedidos: 0, diz: /Atendemos hoje das .10h30 às 14h30.*Hoje tem/s }]
  ]],
  ['Suco', [
    ['Oferece suco e o cliente quer', ['2 frango', '1', '2', '1', '1'], { pedidos: 1, itens: { ...F2, manga: 1 } }],
    ['Oferece suco e o cliente não quer', ['2 frango', 'não obrigado', 'vou buscar', 'pix', 'sim'], { pedidos: 1, itens: F2 }],
    ['Diz sim para o suco sem o sabor', ['2 frango', 'quero sim', 'goiaba', 'retirar', 'pix', 'sim'], { pedidos: 1, itens: { ...F2, goiaba: 1 } }],
    ['Pede dois sucos na oferta', ['2 frango', '2 de manga', 'retirar', 'pix', 'sim'], { pedidos: 1, itens: { ...F2, manga: 2 } }],
    ['Não responde do suco e já manda o endereço', ['2 frango', 'entrega na Rua Bela 45', 'pix', 'sim'], { pedidos: 1, itens: F2, onde: 'Rua Bela 45' }],
    ['Já avisa que é sem suco', ['2 frango sem suco'], { pedidos: 0, diz: /^A gente entrega ou você vem buscar/, nao: /suco/ }],
    ['Só isso mesmo', ['2 frango', 'só isso', 'retirar', 'pix', 'sim'], { pedidos: 1, itens: F2 }],
    ['Acrescenta marmita na hora do suco', ['2 frango', 'mais 1 omelete', 'sem suco', 'retirar', 'pix', 'sim'], { pedidos: 1, itens: { ...F2, omelete: 1 } }],
    ['Total antes do troco', ['2 frango', 'não', 'retirar', 'dinheiro'], { pedidos: 0, diz: /Fica \*R\$ 20\*.*troco/s }],
    ['Pergunta se tem suco', ['tem suco?'], { pedidos: 0, diz: /goiaba\* e \*manga/, nao: /Qual o sabor/ }],
    ['Pergunta o preço', ['quanto é o suco?'], { pedidos: 0, diz: /R\$ 3/ }],
    ['Não diz o sabor', ['1 frango e 1 suco, retirar, pix'], { pedidos: 0, diz: /Qual o sabor/ }],
    ['Um de cada sabor', ['1 frango, 1 suco de goiaba e 1 de manga, retirar, pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, goiaba: 1, manga: 1 } }],
    ['Só o suco', ['2 sucos de manga, retirar, pix', 'sim'], { pedidos: 1, itens: { manga: 2 } }]
  ]],
  ['Entrega e pagamento', [
    ['Endereço sem número', ['1 frango, entrega, pix', 'perto do mercado'], { pedidos: 0, diz: /número/ }],
    ['Mesmo endereço de sempre', ['1 frango, entrega no mesmo endereço, pix', 'sim'], { pedidos: 1, onde: 'Rua Antiga 7' }],
    ['Manda a localização', ['1 frango, entrega, pix', { localizacao: true }], { pedidos: 0, diz: /rua, número/ }],
    ['Quer pagar no cartão', ['1 frango no cartão, retirar'], { pedidos: 0, diz: /Pix\* ou \*dinheiro.*Como você vai receber|Aqui a gente.*suco também/s }],
    ['Troco menor que o total', ['3 frango, retirar, dinheiro, troco pra 20'], { pedidos: 0, diz: /R\$ 20 não dá/ }],
    ['Viu o resumo, mandou o Pix e agradeceu', ['1 toscana', 'sem suco', 'vou buscar', 'pix', { foto: true }, 'Obrigado'], { pedidos: 1 }],
    ['So agradeceu, sem pagar: nao fecha', ['1 toscana', 'sem suco', 'vou buscar', 'pix', 'Obrigado'], { pedidos: 0 }],
    ['Manda o comprovante depois do pedido', [F, 'sim', { foto: true }], { pedidos: 1, diz: /Pix do pedido \*#11/ }],
    ['Marca um horário', ['1 frango para 12h30, retirar, pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1 }, obs: /para 12h30/ }]
  ]],
  ['Perguntas e casos para a equipe', [
    ['Pergunta se tem um prato', ['tem frango hoje?'], { pedidos: 0, diz: /Tem sim/ }],
    ['Prato que acabou', ['1 calabresa, retirar, pix'], { pedidos: 0, diz: /acabou hoje/ }],
    ['Prato que não existe', ['quero uma feijoada'], { pedidos: 0, diz: /não tenho aqui/ }],
    ['Pergunta onde fica', ['qual o endereço de vocês?'], { pedidos: 0, diz: /Rua Verso/ }],
    ['Quanto tempo demora', ['quanto tempo demora?'], { pedidos: 0, equipe: /prazo/ }],
    ['Cadê meu pedido', [F, 'sim', 'cadê meu pedido?'], { pedidos: 1, diz: /#11\* \(2x Frango ao molho\) está/ }],
    ['Pergunta que o robô não sabe', ['2 frango', 'a comida é apimentada?'], { pedidos: 0, equipe: /apimentada/ }],
    ['Pedido para amanhã', ['quero 2 frango para amanhã'], { pedidos: 0, equipe: /OUTRO DIA/ }],
    ['Pede fiado ou desconto', ['2 frango, posso pagar depois?'], { pedidos: 0, equipe: /especial/ }],
    ['Pedido grande', ['15 frango, retirar, pix'], { pedidos: 0, equipe: /grande/i }],
    ['Manda um áudio', [{ audio: true }], { pedidos: 0, diz: /Sou um robô.*Escreve pra mim/s }],
    ['Áudio no meio do pedido', ['2 frango', { audio: true }, '3', '2', '1', '1'], { pedidos: 1, itens: F2 }],
    ['Três áudios de uma vez, depois escreve', [{ audio: true }, { audio: true, logo: true }, { audio: true, logo: true }, '2 frango', '3', '2', '1', '1'], { pedidos: 1, itens: F2 }],
    ['Áudios de uma vez e insiste', [{ audio: true }, { audio: true, logo: true }, { espera: 1 }, { audio: true }], { pedidos: 0, equipe: /áudio/ }],
    ['Insiste no áudio', [{ audio: true }, { audio: true }], { pedidos: 0, equipe: /áudio/ }],
    ['Pede uma pessoa pelo menu', ['oi', '0'], { pedidos: 0, equipe: /atendente/ }],
    ['Não dá para entender três vezes', ['asdf', 'qwert', 'zxcv'], { pedidos: 0, equipe: /não entendeu/ }],
    ['Agradece no final', [F, 'sim', 'obrigada!'], { pedidos: 1, diz: /Por nada/ }]
  ]],
  ['Loja fechada', [
    ['Quer pedir no domingo', [{ fechado: true }, 'Oi quero três marmita'], { pedidos: 0, diz: /fechados. Voltamos \*amanhã \(segunda-feira\), a partir das 10h30.*anoto o seu pedido/s }],
    ['Agradece e pergunta os dias', [{ fechado: true }, 'Oi quero três marmita', 'Ok obrigado', 'Quais dias vocês funcionam?'], { pedidos: 0, diz: /segunda a sexta, das 10h30/ }],
    ['Pergunta o cardápio', [{ fechado: true }, 'oi', 'qual o cardápio?'], { pedidos: 0, diz: /cardápio de \*amanhã \(segunda-feira\).*Omelete/s }],
    ['Pergunta o preço', [{ fechado: true }, 'oi', 'quanto custa a marmita?'], { pedidos: 0, diz: /R\$ 10/ }],
    ['Vocês abrem amanhã?', [{ fechado: true }, 'vocês abrem amanhã?'], { pedidos: 0, diz: /Voltamos \*amanhã/ }],
    ['Vocês abrem no sábado? (loja aberta)', ['vocês abrem amanhã?'], { pedidos: 0, diz: /segunda a sexta/ }],
    ['Onde fica', [{ fechado: true }, 'oi', 'onde fica?'], { pedidos: 0, diz: /Rua Verso/ }],
    ['Quanto tempo demora, com a loja fechada', [{ fechado: true }, 'quanto tempo demora?'], { pedidos: 0, diz: /fechado/ }],
    ['Só fala "ok": não fica repetindo', [{ fechado: true }, 'oi', 'ok'], { pedidos: 0, nao: /fechado/ }],
    ['Áudio com a loja fechada', [{ fechado: true }, { audio: true }], { pedidos: 0, diz: /robô.*fechado/s }],
    ['Pede uma pessoa com a loja fechada', [{ fechado: true }, 'quero falar com atendente'], { pedidos: 0, equipe: /atendente/, diz: /Avisei a equipe.*Voltamos/s }],
    ['Encomenda para amanhã', [{ fechado: true }, 'quero 2 frango para amanhã'], { pedidos: 0, equipe: /OUTRO DIA/ }]
  ]]
];
