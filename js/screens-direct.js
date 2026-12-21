/* LocalTruck – infos en direct côté client (cahier 3.45, maquettes B1 à B4, B7, B9, C3 à C6, C8, C9 validées le 21/12/2026).
 * Attente donnée par les clients sur place, offre du jour, actus, agenda, points, recherche dans toute la France, filtres vegan et allergies.
 * Règle : au plus une ligne de plus par food truck dans la liste ; le reste n'apparaît que s'il a un contenu. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const now = () => +store().now();
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const openUrl = (url) => MFT.platform.openExternal(url).then((ok) => { if (!ok) ui.toast('Impossible d’ouvrir ce lien.', 'err'); });
  const live = () => !!(store().isCloud && store().directSupported());

  /* ========================================================== liste : une ligne de plus au maximum (B1) */
  /** L'offre du jour, sinon l'attente, sinon « Commande possible » ; null si rien à dire. */
  U.extraLine = function (t, status) {
    const o = C.offerOf(t, now()); if (o) return h('div', { class: 'it-x offre' }, icon('tag', 13), h('span', null, 'Offre du jour : ' + o));
    const w = status === 'open' ? C.waitOf(t, now()) : null; if (w) return h('div', { class: 'it-x' }, icon('clock', 13), h('span', null, C.waitLabel(w.min)));
    if (U.canOrder && U.canOrder(t)) return h('div', { class: 'it-x' }, icon('bag', 13), h('span', null, 'Commande possible'));
    return null;
  };
  /** « ★ Très actif sur LocalTruck » : un bloc à part, en haut. S'il y en a plusieurs, un différent chaque jour ; la liste garde son ordre. */
  U.vedetteBlock = function (results, onOpen) {
    const l = results.filter((r) => r.truck.veryActive && !r.suspect).sort((a, b) => (a.truck.id < b.truck.id ? -1 : 1)); if (!l.length) return null;
    const r = l[Math.floor(now() / 86400000) % l.length];
    return h('button', { class: 'vedette', type: 'button', onClick: () => onOpen(r.truck.id) }, ui.avatar(r.truck),
      h('span', { class: 'grow' }, h('span', { class: 'v-t' }, '★ Très actif sur LocalTruck'), h('b', { class: 'ell' }, r.truck.name), h('span', { class: 'small muted ell' }, U.statusLine(r) + (r.dist != null ? ' · ' + C.fmtDist(r.dist) : ''))), icon('right', 18));
  };

  /* ========================================================== fiche : attente, vu sur place (C5) */
  U.liveInfo = function (t, status) {
    const w = status === 'open' ? C.waitOf(t, now()) : null; if (!w) return null;
    return h('div', { class: 'live-info' }, h('span', null, icon('clock', 15), C.waitLabel(w.min)), h('span', { class: 'muted' }, icon('eye', 15), C.seenLabel(w.at, now())));
  };
  U.offerCard = function (t) { const o = C.offerOf(t, now()); return o ? h('div', { class: 'offre-card' }, icon('tag', 18), h('div', null, h('b', null, 'Offre du jour · '), o)) : null; };
  U.callButton = function (t, cls) {
    if (!(t.options && t.options.call) || !t.phone) return null; const n = String(t.phone).replace(/[^\d+]/g, ''); if (n.length < 6) return null;
    return h('a', { class: 'btn ' + (cls || ''), href: 'tel:' + n, 'aria-label': 'Appeler ' + t.name, onClick: () => {} }, icon('phone'), 'Appeler');
  };
  U.googleLink = function (t) {
    const g = t.options && t.options.google; if (!g || !/^https:\/\//.test(g)) return null;
    return h('div', { class: 'mt12 small' }, h('span', { class: 'link', role: 'link', tabindex: '0', onClick: () => openUrl(g) }, 'Voir aussi les avis Google ›'));
  };
  U.trustTag = function (day, s) { const k = C.slotTrust(day, s); return h('span', { class: 'tag trust ' + k, title: k === 'unsure' ? 'D’après sa semaine habituelle' : '' }, C.TRUST_LABEL[k]); };

  /* ========================================================== « Vous êtes sur place ? » (B2) : la position reste sur l'appareil */
  const NEAR_KM = 0.15, ASK_KEY = 'lt.surplace'; let here = null;
  const asked = () => { try { const o = JSON.parse(localStorage.getItem(ASK_KEY) || '[]'); return Array.isArray(o) ? o : []; } catch (e) { return []; } };
  const setAsked = (k) => { try { localStorage.setItem(ASK_KEY, JSON.stringify([k].concat(asked().filter((x) => x !== k)).slice(0, 40))); } catch (e) { /* rien */ } };
  const lastPos = () => { const p = App.pos && App.pos.source === 'gps' ? { lat: App.pos.lat, lng: App.pos.lng, at: App.pos.at || 0 } : null; return here && (!p || here.at > p.at) ? here : p; };
  /** À l'ouverture d'une fiche : position rafraîchie si elle date (seulement si la localisation est déjà acceptée). */
  U.refreshHere = function (t, done) {
    const sum = store().summary(t); const p = lastPos(); if (!p || !sum || sum.status !== 'open' || !live() || Date.now() - p.at < 180000) return;
    if (C.haversine(p.lat, p.lng, sum.slot.place.lat, sum.slot.place.lng) > 60) return;
    App.locate().then((x) => { here = { lat: x.lat, lng: x.lng, at: Date.now() }; done(); }).catch(() => {});
  };
  /** La question, une seule fois par service. o.sure : code QR scanné sur le camion, pas besoin de la position. */
  U.onSiteCard = function (t, o) {
    o = o || {}; const u = App.user(); if (!u || !live() || store().canManage(u.id, t) || (u.role === 'admin' && App.mode === 'admin')) return null;
    const sum = store().summary(t); if (!sum || sum.status !== 'open') return null;
    const p = lastPos(); const near = p && Date.now() - p.at < 600000 && C.haversine(p.lat, p.lng, sum.slot.place.lat, sum.slot.place.lng) <= NEAR_KM;
    if (!near && !o.sure) return null;
    const k = [t.id, sum.key, sum.slot.start].join('|'); if (asked().includes(k)) return null;
    const card = h('div', { class: 'card tint surplace' });
    const close = () => { setAsked(k); card.remove(); };
    const answer = (m) => App.guard(async () => {
      try { const pts = await store().reportWait(t.id, m); setAsked(k); card.remove(); ui.toast('Merci !' + (pts ? ' +' + pts + ' points' : ''), 'ok'); }
      catch (e) { close(); throw e; }
    });
    card.append(h('div', { class: 'bold' }, 'Vous êtes sur place ?'), h('div', { class: 'small muted mt4' }, 'Combien de temps d’attente ? Ça aide les autres (+10 points).'),
      h('div', { class: 'sp-choix' }, [[0, 'Aucune'], [10, '~10 min'], [20, '~20 min'], [30, 'Plus']].map(([m, l]) => h('button', { class: 'btn sm', type: 'button', onClick: answer(m) }, l))),
      h('button', { class: 'link small', type: 'button', onClick: close }, 'Pas maintenant'));
    return card;
  };

  /* ========================================================== ajouter à mon agenda (B4) */
  const webcal = (url) => url.replace(/^https:/, 'webcal:');
  const slotText = (key, s) => { const d = C.parseKey(key); return C.fmtDayLong(key).replace(/^./, (c) => c.toUpperCase()) + ' · ' + C.fmtHours(s) + (s.place && s.place.name ? ' · ' + s.place.name : '') + (d ? '' : ''); };
  /** Toutes les façons d'ajouter une adresse d'agenda. */
  function subscribe(url, kind) {
    if (kind === 'google') return openUrl('https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal(url)));
    if (MFT.platform.isAndroidApp || /android/i.test(navigator.userAgent) || MFT.platform.isElectron) return openUrl(url);      // Android n'a pas d'abonnement d'agenda : le fichier s'ouvre
    location.href = webcal(url); return Promise.resolve();
  }
  const withButtons = (go) => h('div', null, h('div', { class: 'lbl mt16' }, 'Avec'), h('div', { class: 'row gap8 mt8' },
    h('button', { class: 'btn primary grow', type: 'button', onClick: App.guard(() => go('google')) }, 'Google Agenda'), h('button', { class: 'btn grow', type: 'button', onClick: App.guard(() => go('ics')) }, 'Apple / Outlook')));
  const radio = (on, title, sub, fn) => h('button', { class: 'when-choice' + (on ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(on), onClick: fn }, h('i', { class: 'r', 'aria-hidden': 'true' }), h('span', { class: 'grow col' }, h('b', null, title), h('span', { class: 'small muted' }, sub)));
  const copyLink = (get) => h('div', { class: 'center small mt16' }, h('span', { class: 'link', role: 'button', tabindex: '0', onClick: App.guard(async () => { ui.toast(await MFT.platform.copy(await get()) ? 'Adresse copiée : collez-la dans votre agenda' : 'Copie impossible', 'ok'); }) }, 'Copier l’adresse de l’agenda'));
  U.openAgendaSheet = function (t, slotKey) {
    const list = store().weekPlaces(t).filter((p) => !p.slot.cancelled); if (!list.length) return ui.toast('Ce food truck n’a rien annoncé pour les 7 prochains jours.');
    const all = live() && t.slug && !t.demo; let i = Math.max(0, list.findIndex((p) => p.key === slotKey)); let mode = 'one'; const body = h('div', null);
    const url = () => store().agendaUrl({ slug: t.slug });
    const go = (kind) => {
      const p = list[i];
      if (mode === 'all') return subscribe(url(), kind);
      if (kind === 'google') return openUrl(C.gcalUrl(t, p.key, p.slot));
      if (!all) { ui.toast('Disponible avec la connexion au service en ligne.'); return null; }
      return openUrl(store().agendaUrl({ slug: t.slug, day: p.key, slot: p.slot.start }));
    };
    const draw = () => body.replaceChildren(h('div', { class: 'col gap8', role: 'radiogroup', 'aria-label': 'Que voulez-vous ajouter ?' },
      radio(mode === 'one', 'Ce créneau seulement', slotText(list[i].key, list[i].slot), () => { mode = 'one'; draw(); }),
      mode === 'one' && list.length > 1 ? h('div', { class: 'when-days' }, list.map((p, k) => h('button', { class: 'chip' + (k === i ? ' on' : ''), type: 'button', onClick: () => { i = k; draw(); } }, U.dayWord(p.key) + ' ' + C.fmtHM(p.slot.start)))) : null,
      all ? radio(mode === 'all', 'Tout le planning de ' + t.name, 'Se met à jour tout seul', () => { mode = 'all'; draw(); }) : null),
      withButtons(go),
      mode === 'all' ? h('div', { class: 'tiny muted mt12' }, 'Votre agenda relit le planning quelques fois par jour. Avant de vous déplacer, regardez la fiche : elle est en direct.') : null,
      mode === 'all' ? copyLink(async () => url()) : null);
    draw(); ui.openSheet('Ajouter à mon agenda', body);
  };
  /** Depuis Favoris : un agenda avec tous mes food trucks. L'adresse est secrète ; on peut en changer. */
  U.openFavAgendaSheet = App.guard(async function () {
    let key = await store().agendaKey(); const url = () => store().agendaUrl({ key });
    let sh; sh = ui.openSheet('Mes favoris dans mon agenda', h('div', null,
      h('div', { class: 'small muted' }, 'Tous les créneaux de vos food trucks suivis, dans votre agenda. Il se met à jour tout seul quand vous suivez un nouveau food truck ou quand un planning change.'),
      withButtons((kind) => subscribe(url(), kind)),
      h('div', { class: 'tiny muted mt12' }, 'Votre agenda relit les plannings quelques fois par jour. Avant de vous déplacer, regardez la fiche : elle est en direct.'),
      copyLink(async () => url()),
      h('div', { class: 'center small mt12' }, h('span', { class: 'link', style: { color: 'var(--mu)' }, role: 'button', tabindex: '0', onClick: App.guard(async () => {
        if (!(await ui.confirmDialog({ title: 'Changer l’adresse de mon agenda ?', text: 'Utile si vous avez donné cette adresse par erreur. L’agenda déjà ajouté ne se mettra plus à jour : il faudra l’ajouter de nouveau.', okLabel: 'Changer l’adresse' }))) return;
        key = await store().agendaKey(true); sh.close(); ui.toast('Adresse changée', 'ok'); }) }, 'Changer l’adresse'))));
  });

  /* ========================================================== favoris : actus de mes food trucks (C8) */
  const NEWS_ICON = { offer: 'tag', news: 'truck', closure: 'moon', other: 'send' };
  U.newsCard = function () {
    const all = store().favoriteNews().filter((n) => !(n.kind === 'offer' && n.until && n.until < now())); if (!all.length) return null;
    const row = (n) => { const t = store().getTruck(n.truckId); if (!t) return null;
      return h('button', { class: 'actu', type: 'button', onClick: () => S.openFiche(t.id) }, h('span', { class: 'ic' }, icon(NEWS_ICON[n.kind] || 'send', 16)),
        h('span', { class: 'grow' }, h('span', { class: 'tiny muted' }, h('b', null, t.name), ' · ' + ui.ago(n.at)), h('span', { class: 'small', style: { display: 'block' } }, n.kind === 'offer' ? 'Offre du jour : ' + n.body : n.body))); };
    const rows = all.map(row).filter(Boolean); if (!rows.length) return null;
    return h('div', null, h('div', { class: 'sec' }, h('span', null, 'Actus de mes food trucks'), rows.length > 3 ? h('span', { class: 'link', style: { textTransform: 'none', letterSpacing: 0, fontSize: '13px' }, onClick: () => ui.openSheet('Actus de mes food trucks', h('div', { class: 'actus' }, all.map(row).filter(Boolean))) }, 'Tout voir') : null),
      h('div', { class: 'card actus' }, rows.slice(0, 3)));
  };

  /* ========================================================== mes points (B7) */
  const WAYS = [['Donner l’attente sur place', 10], ['« Il n’était pas là ? » confirmé', 10], ['Un food truck manquant ajouté', 30], ['Un avis publié', 5]];
  const PT_KIND = { wait: 'Attente donnée sur place', absence: 'Absence confirmée', missing: 'Food truck manquant ajouté', review: 'Avis publié' };
  S.openPoints = function () {
    const body = h('div', { class: 'scroll pad' }); let v = null;
    function build() {
      if (!v) { body.replaceChildren(h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' Chargement…')); return; }
      const l = C.levelInfo(v.total); const from = C.LEVELS[l.index].from; const pct = l.next ? Math.round(100 * (l.total - from) / (l.total + l.missing - from)) : 100;
      body.replaceChildren(h('div', { class: 'card center', style: { padding: '22px 16px' } }, h('div', { class: 'pts-n' }, String(l.total)), h('div', { class: 'small' }, (l.total > 1 ? 'points' : 'point') + ' · niveau ', h('b', null, l.name)),
        h('div', { class: 'vd-bar mt12' }, h('i', { style: { width: pct + '%' } })), h('div', { class: 'small muted mt8' }, l.next ? 'Encore ' + plural(l.missing, 'point') + ' pour ' + l.next : 'Niveau le plus haut. Merci !')),
        h('div', { class: 'sec' }, 'Comment gagner des points'), h('div', { class: 'card' }, WAYS.map(([t, n]) => h('div', { class: 'setting' }, h('div', { class: 'grow small' }, t), h('b', { style: { color: 'var(--gr-tx)' } }, '+' + n)))),
        h('div', { class: 'sec' }, 'Niveaux'), h('div', { class: 'card' }, h('div', { class: 'pts-niv' }, C.LEVELS.map((x, i) => h('span', { class: i <= l.index ? 'on' : '' }, h('b', null, x.name), h('small', null, 'dès ' + x.from + ' points')))),
          h('div', { class: 'tiny muted mt12' }, 'Votre niveau s’affiche à côté de votre nom sur vos avis. Les points remercient vos coups de main : ils ne s’achètent pas et ne donnent pas de cadeau.')),
        v.last.length ? h('div', { class: 'sec' }, 'Derniers points') : null,
        v.last.length ? h('div', { class: 'card' }, v.last.map((x) => h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'small' }, PT_KIND[x.kind] || 'Coup de main'), h('div', { class: 'tiny muted' }, ui.ago(x.at))), h('b', { class: 'small' }, '+' + x.points)))) : null,
        h('div', { style: { height: '24px' } }));
    }
    App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Mes points')), body), refresh: () => {}, onMount: () => { build(); store().myPoints(true).then((x) => { v = x || { total: 0, level: 0, last: [] }; build(); }).catch((e) => { ui.toast((e && e.message) || 'Points indisponibles.', 'err'); App.pop(); }); } });
  };
  U.levelTag = (r) => (r.level > 0 ? h('span', { class: 'tag niveau' }, C.levelName(r.level)) : null);

  /* ========================================================== Compte : mes affaires (C9) : une ligne n'apparaît que si elle a un contenu */
  /** Chaque ligne : une fonction qui rend (tout de suite ou plus tard) { icon, title, sub, onClick } ou null. */
  U.accountLines = [async () => { const v = await store().myPoints(); return v && v.total > 0 ? { icon: '🏅', title: 'Mes points', sub: plural(v.total, 'point') + ' · ' + C.levelInfo(v.total).name, onClick: () => S.openPoints() } : null; }];
  let linesKept = { uid: null, l: [] };
  U.myThings = function () {
    const u = App.user(); const host = h('div'); if (!u || !live()) return host;
    const paint = (l) => host.replaceChildren(...(l.length ? [h('div', { class: 'card adm-menu mes-lignes' }, l.map((x) => h('button', { type: 'button', onClick: x.onClick }, h('span', { class: 'ic', 'aria-hidden': 'true' }, x.icon), h('span', { class: 'g' }, h('b', null, x.title), h('span', { class: 'm' }, x.sub)), x.badge ? h('span', { class: 'nb' }, String(x.badge)) : null, h('span', { class: 'chev' }, icon('right', 18)))))] : []));
    if (linesKept.uid === u.id) paint(linesKept.l);
    Promise.all(U.accountLines.map((f) => Promise.resolve().then(f).catch(() => null))).then((r) => { linesKept = { uid: u.id, l: r.filter(Boolean) }; paint(linesKept.l); });
    return host;
  };

  /* ========================================================== chaque sorte d'alerte peut être coupée (B9) */
  U.alertKinds = [
    { t: 'Lieu, retard, annulation', s: 'Et quand un favori ouvre ou change son planning', k: ['live', 'moved', 'delay', 'cancel', 'planning'] },
    { t: 'Ruptures', s: 'Un plat épuisé chez un favori', k: ['stock'] },
    { t: 'Offres du jour', s: 'Chez mes favoris', k: ['offer'] },
    { t: 'Nouvelles et messages', s: 'Nouveautés, congés, messages de mes favoris', k: ['news', 'message'] },
    { t: 'Près de moi', s: 'Un favori tout près, ou un food truck dans ma zone', k: ['proximity', 'zone'] },
    { t: 'Mes points', s: 'Nouveau niveau, remerciements', k: ['points'] },
  ];
  U.openAlertKinds = function () {
    const u = App.user(); const mute = new Set(Array.isArray(u.prefs.mute) ? u.prefs.mute : []);
    const save = () => store().updateUser(u.id, { prefs: { mute: [...mute] } });
    ui.openSheet('Choisir mes alertes', h('div', null, U.alertKinds.filter((x) => !x.when || x.when()).map((x) => h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'bold small' }, x.t), h('div', { class: 'tiny muted' }, x.s)),
      ui.toggle(!x.k.every((k) => mute.has(k)), (v) => { x.k.forEach((k) => (v ? mute.delete(k) : mute.add(k))); save(); }))),
      h('div', { class: 'tiny muted mt12' }, 'Les messages de vos conversations et les alertes de sécurité restent toujours actifs.')));
  };

  /* ========================================================== filtres : régimes et allergies (C4) */
  App.filters.vegan = false; App.filters.glutenFree = false; App.filters.allergies = [];
  U.dietCount = (f) => (f.veg ? 1 : 0) + (f.vegan ? 1 : 0) + (f.glutenFree ? 1 : 0) + ((f.allergies || []).length ? 1 : 0);
  let allergiesOpen = false; const COMMON = ['Arachides', 'Lait', 'Œufs', 'Fruits à coque', 'Soja'];
  U.dietFilter = function (f, changed) {
    const chip = (on, label, fn, ic) => h('button', { class: 'chip' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(!!on), onClick: () => { fn(); changed(); } }, ic ? icon(ic, 16) : null, label);
    const rest = C.ALLERGENS.filter((a) => !COMMON.includes(a)); const wide = allergiesOpen || f.allergies.some((a) => rest.includes(a));
    const al = (a) => chip(f.allergies.includes(a), a, () => { f.allergies = f.allergies.includes(a) ? f.allergies.filter((x) => x !== a) : f.allergies.concat(a); });
    return h('div', null, h('div', { class: 'lbl mt16' }, 'Régime'),
      h('div', { class: 'chips wrap mt8' }, chip(f.veg, 'Végétarien', () => { f.veg = !f.veg; }, 'leaf'), chip(f.vegan, 'Vegan', () => { f.vegan = !f.vegan; }, 'leaf'), chip(f.glutenFree, 'Sans gluten', () => { f.glutenFree = !f.glutenFree; })),
      h('div', { class: 'lbl mt16' }, 'Je suis allergique à…'),
      h('div', { class: 'chips wrap mt8' }, COMMON.map(al), wide ? rest.map(al) : h('button', { class: 'chip', type: 'button', onClick: () => { allergiesOpen = true; changed(); } }, '+ ' + rest.length)),
      C.dietOn(f) ? h('div', { class: 'tiny muted mt8' }, 'Seuls les food trucks qui ont au moins un produit qui convient, d’après ce qu’ils ont déclaré. En cas d’allergie, confirmez toujours avec eux avant de commander.') : null);
  };
  /** Étiquette d'un produit quand un filtre d'allergie est actif. */
  U.dietTag = function (p) {
    if (!C.dietOn(App.filters)) return null; const r = C.productRisks(p, App.filters);
    if (r === null) return h('span', { class: 'tag unv' }, 'Allergènes non déclarés'); return r.length ? h('span', { class: 'tag cancelled' }, 'Contient : ' + r.join(', ').toLowerCase()) : null;
  };

  /* ========================================================== recherche : toute la France (C3) */
  /** Suggestions sous la barre de recherche. o : { input, center(), radius(), onPlace(pl), onDish(texte) }. */
  U.searchSuggest = function (o) {
    const box = h('div', { class: 'results sugg hide', role: 'listbox', 'aria-label': 'Suggestions' }); let timer = 0, seq = 0; let trucks = [], towns = [];
    const hide = () => { seq++; clearTimeout(timer); box.classList.add('hide'); };
    const line = (ic, t, s, fn) => h('button', { type: 'button', role: 'option', onMouseDown: (e) => e.preventDefault(), onClick: () => { hide(); o.input.blur(); fn(); } }, h('span', { class: 'ic' }, icon(ic, 17)), h('span', { class: 'grow' }, h('b', { class: 'ell' }, t), h('small', { class: 'ell' }, s)));
    function dishes(q) {
      const n = C.norm(q); const c = o.center(); if (!c) return 0;
      return store().queryTrucks({ center: c, radiusKm: o.radius(), moment: 'any' }).filter((r) => r.truck.products.some((p) => C.norm(p.name).includes(n)) || r.truck.cuisines.some((x) => C.norm(x).includes(n))).length;
    }
    function draw(q, busy) {
      const kids = []; const nd = dishes(q);
      if (trucks.length) kids.push(h('div', { class: 'lbl' }, 'Food trucks'), ...trucks.slice(0, 5).map((x) => { const t = x.kind === 'truck' ? store().getTruck(x.id) : null; const s = t && store().summary(t);
        return line(x.kind === 'truck' ? 'truck' : 'pin', x.name, [x.cuisine, x.city, s && s.status === 'open' ? 'ouvert' : ''].filter(Boolean).join(' · ') || 'Food truck', () => (x.kind === 'truck' ? S.openFiche(x.id) : S.openListing(x.slug))); }));
      if (towns.length) kids.push(h('div', { class: 'lbl' }, 'Villes'), ...towns.map((p) => line('pin', p.city + (p.postcode ? ' (' + p.postcode + ')' : ''), p.dep || 'France', () => o.onPlace(p))));
      if (nd) kids.push(h('div', { class: 'lbl' }, 'Plats'), line('list', 'Plats et cuisines « ' + q + ' »', plural(nd, 'food truck') + ' autour de moi', () => o.onDish(q)));
      if (!kids.length) kids.push(h('div', { class: 'vide' }, busy ? [h('span', { class: 'spin' }), ' Recherche…'] : 'Rien en France pour « ' + q + ' ».'));
      box.replaceChildren(...kids); box.classList.remove('hide');
    }
    async function run() {
      const q = o.input.value.trim(); if (q.length < 2) return hide(); const my = ++seq; const c = o.center();
      trucks = store().searchLocal(q, c); towns = []; draw(q, true);
      const [a, b] = await Promise.all([store().searchTrucks(q, c).catch(() => trucks), q.length >= 3 && MFT.geo.towns ? MFT.geo.towns(q).catch(() => []) : []]);
      if (my !== seq || document.activeElement !== o.input) return; trucks = a; towns = b; draw(q, false);
    }
    o.input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
    o.input.addEventListener('focus', () => { if (o.input.value.trim().length >= 2) run(); });
    o.input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== o.input) hide(); }, 150));
    o.input.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); else if (e.key === 'Enter') { hide(); o.input.blur(); } });
    return { el: box, hide };
  };
})();
