/* LocalTruck – organisateurs, mairies et entreprises (cahier 3.45, maquettes E1 à E3 et A5 validées le 21/12/2026).
 * Proposer un emplacement ou demander un food truck au pied des bureaux, suivre les food trucks intéressés et choisir.
 * Côté administration : les demandes publiées (proposer des food trucks) et les emplacements en cours. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const live = () => !!(store().isCloud && store().proSupported());
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const nb = (n) => Number(n).toLocaleString('fr-FR').replace(/\s/g, ' ');
  const today = () => C.dateKey(new Date());
  const spinner = (t) => h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' ' + t);
  const page = (title, body, more, bottom) => App.push(Object.assign({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', { class: 'ell', style: title.length > 21 ? { fontSize: '14px' } : {} }, title)), body, bottom || null), refresh: () => {} }, more || {}));
  const link = (text, fn, style) => h('span', { class: 'link small', role: 'button', tabindex: '0', style: style || {}, onClick: fn }, text);
  const foot = () => h('div', { style: { height: '28px' } });
  const ended = (s) => s.status !== 'open' || s.until < today();
  const waiting = (s) => (ended(s) ? 0 : s.replies.filter((r) => r.status === 'interested').length);
  const chosen = (s) => s.replies.filter((r) => r.status === 'chosen').length;

  /* ========================================================== brouillon : gardé sur l'appareil (création de compte en route) */
  const DRAFT = 'lt.emplacement';
  function loadDraft(kind) { try { const d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); if (d && Date.now() - d.at < 86400000 && (!kind || d.kind === kind)) return d; } catch (e) { /* rien */ } return null; }
  function saveDraft(d) { try { if (d) localStorage.setItem(DRAFT, JSON.stringify(Object.assign({}, d, { at: Date.now() }))); else localStorage.removeItem(DRAFT); } catch (e) { /* rien */ } }

  /* ========================================================== le formulaire (E2 : au pied des bureaux · E3 : proposer un emplacement) */
  const WEEK = [['1', 'Lun.'], ['2', 'Mar.'], ['3', 'Mer.'], ['4', 'Jeu.'], ['5', 'Ven.'], ['6', 'Sam.'], ['0', 'Dim.']].map(([value, label]) => ({ value: Number(value), label }));
  const MEALS = [{ value: 'midi', label: 'Midi' }, { value: 'soir', label: 'Soir' }]; const GIVES = [{ value: 'eau', label: 'Eau' }, { value: 'elec', label: 'Électricité' }, { value: 'abri', label: 'Abri' }, { value: '', label: 'Rien' }];
  /** o : { kind: 'bureaux' | 'place' } · { resume } brouillon après création de compte · { from } annonce à proposer à nouveau. */
  S.openSpotForm = function (o) {
    o = o || {}; const kept = o.from ? null : loadDraft(o.resume ? null : o.kind); const kind = o.kind || (o.from || kept || {}).kind || 'place'; const office = kind === 'bureaux';
    const st = Object.assign({ kind, place: null, label: '', days: [], once: false, day: '', meals: office ? ['midi'] : [], gives: null, paid: null, fee: '', who: '', people: '', rotate: false, note: '' }, kept);
    if (o.from) { const f = o.from; Object.assign(st, { place: { name: f.label, city: f.city, lat: f.lat, lng: f.lng }, label: f.label, days: f.days.slice(), once: !!f.on_day, meals: f.meals.slice(), gives: f.gives.slice(), paid: !!f.fee, fee: f.fee, who: f.who, people: f.people || '', rotate: f.rotate, note: f.note }); }
    if (st.day && st.day < today()) st.day = '';
    const err = h('div', { class: 'err' }); const boxes = {}; const box = (k) => (boxes[k] = h('div'));
    const multi = (k, opts, list, set) => boxes[k].replaceChildren(ui.chipRow(opts, list, set, { wrap: true })); const flip = (l, v) => (l.includes(v) ? l.filter((x) => x !== v) : l.concat(v));
    const draw = {
      place() {
        if (!st.place) { const sb = U.geoSearchBox((x) => { st.place = { name: x.name, city: x.city || x.name, lat: x.lat, lng: x.lng }; st.label = x.name; draw.place(); }, { placeholder: office ? 'Adresse, zone d’activité ou ville' : 'Adresse, place ou ville' }); boxes.place.replaceChildren(sb.el); return; }
        boxes.place.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'row gap12' }, icon('pin', 20), h('div', { class: 'grow bold' }, st.place.city), link('Changer', () => { st.place = null; draw.place(); })),
          h('div', { class: 'mt12' }, ui.field('Nom du lieu', h('input', { class: 'inp', maxlength: '100', value: st.label, placeholder: office ? 'ZA de Kerpont' : 'Parking de la mairie', onInput: (e) => { st.label = e.target.value; } })))));
      },
      when() {
        const opts = office ? WEEK.slice(0, 5) : WEEK; const days = ui.chipRow(opts, st.days, (v) => { st.days = flip(st.days, v); draw.when(); }, { wrap: true });
        if (office) return boxes.when.replaceChildren(days);
        boxes.when.replaceChildren(ui.chipRow([{ value: false, label: 'Chaque semaine' }, { value: true, label: 'Un seul jour' }], st.once, (v) => { st.once = v; draw.when(); }, { wrap: true }),
          h('div', { class: 'mt12' }, st.once ? h('input', { class: 'inp', type: 'date', min: today(), value: st.day, 'aria-label': 'Date', onInput: (e) => { st.day = e.target.value; } }) : days));
      },
      meals() { multi('meals', MEALS, st.meals, (v) => { st.meals = flip(st.meals, v); draw.meals(); }); },
      gives() { multi('gives', GIVES, st.gives ? (st.gives.length ? st.gives : ['']) : [], (v) => { st.gives = v ? flip(st.gives || [], v) : []; draw.gives(); }); },
      fee() {
        boxes.fee.replaceChildren(ui.chipRow([{ value: false, label: 'Gratuit' }, { value: true, label: 'Redevance' }], st.paid, (v) => { st.paid = v; draw.fee(); }, { wrap: true }),
          ...(st.paid ? [h('input', { class: 'inp mt12', maxlength: '60', value: st.fee, placeholder: 'Ex. 15 € par service', 'aria-label': 'Montant de la redevance', onInput: (e) => { st.fee = e.target.value; } })] : []));
      },
    };
    function check() {
      if (!st.place) return 'Choisissez le lieu dans la liste.'; if (st.label.trim().length < 2) return 'Donnez un nom au lieu.';
      if (!office && st.once) { if (!st.day) return 'Choisissez la date.'; if (st.day < today()) return 'Choisissez une date à venir.'; } else if (!st.days.length) return 'Choisissez au moins un jour.';
      if (!st.meals.length) return 'Choisissez midi ou soir.'; if (office && !(Number(st.people) >= 1)) return 'Indiquez à peu près le nombre de salariés.';
      if (!office) { if (!st.gives) return 'Dites ce qui est fourni, ou « Rien ».'; if (st.paid == null) return 'Dites si la place est gratuite.'; if (st.paid && !st.fee.trim()) return 'Indiquez le montant de la redevance.'; if (st.who.trim().length < 2) return 'Dites qui propose cette place.'; }
      return '';
    }
    const payload = () => ({ kind, label: st.label.trim(), city: st.place.city, lat: st.place.lat, lng: st.place.lng, days: !office && st.once ? [] : st.days, on_day: !office && st.once ? st.day : null, meals: st.meals, gives: office ? [] : st.gives, fee: !office && st.paid ? st.fee.trim() : '',
      who: office ? '' : st.who.trim(), people: office ? Math.round(Number(st.people)) : null, rotate: office && st.rotate && st.days.length > 1, note: st.note.trim() });
    let sent = false;
    const go = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => {
      err.textContent = check(); if (err.textContent) { err.scrollIntoView({ block: 'center' }); return; } saveDraft(st);
      if (!App.user()) return U.askAccount(office ? 'publier votre demande' : 'proposer un emplacement', { kind: 'spot' });
      go.disabled = true; try { const s = await store().spotCreate(payload()); sent = true; saveDraft(null); App.popAll(); if (App.tabs && App.tabs.events) App.setTab('events'); S.openMySpot(s.id); ui.toast(office ? 'Demande publiée' : 'Emplacement publié', 'ok'); } finally { go.disabled = false; } }) }, office ? 'Publier la demande' : 'Proposer');
    const sec = (t) => h('div', { class: 'sec' }, t);
    const body = h('div', { class: 'scroll pad' }, h('p', { class: 'muted small', style: { margin: '4px 0 0' } }, office ? 'Un food truck chaque semaine près de votre entreprise ou dans votre zone d’activité.' : 'Une place libre pour un food truck : mairie, commerce, camping, entreprise.'),
      sec('Lieu'), box('place'), sec(office ? 'Jours' : 'Quand'), box('when'), h('div', { class: 'mt12' }, office ? sec('Midi ou soir') : null, box('meals')),
      ...(office ? [sec('Salariés sur place'), h('input', { class: 'inp', type: 'number', min: '1', max: '100000', inputmode: 'numeric', value: st.people, placeholder: 'Environ 200', 'aria-label': 'Salariés sur place, environ', onInput: (e) => { st.people = e.target.value; } }),
        h('div', { class: 'card row gap12 mt16' }, h('span', { class: 'grow' }, 'Une cuisine différente chaque jour'), ui.toggle(st.rotate, (v) => { st.rotate = v; }))]
        : [sec('Ce qui est fourni'), box('gives'), sec('Conditions'), box('fee'), sec('Qui propose'), h('input', { class: 'inp', maxlength: '80', value: st.who, placeholder: 'Mairie de Noyal-Pontivy', 'aria-label': 'Qui propose', onInput: (e) => { st.who = e.target.value; } })]),
      h('div', { class: 'mt16' }, ui.field('Message (facultatif)', h('textarea', { class: 'inp', rows: '3', maxlength: '300', placeholder: office ? 'Où se garer, horaires de pause…' : 'Accès, horaires, taille de la place…', onInput: (e) => { st.note = e.target.value; } }, st.note))),
      h('div', { class: 'tiny muted' }, office ? 'La demande arrive aux food trucks qui ont choisi « Au pied des bureaux » et qui viennent jusqu’à vous. Votre e-mail n’est jamais montré.' : 'Les food trucks de la région voient cette place et se signalent. Vous choisissez. Votre e-mail n’est jamais montré.'),
      err, h('div', { class: 'mt12' }, go), foot());
    draw.place(); draw.when(); draw.meals(); if (!office) { draw.gives(); draw.fee(); }
    return page(office ? 'Au pied des bureaux' : 'Proposer un emplacement', body, { destroy: () => { if (!sent && !o.from && (st.place || st.days.length || st.people || st.who)) saveDraft(st); } });
  };

  /* ========================================================== mes emplacements */
  const stateOf = (s) => (chosen(s) ? ['Trouvé', 'open'] : ended(s) ? ['Terminée', ''] : waiting(s) ? [plural(waiting(s), 'intéressé'), 'open'] : ['En ligne', 'soon']);
  const row = (s) => h('button', { class: 'fid-carte', type: 'button', onClick: () => S.openMySpot(s.id) }, icon('pin', 20), h('span', { class: 'grow' }, h('b', null, s.label), h('span', { class: 'small muted', style: { display: 'block' } }, (s.kind === 'bureaux' ? 'Au pied des bureaux · ' : '') + U.spotWhen(s))), h('span', { class: 'tag ' + stateOf(s)[1] }, stateOf(s)[0]), icon('right', 18));
  /** Lignes ajoutées à « Mes événements » dans l'onglet Événements. */
  U.mySpotRows = () => (live() ? (store().spotsKept() || []).filter((s) => !ended(s)).map(row) : []);
  U.loadMySpots = (then) => { if (live() && App.user()) store().mySpots().then(then).catch(() => {}); };
  S.openMySpots = function () {
    const body = h('div', { class: 'scroll pad' }); let failed = false;
    const build = () => { const l = store().spotsKept(); if (!l && !failed) return body.replaceChildren(spinner('Chargement…')); if (!l || !l.length) return body.replaceChildren(ui.empty('🪧', l ? 'Aucun emplacement' : 'Connexion impossible', l ? 'Mairie, commerce, entreprise : proposez une place à un food truck.' : 'Vérifiez votre connexion, puis revenez sur cet écran.', l ? h('button', { class: 'btn primary', onClick: () => S.openSpotForm({ kind: 'place' }) }, 'Proposer un emplacement') : null)); body.replaceChildren(h('div', { class: 'list mt8' }, l.map(row)), h('button', { class: 'btn block mt16', type: 'button', onClick: () => S.openSpotForm({ kind: 'place' }) }, icon('plus', 18), 'Nouvelle annonce'), foot()); };
    return page('Mes emplacements', body, { refresh: build, onMount: () => { build(); store().mySpots(true).then(build).catch(() => { failed = true; build(); }); } });
  };
  const REP = { interested: ['Intéressé', 'soon'], chosen: ['Choisi', 'open'], refused: ['Non retenu', ''] };
  S.openMySpot = function (id) {
    const body = h('div', { class: 'scroll pad' }); let timer = 0; let sig = ''; const get = () => (store().spotsKept() || []).find((s) => s.id === id);
    const act = (fn) => App.guard(async (...a) => { await fn(...a); sig = ''; build(); });
    const fiche = App.guard(async (r) => { if (store().getTruck(r.truck_id)) return S.openFiche(r.truck_id); const t = await store().fetchTruck(r.truck_id); if (t) S.openFiche(t.id); });
    const chat = App.guard(async (r) => S.openConversation(await store().spotChat(id, r.truck_id)));
    const pick = act(async (r) => { if (!(await ui.confirmDialog({ title: 'Choisir ' + r.name + ' ?', text: r.name + ' sera prévenu. Mettez-vous d’accord sur la date de début dans la discussion.', okLabel: 'Choisir', cancelLabel: 'Retour' }))) return; await store().spotChoose(id, r.truck_id, true); ui.toast(r.name + ' est prévenu', 'ok'); });
    const drop = act(async (r) => { if (!(await ui.confirmDialog({ title: r.status === 'chosen' ? 'Annuler ce choix ?' : 'Ne pas retenir ' + r.name + ' ?', text: r.name + ' sera prévenu.', okLabel: r.status === 'chosen' ? 'Annuler ce choix' : 'Ne pas retenir', cancelLabel: 'Retour', danger: true }))) return; await store().spotChoose(id, r.truck_id, false); });
    const close = act(async (s) => { if (!(await ui.confirmDialog({ title: 'Fermer cette annonce ?', text: 'Les food trucks ne la verront plus.' + (waiting(s) ? ' Ceux qui attendent une réponse seront prévenus.' : ''), okLabel: 'Fermer l’annonce', cancelLabel: 'Garder', danger: true }))) return; await store().spotClose(id); ui.toast('Annonce fermée'); });
    const reply = (s, r) => h('div', { class: 'card' + (r.status === 'chosen' ? ' tint' : '') }, h('div', { class: 'row gap12' }, ui.avatar(r), h('div', { class: 'grow' }, h('b', null, r.name), h('div', { class: 'small muted' }, (r.cuisines || []).join(', '))), h('span', { class: 'tag ' + REP[r.status][1] }, REP[r.status][0])),
      r.message ? h('div', { class: 'bubble mt8' }, r.message) : null, r.status === 'refused' ? null : h('div', { class: 'row gap8 mt12' }, h('button', { class: 'btn grow', type: 'button', onClick: () => chat(r) }, icon('send', 18), 'Discuter'), r.status === 'interested' ? h('button', { class: 'btn primary grow', type: 'button', onClick: () => pick(r) }, 'Choisir') : null),
      h('div', { class: 'row gap16 mt8', style: { justifyContent: 'center' } }, link('Voir la fiche', () => fiche(r)), r.status === 'refused' ? (ended(s) ? null : link('Choisir finalement', () => pick(r))) : link(r.status === 'chosen' ? 'Annuler ce choix' : 'Ne pas retenir', () => drop(r), { color: 'var(--mu)' })));
    function build() {
      const s = get(); if (!s) return body.replaceChildren(spinner('Chargement…')); const k = JSON.stringify(s); if (k === sig) return; sig = k; const keep = body.scrollTop; const over = ended(s); const office = s.kind === 'bureaux';
      body.replaceChildren(...[h('div', { class: 'card mt8' }, h('div', { class: 'row gap8' }, h('b', { class: 'grow' }, s.label), h('span', { class: 'tag ' + (over ? '' : 'open') }, over ? 'Terminée' : 'En ligne')), h('div', { class: 'small muted mt4' }, [s.city, office ? 'environ ' + nb(s.people) + ' personnes' : null].filter(Boolean).join(' · ')),
        h('div', { class: 'small mt4' }, U.spotWhen(s) + (office ? '' : ' · ' + U.spotTerms(s))), s.rotate ? h('div', { class: 'small' }, 'Une cuisine différente chaque jour') : null, s.note ? h('div', { class: 'small mt8', style: { whiteSpace: 'pre-wrap' } }, s.note) : null, over ? null : h('div', { class: 'tiny muted mt8' }, 'Visible jusqu’au ' + C.fmtDayShort(s.until))),
      h('div', { class: 'sec' }, 'Food trucks intéressés'), s.replies.length ? h('div', { class: 'list' }, s.replies.map((r) => reply(s, r))) : h('div', { class: 'card small muted' }, over ? 'Aucun food truck ne s’est signalé.' : 'Personne pour le moment. Vous recevrez une alerte dès qu’un food truck se signale.'),
      !over && s.replies.length > 1 && (s.rotate || s.days.length > 1) ? h('div', { class: 'tiny muted mt8' }, 'Vous pouvez en choisir plusieurs, un par jour par exemple.') : null,
      over ? h('button', { class: 'btn block mt16', type: 'button', onClick: () => S.openSpotForm({ kind: s.kind, from: s }) }, 'Proposer à nouveau') : h('div', { class: 'center mt24' }, link('Fermer cette annonce', () => close(s), { color: 'var(--mu)' })), foot()].filter(Boolean)); body.scrollTop = keep;
    }
    const load = () => store().mySpots(true).then(() => { if (get()) build(); else { App.pop(); ui.toast('Annonce introuvable.', 'err'); } }).catch(() => {});
    return page('Mon emplacement', body, { refresh: build, onMount: () => { build(); load(); timer = setInterval(() => { if (!document.hidden) load(); }, 20000); }, destroy: () => clearInterval(timer) });
  };

  /* ========================================================== administration : demandes publiées et emplacements (A1, A5) */
  const teamSent = (e) => e.quotes.filter((q) => q.origin === 'team').length; const offers = (e) => e.quotes.filter((q) => q.status === 'offered').length;
  /** Une demande attend l'équipe tant que personne n'a répondu et que rien n'a été proposé. */
  U.requestTodo = (e) => !teamSent(e) && !offers(e);
  const reqTag = (e) => (offers(e) ? [plural(offers(e), 'devis').replace('deviss', 'devis'), 'open'] : teamSent(e) ? ['Proposé à ' + teamSent(e), 'open'] : ['À proposer', 'soon']);
  const testTag = (x) => (x.test ? h('span', { class: 'tag' }, 'Test') : null);
  U.adminRequestCards = function (requests, spots, after) {
    const out = []; const again = () => { if (after) after(); };
    if (requests && requests.length) out.push(h('div', { class: 'sec' }, 'Demandes d’événements'), h('div', { class: 'list' }, requests.map((e) => h('button', { class: 'fid-carte', type: 'button', onClick: () => S.openAdminRequest(e, again) }, icon('calendar', 20),
      h('span', { class: 'grow' }, h('b', null, U.eventHeadline(e)), h('span', { class: 'small muted', style: { display: 'block' } }, [e.city, plural(e.guests, 'personne'), e.who].filter(Boolean).join(' · '))), testTag(e), h('span', { class: 'tag ' + reqTag(e)[1] }, reqTag(e)[0]), icon('right', 18)))));
    if (spots && spots.length) out.push(h('div', { class: 'sec' }, 'Emplacements proposés'), h('div', { class: 'list' }, h('button', { class: 'fid-carte', type: 'button', onClick: () => S.openAdminSpots(spots, again) }, icon('pin', 20), h('span', { class: 'grow' }, h('b', null, plural(spots.length, 'annonce') + ' en ligne'), h('span', { class: 'small muted', style: { display: 'block' } }, 'Mairies, commerces, entreprises')), icon('right', 18))));
    return out;
  };
  const DAY = { free: 'libre', service: 'service prévu ce jour-là', event: 'déjà pris', closed: 'en congés' }; const QS = { asked: 'déjà proposé', offered: 'devis envoyé', accepted: 'choisi', refused: 'non retenu', declined: 'pas disponible' };
  S.openAdminRequest = function (e, after) {
    const sel = new Set(); let list = null; let failed = ''; const body = h('div', { class: 'scroll pad' });
    const go = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => {
      const ids = [...sel]; go.disabled = true; let done = 0;
      try { for (const id of ids) { await store().adminSuggest(e.id, id); sel.delete(id); done++; } ui.toast('Invitation envoyée à ' + plural(done, 'food truck'), 'ok'); } finally { await load(); if (after) after(); } }) }); const bottom = h('div', { class: 'bottom-bar' }, go);
    const row = (t) => { const no = !!t.asked || t.state === 'event' || t.state === 'closed'; const on = sel.has(t.id);
      return h('button', { class: 'fid-carte priv' + (on ? ' on' : ''), type: 'button', role: 'checkbox', 'aria-checked': String(on), disabled: no, style: no ? { opacity: '.6' } : {}, onClick: () => { if (on) sel.delete(t.id); else sel.add(t.id); draw(); } }, h('span', { class: 'coche' + (on ? ' on' : '') }, on ? icon('check', 16) : null), ui.avatar(t),
        h('span', { class: 'grow' }, h('b', null, t.name), h('span', { class: 'small muted', style: { display: 'block' } }, 'à ' + t.km + ' km, vient jusqu’à ' + t.radius + ' km · ' + (t.asked ? QS[t.asked] : DAY[t.state])))); };
    function draw() {
      go.disabled = !sel.size; go.textContent = sel.size ? 'Envoyer à ' + plural(sel.size, 'food truck') : 'Cochez un food truck'; bottom.style.display = list && list.some((t) => !t.asked && (t.state === 'free' || t.state === 'service')) ? '' : 'none'; const keep = body.scrollTop;
      body.replaceChildren(...[h('div', { class: 'card mt8' }, h('div', { class: 'row gap8' }, h('b', { class: 'grow' }, U.eventHeadline(e)), testTag(e)), h('div', { class: 'small muted mt4' }, U.eventDetails(e)), h('div', { class: 'small muted' }, [e.who ? 'Demandé par ' + e.who : null, e.until ? 'offres jusqu’au ' + C.fmtDayShort(e.until) : null].filter(Boolean).join(' · ')), e.message ? h('div', { class: 'bubble mt8' }, e.message) : null),
        h('div', { class: 'sec' }, 'Proposer des food trucks'), !list ? (failed ? h('div', { class: 'card small' }, failed) : spinner('Recherche…')) : list.length ? h('div', { class: 'list' }, list.map(row)) : ui.empty('🚚', 'Personne ne vient jusqu’à ' + e.city, 'Aucun food truck privatisable ne se déplace jusque-là pour ce type d’événement et ce nombre de personnes.'), foot()].filter(Boolean)); body.scrollTop = keep;
    }
    const load = () => store().adminEventTrucks(e.id).then((l) => { list = l; failed = ''; draw(); }).catch((x) => { failed = (x && x.message) || 'Connexion impossible.'; draw(); });
    return page('Demande', body, { onMount: () => { draw(); load(); } }, bottom);
  };
  S.openAdminSpots = function (spots, after) {
    let list = spots.slice(); const body = h('div', { class: 'scroll pad' });
    const off = App.guard(async (s) => { if (!(await ui.confirmDialog({ title: 'Retirer cette annonce ?', text: 'Les food trucks ne la verront plus. La personne qui l’a publiée sera prévenue.', okLabel: 'Retirer', cancelLabel: 'Garder', danger: true }))) return; await store().spotClose(s.id); list = list.filter((x) => x.id !== s.id); build(); if (after) after(); ui.toast('Annonce retirée'); });
    const build = () => body.replaceChildren(list.length ? h('div', { class: 'list mt8' }, list.map((s) => h('div', { class: 'card' }, h('div', { class: 'row gap8' }, h('b', { class: 'grow' }, s.label), testTag(s), s.replies.length ? h('span', { class: 'tag open' }, plural(s.replies.length, 'réponse')) : null),
      h('div', { class: 'small muted mt4' }, [s.city, s.kind === 'bureaux' ? 'au pied des bureaux, environ ' + nb(s.people) + ' personnes' : s.who].filter(Boolean).join(' · ')), h('div', { class: 'small mt4' }, U.spotWhen(s) + (s.kind === 'bureaux' ? '' : ' · ' + U.spotTerms(s))), s.note ? h('div', { class: 'bubble mt8' }, s.note) : null, s.replies.length ? h('div', { class: 'small mt8' }, s.replies.map((r) => r.name + (r.status === 'chosen' ? ' (choisi)' : '')).join(', ')) : null,
      h('div', { class: 'row mt12' }, h('span', { class: 'tiny muted grow' }, 'Publiée par ' + (s.by || 'un client') + ' ' + ui.ago(+new Date(s.created_at), store().now())), h('button', { class: 'btn danger sm', type: 'button', onClick: () => off(s) }, 'Retirer'))))) : ui.empty('🪧', 'Aucune annonce en ligne', 'Les places proposées par les mairies, les commerces et les entreprises arriveront ici.'), foot());
    return page('Emplacements proposés', body, { onMount: build });
  };

  /* ========================================================== Compte, alertes */
  U.accountLines.push(async () => { if (!live()) return null; const l = await store().mySpots(); if (!l.length) return null; const n = l.reduce((a, s) => a + waiting(s), 0); return { icon: '🪧', title: 'Mes emplacements', sub: n ? plural(n, 'food truck') + (n > 1 ? ' intéressés' : ' intéressé') : plural(l.length, 'annonce'), badge: n, onClick: () => (l.length === 1 ? S.openMySpot(l[0].id) : S.openMySpots()) }; });
  const ev = U.alertKinds.find((a) => a.k && a.k.includes('quote')); if (ev) { ev.t = 'Mes événements et emplacements'; ev.k = ev.k.concat('spot'); }
  const prevOpen = U.openNotif;
  U.openNotif = function (n) {
    if (n.type === 'spot') { const u = App.user(); const t = n.truckId && store().getTruck(n.truckId); if (u && !(App.mode === 'truck' && t && store().canManage(u.id, t))) { const m = /^spot:([0-9a-fA-F-]{36})/.exec(n.key || ''); if (m) S.openMySpot(m[1]); else S.openMySpots(); return true; } }
    return prevOpen ? prevOpen(n) : false;
  };
})();
