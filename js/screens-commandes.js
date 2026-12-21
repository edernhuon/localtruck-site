/* LocalTruck – commande à emporter et carte de fidélité, côté client (cahier 3.45, maquettes B5, B6, C5 à C7 validées le 21/12/2026).
 * Le paiement se fait au camion : LocalTruck n'encaisse rien. Rien ne s'affiche chez un food truck qui n'a pas allumé ces options. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const live = () => !!(store().isCloud && store().ordersSupported());
  const money = (v) => C.fmtEuros(Math.round((Number(v) || 0) * 100));
  const hour = (ts) => { const d = new Date(ts); return C.fmtHM(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };
  const dayKey = (ts) => C.dateKey(new Date(ts));
  const isNet = (e) => !!(e && (e.network || e.code === 'network'));
  const mine = (t) => { const u = App.user(); return !!(u && u.role !== 'admin' && store().canManage(u.id, t)); };

  /* ========================================================== états d'une commande */
  const STEPS = ['sent', 'accepted', 'ready', 'done'];
  const ST = (U.orderStates = { sent: ['Envoyée', 'soon'], accepted: ['Acceptée', 'open'], ready: ['Prête', 'open'], done: ['Retirée', ''], refused: ['Refusée', 'cancelled'], cancelled: ['Annulée', 'cancelled'], missed: ['Non retirée', 'cancelled'] });
  const active = (U.orderActive = (o) => ['sent', 'accepted', 'ready'].includes(o.status) && Date.now() - o.pickupAt < 3 * 3600000);
  U.orderItemsText = (o) => o.items.map((i) => i.qty + ' ' + i.name).join(' · ');
  const steps = (o) => h('div', { class: 'suivi', role: 'img', 'aria-label': 'Suivi : ' + ST[o.status][0] }, STEPS.map((s, i) => h('span', { class: i <= STEPS.indexOf(o.status) ? 'on' : '' }, ST[s][0])));

  /* ========================================================== boutons de la fiche et de la page du code QR */
  U.canOrder = (t) => !!(live() && C.ordersOn(t));
  const startOrder = (t, items) => { if (!App.user()) return U.askAccount('commander chez ' + t.name, { kind: 'order', truckId: t.id }); S.openOrder(t.id, { items }); };
  U.orderButton = function (t, cls, label) {
    if (!U.canOrder(t) || mine(t)) return null;
    return h('button', { class: 'btn primary ' + (cls || ''), type: 'button', onClick: () => startOrder(t) }, icon('bag', 18), label || 'Commander');
  };
  /** « J'aimerais commander ici » : chez un food truck sans commande en ligne (C6). */
  U.wishRow = function (t) {
    if (!live() || C.ordersOn(t) || mine(t) || !t.products.length) return null;
    const done = store().hasWish(t.id); const b = h('button', { class: 'btn block' + (done ? ' on' : ''), type: 'button', disabled: done, onClick: App.guard(async () => {
      if (!App.user()) return U.askAccount('le dire à ' + t.name, { kind: 'wish', truckId: t.id });
      await store().wishOrder(t.id); ui.toast('Merci ! ' + t.name + ' verra que vous aimeriez commander.', 'ok'); }) }, icon(done ? 'check' : 'bag', 18), done ? 'Envie transmise au food truck' : 'J’aimerais commander ici');
    return h('div', { class: 'mt12' }, b);
  };
  const loyaltyOf = (t) => { const l = t && t.options && t.options.loyalty; return l && l.goal ? l : null; };
  U.loyaltyRow = function (t) {
    const l = loyaltyOf(t); if (!l || !live() || mine(t)) return null; const c = store().myCard(t.id); const n = c ? Math.min(c.stamps, l.goal) : 0;
    return h('button', { class: 'fid-row', type: 'button', onClick: () => openStamp(t) }, icon('star', 18), h('span', { class: 'grow' }, h('b', null, 'Ma carte de fidélité'), ' · ' + n + ' / ' + l.goal), icon('right', 18));
  };
  U.stampButton = function (t) { return loyaltyOf(t) && live() && !mine(t) ? h('button', { class: 'btn grow', type: 'button', onClick: () => openStamp(t) }, icon('star', 18), 'Mon tampon') : null; };
  function openStamp(t) { if (!App.user()) return U.askAccount('avoir votre carte de fidélité chez ' + t.name, { kind: 'stamp', truckId: t.id }); S.openStamp(t.id); }

  /* ========================================================== commander (C7) : un seul écran */
  const PHONE = 'lt.tel';
  S.openOrder = function (truckId, o) {
    o = o || {}; const t0 = store().getTruck(truckId); if (!t0) return;
    const qty = {}; (o.items || []).forEach((i) => { const p = t0.products.find((x) => x.id === i.id); if (p && U.productOn(p)) qty[i.id] = i.qty; });
    let times = null, at = null, note = '', phone = ''; try { phone = localStorage.getItem(PHONE) || ''; } catch (e) { /* rien */ }
    const body = h('div', { class: 'scroll pad' }); const bottom = h('div', { class: 'bottom-bar' }); const totalEl = h('div', { class: 'grow' });
    const T = () => store().getTruck(truckId) || t0;
    const lines = () => T().products.filter((p) => qty[p.id] > 0); const total = () => lines().reduce((a, p) => a + p.price * qty[p.id], 0);
    const list = h('div', { class: 'card', style: { padding: '2px 14px' } }); const when = h('div');
    const tel = h('input', { class: 'inp', type: 'tel', inputmode: 'tel', autocomplete: 'tel', maxlength: '20', placeholder: '06 12 34 56 78', value: phone, onInput: (e) => { phone = e.target.value; } });
    const msg = h('input', { class: 'inp', maxlength: '140', placeholder: 'Facultatif. Ex. sans oignon', onInput: (e) => { note = e.target.value; } });
    const err = h('div', { class: 'err' });
    function drawList() {
      list.replaceChildren(...T().products.map((p) => { const on = U.productOn(p); const n = qty[p.id] || 0; const set = (v) => { qty[p.id] = C.clamp(v, 0, 20); drawList(); drawTotal(); };
        return h('div', { class: 'cmd-l' + (on ? '' : ' off') }, h('div', { class: 'grow' }, h('div', { class: 'bold' }, p.name, ' · ', ui.money(p.price)), p.desc ? h('div', { class: 'tiny muted' }, p.desc) : null, U.dietTag ? U.dietTag(p) : null, on ? null : h('span', { class: 'tag cancelled' }, U.stockWord(p))),
          on ? h('div', { class: 'pas' }, n ? h('button', { class: 'icon-btn fill', type: 'button', 'aria-label': 'Un de moins : ' + p.name, onClick: () => set(n - 1) }, icon('minus', 18)) : null, n ? h('b', { 'aria-live': 'polite' }, String(n)) : null, h('button', { class: 'icon-btn fill', type: 'button', 'aria-label': 'Ajouter : ' + p.name, onClick: () => set(n + 1) }, icon('plus', 18))) : null); }));
    }
    function drawTotal() { const n = lines().reduce((a, p) => a + qty[p.id], 0); totalEl.replaceChildren(h('div', { class: 'bold', style: { fontSize: '18px' } }, 'Total ' + money(total())), h('div', { class: 'tiny muted' }, 'à payer au camion')); send.disabled = !n || !at; }
    function drawTimes() {
      if (!times) { when.replaceChildren(h('div', { class: 'small muted' }, h('span', { class: 'spin' }), ' Heures de retrait…')); return; }
      if (times.off || !times.times.length) { when.replaceChildren(h('div', { class: 'card small' }, times.off ? 'Ce food truck ne prend pas de commande en ce moment.' : 'Pas d’heure de retrait possible pour le moment. Réessayez plus près de son prochain service.')); return; }
      const free = times.times.filter((x) => !x.full); if (at && !free.some((x) => x.at === at)) at = null;
      when.replaceChildren(h('div', { class: 'small muted' }, U.dayWord(times.day) + ' · ' + times.place), h('div', { class: 'chips wrap mt8' }, times.times.map((x) => h('button', { class: 'chip' + (x.at === at ? ' on' : ''), type: 'button', disabled: x.full, onClick: () => { at = x.at; drawTimes(); drawTotal(); } }, C.fmtHM(x.hm) + (x.full ? ' · complet' : '')))),
        free.length ? null : h('div', { class: 'small mt8' }, 'Toutes les heures sont prises pour ce service.'));
    }
    const loadTimes = () => store().orderTimes(truckId).then((x) => { times = x; drawTimes(); drawTotal(); }).catch((e) => { times = { times: [] }; drawTimes(); ui.toast((e && e.message) || 'Connexion impossible.', 'err'); });
    const send = h('button', { class: 'btn primary grow', type: 'button', onClick: App.guard(async () => {
      err.textContent = ''; if (!C.phoneOk(phone)) { err.textContent = 'Indiquez votre numéro de téléphone (10 chiffres).'; tel.focus(); return; }
      send.disabled = true;
      try { await store().placeOrder(truckId, lines().map((p) => ({ id: p.id, qty: qty[p.id] })), at, phone, note); }
      catch (e) { drawTotal(); loadTimes(); err.textContent = (e && e.message) || 'Commande non envoyée.'; err.scrollIntoView({ block: 'center' }); return; }
      try { localStorage.setItem(PHONE, phone.trim()); } catch (e) { /* rien */ }
      App.pop(); S.openOrders(); ui.toast('Commande envoyée à ' + T().name, 'ok'); }) }, 'Envoyer la commande');
    bottom.append(totalEl, send); drawList(); drawTimes();
    body.append(h('div', { class: 'row gap12 mt8' }, ui.avatar(t0), h('div', { class: 'grow' }, h('b', null, t0.name), h('div', { class: 'small muted' }, 'À emporter · paiement au camion'))),
      h('div', { class: 'mt12' }, list), h('div', { class: 'sec' }, 'Heure de retrait'), when,
      h('div', { class: 'sec' }, 'Pour vous joindre'), ui.field('Téléphone', tel, 'Vu seulement par ce food truck, effacé 7 jours après.'), ui.field('Message', msg), err,
      h('div', { class: 'tiny muted mt12' }, 'Votre commande est ferme : si vous ne pouvez plus venir, annulez-la dans « Mes commandes ». En cas d’allergie, appelez le food truck avant de commander.'), h('div', { style: { height: '24px' } }));
    let timer = 0;
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Ma commande')), body, bottom),
      refresh: () => { drawList(); drawTotal(); }, onMount: () => { drawTotal(); loadTimes(); timer = setInterval(loadTimes, 60000); }, destroy: () => clearInterval(timer) });
  };

  /* ========================================================== mes commandes (B5) */
  S.openOrders = function () {
    const body = h('div', { class: 'scroll pad' }); let list = store().ordersKept(); let timer = 0;
    const route = (o) => { const t = store().getTruck(o.truckId); const s = t && store().summary(t); if (s && s.slot) App.openRoute(t, s.slot); else S.openFiche(o.truckId); };
    const again = (o) => { const go = () => { const t = store().getTruck(o.truckId); if (!t) return ui.toast('Ce food truck n’existe plus.', 'err'); if (!U.canOrder(t)) { ui.toast(t.name + ' ne prend pas de commande en ce moment.'); return S.openFiche(t.id); } S.openOrder(t.id, { items: o.items }); };
      if (store().getTruck(o.truckId)) go(); else store().fetchTruck(o.truckId).then(go); };
    const cancel = App.guard(async (o) => { if (!(await ui.confirmDialog({ title: 'Annuler cette commande ?', text: o.truckName + ' sera prévenu.', okLabel: 'Annuler la commande', cancelLabel: 'Garder', danger: true }))) return; await store().cancelOrder(o.id); list = store().ordersKept(); build(); ui.toast('Commande annulée'); });
    function card(o) {
      return h('div', { class: 'card cmd' + (o.status === 'ready' ? ' tint' : '') }, h('div', { class: 'row gap8' }, h('b', { class: 'grow' }, o.truckName + ' · ' + (dayKey(o.pickupAt) === C.dateKey(new Date()) ? '' : U.dayWord(dayKey(o.pickupAt)) + ' ') + hour(o.pickupAt)), h('span', { class: 'tag ' + ST[o.status][1] }, ST[o.status][0])),
        h('div', { class: 'small mt4' }, U.orderItemsText(o) + ' · ' + money(o.total) + ' à payer au camion'), o.place ? h('div', { class: 'small muted' }, 'Retrait : ' + o.place) : null, steps(o),
        o.status === 'sent' ? h('div', { class: 'tiny muted' }, 'En attente de la réponse du food truck.') : null,
        h('div', { class: 'row gap8 mt12' }, h('button', { class: 'btn primary grow', type: 'button', onClick: () => route(o) }, icon('route', 18), 'Itinéraire'), ['sent', 'accepted'].includes(o.status) ? h('button', { class: 'btn grow', type: 'button', onClick: () => cancel(o) }, icon('close', 18), 'Annuler') : null));
    }
    const old = (o) => h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'small bold' }, o.truckName + ' · ' + C.fmtDateShort(o.pickupAt)), h('div', { class: 'tiny muted' }, ST[o.status][0] + (o.status === 'refused' && o.reason ? ' : « ' + o.reason + ' »' : ' · ' + money(o.total))), h('div', { class: 'tiny muted' }, U.orderItemsText(o))),
      h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: () => again(o) }, 'Refaire'));
    function build() {
      if (!list) { body.replaceChildren(h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' Chargement…')); return; }
      const cur = list.filter(active).sort((a, b) => a.pickupAt - b.pickupAt), past = list.filter((o) => !active(o)); const keep = body.scrollTop;
      body.replaceChildren(...(list.length ? [h('div', { class: 'list mt8' }, cur.map(card)), past.length ? h('div', { class: 'sec' }, 'Avant') : null, past.length ? h('div', { class: 'card' }, past.map(old)) : null].filter(Boolean) : [ui.empty('🧾', 'Aucune commande', 'Chez les food trucks qui prennent les commandes, un bouton « Commander à emporter » apparaît sur leur fiche.', h('button', { class: 'btn primary', onClick: () => { App.popAll(); App.setTab('map'); } }, icon('map'), 'Voir la carte'))]), h('div', { style: { height: '24px' } }));
      body.scrollTop = keep;
    }
    const load = () => store().myOrders().then((l) => { list = l; build(); }).catch((e) => { if (!list) { list = []; build(); } if (!isNet(e)) ui.toast((e && e.message) || 'Commandes indisponibles.', 'err'); });
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Mes commandes')), body), refresh: () => {},
      onMount: () => { build(); load(); timer = setInterval(() => { if (!document.hidden && (!list || list.some(active))) load(); }, 12000); }, destroy: () => clearInterval(timer) });
  };

  /* ========================================================== ma carte de fidélité (B6) */
  const dots = (n, goal) => h('div', { class: 'fid-pts', role: 'img', 'aria-label': n + ' tampons sur ' + goal }, Array.from({ length: goal }, (_, i) => h('i', { class: i < n ? 'on' : '' }, i < n ? icon('star', 14) : null)));
  S.openStamp = function (truckId) {
    const u = App.user(); const t = store().getTruck(truckId); if (!u || !t) return; const l0 = loyaltyOf(t);
    let alive = true, timer = 0, clock = 0, left = 30, last = null, wake = null, shown = '', before = null;
    const body = h('div', { class: 'scroll pad center' }); const canvas = document.createElement('canvas'); canvas.className = 'promo-qr'; canvas.setAttribute('role', 'img');
    const bar = h('i'); const next = h('div', { class: 'tiny muted' }); const top = h('div'); const mid = h('div'); const others = h('div', { style: { textAlign: 'left' } });
    const tick = () => { bar.style.width = C.clamp(left / 30 * 100, 0, 100) + '%'; next.textContent = 'Nouveau code dans ' + left + ' s'; };
    function paint() {
      const r = last; if (!r) return; if (r.status === 'off') { top.replaceChildren(); mid.replaceChildren(ui.empty('⭐', 'Carte de fidélité arrêtée', 'Ce food truck ne propose plus de carte de fidélité pour le moment.')); return; }
      const n = Math.min(r.stamps, r.goal);
      if (before !== null && r.stamps > before) { if (navigator.vibrate) navigator.vibrate(80); ui.toast('Tampon ajouté', 'ok'); } before = r.stamps;
      top.replaceChildren(h('div', { class: 'bold', style: { fontSize: '20px' } }, t.name), h('div', { class: 'small muted' }, 'Carte de fidélité'), dots(n, r.goal), h('div', { class: 'bold' }, n + ' / ' + r.goal + ' tampons'), h('div', { class: 'small mt4' }, r.ready ? h('b', { style: { color: 'var(--gr-tx)' } }, 'Récompense gagnée : ') : 'Récompense : ', r.reward));
      if (r.status === 'ok') {
        if (r.code !== shown) { shown = r.code; MFT.qr.draw(canvas, C.stampQrText(r.code), 8); canvas.setAttribute('aria-label', 'Code de fidélité ' + C.fmtPromoCode(r.code)); }
        mid.replaceChildren(h('div', { class: 'small muted mt16' }, r.ready ? 'À montrer au camion pour avoir votre récompense' : 'À montrer au camion pour avoir un tampon'), h('div', { class: 'promo-qr-wrap mt8' }, canvas), h('div', { class: 'promo-gauge' }, bar), next, h('div', { class: 'promo-digits mt8' }, C.fmtPromoCode(r.code))); tick();
      } else mid.replaceChildren(h('div', { class: 'card tint mt16' }, h('b', null, r.status === 'done' ? 'Tampon ajouté !' : 'Tampon du jour déjà pris'), h('div', { class: 'small muted mt4' }, 'Un tampon par jour. À votre prochaine visite, montrez votre code au camion.')));
    }
    async function load() {
      if (!alive) return;
      try { last = await store().loyaltyCode(truckId); left = last.next_in || 30; paint(); }
      catch (e) { if (!isNet(e)) { mid.replaceChildren(h('div', { class: 'card mt16' }, (e && e.message) || 'Carte indisponible.')); return; } if (!shown) mid.replaceChildren(h('div', { class: 'card mt16' }, 'Il faut Internet pour afficher votre code. Il apparaîtra dès que la connexion revient.')); }
      if (alive) timer = setTimeout(load, last && last.status !== 'ok' ? 15000 : 4000);
    }
    function drawOthers() {
      const l = (store().loyaltyKept() || []).filter((c) => c.truckId !== truckId); others.replaceChildren(...(l.length ? [h('div', { class: 'sec' }, 'Mes autres cartes'), h('div', { class: 'list' }, l.map(cardRow))] : []));
    }
    body.append(top, mid, others); if (l0) top.append(h('div', { class: 'bold', style: { fontSize: '20px' } }, t.name)); mid.append(h('div', { class: 'muted small mt24' }, 'Chargement…'));
    return App.push({ el: h('div', { class: 'col promo-code-screen' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Ma carte de fidélité')), body), refresh: () => {},
      onMount: () => { load(); clock = setInterval(() => { if (left > 1) { left--; if (last && last.status === 'ok') tick(); } }, 1000); drawOthers(); store().myLoyalty(true).then(drawOthers).catch(() => {});
        try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { wake = w; if (!alive) w.release(); }).catch(() => {}); } catch (e) { /* sans gravité */ } },
      destroy: () => { alive = false; clearTimeout(timer); clearInterval(clock); try { if (wake) wake.release(); } catch (e) { /* rien */ } } });
  };
  const openCard = (c) => { if (store().getTruck(c.truckId)) S.openStamp(c.truckId); else store().fetchTruck(c.truckId).then((t) => { if (t) S.openStamp(c.truckId); else ui.toast('Ce food truck n’existe plus.', 'err'); }); };
  function cardRow(c) {
    return h('button', { class: 'fid-carte', type: 'button', onClick: () => openCard(c) }, ui.avatar({ name: c.name, logo: c.logo, color: c.color }), h('span', { class: 'grow' }, h('b', null, c.name), h('span', { class: 'small muted', style: { display: 'block' } }, Math.min(c.stamps, c.goal) + ' / ' + c.goal + ' · ' + (c.stamps >= c.goal ? 'récompense gagnée : ' : '') + c.reward)), icon('right', 18));
  }
  S.openLoyaltyCards = function () {
    const body = h('div', { class: 'scroll pad' });
    const build = (l) => body.replaceChildren(l && l.length ? h('div', { class: 'list mt8' }, l.map(cardRow)) : ui.empty('⭐', 'Aucune carte de fidélité', 'Chez les food trucks qui en ont une, « Ma carte de fidélité » apparaît sur leur fiche.'));
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Mes cartes de fidélité')), body), refresh: () => build(store().loyaltyKept()), onMount: () => { build(store().loyaltyKept()); store().myLoyalty(true).then(build).catch(() => {}); } });
  };

  /* ========================================================== Compte, alertes, filtre */
  U.accountLines.unshift(
    async () => { if (!live()) return null; const l = await store().myOrders(); if (!l.length) return null; const n = l.filter(active).length; return { icon: '🧾', title: 'Mes commandes', sub: n ? n + ' en cours' : plural(l.length, 'commande'), badge: n || 0, onClick: () => S.openOrders() }; },
    async () => { if (!live()) return null; const l = await store().myLoyalty(); if (!l.length) return null; return { icon: '⭐', title: 'Mes cartes de fidélité', sub: plural(l.length, 'carte') + (l.some((c) => c.stamps >= c.goal) ? ' · récompense gagnée' : ''), onClick: () => (l.length === 1 ? openCard(l[0]) : S.openLoyaltyCards()) }; });
  U.alertKinds.splice(5, 0, { t: 'Mes commandes', s: 'Acceptée, prête ou refusée', k: ['order'], when: live }, { t: 'Fidélité', s: 'Nouveau tampon, récompense gagnée', k: ['stamp'], when: live });
  /** Alerte touchée : ouvre directement la commande ou la carte. Vrai si c'est fait. */
  const prevOpen = U.openNotif;
  U.openNotif = function (n) {
    if (n.type === 'order') { S.openOrders(); return true; }
    if (n.type === 'stamp' && n.truckId) { openCard({ truckId: n.truckId }); return true; }
    return prevOpen ? prevOpen(n) : false;
  };
  U.orderFilter = function (f, changed) {
    if (!f.order && !store().db.trucks.some(U.canOrder)) return null;
    return h('div', null, h('div', { class: 'lbl mt16' }, 'Autres'), h('div', { class: 'chips wrap mt8' }, h('button', { class: 'chip' + (f.order ? ' on' : ''), type: 'button', 'aria-pressed': String(!!f.order), onClick: () => { f.order = !f.order; changed(); } }, icon('bag', 16), 'Commande en ligne possible')));
  };
  App.filters.order = false;
})();
