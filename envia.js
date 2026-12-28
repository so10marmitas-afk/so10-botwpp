'use strict';
// ENVIO SOZINHO: pega o que a equipe combinou no WhatsApp e, se estiver completo, manda para a cozinha.
// So age com settings.order_mode = { auto: true, at }. Nunca manda combinado antigo nem o que tem duvida.
const R = require('./rascunho');
module.exports = ({ api, now = Date.now }) => {
  let day = '', rows = [], last = 0, busy = false; const fails = {};
  async function passo() {
    if (busy) return []; busy = true; const feitos = [];
    try {
      const cfg = await api.setting('order_mode').catch(() => null); if (!cfg || cfg.auto !== true) return feitos;
      const m = await api.menu(); if (!m.open) return feitos;
      const d = api.today(); if (day !== d) { day = d; rows = []; last = 0; }
      for (;;) { const r = await api.rest(`bot_log?at=gte.${d}T00:00:00-03:00&id=gt.${last}&order=id&limit=1000`); r.forEach((x) => { rows.push(x); last = x.id; }); if (r.length < 1000) break; }
      const by = {}; rows.forEach((x) => { (by[x.phone] = by[x.phone] || []).push(x); });
      const orders = await api.rest(`orders?day=eq.${d}&status=neq.cancelado&select=phone,total_cents,created_at,client_key&order=created_at`);
      const ctx = { dishes: m.dishes, drinks: m.drinks, extras: m.extras, pix: String(m.pixKey || '').replace(/\D/g, '') };
      for (const phone of Object.keys(by)) {
        if (!/^\d{10,11}$/.test(phone)) continue;
        const L = by[phone].slice().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id)), mine = orders.filter((o) => o.phone === phone), since = mine.length ? mine[mine.length - 1].created_at : null;
        let f = R.build(L, ctx, since); if (!f.deal || !f.total) continue;
        const t = Date.parse(f.markAt), quiet = now() - Date.parse(f.lastAt);
        if (t < Date.parse(cfg.at || 0) || now() - t > 30 * 60e3 || quiet < 60e3) continue; // combinado agora, e a conversa parou por 1 minuto
        const key = R.key(f, phone); if ((fails[key] || 0) >= 3 || await api.isBlocked(phone)) continue;
        const cli = (await api.rest(`customers?phone=eq.${phone}&select=name,address`))[0] || {};
        f = R.build(L, { ...ctx, address: cli.address }, since); if (!f.auto || Object.keys(f.dishes).some((k) => m.sold[k])) continue;
        const total = f.total, first = Date.parse(L.find((x) => x.id === f.first).at);
        if (orders.some((o) => o.client_key === key || (!o.phone && o.total_cents === total && Date.parse(o.created_at) > first))) continue; // alguem ja lancou sem telefone
        try {
          const o = await api.createOrder(R.order(f, phone, cli.name)); if (o.duplicate) continue;
          await api.log({ phone, dir: 'note', kind: 'text', text: `Pedido #${o.number} enviado sozinho pelo robô`, meta: { order: o.number, auto: true } }).catch(() => {});
          feitos.push(o.number); console.log('pedido enviado sozinho #' + o.number);
        } catch (e) { fails[key] = (fails[key] || 0) + 1; console.error('envio sozinho', e.message); }
      }
    } finally { busy = false; }
    return feitos;
  }
  return { passo };
};
