'use strict';
// Avisa o cliente (que ja conversou com o bot) quando o pedido muda. Sem disparo em massa.
const brl = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',');
function stateKey(o) { return [o.fee_pending ? 'fee' : 'ok', o.paid ? 'paid' : 'unpaid', o.status].join('|'); }
function message(o, prev, pixKey) {
  const [pf, pp, ps] = (prev || '').split('|');
  if (pf === 'fee' && !o.fee_pending) return `Pedido *#${o.number}*: entrega ${brl(o.delivery_fee_cents)}. Total *${brl(o.total_cents)}*.` + (o.pay_method === 'pix' && !o.paid && pixKey ? `\nChave Pix: *${pixKey}*\nDepois de pagar, me mande o comprovante.` : '');
  if (pp === 'unpaid' && o.paid && o.pay_method === 'pix') return `Pix do pedido *#${o.number}* recebido ✅ Já vai para a cozinha!`;
  if (ps !== 'pronto' && o.status === 'pronto') return o.is_delivery ? `Pedido *#${o.number}* pronto! Já já sai para entrega 🛵` : `Pedido *#${o.number}* pronto! Pode retirar no balcão 🍱`;
  if (ps !== 'em_entrega' && o.status === 'em_entrega') return `Pedido *#${o.number}* saiu para entrega 🛵`;
  return null;
}
module.exports = { stateKey, message };
