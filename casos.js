'use strict';
// BIBLIOTECA DE CASOS: situacoes que acontecem com cliente de verdade. Cada caso roda contra o robo.
// Para acrescentar: copie uma linha. "fala" sao as mensagens do cliente; { espera: 20 } passa 20 minutos; { cozinha: 'pronto' } muda o pedido; { pago: true }.
// fim: { itens } do ultimo pedido, { pedidos } quantos existem, { equipe: /.../ } aviso para a equipe, { diz: /.../ } ultima resposta, { nao: /.../ }.
const F = '2 frango, retirar, pix', FE = '2 frango, entrega na Rua das Flores 120, Vila dos Andrades, pix', F2 = { 'frango-ao-molho': 2 };
module.exports = [
  ['Pediu na sequência', [
    ['Lembrou do suco logo depois', [F, 'sim', 'ah, mais um suco de manga', 'sim'], { pedidos: 1, itens: { ...F2, manga: 1 }, diz: /#11\* atualizado/ }],
    ['Esqueceu de dizer o sabor', [F, 'sim', 'esqueci o suco, coloca um', 'goiaba', 'sim'], { pedidos: 1, itens: { ...F2, goiaba: 1 } }],
    ['Mais uma marmita', [F, 'sim', { espera: 5 }, 'me vê mais um omelete', 'sim'], { pedidos: 1, itens: { ...F2, omelete: 1 } }],
    ['Mais uma igual', [F, 'sim', 'mais 1 frango', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 3 } }],
    ['Só diz o prato', [F, 'sim', '1 omelete', 'sim'], { pedidos: 1, itens: { ...F2, omelete: 1 } }],
    ['Junta duas vezes seguidas', [F, 'sim', 'mais 1 omelete', 'sim', 'e um suco de goiaba', 'sim'], { pedidos: 1, itens: { ...F2, omelete: 1, goiaba: 1 } }],
    ['Fala do item novo mas desiste', [F, 'sim', 'mais 1 omelete', 'não, deixa'], { pedidos: 1, itens: F2, diz: /fica como estava/ }],
    ['Cozinha já começou, mas só vai somar', [F, 'sim', { cozinha: 'preparando' }, 'mais 1 omelete', 'sim'], { pedidos: 1, itens: { ...F2, omelete: 1 } }]
  ]],
  ['Passou o tempo ou já saiu: outro pedido', [
    ['Pediu de novo 20 minutos depois', [F, 'sim', { espera: 20 }, '1 omelete, retirar, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['O primeiro já ficou pronto', [F, 'sim', { cozinha: 'pronto' }, '1 omelete, retirar, pix'], { pedidos: 1, diz: /já ficou pronto.*pedido novo/s }],
    ['Ficou pronto enquanto escrevia', [F, 'sim', 'mais 1 omelete', { cozinha: 'pronto' }, 'sim', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['Já saiu para entrega: não pergunta o endereço de novo', [FE, 'sim', { cozinha: 'em_entrega' }, 'mais 1 omelete no pix'], { pedidos: 1, diz: /pedido novo.*Rua das Flores 120/s }],
    ['Pedido para outro endereço', [FE, 'sim', '1 omelete, entrega na Rua Bela 45, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }],
    ['Avisa que é pedido separado', [F, 'sim', 'outro pedido: 1 omelete, retirar, pix', 'sim'], { pedidos: 2, itens: { omelete: 1 } }]
  ]],
  ['Trocou de ideia depois de confirmar', [
    ['Troca o sabor do suco', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'troca o suco pra manga', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }],
    ['Errou o sabor', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'errei, o suco é de manga', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }],
    ['Não é goiaba, é manga', ['1 frango e 2 sucos de goiaba, retirar, pix', 'sim', 'não é goiaba, é manga', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 2 } }],
    ['Quer trocar o sabor mas não diz qual', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'quero trocar o sabor do suco', 'manga', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }],
    ['Troca o prato', [F, 'sim', 'troca 1 frango por omelete', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, omelete: 1 } }],
    ['Troca o prato mas não diz por qual', [F, 'sim', 'quero trocar o frango', 'omelete', 'sim'], { pedidos: 1, itens: { omelete: 2 } }],
    ['Troca o prato e a cozinha já começou', [F, 'sim', { cozinha: 'preparando' }, 'troca o frango por omelete'], { pedidos: 1, itens: F2, equipe: /em preparo/ }],
    ['Corrige a quantidade', [F, 'sim', 'na verdade 3 frango', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 3 } }],
    ['Tira o suco', ['1 frango e 1 suco de goiaba, retirar, pix', 'sim', 'tira o suco', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1 } }],
    ['Pede sem cebola', [F, 'sim', 'sem cebola por favor', 'sim'], { pedidos: 1, itens: F2, obs: /sem cebola/ }],
    ['Muda o endereço', [FE, 'sim', 'muda o endereço, Rua Bela 45', 'sim'], { pedidos: 1, itens: F2, onde: 'Rua Bela 45' }],
    ['Quer mudar o endereço e não diz qual', [FE, 'sim', 'quero mudar o endereço', 'Rua Bela 45', 'sim'], { pedidos: 1, itens: F2, onde: 'Rua Bela 45' }],
    ['Vai retirar em vez de entregar', [FE, 'sim', 'vou retirar aí', 'sim'], { pedidos: 1, itens: F2, retirada: true }],
    ['Muda para dinheiro', [F, 'sim', 'vou pagar em dinheiro', 'troco pra 50', 'sim'], { pedidos: 1, itens: F2, paga: 'dinheiro' }],
    ['Quer mudar 20 minutos depois', [F, 'sim', { espera: 20 }, 'troca o frango por omelete'], { pedidos: 1, itens: F2, equipe: /MUDAR o pedido #11/ }],
    ['Quer mudar e já está pronto', [F, 'sim', { cozinha: 'pronto' }, 'sem cebola'], { pedidos: 1, equipe: /MUDAR/, diz: /já ficou pronto/ }],
    ['Cancela depois de confirmar', [F, 'sim', 'cancela o pedido'], { pedidos: 1, equipe: /CANCELAR/ }],
    ['Já pagou e pede mais um item', [F, 'sim', { pago: true }, 'mais 1 omelete', 'sim'], { pedidos: 1, itens: { ...F2, omelete: 1 }, diz: /Falta pagar \*R\$ 10,00/ }],
    ['Já pagou e quer tirar um item', [F, 'sim', { pago: true }, 'tira 1 frango'], { pedidos: 1, itens: F2, equipe: /PAGO/ }]
  ]],
  ['Pedido repetido', [
    ['Mandou o mesmo pedido duas vezes', [F, 'sim', F, 'não'], { pedidos: 1, itens: F2, diz: /Fica só/ }],
    ['Queria mesmo mais um igual', [F, 'sim', F, 'mais um', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 4 } }],
    ['SIM duas vezes', [F, 'sim', 'sim'], { pedidos: 1, itens: F2 }],
    ['Repete antes de confirmar', ['2 frango', '2 frango', 'retirar pix', 'sim'], { pedidos: 1, itens: F2 }],
    ['Repete o pedido com suco', ['1 frango e 1 suco de manga', '1 frango e 1 suco', 'retirar pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, manga: 1 } }]
  ]],
  ['Ainda não terminou de pedir', [
    ['SIM com mais coisa junto', [F, 'sim, e mais um suco de goiaba'], { pedidos: 0, diz: /Confere/ }],
    ['Pede para esperar', [F, 'espera, vou ver com o pessoal'], { pedidos: 0, diz: /Sem pressa/ }],
    ['Manda figurinha no meio', [F, { figurinha: true }, 'sim'], { pedidos: 1, itens: F2 }],
    ['Fala 3 marmitas e só diz duas', ['3 marmitas, frango e omelete, retirar, pix'], { pedidos: 0, diz: /falou 3/ }],
    ['Uma de cada', ['2 marmitas, frango e omelete, retirar, pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, omelete: 1 } }],
    ['Troca antes de confirmar', [F, 'ok mas troca o frango por omelete', 'sim'], { pedidos: 1, itens: { omelete: 2 } }],
    ['Cancela antes de confirmar', [F, 'deixa pra lá'], { pedidos: 0, diz: /cancelado/ }]
  ]],
  ['Suco', [
    ['Pergunta se tem suco', ['tem suco?'], { pedidos: 0, diz: /goiaba\* e \*manga/, nao: /Qual sabor/ }],
    ['Pergunta o preço', ['quanto é o suco?'], { pedidos: 0, diz: /R\$ 3/ }],
    ['Não diz o sabor', ['1 frango e 1 suco, retirar, pix'], { pedidos: 0, diz: /Qual sabor/ }],
    ['Um de cada sabor', ['1 frango, 1 suco de goiaba e 1 de manga, retirar, pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1, goiaba: 1, manga: 1 } }],
    ['Só o suco', ['2 sucos de manga, retirar, pix', 'sim'], { pedidos: 1, itens: { manga: 2 } }]
  ]],
  ['Entrega e pagamento', [
    ['Endereço sem número', ['1 frango, entrega, pix', 'perto do mercado'], { pedidos: 0, diz: /número/ }],
    ['Mesmo endereço de sempre', ['1 frango, entrega no mesmo endereço, pix', 'sim'], { pedidos: 1, onde: 'Rua Antiga 7' }],
    ['Manda a localização', ['1 frango, entrega, pix', { localizacao: true }], { pedidos: 0, diz: /rua, número/ }],
    ['Quer pagar no cartão', ['1 frango no cartão, retirar'], { pedidos: 0, diz: /Pix\* ou \*dinheiro.*Vai pagar/s }],
    ['Troco menor que o total', ['3 frango, retirar, dinheiro, troco pra 20'], { pedidos: 0, diz: /troco para R\$ 20,00/ }],
    ['Manda o comprovante depois do pedido', [F, 'sim', { foto: true }], { pedidos: 1, diz: /Pix do pedido \*#11/ }],
    ['Marca um horário', ['1 frango para 12h30, retirar, pix', 'sim'], { pedidos: 1, itens: { 'frango-ao-molho': 1 }, obs: /para 12h30/ }]
  ]],
  ['Perguntas e casos para a equipe', [
    ['Pergunta se tem um prato', ['tem frango hoje?'], { pedidos: 0, diz: /Tem sim/ }],
    ['Prato que acabou', ['1 calabresa, retirar, pix'], { pedidos: 0, diz: /acabou hoje/ }],
    ['Prato que não existe', ['quero uma feijoada'], { pedidos: 0, diz: /não temos/ }],
    ['Pergunta onde fica', ['qual o endereço de vocês?'], { pedidos: 0, diz: /Rua Verso/ }],
    ['Quanto tempo demora', ['quanto tempo demora?'], { pedidos: 0, equipe: /prazo/ }],
    ['Cadê meu pedido', [F, 'sim', 'cadê meu pedido?'], { pedidos: 1, diz: /#11\* está/ }],
    ['Pergunta que o robô não sabe', ['vem talher?'], { pedidos: 0, equipe: /vem talher/ }],
    ['Pedido para amanhã', ['quero 2 frango para amanhã'], { pedidos: 0, equipe: /OUTRO DIA/ }],
    ['Pede fiado ou desconto', ['2 frango, posso pagar depois?'], { pedidos: 0, equipe: /especial/ }],
    ['Pedido grande', ['15 frango, retirar, pix'], { pedidos: 0, equipe: /grande/i }],
    ['Manda áudio', [{ audio: true }], { pedidos: 0, equipe: /áudio/ }],
    ['Agradece no final', [F, 'sim', 'obrigada!'], { pedidos: 1, diz: /Por nada/ }]
  ]]
];
