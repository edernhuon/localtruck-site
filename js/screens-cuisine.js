/* LocalTruck – le service du food truck (cahier 3.45, maquettes D4, D6, D7, F1 et F3 validées le 21/12/2026) :
 * commandes reçues, commande par téléphone, mode cuisine plein écran, tickets, carte en pause, blocs de l'accueil. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const T = (id) => store().getTruck(id); const plural = U.plural; const live = U.proLive;
  const money = (v) => C.fmtEuros(Math.round((Number(v) || 0) * 100));
  const hour = (ts) => { const d = new Date(ts); return C.fmtHM(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };
  const today = () => C.dateKey(new Date()); const dayKey = (ts) => C.dateKey(new Date(ts));
  const whenText = (o) => (dayKey(o.pickupAt) === today() ? '' : U.dayWord(dayKey(o.pickupAt)) + ' ') + hour(o.pickupAt);
  const isNet = (e) => !!(e && (e.network || e.code === 'network'));
  const plugin = (n) => { const c = window.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins[n] ? c.Plugins[n] : null; };

  /* ========================================================== sons, écran allumé, tickets */
  let audio = null;
  /** Petit son sans fichier : [fréquence, début, durée]… Les navigateurs demandent un premier appui sur la page. */
  U.beep = function (notes) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume();
      (notes || [[880, 0, 0.12]]).forEach(([f, at, d]) => { const o = audio.createOscillator(), g = audio.createGain(); const t0 = audio.currentTime + at; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g); g.connect(audio.destination); o.start(t0); o.stop(t0 + d + 0.05); });
    } catch (e) { /* pas de son sur cet appareil */ }
  };
  const RING = [[784, 0, 0.16], [1047, 0.18, 0.16], [784, 0.36, 0.16], [1047, 0.54, 0.3]];
  /** Garde l'écran allumé ; rend une fonction pour arrêter. Repris quand on revient sur l'appli. */
  U.keepAwake = function () {
    let lock = null; let off = false; const nat = plugin('Service');
    const ask = () => { if (off || document.hidden) return; if (nat) nat.keepOn({ on: true }).catch(() => {}); try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { if (off) w.release(); else lock = w; }).catch(() => {}); } catch (e) { /* rien */ } };
    ask(); document.addEventListener('visibilitychange', ask);
    return () => { off = true; document.removeEventListener('visibilitychange', ask); if (nat) nat.keepOn({ on: false }).catch(() => {}); try { if (lock) lock.release(); } catch (e) { /* rien */ } };
  };
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** Un ticket par commande, largeur 80 mm : heure, prénom, produits, message, total. */
  const ticketsHtml = (t, l) => '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Commandes</title><style>@page{margin:4mm}*{box-sizing:border-box}body{margin:0;font:14px Arial,sans-serif;color:#000}.k{width:72mm;padding:0 0 4mm;margin:0 0 4mm;border-bottom:1px dashed #000;page-break-after:always}.k:last-child{page-break-after:auto}h1{font-size:30px;margin:0}h2{font-size:20px;margin:0 0 2mm}p{margin:0 0 1mm}.i{font-size:18px;font-weight:bold;margin:1mm 0}.n{border:1px solid #000;padding:1.5mm;margin:2mm 0}</style></head><body>'
    + l.map((o) => '<div class="k"><p>' + esc(t.name) + '</p><h1>' + esc(whenText(o)) + '</h1><h2>' + esc(o.name) + (o.source === 'phone' ? ' (téléphone)' : '') + '</h2>' + o.items.map((i) => '<p class="i">' + i.qty + ' × ' + esc(i.name) + '</p>').join('') + (o.note ? '<p class="n">' + esc(o.note) + '</p>' : '') + '<p>Total : ' + esc(money(o.total)) + ' à encaisser</p></div>').join('') + '</body></html>';
  U.printTickets = async function (t, l) {
    if (!l.length) return ui.toast('Aucune commande à imprimer.'); const html = ticketsHtml(t, l); const nat = plugin('Service');
    if (nat) { try { await nat.print({ html, title: 'Commandes ' + t.name }); } catch (e) { ui.toast('Impression impossible sur cet appareil.', 'err'); } return; }
    if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return ui.toast('Mettez l’appli à jour pour imprimer les tickets.', 'err');
    const f = h('iframe', { title: 'Tickets', style: { position: 'fixed', right: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0' } }); document.body.appendChild(f);
    f.addEventListener('load', () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { ui.toast('Impression impossible sur cet appareil.', 'err'); } setTimeout(() => f.remove(), 60000); }); f.srcdoc = html;
  };

  /* ========================================================== les commandes : données partagées par les écrans */
  const LATE = 90 * 60000;
  const byTime = (a, b) => a.pickupAt - b.pickupAt || a.createdAt - b.createdAt;
  const groups = (l) => ({ sent: l.filter((o) => o.status === 'sent' && Date.now() - o.pickupAt < LATE).sort(byTime), accepted: l.filter((o) => o.status === 'accepted').sort(byTime), ready: l.filter((o) => o.status === 'ready').sort(byTime), old: l.filter((o) => ['done', 'refused', 'cancelled', 'missed'].includes(o.status) || (o.status === 'sent' && Date.now() - o.pickupAt >= LATE)).sort((a, b) => b.pickupAt - a.pickupAt) });
  /** « À préparer pour 19 h 30 : 3 Complète · 1 Végé » : la prochaine heure qui a des commandes acceptées. */
  function nextPrep(l) {
    const a = l.filter((o) => o.status === 'accepted'); if (!a.length) return null; const at = Math.min(...a.map((o) => o.pickupAt)); const n = {}; const names = [];
    a.filter((o) => o.pickupAt === at).forEach((o) => o.items.forEach((i) => { if (!(i.name in n)) { n[i.name] = 0; names.push(i.name); } n[i.name] += i.qty; }));
    return { at, text: names.map((x) => n[x] + ' ' + x).join(' · '), orders: a.filter((o) => o.pickupAt === at) };
  }
  U.ordersInfo = (l) => { const g = groups(l || []); const next = g.sent.concat(g.accepted).sort(byTime)[0] || g.ready[0]; return { wait: g.sent.length, open: g.accepted.length + g.ready.length, next }; };
  /** Relève les commandes toutes les 10 s tant que l'écran est ouvert ; sonne à chaque nouvelle. */
  function feed(truckId, paint) {
    let timer = 0, known = null, alive = true;
    const pull = async () => {
      clearTimeout(timer); if (!alive) return;
      if (!document.hidden) try {
        const l = await store().truckOrders(truckId); const o = T(truckId).options && T(truckId).options.orders; const fresh = known && l.filter((x) => x.source !== 'phone' && !known.has(x.id) && ['sent', 'accepted'].includes(x.status));
        known = new Set(l.map((x) => x.id)); if (fresh && fresh.length) { if (!o || o.sound !== false) U.beep(RING); if (navigator.vibrate) navigator.vibrate([200, 100, 200]); ui.toast(fresh.length > 1 ? fresh.length + ' nouvelles commandes' : 'Nouvelle commande de ' + fresh[0].name, 'ok'); }
        if (alive) paint(l, null);
      } catch (e) { if (alive) paint(null, isNet(e) ? null : (e && e.message) || 'Commandes indisponibles.'); }
      if (alive) timer = setTimeout(pull, 10000);
    };
    const seen = () => { if (!document.hidden) pull(); }; document.addEventListener('visibilitychange', seen); pull();
    return { pull, stop: () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', seen); } };
  }
  const REASONS = ['Trop de commandes', 'Produit épuisé', 'Je ferme plus tôt', 'Problème technique'];
  function actions(truckId, redraw) {
    const move = App.guard(async (o, status, msg, back) => { await store().truckOrderSet(truckId, o.id, status, ''); redraw(); if (msg) ui.toast(msg, 'ok', back ? { action: { label: 'Annuler', fn: App.guard(async () => { await store().truckOrderSet(truckId, o.id, back, ''); redraw(); }) } } : null); });
    function refuse(o) {
      let sh; let why = REASONS[0]; const box = h('div'); const txt = h('input', { class: 'inp', maxlength: '120', placeholder: 'Ou écrivez votre raison' }); const draw = () => box.replaceChildren(ui.chipRow(REASONS, why, (v) => { why = v; draw(); }, { wrap: true })); draw();
      sh = ui.openSheet('Refuser la commande de ' + o.name, h('div', null, h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, o.source === 'phone' ? 'Pensez à rappeler ce client.' : 'Le client reçoit cette raison.'), box, h('div', { class: 'mt12' }, txt),
        h('button', { class: 'btn danger block mt16', type: 'button', onClick: App.guard(async () => { await store().truckOrderSet(truckId, o.id, 'refused', txt.value.trim() || why); sh.close(); redraw(); ui.toast('Commande refusée' + (o.source === 'phone' ? '' : ' · le client est prévenu')); }) }, 'Refuser la commande')));
    }
    return { refuse, accept: (o) => move(o, 'accepted', 'Commande acceptée'), ready: (o) => move(o, 'ready', o.source === 'phone' ? 'Commande prête' : 'Prête · ' + o.name + ' est prévenu', 'accepted'), done: (o) => move(o, 'done', 'Commande retirée', 'ready'), missed: (o) => move(o, 'missed', 'Notée « pas retirée »', 'ready') };
  }

  /* ========================================================== COMMANDES (F3) */
  S.openTruckOrders = function (id) {
    const t0 = id ? T(id) : App.activeTruck(); if (!t0) return; const truckId = t0.id; const body = h('div', { class: 'scroll pad' }); let list = store().truckOrdersKept(truckId); let err = null; let f = null;
    const redraw = () => { list = store().truckOrdersKept(truckId); build(); }; const act = actions(truckId, redraw);
    const callLink = (o) => (o.phone ? h('a', { class: 'icon-btn', href: 'tel:' + String(o.phone).replace(/[^\d+]/g, ''), 'aria-label': 'Appeler ' + o.name }, icon('phone', 18)) : null);
    function card(o) {
      const b = (cls, label, fn) => h('button', { class: 'btn grow ' + cls, type: 'button', onClick: fn }, label); const late = o.status !== 'sent' && Date.now() - o.pickupAt > 20 * 60000;
      return h('div', { class: 'card cmd' + (o.status === 'sent' ? ' neuve' : o.status === 'ready' ? ' tint' : '') }, h('div', { class: 'row gap8' }, h('b', { class: 'grow', style: { fontSize: '17px' } }, whenText(o) + ' · ' + o.name), o.source === 'phone' ? h('span', { class: 'tag' }, 'Téléphone') : null, o.status === 'sent' ? h('span', { class: 'tag soon' }, 'À accepter') : o.status === 'ready' ? h('span', { class: 'tag open' }, 'Prête') : null, callLink(o)),
        h('div', { class: 'mt4' }, U.orderItemsText(o)), o.note ? h('div', { class: 'card small mt8', style: { padding: '8px 12px' } }, '« ' + o.note + ' »') : null, h('div', { class: 'small muted mt4' }, money(o.total) + ' à encaisser'),
        h('div', { class: 'row gap8 mt12' }, o.status === 'sent' ? [b('', 'Refuser', () => act.refuse(o)), b('primary', 'Accepter', () => act.accept(o))] : o.status === 'accepted' ? [late ? b('', 'Pas retirée', () => act.missed(o)) : b('ghost', 'Annuler', () => act.refuse(o)), b('primary', 'C’est prêt', () => act.ready(o))] : [late ? b('', 'Pas retirée', () => act.missed(o)) : null, b('primary', 'Retirée', () => act.done(o))]));
    }
    const oldRow = (o) => h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'small bold' }, whenText(o) + ' · ' + o.name), h('div', { class: 'tiny muted' }, U.orderItemsText(o) + ' · ' + money(o.total))), h('span', { class: 'tag' }, o.status === 'sent' ? 'Sans réponse' : (U.orderStates[o.status] || [''])[0]), ['done', 'missed'].includes(o.status) && Date.now() - o.pickupAt < 6 * 3600000 ? h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: App.guard(async () => { await store().truckOrderSet(truckId, o.id, 'ready', ''); redraw(); }) }, 'Remettre') : null);
    const hold = App.guard(async (m) => { await store().ordersHold(truckId, m); build(); ui.toast(m ? 'Plus de nouvelle commande pendant ' + m + ' min' : 'Les commandes reprennent', 'ok'); });
    function build() {
      const t = T(truckId); if (!t) return; const keep = body.scrollTop; const until = C.ordersHoldUntil(t); const o = t.options && t.options.orders; const on = o && o.on;
      const bar = h('div', { class: 'cmd-bar mt8' }, until ? h('button', { class: 'btn', type: 'button', onClick: () => hold(0) }, icon('play', 18), 'Reprendre') : h('button', { class: 'btn', type: 'button', disabled: !on, onClick: () => hold(15) }, icon('pause', 18), 'Pause 15 min'), h('button', { class: 'btn', type: 'button', onClick: () => S.openPhoneOrder(truckId, redraw) }, icon('phone', 18), 'Par téléphone'), h('button', { class: 'btn', type: 'button', onClick: () => S.openKitchen(truckId) }, icon('list', 18), 'Mode cuisine'));
      const kids = [bar]; if (until) kids.push(h('div', { class: 'card warn small mt12' }, 'En pause jusqu’à ' + hour(until) + ' : vos clients ne peuvent pas commander. ', h('span', { class: 'link', role: 'button', tabindex: '0', onClick: () => hold(Math.min(180, Math.round((until - Date.now()) / 60000) + 15)) }, 'Ajouter 15 min')));
      if (!on) kids.push(h('div', { class: 'card small mt12' }, 'La commande en ligne est éteinte. Vous pouvez quand même noter les commandes prises au téléphone.', U.myRole(t) === 'all' ? h('button', { class: 'btn sm mt8', type: 'button', onClick: () => S.openOptions(truckId) }, 'Mes options') : null));
      if (!list) kids.push(err ? h('div', { class: 'card mt16 small' }, err) : h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' Chargement…'));
      else {
        const g = groups(list); const prep = nextPrep(list); const sec = (title, l) => (l.length ? [h('div', { class: 'sec' }, title + ' (' + l.length + ')'), h('div', { class: 'list' }, l.map(card))] : []);
        kids.push(...sec('À accepter', g.sent)); if (prep) kids.push(h('div', { class: 'card tint mt16' }, h('div', { class: 'tiny bold', style: { color: 'var(--ac-tx)', letterSpacing: '.06em' } }, 'À PRÉPARER POUR ' + hour(prep.at).toUpperCase()), h('div', { class: 'bold mt4', style: { fontSize: '17px' } }, prep.text)));
        kids.push(...sec('En préparation', g.accepted), ...sec('Prêtes', g.ready));
        if (!g.sent.length && !g.accepted.length && !g.ready.length) kids.push(ui.empty('🧾', 'Aucune commande en cours', on ? 'Les nouvelles commandes arrivent ici toutes seules. Laissez cet écran ouvert pendant le service pour entendre la sonnerie.' : 'Notez ici vos commandes prises au téléphone.'));
        else kids.push(h('button', { class: 'btn block mt16', type: 'button', onClick: () => U.printTickets(t, (g.accepted.length ? g.accepted : g.ready).slice(0, 30)) }, icon('list', 18), 'Imprimer les tickets'));
        if (g.old.length) kids.push(h('details', { class: 'card mt16' }, h('summary', null, 'Terminées (' + g.old.length + ')'), g.old.slice(0, 60).map(oldRow)));
      }
      kids.push(h('div', { style: { height: '24px' } })); const open = body.querySelector('details'); const wasOpen = open && open.open; body.replaceChildren(...kids); const d = body.querySelector('details'); if (d && wasOpen) d.open = true; body.scrollTop = keep;
    }
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', { class: 'grow' }, 'Commandes'), U.myRole(t0) === 'all' ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Réglages de la commande', onClick: () => S.openOrderSettings(truckId) }, icon('sliders')) : null), body),
      refresh: build, onMount: () => { build(); f = feed(truckId, (l, e) => { if (l) list = l; err = e; build(); }); }, destroy: () => { if (f) f.stop(); } });
  };

  /* ========================================================== commande prise au téléphone (D6) */
  S.openPhoneOrder = function (truckId, after) {
    const t = T(truckId); if (!t) return; if (!t.products.length) return ui.toast('Ajoutez d’abord vos produits dans « Ma carte ».', 'err'); const qty = {}; let at = null, times = null, name = '';
    const listEl = h('div', { class: 'card', style: { padding: '2px 14px' } }); const when = h('div'); const total = h('div', { class: 'grow bold', style: { fontSize: '18px', alignSelf: 'center' } }); const err = h('div', { class: 'err' });
    const nm = h('input', { class: 'inp', maxlength: '40', autocomplete: 'off', placeholder: 'Ex. Martine', onInput: (e) => { name = e.target.value; paint(); } });
    const send = h('button', { class: 'btn primary grow', type: 'button', onClick: App.guard(async () => { err.textContent = ''; send.disabled = true; try { await store().truckOrderPhone(truckId, name.trim(), t.products.filter((p) => qty[p.id]).map((p) => ({ id: p.id, qty: qty[p.id] })), at); } catch (e) { paint(); load(); err.textContent = (e && e.message) || 'Commande non ajoutée.'; return; } App.pop(); if (after) after(); ui.toast('Commande de ' + name.trim() + ' ajoutée', 'ok'); }) }, 'Ajouter la commande');
    const paint = () => { const n = t.products.reduce((a, p) => a + (qty[p.id] || 0) * p.price, 0); total.textContent = 'Total ' + money(n); send.disabled = !(name.trim() && at && Object.values(qty).some(Boolean)); };
    const draw = () => listEl.replaceChildren(...t.products.map((p) => { const n = qty[p.id] || 0; const set = (v) => { qty[p.id] = C.clamp(v, 0, 20); draw(); paint(); }; const w = U.stockWord(p);
      return h('div', { class: 'cmd-l' }, h('div', { class: 'grow' }, h('div', { class: 'bold' }, p.name, ' · ', ui.money(p.price)), w ? h('span', { class: 'tag cancelled' }, w) : null), h('div', { class: 'pas' }, n ? h('button', { class: 'icon-btn fill', type: 'button', 'aria-label': 'Un de moins : ' + p.name, onClick: () => set(n - 1) }, icon('minus', 18)) : null, n ? h('b', { 'aria-live': 'polite' }, String(n)) : null, h('button', { class: 'icon-btn fill', type: 'button', 'aria-label': 'Ajouter : ' + p.name, onClick: () => set(n + 1) }, icon('plus', 18)))); }));
    function drawTimes() {
      if (!times) return when.replaceChildren(h('div', { class: 'small muted' }, h('span', { class: 'spin' }), ' Heures de retrait…')); if (!times.times.length) return when.replaceChildren(h('div', { class: 'card small' }, 'Aucun service prévu dans les prochaines heures : ajoutez d’abord votre créneau dans le planning.'));
      if (at && !times.times.some((x) => x.at === at && !x.full)) at = null;
      when.replaceChildren(h('div', { class: 'small muted' }, U.dayWord(times.day) + (times.place ? ' · ' + times.place : '')), h('div', { class: 'chips wrap mt8' }, times.times.map((x) => h('button', { class: 'chip' + (x.at === at ? ' on' : ''), type: 'button', disabled: x.full, onClick: () => { at = x.at; drawTimes(); paint(); } }, C.fmtHM(x.hm) + (x.full ? ' · complet' : '')))));
    }
    const load = () => store().truckOrderTimes(truckId).then((x) => { times = x; drawTimes(); paint(); }).catch((e) => { times = { times: [] }; drawTimes(); ui.toast((e && e.message) || 'Connexion impossible.', 'err'); });
    draw(); drawTimes(); paint(); const bodyEl = h('div', { class: 'scroll pad' }, ui.field('Prénom', nm), h('div', { class: 'sec' }, 'Produits'), listEl, h('div', { class: 'sec' }, 'Retrait'), when, err, h('div', { style: { height: '16px' } }));
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Commande par téléphone')), bodyEl, h('div', { class: 'bottom-bar' }, total, send)), onMount: load });
  };

  /* ========================================================== MODE CUISINE (D7) : plein écran, gros caractères, trois colonnes */
  S.openKitchen = function (truckId) {
    const t = T(truckId); if (!t) return; let list = store().truckOrdersKept(truckId); let f = null, awake = null, clock = 0; const prepEl = h('div', { class: 'cuis-prep' }); const cols = h('div', { class: 'cuis-cols' }); const hourEl = h('div', { class: 'cuis-h' });
    const redraw = () => { list = store().truckOrdersKept(truckId); build(); }; const act = actions(truckId, redraw);
    const items = (o) => o.items.map((i) => h('div', { class: 'l' }, h('b', null, i.qty), ' ' + i.name));
    const ticket = (o, cls, onTap, more) => h('div', { class: 'cuis-t ' + cls + (o.status === 'accepted' && Date.now() > o.pickupAt ? ' tard' : '') }, h(onTap ? 'button' : 'div', onTap ? { class: 'tap', type: 'button', onClick: onTap } : { class: 'tap' }, h('div', { class: 'h' }, whenText(o), h('span', null, ' · ' + o.name + (o.source === 'phone' ? ' ☎' : ''))), items(o), o.note ? h('div', { class: 'n' }, o.note) : null), more || null);
    const col = (title, l, fn, hint) => h('section', { class: 'cuis-c' }, h('h2', null, title + ' (' + l.length + ')'), h('div', { class: 'cuis-s' }, l.length ? l.map(fn) : h('div', { class: 'vide' }, hint)));
    function build() {
      const g = groups(list || []); const p = nextPrep(list || []); hourEl.textContent = hour(Date.now()); const pos = [...cols.querySelectorAll('.cuis-s')].map((x) => x.scrollTop);
      prepEl.replaceChildren(p ? h('span', null, 'À préparer pour ' + hour(p.at) + ' : ', h('b', null, p.text)) : list ? 'Rien à préparer pour le moment' : 'Chargement…');
      cols.replaceChildren(col('À accepter', g.sent, (o) => ticket(o, 'new', null, h('div', { class: 'row gap8 mt8' }, h('button', { class: 'btn grow', type: 'button', onClick: () => act.refuse(o) }, 'Refuser'), h('button', { class: 'btn primary grow', type: 'button', onClick: () => act.accept(o) }, 'Accepter'))), 'Les nouvelles commandes arrivent ici.'),
        col('En préparation', g.accepted, (o) => ticket(o, '', () => act.ready(o)), 'Touchez une commande quand elle est prête.'), col('Prêtes', g.ready, (o) => ticket(o, 'ok', () => act.done(o)), 'Touchez une commande quand elle est retirée.'));
      [...cols.querySelectorAll('.cuis-s')].forEach((x, i) => { x.scrollTop = pos[i] || 0; });
    }
    const el = h('div', { class: 'col cuisine' }, h('div', { class: 'cuis-top' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitter le mode cuisine', onClick: () => App.pop() }, icon('close')), h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'cuis-n' }, 'Mode cuisine · ' + t.name), prepEl), hourEl, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Imprimer les tickets', onClick: () => U.printTickets(T(truckId), groups(list || []).accepted) }, icon('list'))), cols);
    return App.push({ el, refresh: () => {}, onMount: () => { build(); f = feed(truckId, (l) => { if (l) { list = l; build(); } }); awake = U.keepAwake(); clock = setInterval(build, 30000); const d = document.documentElement; try { if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().catch(() => {}); } catch (e) { /* rien */ } },
      destroy: () => { if (f) f.stop(); if (awake) awake(); clearInterval(clock); try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* rien */ } } });
  };

  /* ========================================================== MA CARTE : pause, « Tout est bon » (D4) */
  const okKey = (t, s) => t.id + ':' + s.key + ':' + s.slot.start; const checked = () => { try { return localStorage.getItem('lt.carte.ok') || ''; } catch (e) { return ''; } };
  /** « Service dans 30 min : tout est disponible ? », en haut de Ma carte, dans l'heure qui précède le service. */
  U.menuCheckCard = function (t, after) {
    if (!live() || !t.products.length) return null; const s = store().summary(t); if (!s || !['soon', 'later'].includes(s.status) || s.key !== today()) return null; const min = Math.round((C.slotInterval(s.key, s.slot).start - store().now()) / 60000); if (min > 60 || checked() === okKey(t, s)) return null;
    return h('div', { class: 'card tint mt8' }, h('b', null, 'Service dans ' + min + ' min'), h('div', { class: 'small' }, 'Tout est disponible ? Éteignez ce qui manque, puis confirmez.'), h('button', { class: 'btn primary block mt12', type: 'button', onClick: () => { try { localStorage.setItem('lt.carte.ok', okKey(t, s)); } catch (e) { /* rien */ } ui.toast('Merci, bon service !', 'ok'); after(); } }, icon('check', 18), 'Tout est bon'));
  };
  U.menuPauseRow = function (t) {
    if (!live() || !t.products.length || U.myRole(t) !== 'all') return null; const off = !!(t.options && t.options.paused);
    const set = App.guard(async (v) => { await store().setTruckOption(t.id, 'paused', v || null); ui.toast(v ? 'Carte en pause : vos clients ne la voient plus' : 'Carte de nouveau visible', 'ok'); });
    return off ? h('div', { class: 'card warn mt12' }, h('b', null, 'Votre carte est en pause'), h('div', { class: 'small' }, 'Vos clients ne voient plus vos produits' + (t.options.orders && t.options.orders.on ? ' et ne peuvent pas commander.' : '.')), h('button', { class: 'btn primary block mt12', type: 'button', onClick: () => set(false) }, 'Republier ma carte'))
      : h('button', { class: 'btn block mt12', type: 'button', onClick: App.guard(async () => { if (await ui.confirmDialog({ title: 'Mettre ma carte en pause ?', text: 'Vos clients ne verront plus vos produits' + (t.options.orders && t.options.orders.on ? ' et ne pourront plus commander' : '') + '. Vous la remettrez telle quelle, en un appui.', okLabel: 'Mettre en pause' })) await set(true); }) }, icon('pause', 18), 'Mettre ma carte en pause');
  };

  /* ========================================================== ACCUEIL (F1) : seulement les blocs des options allumées */
  const asked = new Map(); const due = (k) => { const n = Date.now(); if (n - (asked.get(k) || 0) < 45000) return false; asked.set(k, n); return true; };      // une relève toutes les 45 s au plus
  U.proHome = function (t) {
    if (!live()) return null; const r = U.myRole(t); const o = t.options || {}; const rows = [];
    if (r !== 'scan' && due('b' + t.id)) { store().truckBoard(t.id).catch(() => {}); }
    const wantOrders = r !== 'scan' && o.orders && (o.orders.on || (store().truckOrdersKept(t.id) || []).length); if (wantOrders && due('o' + t.id)) { store().truckOrders(t.id).catch(() => {}); }
    const line = (ic, title, sub, fn, n) => h('button', { class: 'fid-carte pro', type: 'button', onClick: fn }, h('span', { class: 'ic' }, icon(ic, 20)), h('span', { class: 'grow' }, h('b', null, title), sub ? h('span', { class: 'small muted', style: { display: 'block' } }, sub) : null), n ? h('span', { class: 'pastille' }, n) : icon('right', 18));
    if (wantOrders) { const i = U.ordersInfo(store().truckOrdersKept(t.id)); const until = C.ordersHoldUntil(t); rows.push(line('bag', 'Commandes' + (i.wait ? ' · ' + i.wait + ' à accepter' : i.open ? ' · ' + i.open + ' en cours' : ''), until ? 'En pause jusqu’à ' + hour(until) : i.next ? 'Prochaine : ' + whenText(i.next) + ', ' + U.orderItemsText(i.next) : 'Aucune commande en cours', () => S.openTruckOrders(t.id), i.wait)); }
    const b = store().truckBoardKept(t.id); if (r !== 'scan' && b && b.routes) rows.push(h('div', { class: 'fid-carte pro' }, h('span', { class: 'ic' }, icon('route', 20)), h('span', { class: 'grow' }, h('b', null, plural(b.routes, 'client') + ' en route'), h('span', { class: 'small muted', style: { display: 'block' } }, 'Itinéraires demandés ces 30 dernières minutes'))));
    if (r === 'all') {
      if (t.chatOn && store().chats) { const n = store().chats().filter((c) => c.unread && c.side === 'other').length; if (n) rows.push(line('chat', 'Messages', n > 1 ? n + ' nouveaux messages' : '1 nouveau message', () => S.openChatList(), n)); }
      if (o.private && o.private.on !== false) rows.push(line('calendar', 'Demandes d’événements', b && b.requests ? plural(b.requests, 'demande') + ' en attente de votre réponse' : 'Devis et demandes près de chez vous', () => S.openTruckRequests(t.id), b && b.requests));
    }
    if (o.loyalty || C.promoOn(t)) rows.push(line('qr', 'Scanner un client', [o.loyalty ? 'Carte de fidélité' : null, C.promoOn(t) ? 'réduction' : null].filter(Boolean).join(' et ').replace(/^./, (x) => x.toUpperCase()), () => S.openScanner(t.id)));
    if (r === 'all' && !rows.length) rows.push(line('sliders', 'Mes options', 'Commande à emporter, carte de fidélité, devis… Allumez ce qui vous sert.', () => S.openOptions(t.id)));
    return rows.length ? h('div', { class: 'list mt12' }, rows) : null;
  };
})();
