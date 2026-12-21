/* LocalTruck – outils du food truck (cahier 3.45, maquettes D1, D3, D12, D13, D15, D16 et F4 validées le 21/12/2026) :
 * écrire à ses abonnés, chiffres du mois, demandes d'événements et devis, remplir sa semaine depuis une publication, trouver un emplacement. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const T = (id) => store().getTruck(id); const plural = U.plural; const live = U.proLive;
  const nb = (n) => Number(n || 0).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
  const euros = (n) => { const v = Number(n) || 0; return (Number.isInteger(v) ? nb(v) : v.toFixed(2).replace('.', ',')) + '\u00a0€'; };
  const spinner = (t) => h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' ' + (t || 'Chargement…'));
  const page = (title, body, more, bottom) => App.push(Object.assign({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', { class: 'ell' }, title)), body, bottom || null) }, more || {}));

  /* ========================================================== ÉCRIRE À MES ABONNÉS (D1) */
  const TOPICS = [{ value: 'offer', label: 'Offre du jour' }, { value: 'news', label: 'Nouveauté' }, { value: 'closure', label: 'Congés' }, { value: 'other', label: 'Autre' }];
  const HINTS = { offer: 'Ex. Ce soir : galette du marché à 7 € jusqu’à 20 h !', news: 'Ex. Nouveau : un dessert à la châtaigne', closure: 'Ex. Fermé du 2 au 9 janvier, à bientôt !', other: 'Votre message' };
  S.openNews = function (truckId) {
    const t = T(truckId); if (!t) return; const st = { kind: 'offer', body: '', near: false }; let info = null; let sh;
    const chips = h('div'); const nearEl = h('div'); const count = h('div', { class: 'small muted center mt12' }); const last = h('div'); const left = h('span', { class: 'hint' }, '0 / 280');
    const ta = h('textarea', { class: 'inp', maxlength: '280', rows: '3', 'aria-label': 'Message pour vos abonnés', onInput: (e) => { st.body = e.target.value; left.textContent = st.body.length + ' / 280'; } });
    const paint = () => {
      chips.replaceChildren(ui.chipRow(TOPICS, st.kind, (v) => { st.kind = v; paint(); }, { wrap: true })); ta.placeholder = HINTS[st.kind];
      const wait = info && info.nearNext > Date.now(); const canNear = info && info.near > 0 && !wait; if (!canNear) st.near = false;
      const tg = ui.toggle(st.near, (v) => { st.near = v; paint(); }); tg.querySelector('input').disabled = !canNear;
      nearEl.replaceChildren(h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'bold small' }, 'Aussi aux gourmands à moins de 5 km'), h('div', { class: 'tiny muted' }, !info ? 'Une fois par semaine au plus' : wait ? 'Déjà utilisé cette semaine. De nouveau possible le ' + C.fmtDayLong(C.dateKey(new Date(info.nearNext))).toLowerCase() + '.' : info.near ? 'Une fois par semaine au plus · ' + plural(info.near, 'personne') + ' avec une zone d’alerte' : 'Personne n’a encore de zone d’alerte près de votre prochain service')), tg));
      const n = (info ? info.followers : store().followerCount(t.id)) + (st.near && info ? info.near : 0); count.textContent = n ? 'Sera envoyé à ' + plural(n, 'personne') : 'Vous n’avez pas encore d’abonné : votre message sera quand même visible sur LocalTruck.';
      last.replaceChildren(...(info && info.posts.length ? [h('div', { class: 'sec' }, 'Mes derniers messages'), h('div', { class: 'card' }, info.posts.slice(0, 5).map((p) => h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'tiny muted' }, (TOPICS.find((x) => x.value === p.kind) || TOPICS[3]).label + ' · ' + ui.ago(p.at)), h('div', { class: 'small' }, p.body)), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Supprimer ce message', onClick: App.guard(async () => { if (!(await ui.confirmDialog({ title: 'Supprimer ce message ?', text: 'Il ne sera plus visible sur LocalTruck. Les alertes déjà reçues restent.', okLabel: 'Supprimer', danger: true }))) return; await store().deletePost(truckId, p.id); load(); }) }, icon('trash', 18)))))] : []));
    };
    const send = h('button', { class: 'btn primary block mt12', type: 'button', onClick: App.guard(async () => {
      if (!st.body.trim()) { ta.focus(); return ui.toast('Écrivez votre message.', 'err'); } send.disabled = true;
      try { const r = await store().postNews(truckId, st.kind, st.body.trim(), true); let n = r.notified; if (st.near) { try { n += await store().newsNear(r.id); } catch (e) { ui.toast((e && e.message) || 'Gourmands proches non prévenus.', 'err'); } } sh.close(); ui.toast(n ? 'Message envoyé à ' + plural(n, 'personne') : 'Message publié', 'ok'); } finally { send.disabled = false; } }) }, icon('send', 18), 'Envoyer');
    const load = () => store().truckNews(truckId).then((x) => { info = x; paint(); }).catch(() => {});
    paint(); sh = ui.openSheet('Écrire à mes abonnés', h('div', null, h('div', { class: 'lbl mb8' }, 'Sujet'), chips, h('div', { class: 'field' }, h('div', { class: 'row' }, h('label', { class: 'grow' }, 'Message'), left), ta), nearEl, count, send, last)); load();
  };

  /* ========================================================== STATS DU MOIS (D3) */
  const months = new Map(); let paintNow = null;      // l'écran se redessine souvent : la réponse remplit toujours le dernier affichage
  U.proStats = function (t) {
    const host = h('div'); if (!live() || U.myRole(t) !== 'all') return host; const c = months.get(t.id);
    function paint(d) {
      const m = d.month; const o = d.orders; const name = C.MONTHS[Number(m.month.slice(5)) - 1]; const tile = (n, l) => h('div', { class: 'tile' }, h('b', null, n), h('span', null, l)); const on = t.options && t.options.orders && t.options.orders.on;
      host.replaceChildren(h('div', { class: 'sec' }, 'Ce mois-ci (' + name + ')'), h('div', { class: 'row gap8' }, tile(nb(m.views), 'Vues'), tile(nb(m.routes), 'Itinéraires'), tile((m.followers > 0 ? '+' : '') + nb(m.followers), 'Abonnés')),
        ...(o && (o.count || on) ? [h('div', { class: 'sec' }, 'Commandes en ligne'), h('div', { class: 'card' }, h('div', { class: 'bold', style: { fontSize: '19px' } }, plural(o.count, 'commande') + ' · ' + euros(o.total)), h('div', { class: 'small muted' }, 'Payées au camion' + (o.missed ? ' · ' + (o.missed > 1 ? o.missed + ' non retirées' : '1 non retirée') : '')),
          o.top.length ? h('div', { class: 'mt12' }, h('div', { class: 'lbl' }, 'Les plus commandés'), o.top.map((x) => h('div', { class: 'top-l' }, h('div', { class: 'row' }, h('span', { class: 'grow small bold' }, x.name), h('b', null, x.qty)), h('i', { style: { width: Math.max(4, x.qty / o.top[0].qty * 100) + '%' } })))) : h('div', { class: 'small muted mt8' }, 'Vos produits les plus commandés s’afficheront ici.'))] : []),
        ...(o && !on && o.wishes ? [h('div', { class: 'card tint mt12' }, h('b', null, plural(o.wishes, 'client') + (o.wishes > 1 ? ' aimeraient' : ' aimerait') + ' commander chez vous'), h('div', { class: 'small' }, 'Allumez la commande à emporter dans « Mes options ».'), h('button', { class: 'btn primary block mt12', type: 'button', onClick: () => S.openOptions(t.id) }, 'Mes options'))] : []));
    }
    if (c && c.v) paint(c.v); paintNow = paint;
    if (!c || Date.now() - c.at > 60000) { months.set(t.id, { at: Date.now(), v: c && c.v }); Promise.all([store().truckMonth(t.id), store().truckOrderStats(t.id).catch(() => null)]).then(([month, orders]) => { const v = { month, orders }; months.set(t.id, { at: Date.now(), v }); if (paintNow) paintNow(v); }).catch(() => { months.delete(t.id); }); }
    return host;
  };

  /* ========================================================== DEMANDES D'ÉVÉNEMENTS ET DEVIS (D12, D13) */
  const QS = { asked: ['À vous de répondre', 'soon'], offered: ['Devis envoyé', ''], accepted: ['Accepté', 'open'], refused: ['Non retenu', 'cancelled'] };
  const evText = (e) => [e.city + (e.km != null ? ' (' + e.km + ' km)' : ''), nb(e.guests) + ' personne' + (e.guests > 1 ? 's' : ''), e.budget ? 'environ ' + euros(e.budget) : null].filter(Boolean).join(' · ');
  const over = (e) => e.status === 'cancelled' || e.day < C.dateKey(new Date());
  S.openTruckRequests = function (id) {
    const t0 = id ? T(id) : App.activeTruck(); if (!t0) return; const truckId = t0.id; const body = h('div', { class: 'scroll pad' }); let data = null, spots = [], err = null;
    const pass = App.guard(async (e) => { await store().quotePass(truckId, e.id); ui.toast('Demande passée'); load(); });
    const card = (e, why) => { const q = e.quote; const wait = !q || q.status === 'asked'; const end = over(e);
      return h('div', { class: 'card' }, why ? h('div', { class: 'tiny bold', style: { color: 'var(--ac-tx)', letterSpacing: '.06em' } }, why) : null, h('div', { class: 'row gap8' }, h('b', { class: 'grow', style: { fontSize: '16px' } }, U.eventHeadline(e)), q && !(wait && !end) ? h('span', { class: 'tag ' + (end && q.status !== 'accepted' ? '' : QS[q.status][1]) }, e.status === 'cancelled' ? 'Annulée' : QS[q.status][0]) : null), h('div', { class: 'small muted mt4' }, evText(e)), q && q.amount ? h('div', { class: 'small mt4' }, 'Mon devis : ', h('b', null, euros(q.amount))) : null,
        h('div', { class: 'row gap8 mt12' }, wait && !end ? [h('button', { class: 'btn grow', type: 'button', onClick: () => pass(e) }, 'Passer'), h('button', { class: 'btn primary', style: { flex: '2 1 0' }, type: 'button', onClick: () => open(e) }, 'Faire une offre')] : h('button', { class: 'btn grow', type: 'button', onClick: () => open(e) }, 'Ouvrir'))); };
    const open = (e) => S.openTruckRequest(truckId, e, load);
    function build() {
      const t = T(truckId); const p = t.options && t.options.private; if (!data) return body.replaceChildren(err ? h('div', { class: 'card mt16 small' }, err) : spinner()); const keep = body.scrollTop;
      const wait = data.mine.filter((e) => e.quote.status === 'asked' && !over(e)); const going = data.mine.filter((e) => ['offered', 'accepted'].includes(e.quote.status) && !over(e)); const old = data.mine.filter((e) => !wait.includes(e) && !going.includes(e)); const sec = (title, l) => (l.length ? [h('div', { class: 'sec' }, title), h('div', { class: 'list' }, l)] : []);
      const off = !p || p.on === false ? h('div', { class: 'card small mt8' }, 'La privatisation est éteinte : allumez-la pour recevoir des demandes de devis.', h('button', { class: 'btn primary block mt12', type: 'button', onClick: () => S.openPrivateSettings(truckId) }, 'Régler la privatisation')) : null;
      const kids = [off, ...sec('À vous de répondre', wait.map((e) => card(e, e.quote.origin === 'admin' ? 'PROPOSÉ PAR LOCALTRUCK' : 'POUR VOUS'))), ...sec('Près de chez vous', data.near.map((e) => card(e)).concat(spots.map((s) => spotCard(truckId, s, load)))), ...sec('Mes devis', going.map((e) => card(e))), ...sec('Terminées', old.slice(0, 20).map((e) => card(e)))].filter(Boolean);
      if (kids.length < 2 && !data.near.length && !spots.length && !data.mine.length) kids.push(off ? h('div') : ui.empty('🎪', 'Aucune demande pour le moment', 'Vous serez prévenu dès qu’une demande arrive dans vos ' + p.radius + ' km.'));
      body.replaceChildren(...kids, h('button', { class: 'btn block mt16', type: 'button', onClick: () => S.openSpots(truckId) }, icon('pin', 18), 'Trouver un emplacement'), h('div', { style: { height: '24px' } })); body.scrollTop = keep;
    }
    const load = () => { const t = T(truckId); const b = t.options && t.options.private && t.options.private.base; return Promise.all([store().truckRequests(truckId), b && (t.options.private.types || []).includes('bureaux') ? store().spotsNear(truckId, b.lat, b.lng, t.options.private.radius).catch(() => []) : []]).then(([d, s]) => { data = d; spots = s.filter((x) => x.kind === 'bureaux'); err = null; build(); store().truckBoard(truckId, true).catch(() => {}); }).catch((e) => { err = (e && e.message) || 'Demandes indisponibles.'; build(); }); };
    return page('Demandes d’événements', body, { onMount: () => { build(); load(); }, refresh: () => { if (data) build(); } });
  };

  S.openTruckRequest = function (truckId, e0, after) {
    let e = e0; const t = T(truckId); const body = h('div', { class: 'scroll pad' }); const q0 = e.quote || {}; const st = { amount: q0.amount || '', detail: q0.detail || '', dishes: new Set(q0.dishes || []) };
    const amount = h('input', { class: 'inp', type: 'number', inputmode: 'numeric', min: '1', placeholder: '1450', value: st.amount, onInput: (x) => { st.amount = x.target.value; } });
    const detail = h('textarea', { class: 'inp', rows: '3', maxlength: '500', placeholder: 'Ex. 120 pizzas au choix, déplacement compris', onInput: (x) => { st.detail = x.target.value; } }, st.detail); const err = h('div', { class: 'err' }); const chips = h('div');
    const drawDishes = () => chips.replaceChildren(ui.chipRow(t.products.slice(0, 20).map((p) => ({ value: p.name, label: p.name })), [...st.dishes], (v) => { if (st.dishes.has(v)) st.dishes.delete(v); else st.dishes.add(v); drawDishes(); }, { wrap: true })); drawDishes();
    const kv = (a, b) => (b ? h('div', { class: 'kv' }, h('span', { class: 'muted' }, a), h('b', { style: { textAlign: 'right' } }, b)) : null);
    const chat = App.guard(async () => S.openConversation(await store().quoteChat(e.id, truckId)));
    const send = h('button', { class: 'btn primary block mt12', type: 'button', onClick: App.guard(async () => { const n = Number(String(st.amount).replace(',', '.')); err.textContent = !(n >= 1) ? 'Indiquez le montant du devis.' : st.detail.trim().length < 3 ? 'Dites ce que comprend votre devis.' : ''; if (err.textContent) return; send.disabled = true; try { const again = e.quote && e.quote.status === 'offered'; const r = await store().quoteOffer(truckId, e.id, n, st.detail.trim(), [...st.dishes]); e = Object.assign({}, e, r && r.id ? r : {}); if (after) after(); build(); ui.toast(again ? 'Devis mis à jour' : 'Devis envoyé à ' + (e.who || 'l’organisateur'), 'ok'); body.scrollTop = 0; } finally { send.disabled = false; } }) });
    function build() {
      const q = e.quote; const s = q && q.status; const end = over(e); const can = !end && e.status === 'open' && (!q || ['asked', 'offered'].includes(s)); send.textContent = s === 'offered' ? 'Mettre à jour le devis' : 'Envoyer le devis';
      body.replaceChildren(h('div', { class: 'card mt8' }, h('div', { class: 'row gap8' }, h('b', { class: 'grow', style: { fontSize: '18px' } }, U.eventHeadline(e)), q ? h('span', { class: 'tag ' + QS[s][1] }, e.status === 'cancelled' ? 'Annulée' : QS[s][0]) : null), kv('Horaires', C.fmtHM(e.start) + ' – ' + C.fmtHM(e.end)), kv('Lieu', s === 'accepted' && e.place ? e.place : e.city + (e.km != null ? ' (' + e.km + ' km)' : '')), kv('Personnes', nb(e.guests)), kv('Budget', e.budget ? 'environ ' + euros(e.budget) : null), kv('Cuisines souhaitées', (e.wants || []).join(', ')), kv('Demandé par', e.who),
        e.message ? h('div', { class: 'bubble mt8' }, e.message) : null, s === 'accepted' && e.lat ? h('button', { class: 'btn block mt12', type: 'button', onClick: () => MFT.platform.openExternal('https://www.google.com/maps/dir/?api=1&destination=' + e.lat + ',' + e.lng) }, icon('route', 18), 'Itinéraire') : null, s === 'accepted' ? null : h('div', { class: 'tiny muted mt8' }, 'L’adresse exacte vous est donnée si votre devis est accepté.')),
      s === 'accepted' ? h('div', { class: 'card tint mt12' }, h('b', null, 'Votre devis est accepté : ' + euros(q.amount)), h('div', { class: 'small mt4' }, q.detail), h('div', { class: 'tiny muted mt8' }, 'Le paiement et la facture se font directement entre vous, hors de LocalTruck.')) : null,
      s === 'refused' ? h('div', { class: 'card mt12 small' }, 'L’organisateur a choisi un autre food truck.') : null,
      s === 'accepted' && e.choices ? h('div', { class: 'card mt12' }, h('b', null, 'Choix des invités'), h('div', { class: 'small muted' }, plural(e.choices.count || 0, 'réponse')), (e.choices.dishes || []).map((d) => h('div', { class: 'kv' }, h('span', null, d.name), h('b', null, d.qty)))) : null,
      q ? h('button', { class: 'btn block mt12', type: 'button', onClick: chat }, icon('chat', 18), 'Discuter avec ' + (e.who || 'l’organisateur')) : null,
      ...(can ? [h('div', { class: 'sec' }, 'Mon devis'), ui.field('Montant total (€)', amount), ui.field('Ce qui est compris', detail), t.products.length ? h('div', { class: 'field' }, h('label', null, 'Plats au choix des invités (facultatif)'), chips) : null, err, send, h('div', { class: 'tiny muted mt8' }, 'La facture, vous la faites vous-même, hors de l’appli. Vous pourrez discuter avec l’organisateur après l’envoi.')] : []), h('div', { style: { height: '24px' } }));
    }
    return page(U.eventKindLabel(e.kind), body, { onMount: build });
  };

  /* ========================================================== TROUVER UN EMPLACEMENT (D16) et « Au pied des bureaux » (D13) */
  const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']; const GIVES = { eau: 'eau', elec: 'électricité', abri: 'abri' };
  U.spotWhen = function (s) {
    const m = s.meals.length > 1 ? 'midi et soir' : s.meals[0] || ''; if (s.on_day) return C.fmtDayLong(s.on_day) + ' ' + m; const d = s.days.slice().sort((a, b) => (a + 6) % 7 - (b + 6) % 7);
    return d.length === 7 ? 'Tous les jours, ' + m : d.map((x) => DAYS[x]).join(', ').replace(/, ([^,]*)$/, ' et $1').replace(/^./, (x) => x.toUpperCase()) + ' ' + m;
  };
  U.spotTerms = (s) => [s.fee ? s.fee : 'Gratuit', s.gives.length ? s.gives.map((x) => GIVES[x] || x).join(' et ') : null].filter(Boolean).join(' · ');
  function spotCard(truckId, s, after) {
    const chat = App.guard(async () => S.openConversation(await store().spotChat(s.id, truckId)));
    const pass = App.guard(async () => { await store().spotAnswer(truckId, s.id, false, ''); ui.toast('Proposition passée'); after(); });
    const want = () => { let sh; const ta = h('textarea', { class: 'inp', rows: '3', maxlength: '300', placeholder: 'Facultatif. Ex. Crêpes et galettes, disponible dès janvier.' });
      sh = ui.openSheet(s.label, h('div', null, h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'Votre fiche est envoyée à ' + (s.who || 'l’organisateur') + '. Il vous répondra dans l’appli.'), ta, h('button', { class: 'btn primary block mt16', type: 'button', onClick: App.guard(async () => { await store().spotAnswer(truckId, s.id, true, ta.value.trim()); sh.close(); ui.toast('Réponse envoyée', 'ok'); after(); }) }, 'Je suis intéressé'))); };
    return h('div', { class: 'card', 'data-spot': s.id }, h('div', { class: 'row gap8' }, h('b', { class: 'grow', style: { fontSize: '16px' } }, s.kind === 'bureaux' ? 'Au pied des bureaux · ' + s.label : s.label), s.reply === 'chosen' ? h('span', { class: 'tag open' }, 'C’est pour vous') : s.reply === 'interested' ? h('span', { class: 'tag' }, 'Réponse envoyée') : s.reply === 'refused' ? h('span', { class: 'tag cancelled' }, 'Non retenu') : null),
      h('div', { class: 'small muted mt4' }, [s.city + ' (' + s.km + ' km)', s.people ? 'environ ' + nb(s.people) + ' personnes' : null].filter(Boolean).join(' · ')), h('div', { class: 'small mt4' }, U.spotWhen(s) + ' · ' + U.spotTerms(s)), s.rotate ? h('div', { class: 'small' }, 'Une cuisine différente chaque jour') : null, s.note ? h('div', { class: 'bubble mt8' }, s.note) : null, s.who ? h('div', { class: 'tiny muted mt8' }, 'Proposé par ' + s.who) : null,
      s.reply === 'refused' ? null : h('div', { class: 'row gap8 mt12' }, s.reply ? [h('button', { class: 'btn grow', type: 'button', onClick: chat }, icon('chat', 18), 'Discuter'), s.reply === 'chosen' ? h('button', { class: 'btn primary grow', type: 'button', onClick: () => { App.popAll(); App.setTab('planning'); } }, 'Mon planning') : null] : [h('button', { class: 'btn grow', type: 'button', onClick: pass }, 'Passer'), h('button', { class: 'btn primary', style: { flex: '2 1 0' }, type: 'button', onClick: want }, 'Je suis intéressé')]));
  }
  S.openSpots = function (id) {
    const t = id ? T(id) : App.activeTruck(); if (!t) return; const truckId = t.id; let c = null; let list = null; let sel = null; let km = 40;
    for (const k of store().weekKeys()) { const d = store().getDay(t, k); const p = d && (d.slots || [])[0] && d.slots[0].place; if (p && typeof p.lat === 'number') { c = { lat: p.lat, lng: p.lng, label: /\b\d{5}\b/.test(p.address || '') ? C.cityOf(p) : p.name }; break; } }
    if (!c && t.options && t.options.private && t.options.private.base) { const b = t.options.private.base; c = { lat: b.lat, lng: b.lng, label: b.label }; } if (!c && App.pos) c = { lat: App.pos.lat, lng: App.pos.lng, label: 'moi' };
    const start = c || { lat: 46.6, lng: 2.4 }; const map = new MFT.MapView({ lat: start.lat, lng: start.lng, zoom: c ? 9 : 5, zoomControls: true }); Object.assign(map.el.style, { height: '34vh', minHeight: '210px', flex: 'none', position: 'relative' }); const listEl = h('div', { class: 'scroll pad' });
    const sb = U.geoSearchBox((x) => { c = { lat: x.lat, lng: x.lng, label: x.city || x.name }; list = null; load(); }, { placeholder: 'Places libres autour de…' }); if (c && c.label !== 'moi') sb.input.value = c.label;
    const radius = h('div'); const drawR = () => radius.replaceChildren(ui.chipRow([20, 40, 80, 150].map((v) => ({ value: v, label: v + ' km' })), km, (v) => { km = v; drawR(); load(); }));
    function draw() {
      map.setMarkers((list || []).map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, el: MFT.pins.numPin(s.kind === 'bureaux' ? 'B' : 'P', sel === s.id || s.reply === 'chosen'), sig: s.id + (sel === s.id) + s.reply, onClick: () => { sel = s.id; draw(); const x = listEl.querySelector('[data-spot="' + s.id + '"]'); if (x) x.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } })));
      if (!c) return listEl.replaceChildren(h('div', { class: 'card small mt8' }, 'Écrivez votre ville ci-dessus pour voir les places proposées autour.')); if (!list) return listEl.replaceChildren(spinner('Recherche…'));
      listEl.replaceChildren(...(list.length ? [h('div', { class: 'bold mt8' }, plural(list.length, 'place') + (list.length > 1 ? ' proposées' : ' proposée') + ' à moins de ' + km + ' km'), h('div', { class: 'list mt8' }, list.map((s) => spotCard(truckId, s, load)))] : [ui.empty('🪧', 'Aucune place proposée pour le moment', 'Les mairies, les commerçants et les entreprises peuvent proposer un emplacement sur LocalTruck. Revenez de temps en temps, ou élargissez la zone.')]), h('div', { style: { height: '24px' } }));
    }
    const load = () => { draw(); if (!c) return; store().spotsNear(truckId, c.lat, c.lng, km).then((l) => { list = l; draw(); if (l.length) map.fitBounds(l.map((s) => ({ lat: s.lat, lng: s.lng })).concat([{ lat: c.lat, lng: c.lng }]), 50, 12); else map.setView(c.lat, c.lng, 9); }).catch((e) => { list = []; draw(); ui.toast((e && e.message) || 'Connexion impossible.', 'err'); }); };
    drawR(); return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Trouver un emplacement')), h('div', { class: 'pad lieux-tete' }, sb.el, h('div', { class: 'mt8 mb8' }, radius)), map.el, listEl), refresh: () => {}, destroy: () => map.destroy(), onMount: () => { map.invalidate(); load(); } });
  };

  /* ========================================================== REMPLIR MA SEMAINE (D15) */
  const USUAL = { midi: ['11:30', '14:00'], soir: ['18:30', '21:30'] };
  /** Mes horaires habituels pour ce jour et ce moment : semaine habituelle, sinon un service récent, sinon des heures courantes. */
  function usualHours(t, key, meal) {
    const ok = (s) => (C.minutesOf(s.start) < 900) === (meal === 'midi'); const pick = (d) => ((d && d.slots) || []).find(ok); const w = pick(t.weekly && t.weekly[C.weekdayOf(key)]); if (w) return [w.start, w.end, true];
    const p = Object.keys(t.planning || {}).sort().reverse().map((k) => pick(t.planning[k])).find(Boolean) || Object.values(t.weekly || {}).map(pick).find(Boolean); return p ? [p.start, p.end, true] : [...USUAL[meal], false];
  }
  S.openFillWeek = function (truckId) {
    const t = T(truckId); if (!t) return; let found = null; const body = h('div', { class: 'scroll pad' }); const bottom = h('div', { class: 'bottom-bar' });
    const ta = h('textarea', { class: 'inp', rows: '6', maxlength: '3000', 'aria-label': 'Texte de votre publication', placeholder: 'Ex. Mercredi soir : Pontivy, place du Martray\nJeudi midi : marché de Loudéac\nSamedi soir : Baud, 18 h – 22 h' });
    const center = (() => { for (const k of store().weekKeys()) { const d = store().getDay(t, k); const p = d && (d.slots || [])[0] && d.slots[0].place; if (p && typeof p.lat === 'number') return p; } return t.options && t.options.private && t.options.private.base; })();
    const locate = async (x) => { try { const l = await App.geoSearch(x.query); const best = center && l.length ? l.slice().sort((a, b) => C.haversine(center.lat, center.lng, a.lat, a.lng) - C.haversine(center.lat, center.lng, b.lat, b.lng))[0] : l[0]; if (best) { const p = App.placeFromGeo(best); x.place = { name: x.query.slice(0, 100), address: p.address || p.name || '', lat: best.lat, lng: best.lng }; } } catch (e) { /* à choisir à la main */ } x.busy = false; draw(); };
    const go = () => {
      const txt = ta.value.trim(); if (!txt) { ta.focus(); return ui.toast('Collez le texte de votre publication.', 'err'); } if (/^https?:\/\/\S+$/i.test(txt)) return ui.toast('Un lien ne suffit pas : Instagram et Facebook ne laissent pas lire leurs publications. Copiez plutôt le texte.', 'err', { ms: 6000 });
      const last = store().weekKeys()[6]; found = C.parsePost(txt, store().now()).filter((x) => x.key <= last).map((x) => { const meal = x.meal || 'soir'; const u = usualHours(t, x.key, meal); return { key: x.key, meal, query: x.place, place: null, busy: true, on: true, start: x.start || u[0], end: x.end || (x.start ? C.addMinutesHM(x.start, 180) : u[1]), usual: !x.start && u[2], guess: !x.start && !u[2] }; });
      if (!found.length) { found = null; return ui.toast('Aucun jour trouvé. Écrivez le jour et le lieu, par exemple « Mercredi soir : Pontivy ».', 'err', { ms: 5000 }); } draw(); (async () => { for (const x of found.slice()) await locate(x); })();
    };
    const planned = (x) => { const d = store().getDay(t, x.key); return !!(d && d.source !== 'weekly' && (d.slots || []).some((s) => !s.cancelled && C.slotInterval(x.key, s).start < C.slotInterval(x.key, x).end && C.slotInterval(x.key, x).start < C.slotInterval(x.key, s).end)); };
    const add = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => {
      const l = found.filter((x) => x.on); if (l.some((x) => !x.place)) return ui.toast('Choisissez le lieu sur la carte pour chaque ligne cochée.', 'err'); const by = {}; l.forEach((x) => { (by[x.key] = by[x.key] || []).push(x); });
      for (const k of Object.keys(by)) { const d = store().getDay(t, k); const mine = by[k]; const keep = ((d && d.source !== 'weekly' && d.slots) || []).filter((s) => !mine.some((x) => C.slotInterval(k, s).start < C.slotInterval(k, x).end && C.slotInterval(k, x).start < C.slotInterval(k, s).end));
        store().setDay(App.user().id, truckId, k, { rest: false, note: (d && d.note) || '', slots: keep.concat(mine.map((x) => ({ start: x.start, end: x.end, place: x.place, products: [], note: '' }))).sort((a, b) => C.minutesOf(a.start) - C.minutesOf(b.start)) }, {}); }
      App.pop(); App.refreshAll(); ui.toast(plural(l.length, 'créneau').replace('créneaus', 'créneaux') + (l.length > 1 ? ' ajoutés' : ' ajouté'), 'ok'); }) });
    function draw() {
      if (!found) { bottom.replaceChildren(h('button', { class: 'btn primary block lg', type: 'button', onClick: go }, 'Trouver mes créneaux')); body.replaceChildren(h('p', { class: 'muted small', style: { margin: '4px 0 12px' } }, 'Collez le texte de votre publication de la semaine, celle que vous partagez déjà sur vos réseaux. Rien n’est publié sans votre accord.'), ta, h('div', { style: { height: '16px' } })); return; }
      const row = (x) => { const time = (k) => h('input', { class: 'inp', type: 'time', value: x[k], 'aria-label': k === 'start' ? 'Début' : 'Fin', onChange: (e) => { if (e.target.value) x[k] = e.target.value; x.usual = x.guess = false; draw(); } });
        return h('div', { class: 'card', style: { opacity: x.on ? '1' : '.55' } }, h('div', { class: 'row gap12' }, h('button', { class: 'coche' + (x.on ? ' on' : ''), type: 'button', role: 'checkbox', 'aria-checked': String(x.on), 'aria-label': 'Garder ce créneau', onClick: () => { x.on = !x.on; draw(); } }, x.on ? icon('check', 16) : null), h('div', { class: 'grow' }, h('b', null, C.fmtDayLong(x.key) + ' ' + x.meal), h('div', { class: 'small' }, x.query), x.busy ? h('div', { class: 'tiny muted' }, 'Recherche du lieu…') : h('div', { class: 'tiny ' + (x.place ? 'muted' : 'stock-off') }, x.place ? x.place.address || x.place.name : 'Lieu introuvable : choisissez-le sur la carte')), h('button', { class: 'btn sm', type: 'button', onClick: () => App.push(S.locationPicker({ title: 'Où serez-vous ?', place: x.place, hint: x.place || center, confirmLabel: 'Choisir ce lieu', onConfirm: (p) => { x.place = p; x.query = p.name; draw(); } })) }, 'Lieu')),
          h('div', { class: 'row gap8 mt8' }, h('div', { class: 'grow' }, time('start')), h('div', { class: 'grow' }, time('end'))), x.usual ? h('div', { class: 'tiny muted mt4' }, 'Vos horaires habituels') : x.guess ? h('div', { class: 'tiny stock-off mt4' }, 'Horaires à vérifier : ils ne sont pas dans votre texte') : null, planned(x) ? h('div', { class: 'tiny stock-off mt4' }, 'Remplace le créneau déjà prévu à cette heure') : null); };
      const n = found.filter((x) => x.on).length; add.textContent = n ? 'Ajouter ' + (n > 1 ? 'ces ' + n + ' créneaux' : 'ce créneau') : 'Cochez un créneau'; add.disabled = !n; bottom.replaceChildren(add); const keep = body.scrollTop;
      body.replaceChildren(h('div', { class: 'row mt8' }, h('b', { class: 'grow' }, 'Créneaux trouvés'), h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: () => { found = null; draw(); } }, 'Modifier le texte')), h('div', { class: 'list mt8' }, found.map(row)), h('div', { style: { height: '16px' } })); body.scrollTop = keep;
    }
    return page('Remplir ma semaine', body, { onMount: draw }, bottom);
  };

  /* ========================================================== PLANNING (F4) : congés, publication, emplacements */
  U.planningTools = function (t) {
    if (!live() || U.myRole(t) !== 'all') return null; const c = U.closedLine(t); const line = (ic, title, sub, fn) => h('button', { type: 'button', onClick: fn }, h('span', { class: 'ic' }, icon(ic, 20)), h('span', { class: 'g' }, h('b', null, title), h('span', { class: 'm' }, sub)), icon('right', 18, 'chev'));
    return h('div', { class: 'card adm-menu mt16', style: { padding: '2px 14px' } }, line('sun', 'Mes congés', c || 'Vos créneaux disparaissent de la carte pendant ce temps', () => S.openHolidays(t.id)), line('download', 'Remplir depuis une publication', 'Collez le texte de votre post de la semaine', () => S.openFillWeek(t.id)), line('pin', 'Trouver un emplacement', 'Places proposées par des mairies et des entreprises', () => S.openSpots(t.id)));
  };

  /* ========================================================== alertes : elles ouvrent le bon écran */
  const prevOpen = U.openNotif;
  U.openNotif = function (n) {
    const u = App.user(); const mine = !!(u && n.truckId && u.role !== 'admin' && T(n.truckId) && store().canManage(u.id, T(n.truckId))) && App.mode === 'truck';
    if (mine && n.type === 'order' && S.openTruckOrders) { S.openTruckOrders(n.truckId); return true; }
    if (mine && n.type === 'quote') { S.openTruckRequests(n.truckId); return true; }
    if (n.type === 'service' && App.mode === 'truck') { App.setTab(App.tabDefs.some((d) => d[0] === 'menu') ? 'menu' : 'home'); return true; }
    if (n.type === 'spot') { if (mine) { S.openSpots(n.truckId); return true; } if (S.openMySpots) { S.openMySpots(); return true; } }
    return prevOpen ? prevOpen(n) : false;
  };
})();
