'use strict';
// Avisa o cliente (que ja conversou com o bot) quando o pedido muda. Sem disparo em massa.
const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
function stateKey(o) { return [o.fee_pending ? 'fee' : 'ok', o.paid ? 'paid' : 'unpaid', o.status].concat(o.change_state ? [o.change_state + ' ' + o.change_at] : []).join('|'); }
function message(o, prev, pixKey) {
  const [pf, pp, ps, pc] = (prev || '').split('|'), n = `*#${o.number}*`, st = o.change_state;
  if (st && st !== 'pedido' && pc !== st + ' ' + o.change_at) { // a cozinha respondeu a mudanca que o cliente pediu
    if (st === 'aprovada' && o.status === 'cancelado') return `Pronto, o pedido ${n} foi cancelado.`;
    if (st === 'aprovada') return `✅ A cozinha aprovou! Pedido ${n} atualizado.\n` + (o.fee_pending ? 'Já te aviso o total com a entrega.' : o.change_due > 0 && !o.paid ? `Falta pagar *${brl(o.change_due)}*.` : `Total: *${brl(o.total_cents)}*.`) + (!o.fee_pending && o.pay_method === 'pix' && !o.paid && pixKey ? `\nChave Pix: *${pixKey}*` : '');
    if (st === 'recusada') return o.cancel ? `A cozinha não conseguiu cancelar o pedido ${n}: ele já está sendo feito.` : `A cozinha não conseguiu fazer a mudança. O pedido ${n} segue como estava.`;
    if (st === 'saiu' && o.status !== 'cancelado') return `O pedido ${n} já saiu, então não deu para mudar. Se quiser mais alguma coisa, me escreva que eu faço outro pedido.`;
  }
  if (pf === 'fee' && !o.fee_pending) return `Pedido *#${o.number}*: entrega ${brl(o.delivery_fee_cents)}. Total *${brl(o.total_cents)}*.` + (o.pay_method === 'pix' && !o.paid && pixKey ? `\nChave Pix: *${pixKey}*\nDepois de pagar, me mande o comprovante.` : '');
  if (pp === 'unpaid' && o.paid && o.pay_method === 'pix') return `Pix do pedido *#${o.number}* recebido ✅`;
  if (ps !== 'pronto' && o.status === 'pronto') return o.is_delivery ? `Pedido *#${o.number}* pronto! Já já sai para entrega 🛵` : `Pedido *#${o.number}* pronto! Pode retirar no balcão 🍱`;
  if (ps !== 'em_entrega' && o.status === 'em_entrega') return `Pedido *#${o.number}* saiu para entrega 🛵`;
  return null;
}
module.exports = { stateKey, message };
