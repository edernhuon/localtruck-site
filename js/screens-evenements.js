/* LocalTruck – organiser un événement, côté client (cahier 3.45, maquettes B10 à B14, C6, C11, C12, E1 validées le 21/12/2026).
 * Choisir des food trucks privatisables sur la carte, ou publier sa demande ; devis, discussion, puis lien pour les invités.
 * Pas de paiement ni de facture dans l'appli. Le lieu exact n'est donné qu'au food truck choisi. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const live = () => !!(store().isCloud && store().eventsSupported());
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const nb = (n) => Number(n).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
  const euros = (n) => { const v = Number(n) || 0; return (Number.isInteger(v) ? nb(v) : v.toFixed(2).replace('.', ',')) + '\u00a0€'; };
  const today = () => C.dateKey(new Date());
  const KINDS = (U.eventKinds = [{ value: 'mariage', label: 'Mariage' }, { value: 'anniversaire', label: 'Anniversaire' }, { value: 'entreprise', label: 'Repas d’entreprise' }, { value: 'autre', label: 'Autre' }]);
  const kindLabel = (U.eventKindLabel = (k) => (KINDS.find((x) => x.value === k) || { label: k === 'bureaux' ? 'Au pied des bureaux' : 'Événement' }).label);
  const dayText = (U.eventDay = (k) => { const d = C.parseKey(k); const y = d.getFullYear(); return C.DOW_SHORT[d.getDay()].toLowerCase().replace('.', '') + '. ' + d.getDate() + ' ' + C.MONTHS[d.getMonth()] + (y !== new Date().getFullYear() ? ' ' + y : ''); });
  const headline = (U.eventHeadline = (e) => kindLabel(e.kind) + ' · ' + dayText(e.day));
  const details = (U.eventDetails = (e) => [e.city, nb(e.guests) + (e.guests > 1 ? ' personnes' : ' personne'), C.fmtHM(e.start) + ' – ' + C.fmtHM(e.end), e.budget ? 'environ ' + euros(e.budget) : null].filter(Boolean).join(' · '));
  const past = (e) => e.day < today();
  const privateOf = (t) => { const p = t && t.options && t.options.private; return p && p.on !== false && p.radius ? p : null; };

  /* ========================================================== brouillon : gardé sur l'appareil (création de compte en route) */
  const DRAFT = 'lt.evenement';
  function loadDraft() { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d && Date.now() - d.at < 86400000) return d; } catch (e) { /* rien */ } return null; }
  function saveDraft(d) { try { if (d) localStorage.setItem(DRAFT, JSON.stringify(Object.assign({}, d, { at: Date.now() }))); else localStorage.removeItem(DRAFT); } catch (e) { /* rien */ } }

  /* ========================================================== fiche : « Privatisable · jusqu'à 30 km » (C6) */
  U.privateRow = function (t) {
    const p = privateOf(t); const u = App.user(); if (!p || !live() || (u && u.role !== 'admin' && store().canManage(u.id, t))) return null;
    return h('div', { class: 'card mt16' }, h('div', { class: 'row gap12' }, icon('calendar', 20), h('div', { class: 'grow' }, h('b', null, 'Privatisable'), ' · jusqu’à ' + p.radius + ' km', h('div', { class: 'small muted' }, p.types.map((k) => (k === 'autre' ? 'Autres événements' : kindLabel(k))).join(', ') + (p.from ? ' · à partir de ' + euros(p.from) + ' / pers.' : '')))),
      h('button', { class: 'btn block mt12', type: 'button', onClick: () => S.openOrganize({ truckId: t.id }) }, 'Demander un devis'));
  };

  /* ========================================================== la demande (E1, B10) */
  S.openOrganize = function (o) {
    o = o || {}; const t = o.truckId ? store().getTruck(o.truckId) : null; const p = privateOf(t); const kept = loadDraft() || {};
    const st = Object.assign({ kind: '', day: '', start: '19:00', end: '23:00', place: null, guests: '', budget: '', message: '' }, kept);
    const kinds = p ? KINDS.filter((k) => p.types.includes(k.value)) : KINDS; if (st.kind && !kinds.some((k) => k.value === st.kind)) st.kind = ''; if (st.day && st.day < today()) st.day = '';
    if (o.kind && kinds.some((k) => k.value === o.kind)) st.kind = o.kind;      // venu d'une page du site : « Un food truck pour votre mariage »
    const err = h('div', { class: 'err' }); const kindBox = h('div'); const placeBox = h('div');
    // « Au pied des bureaux » et « Proposer un emplacement » : deux types parmi les autres (E1), avec leur propre formulaire
    const more = !t && S.openSpotForm && store().proSupported() ? [{ value: 'bureaux', label: 'Au pied des bureaux' }, { value: 'place', label: 'Proposer un emplacement' }] : [];
    const chips = more.length ? kinds.slice(0, 3).concat(more, kinds.slice(3)) : kinds;
    const drawKind = () => kindBox.replaceChildren(ui.chipRow(chips, st.kind, (v) => { if (more.some((x) => x.value === v)) return S.openSpotForm({ kind: v }); st.kind = v; drawKind(); }, { wrap: true }));
    const inp = (type, key, more) => h('input', Object.assign({ class: 'inp', type, value: st[key], onInput: (e) => { st[key] = e.target.value; } }, more || {}));
    function drawPlace() {
      if (st.place) { placeBox.replaceChildren(h('div', { class: 'card row gap12' }, icon('pin', 20), h('div', { class: 'grow' }, h('div', { class: 'bold' }, st.place.name), st.place.city && st.place.city !== st.place.name ? h('div', { class: 'small muted' }, st.place.city) : null), h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: () => { st.place = null; drawPlace(); } }, 'Changer'))); return; }
      const sb = U.geoSearchBox((x) => { st.place = { name: x.name, address: x.address || '', city: x.city || x.name, lat: x.lat, lng: x.lng }; drawPlace(); }, { placeholder: 'Salle, adresse ou ville' }); placeBox.replaceChildren(sb.el);
    }
    function check() {
      if (!st.kind) return 'Choisissez le type d’événement.'; if (!st.day) return 'Choisissez la date.'; if (st.day < today()) return 'Choisissez une date à venir.'; if (!st.start || !st.end) return 'Indiquez les heures.';
      if (!st.place) return 'Choisissez le lieu dans la liste.'; if (!(Number(st.guests) >= 1)) return 'Indiquez le nombre de personnes.';
      if (p) { const km = C.haversine(p.base.lat, p.base.lng, st.place.lat, st.place.lng); if (km > p.radius) return t.name + ' se déplace jusqu’à ' + p.radius + ' km. Ce lieu est à ' + Math.round(km) + ' km.'; if (Number(st.guests) > p.max) return t.name + ' accepte jusqu’à ' + nb(p.max) + ' personnes.'; }
      return '';
    }
    const next = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => {
      err.textContent = check(); if (err.textContent) { err.scrollIntoView({ block: 'center' }); return; } saveDraft(st);
      if (!t) return S.openOrganizeHow(st);
      if (!App.user()) return U.askAccount('demander un devis à ' + t.name, { kind: 'quote', truckId: t.id });
      next.disabled = true; try { await send(st, [t.id], null, 'Demande envoyée à ' + t.name); } finally { next.disabled = false; } }) }, t ? 'Envoyer la demande' : 'Continuer');
    const body = h('div', { class: 'scroll pad' }, t ? h('div', { class: 'row gap12 mt8' }, ui.avatar(t), h('div', { class: 'grow' }, h('b', null, t.name), h('div', { class: 'small muted' }, 'Gratuit et sans engagement'))) : null,
      h('div', { class: 'sec' }, 'Quoi'), kindBox, h('div', { class: 'sec' }, 'Quand'), inp('date', 'day', { min: today(), 'aria-label': 'Date' }),
      h('div', { class: 'row gap8 mt8' }, h('div', { class: 'grow' }, ui.field('De', inp('time', 'start'))), h('div', { class: 'grow' }, ui.field('À', inp('time', 'end')))),
      h('div', { class: 'sec' }, 'Où'), placeBox, h('div', { class: 'tiny muted mt8' }, 'Les food trucks voient la commune. L’adresse est donnée seulement à celui que vous choisissez.'),
      h('div', { class: 'sec' }, 'Combien'), h('div', { class: 'row gap8' }, h('div', { class: 'grow' }, ui.field('Personnes', inp('number', 'guests', { min: '1', max: '5000', inputmode: 'numeric', placeholder: '120' }))), h('div', { class: 'grow' }, ui.field('Budget en €', inp('number', 'budget', { min: '1', inputmode: 'numeric', placeholder: 'Facultatif' })))),
      ui.field('Message (facultatif)', h('textarea', { class: 'inp', rows: '3', maxlength: '500', placeholder: 'Ce que vous imaginez, les régimes particuliers…', onInput: (e) => { st.message = e.target.value; } }, st.message)), err, h('div', { class: 'mt12' }, next), h('div', { style: { height: '28px' } }));
    drawKind(); drawPlace();
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, t ? 'Demander un devis' : 'Organiser')), body), refresh: () => {}, destroy: () => { if (st.kind || st.day || st.place || st.guests) { if (!st.sent) saveDraft(st); } } });
  };
  const payload = (st) => ({ kind: st.kind, day: st.day, start: st.start, end: st.end, place: [st.place.name, st.place.address && st.place.address !== st.place.name ? st.place.address : ''].filter(Boolean).join(', ').slice(0, 160), city: st.place.city || st.place.name, lat: st.place.lat, lng: st.place.lng, guests: Number(st.guests), budget: Number(st.budget) > 0 ? Math.round(Number(st.budget)) : null, message: (st.message || '').trim(), wants: st.wants || [] });
  async function send(st, trucks, until, msg) { const e = await store().createQuoteEvent(payload(st), trucks, until); st.sent = true; saveDraft(null); App.popAll(); App.setTab('events'); S.openEvent(e.id); ui.toast(msg, 'ok'); }

  /* ========================================================== deux façons (C12) */
  const way = (ic, title, sub, go) => h('button', { class: 'fid-carte', type: 'button', onClick: go }, icon(ic, 22), h('span', { class: 'grow' }, h('b', null, title), h('span', { class: 'small muted', style: { display: 'block' } }, sub)), icon('right', 18));
  const recap = (e) => h('div', { class: 'card mt8' }, h('div', { class: 'bold' }, headline(e)), h('div', { class: 'small muted mt4' }, details(e)));
  const asEvent = (st) => ({ kind: st.kind, day: st.day, start: st.start, end: st.end, city: st.place.city || st.place.name, guests: Number(st.guests), budget: Number(st.budget) || null, lat: st.place.lat, lng: st.place.lng });
  S.openOrganizeHow = function (st) {
    const e = asEvent(st);
    const body = h('div', { class: 'scroll pad' }, recap(e), h('div', { class: 'sec' }, 'Comment trouver votre food truck'), h('div', { class: 'list' },
      way('map', 'Choisir des food trucks', 'La carte de ceux qui viennent jusqu’à ' + e.city, () => S.openPickTrucks({ draft: st })), way('send', 'Publier ma demande', 'Les food trucks intéressés vous font une offre', () => S.openPublish({ draft: st }))));
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Mon événement')), body), refresh: () => {} });
  };

  /* ========================================================== la carte des privatisables (B11) */
  const COLORS = 4;
  S.openPickTrucks = function (o) {
    const e = o.event || asEvent(o.draft); const already = new Set(o.event ? o.event.quotes.map((q) => q.truckId) : []); const sel = new Set(); let list = null;
    const map = new MFT.MapView({ lat: e.lat, lng: e.lng, zoom: 9, zoomControls: true }); map.el.style.height = '38vh'; map.el.style.minHeight = '230px'; map.el.style.flex = 'none'; map.el.style.position = 'relative';
    const listEl = h('div', { class: 'scroll pad' }); const go = h('button', { class: 'btn primary block', type: 'button', onClick: App.guard(async () => {
      if (!App.user()) return U.askAccount('demander un devis', { kind: 'event' });
      go.disabled = true; try { const ids = [...sel];
        if (o.event) { await store().eventMore(o.event.id, ids, null); App.pop(); ui.toast(plural(ids.length, 'demande') + ' envoyée' + (ids.length > 1 ? 's' : ''), 'ok'); } else await send(o.draft, ids, null, plural(ids.length, 'demande') + ' envoyée' + (ids.length > 1 ? 's' : ''));
      } finally { draw(); } }) }); const bottom = h('div', { class: 'bottom-bar' }, go);
    const tog = (id) => { if (sel.has(id)) sel.delete(id); else if (sel.size + already.size >= 8) return ui.toast('Jusqu’à 8 food trucks par événement.'); else sel.add(id); draw(); };
    function draw() {
      go.disabled = !sel.size; go.textContent = sel.size ? 'Demander ' + plural(sel.size, 'devis').replace('deviss', 'devis') : 'Cochez un food truck';
      if (!list) { listEl.replaceChildren(h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' Recherche…')); return; }
      if (!list.length) { bottom.style.display = 'none'; listEl.replaceChildren(ui.empty('🚚', 'Personne ne vient encore jusqu’à ' + e.city, 'Publiez votre demande : les food trucks qui s’inscriront pourront vous répondre.', o.event ? null : h('button', { class: 'btn primary', onClick: () => { App.pop(); S.openPublish({ draft: o.draft }); } }, 'Publier ma demande'))); return; }
      listEl.replaceChildren(h('div', { class: 'bold mt8' }, list.length > 1 ? list.length + ' food trucks viennent à ' + e.city : '1 food truck vient à ' + e.city), h('div', { class: 'list mt8' }, list.map((t) => { const on = sel.has(t.id), did = already.has(t.id);
        return h('button', { class: 'fid-carte priv' + (on ? ' on' : ''), type: 'button', role: 'checkbox', 'aria-checked': String(on || did), disabled: did, onClick: () => tog(t.id) }, h('span', { class: 'coche' + (on || did ? ' on' : '') }, on || did ? icon('check', 16) : null), ui.avatar(t),
          h('span', { class: 'grow' }, h('b', null, t.name), h('span', { class: 'small muted', style: { display: 'block' } }, did ? 'Déjà demandé' : [t.private.from ? 'à partir de ' + euros(t.private.from) + ' / pers.' : (t.cuisines || []).join(', '), 'à ' + t.km + ' km'].filter(Boolean).join(' · '))),
          h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: (ev) => { ev.stopPropagation(); const f = () => S.openFiche(t.id); if (store().getTruck(t.id)) f(); else store().fetchTruck(t.id).then((x) => { if (x) f(); }); } }, 'Fiche')); })), h('div', { style: { height: '16px' } }));
      const shown = list.slice(0, 30);
      map.setCircles(shown.map((t, i) => ({ id: t.id, lat: t.private.base.lat, lng: t.private.base.lng, km: t.private.radius, cls: 'c' + (i % COLORS) + (sel.has(t.id) ? ' on' : '') })));
      map.setMarkers(shown.map((t) => ({ id: t.id, lat: t.private.base.lat, lng: t.private.base.lng, el: MFT.pins.numPin((t.name || '?').charAt(0).toUpperCase(), sel.has(t.id)), sig: t.id + sel.has(t.id), onClick: () => { if (!already.has(t.id)) tog(t.id); } })).concat([{ id: 'ici', lat: e.lat, lng: e.lng, el: h('div', { class: 'evt-ici', 'aria-label': 'Votre événement' }, icon('star', 18)), sig: 'ici', z: 6 }]));
    }
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', { class: 'ell' }, e.city + ' · ' + C.fmtDayShort(e.day))), map.el, listEl, bottom), refresh: () => {}, destroy: () => map.destroy(),
      onMount: () => { map.invalidate(); draw(); store().privateTrucks(e.lat, e.lng, e.kind, e.guests).then((l) => { list = l; draw(); if (l.length) map.fitBounds(l.map((t) => ({ lat: t.private.base.lat, lng: t.private.base.lng })).concat([{ lat: e.lat, lng: e.lng }]), 60, 11); }).catch((x) => { list = []; draw(); ui.toast((x && x.message) || 'Connexion impossible.', 'err'); }); } });
  };

  /* ========================================================== publier ma demande (B14) */
  S.openPublish = function (o) {
    const e = o.event || asEvent(o.draft); const wants = new Set((o.event ? o.event.wants : o.draft.wants) || []); const chips = h('div'); const count = h('span', null, '…');
    const max = e.day; const def = C.addDaysKey(today(), 21); let until = def < C.addDaysKey(max, -7) ? def : (C.addDaysKey(max, -2) > today() ? C.addDaysKey(max, -2) : today());
    const drawChips = () => chips.replaceChildren(ui.chipRow(C.CUISINES.filter((c) => c !== 'Autre').map((c) => ({ value: c, label: c })).concat([{ value: '', label: 'Peu importe' }]), wants.size ? [...wants] : [''], (v) => { if (!v) wants.clear(); else if (wants.has(v)) wants.delete(v); else wants.add(v); drawChips(); }, { wrap: true }));
    const go = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => {
      if (!until || until < today() || until > max) return ui.toast('Choisissez une date avant l’événement.', 'err'); if (o.draft) { o.draft.wants = [...wants]; saveDraft(o.draft); }
      if (!App.user()) return U.askAccount('publier votre demande', { kind: 'event' });
      go.disabled = true; try { if (o.event) { await store().eventMore(o.event.id, null, until); App.pop(); ui.toast('Demande publiée', 'ok'); } else await send(o.draft, null, until, 'Demande publiée'); } finally { go.disabled = false; } }) }, 'Publier');
    drawChips();
    const body = h('div', { class: 'scroll pad' }, recap(e), o.event ? null : h('div', { class: 'sec' }, 'Ce que je cherche'), o.event ? null : chips,
      h('div', { class: 'sec' }, 'Visible par'), h('div', { class: 'card small' }, 'Les food trucks privatisables qui viennent jusqu’à ' + e.city + ' (', count, '). Ils voient votre prénom et la commune, jamais votre e-mail.'),
      h('div', { class: 'sec' }, 'Offres reçues jusqu’au'), h('input', { class: 'inp', type: 'date', min: today(), max, value: until, 'aria-label': 'Offres reçues jusqu’au', onChange: (x) => { until = x.target.value; } }), h('div', { class: 'mt16' }, go), h('div', { style: { height: '28px' } }));
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Publier ma demande')), body), refresh: () => {}, onMount: () => { store().privateTrucks(e.lat, e.lng, e.kind, e.guests).then((l) => { count.textContent = l.length + ' aujourd’hui'; }).catch(() => { count.textContent = 'ceux du secteur'; }); } });
  };

  /* ========================================================== mes événements */
  const offers = (e) => e.quotes.filter((q) => q.status === 'offered').length;
  const stateOf = (e) => (e.status === 'cancelled' ? ['Annulé', 'cancelled'] : e.status === 'accepted' ? ['Food truck trouvé', 'open'] : past(e) ? ['Passé', ''] : offers(e) ? [plural(offers(e), 'devis').replace('deviss', 'devis') + ' reçu' + (offers(e) > 1 ? 's' : ''), 'open'] : ['En attente', 'soon']);
  const row = (e) => h('button', { class: 'fid-carte', type: 'button', onClick: () => S.openEvent(e.id) }, icon('calendar', 20), h('span', { class: 'grow' }, h('b', null, headline(e)), h('span', { class: 'small muted', style: { display: 'block' } }, e.city)), h('span', { class: 'tag ' + stateOf(e)[1] }, stateOf(e)[0]), icon('right', 18));
  /** Carte en haut de l'onglet Événements (C11) et mes événements en cours. */
  U.organizeBlock = function () {
    const box = h('div', { class: 'col gap12' });
    const build = () => { if (!live()) { box.replaceChildren(); return; } const mine = (store().eventsKept() || []).filter((e) => !past(e) && e.status !== 'cancelled'); const rows = mine.map(row).concat(U.mySpotRows ? U.mySpotRows() : []);
      box.replaceChildren(...[h('div', { class: 'card tint' }, h('div', { class: 'bold', style: { fontSize: '17px' } }, 'Organiser un événement'), h('div', { class: 'small mt4' }, 'Mariage, anniversaire, repas d’entreprise : trouvez un food truck.'), h('button', { class: 'btn primary mt12', type: 'button', onClick: () => S.openOrganize() }, 'Commencer')),
        rows.length ? h('div', { class: 'lbl list-lbl' }, mine.length ? 'Mes événements' : 'Mes emplacements') : null, rows.length ? h('div', { class: 'list' }, rows) : null, h('div', { class: 'lbl list-lbl' }, 'Près de chez moi')].filter(Boolean)); };
    build(); return { el: box, refresh: build, load: () => { if (live() && App.user()) store().myEvents().then(build).catch(() => {}); if (U.loadMySpots) U.loadMySpots(build); } };
  };
  S.openEvents = function () {
    const body = h('div', { class: 'scroll pad' }); const build = (l) => body.replaceChildren(l && l.length ? h('div', { class: 'list mt8' }, l.map(row)) : ui.empty('🎉', 'Aucun événement', 'Mariage, anniversaire, repas d’entreprise : trouvez un food truck.', h('button', { class: 'btn primary', onClick: () => S.openOrganize() }, 'Organiser')));
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Mes événements')), body), refresh: () => build(store().eventsKept()), onMount: () => { build(store().eventsKept()); store().myEvents(true).then(build).catch(() => {}); } });
  };

  /* ========================================================== mon événement : devis, discussion, invités (B12) */
  const Q = { asked: ['Demande envoyée', 'soon'], offered: ['Devis reçu', 'open'], accepted: ['Accepté', 'open'], refused: ['Non retenu', ''], declined: ['Pas disponible', 'cancelled'] };
  S.openEvent = function (id) {
    const body = h('div', { class: 'scroll pad' }); let timer = 0; let sig = '';
    const get = () => (store().eventsKept() || []).find((e) => e.id === id);
    const act = (fn) => App.guard(async (...a) => { await fn(...a); sig = ''; build(); });
    const chat = (e, q) => App.guard(async () => { S.openConversation(await store().quoteChat(e.id, q.truckId)); })();
    const accept = act(async (e, q) => { if (!(await ui.confirmDialog({ title: 'Accepter ce devis ?', text: q.name + ' · ' + euros(q.amount) + '. Le lieu exact lui sera donné et les autres food trucks seront prévenus. Le règlement se fait directement avec lui.', okLabel: 'Accepter le devis', cancelLabel: 'Retour' }))) return; await store().quoteAnswer(q.id, true); ui.toast('Devis accepté. ' + q.name + ' est prévenu.', 'ok'); });
    const refuse = act(async (e, q) => { if (!(await ui.confirmDialog({ title: 'Refuser ce devis ?', text: q.name + ' sera prévenu.', okLabel: 'Refuser', cancelLabel: 'Retour', danger: true }))) return; await store().quoteAnswer(q.id, false); });
    const cancel = act(async (e) => { if (!(await ui.confirmDialog({ title: 'Annuler cet événement ?', text: 'Les food trucks concernés seront prévenus.', okLabel: 'Annuler l’événement', cancelLabel: 'Garder', danger: true }))) return; await store().eventCancel(e.id); ui.toast('Événement annulé'); });
    function quote(e, q) {
      const open = e.status === 'open' && !past(e); const talk = q.chat && ['asked', 'offered', 'accepted'].includes(q.status) && e.status !== 'cancelled';
      return h('div', { class: 'card' + (q.status === 'accepted' ? ' tint' : '') }, h('div', { class: 'row gap12' }, ui.avatar(q), h('div', { class: 'grow' }, h('b', null, q.name), q.amount && q.status !== 'asked' ? h('div', { style: { fontSize: '19px', fontWeight: 800 } }, euros(q.amount)) : null), h('span', { class: 'tag ' + Q[q.status][1] }, Q[q.status][0])),
        q.detail && q.status !== 'declined' ? h('div', { class: 'small mt8', style: { whiteSpace: 'pre-wrap' } }, q.detail) : null,
        talk || (open && q.status === 'offered') ? h('div', { class: 'row gap8 mt12' }, talk ? h('button', { class: 'btn grow', type: 'button', onClick: () => chat(e, q) }, icon('send', 18), 'Discuter') : null, open && q.status === 'offered' ? h('button', { class: 'btn primary grow', type: 'button', onClick: () => accept(e, q) }, 'Accepter') : null) : null,
        open && q.status === 'offered' ? h('div', { class: 'center mt8' }, h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: () => refuse(e, q) }, 'Refuser ce devis')) : null);
    }
    function guests(e) {
      if (e.status !== 'accepted') return []; const c = e.choices; if (!e.slug) return past(e) ? [] : [h('div', { class: 'sec' }, 'Mes invités'), way('share', 'Lien pour mes invités', 'Chacun choisit son plat · sans compte ni paiement', () => linkSheet(e))];
      const url = store().guestUrl(e.slug); const share = App.guard(async () => { const text = e.guestTitle + ' : choisissez votre plat avant le ' + C.fmtDayShort(e.guestUntil) + '.'; if (navigator.share) { try { await navigator.share({ title: e.guestTitle, text, url }); } catch (x) { /* fermé */ } } else { await MFT.platform.copy(text + ' ' + url); ui.toast('Lien copié', 'ok'); } });
      return [h('div', { class: 'sec' }, h('span', null, 'Mes invités'), past(e) ? null : h('span', { class: 'link', role: 'button', tabindex: '0', style: { textTransform: 'none', letterSpacing: 0, fontSize: '13px' }, onClick: () => linkSheet(e) }, 'Modifier')),
        h('div', { class: 'card' }, h('div', { class: 'bold' }, e.guestTitle), h('div', { class: 'small muted' }, 'Choix avant le ' + C.fmtDayShort(e.guestUntil)), h('div', { class: 'small mt8', style: { wordBreak: 'break-all', userSelect: 'text' } }, url.replace('https://', '')),
          h('div', { class: 'row gap8 mt12' }, h('button', { class: 'btn primary grow', type: 'button', onClick: share }, icon('share', 18), 'Envoyer'), h('button', { class: 'btn grow', type: 'button', onClick: App.guard(async () => { await MFT.platform.copy(url); ui.toast('Lien copié', 'ok'); }) }, icon('copy', 18), 'Copier'))),
        h('div', { class: 'card mt12' }, h('div', { class: 'bold' }, c && c.count ? plural(c.count, 'réponse') : 'Aucune réponse pour le moment'), c && c.count ? h('div', { class: 'small mt4' }, c.dishes.map((d) => d.qty + ' ' + d.name).join(' · ')) : null, c && c.count ? h('details', { class: 'small mt8' }, h('summary', null, 'Qui prend quoi'), c.people.map((x) => h('div', { class: 'row', style: { padding: '5px 0' } }, h('span', { class: 'grow' }, x.name), h('span', { class: 'muted' }, x.dish)))) : null)];
    }
    function linkSheet(e) {
      const lim = C.addDaysKey(e.day, -10) > today() ? C.addDaysKey(e.day, -10) : (C.addDaysKey(e.day, -1) > today() ? C.addDaysKey(e.day, -1) : today()); let title = e.guestTitle || '', until = e.guestUntil || lim, sh;
      sh = ui.openSheet('Lien pour mes invités', h('div', null, h('p', { class: 'small muted', style: { marginTop: 0 } }, 'Vos invités ouvrent une page simple, sans compte et sans paiement. Ils donnent leur prénom et choisissent leur plat. Le food truck reçoit le total.'),
        ui.field('Titre de la page', h('input', { class: 'inp', maxlength: '60', value: title, placeholder: 'Mariage de Léa et Tom', onInput: (x) => { title = x.target.value; } })), ui.field('Choix avant le', h('input', { class: 'inp', type: 'date', min: today(), max: e.day, value: until, onChange: (x) => { until = x.target.value; } })),
        h('button', { class: 'btn primary block mt12', type: 'button', onClick: act(async () => { await store().guestLink(e.id, title.trim(), until); sh.close(); }) }, e.slug ? 'Enregistrer' : 'Créer le lien')));
    }
    function build() {
      const e = get(); if (!e) { body.replaceChildren(h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' Chargement…')); return; }
      const s = JSON.stringify(e); if (s === sig) return; sig = s; const keep = body.scrollTop; const open = e.status === 'open' && !past(e);
      body.replaceChildren(...[h('div', { class: 'card mt8' }, h('div', { class: 'row gap8' }, h('b', { class: 'grow' }, headline(e)), h('span', { class: 'tag ' + stateOf(e)[1] }, stateOf(e)[0])), h('div', { class: 'small muted mt4' }, details(e)), e.place !== e.city ? h('div', { class: 'small muted' }, e.place) : null, e.message ? h('div', { class: 'small mt8', style: { whiteSpace: 'pre-wrap' } }, e.message) : null),
        ...guests(e), h('div', { class: 'sec' }, 'Réponses'), e.quotes.length ? h('div', { class: 'list' }, e.quotes.map((q) => quote(e, q))) : h('div', { class: 'card small muted' }, e.public ? 'Votre demande est publiée. Vous serez prévenu à chaque offre.' : 'Pas encore de réponse.'),
        open ? h('div', { class: 'list mt12' }, way('map', 'Demander à d’autres food trucks', 'La carte de ceux qui viennent jusqu’à ' + e.city, () => S.openPickTrucks({ event: e })), e.public ? h('div', { class: 'card small row gap8' }, h('span', { class: 'grow' }, 'Demande publiée jusqu’au ' + C.fmtDayShort(e.until)), h('span', { class: 'link', role: 'button', tabindex: '0', onClick: act(async () => { await store().eventUnpublish(e.id); ui.toast('Demande retirée'); }) }, 'Retirer')) : way('send', 'Publier ma demande', 'Les food trucks intéressés vous font une offre', () => S.openPublish({ event: e }))) : null,
        e.status === 'accepted' ? h('div', { class: 'tiny muted mt12' }, 'Le règlement et la facture se voient directement avec le food truck. LocalTruck n’encaisse rien.') : null,
        e.status !== 'cancelled' && !past(e) ? h('div', { class: 'center mt24' }, h('span', { class: 'link small', role: 'button', tabindex: '0', style: { color: 'var(--mu)' }, onClick: () => cancel(e) }, 'Annuler cet événement')) : null, h('div', { style: { height: '28px' } })].filter(Boolean)); body.scrollTop = keep;
    }
    const load = () => store().myEvents(true).then(() => { if (get()) build(); else { App.pop(); ui.toast('Événement introuvable.', 'err'); } }).catch(() => {});
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Mon événement')), body), refresh: build, onMount: () => { build(); load(); timer = setInterval(() => { if (!document.hidden) load(); }, 20000); }, destroy: () => clearInterval(timer) });
  };

  /* ========================================================== Compte, alertes, reprise après création de compte */
  U.accountLines.push(async () => { if (!live()) return null; const l = await store().myEvents(); if (!l.length) return null; const n = l.reduce((a, e) => a + (e.status === 'open' && !past(e) ? offers(e) : 0), 0); return { icon: '🎉', title: 'Mes événements', sub: n ? plural(n, 'devis').replace('deviss', 'devis') + ' reçu' + (n > 1 ? 's' : '') : plural(l.length, 'événement'), badge: n, onClick: () => (l.length === 1 ? S.openEvent(l[0].id) : S.openEvents()) }; });
  U.alertKinds.splice(7, 0, { t: 'Mes événements', s: 'Devis reçu, réponse d’un food truck', k: ['quote'], when: live });
  const prevOpen = U.openNotif;
  U.openNotif = function (n) {
    if (n.type === 'quote') { const m = /^quote:([0-9a-fA-F-]{36})/.exec(n.key || ''); const u = App.user(); if (u && u.role !== 'truck') { if (m) S.openEvent(m[1]); else S.openEvents(); return true; } if (S.openTruckRequests) { S.openTruckRequests(); return true; } }
    return prevOpen ? prevOpen(n) : false;
  };
  U.resumeEvent = function (it) { const d = loadDraft(); if (it.kind === 'quote' && it.truckId) { S.openFiche(it.truckId); S.openOrganize({ truckId: it.truckId }); } else if (d && d.place) { App.setTab('events'); S.openOrganizeHow(d); } else S.openOrganize(); };
})();
