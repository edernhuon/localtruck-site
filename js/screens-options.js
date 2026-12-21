/* LocalTruck – « Mes options » du food truck (cahier 3.45, maquettes D5, D8, D10, D11, D14, D17 et F2 validées le 21/12/2026).
 * Chaque outil s'allume ici, avec une phrase qui dit à quoi il sert. Tout est éteint au départ. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const T = (id) => store().getTruck(id);
  const opt = (t) => (t && t.options) || {};
  /** Outils en ligne disponibles (base à jour) ? Sinon, rien de nouveau ne s'affiche. */
  const live = (U.proLive = () => !!(store().isCloud && store().proSupported() && store().directSupported()));
  /** Mon droit : 'all', 'service' (service seulement) ou 'scan' (scan seulement). */
  const role = (U.myRole = (t) => (t && store().truckRole ? store().truckRole(t.id) : null) || 'all');
  const plural = (U.plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : ''));
  const screen = (title, body, bottom, more) => App.push(Object.assign({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, title)), body, bottom || null) }, more || {}));

  /* ========================================================== petits éléments communs */
  /** Ligne réglable : − valeur +. steps : valeurs possibles. */
  const stepper = (U.stepRow = function (label, sub, steps, value, fmt, onChange) {
    const val = h('b', { 'aria-live': 'polite' }, fmt(value)); let i = steps.indexOf(value); if (i < 0) { i = steps.findIndex((x) => x >= value); if (i < 0) i = steps.length - 1; }
    const less = h('button', { class: 'icon-btn fill', type: 'button', 'aria-label': label + ' : moins', onClick: () => move(-1) }, icon('minus', 18)); const more = h('button', { class: 'icon-btn fill', type: 'button', 'aria-label': label + ' : plus', onClick: () => move(1) }, icon('plus', 18));
    const paint = () => { val.textContent = fmt(steps[i]); less.disabled = i <= 0; more.disabled = i >= steps.length - 1; };
    function move(d) { i = C.clamp(i + d, 0, steps.length - 1); paint(); onChange(steps[i]); }
    paint(); return h('div', { class: 'setting regl' }, h('div', { class: 'grow' }, h('div', { class: 'bold small' }, label), sub ? h('div', { class: 'tiny muted' }, sub) : null), h('div', { class: 'pas' }, less, val, more));
  });
  const switchRow = (U.switchRow = (label, sub, on, onChange) => h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'bold small' }, label), sub ? h('div', { class: 'tiny muted' }, sub) : null), ui.toggle(!!on, onChange)));
  const choice = (U.choiceRow = (title, sub, on, pick) => h('button', { class: 'when-choice' + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(!!on), onClick: pick }, h('span', { class: 'r' }), h('span', { class: 'grow' }, h('b', null, title), sub ? h('span', { class: 'tiny muted', style: { display: 'block' } }, sub) : null)));
  const range = (a, b, s) => { const l = []; for (let x = a; x <= b; x += s) l.push(x); return l; };

  /* ========================================================== MES OPTIONS (F2) */
  const mem = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('lt.opt.' + k) || 'null'); localStorage.setItem('lt.opt.' + k, JSON.stringify(v)); } catch (e) { /* sans gravité */ } return null; };
  S.openOptions = function (truckId) {
    const body = h('div', { class: 'scroll pad' });
    const set = App.guard(async (key, value, msg) => { try { await store().setTruckOption(truckId, key, value); if (msg) ui.toast(msg, 'ok'); } finally { build(); } });
    /** Une option : le nom ouvre ses réglages (s'il y en a), l'interrupteur l'allume ou l'éteint. */
    const row = (o) => h('div', { class: 'setting opt' }, h('div', { class: 'ic' }, icon(o.ic, 20)),
      o.open && o.on ? h('button', { class: 'grow lien', type: 'button', onClick: o.open }, h('span', { class: 'bold small' }, o.name), h('span', { class: 'tiny muted' }, o.state || o.sub), h('span', { class: 'tiny link' }, 'Régler')) : h('div', { class: 'grow' }, h('div', { class: 'bold small' }, o.name), h('div', { class: 'tiny muted' }, o.on && o.state ? o.state : o.sub)),
      ui.toggle(!!o.on, (v) => o.flip(v)));
    function build() {
      const t = T(truckId); if (!t) return; const o = opt(t); const keep = body.scrollTop; const promo = C.cleanPromo(t.promo);
      const needMenu = (go) => { if (t.products.length) return go(); build(); ui.toast('Ajoutez d’abord vos produits dans « Ma carte ».', 'err', { action: { label: 'Ouvrir', fn: () => { App.popAll(); App.setTab('menu'); } } }); };
      body.replaceChildren(h('p', { class: 'muted small', style: { margin: '4px 0 8px' } }, 'Allumez seulement ce qui vous est utile. Tout le reste est caché.'),
        h('div', { class: 'sec' }, 'Pour vendre'),
        h('div', { class: 'card' },
          row({ ic: 'bag', name: 'Commande à emporter', sub: 'Vos clients commandent et paient au camion', on: o.orders && o.orders.on, state: o.orders && 'Retrait toutes les ' + o.orders.step + ' min · ' + o.orders.max + ' par créneau', open: () => S.openOrderSettings(truckId), flip: (v) => (v ? needMenu(() => { build(); S.openOrderSettings(truckId); }) : set('orders', Object.assign({}, o.orders, { on: false }), 'Commande à emporter éteinte')) }),
          row({ ic: 'star', name: 'Carte de fidélité', sub: 'Un tampon par passage, une récompense', on: !!o.loyalty, state: o.loyalty && o.loyalty.goal + ' tampons : ' + o.loyalty.reward, open: () => S.openLoyaltySettings(truckId), flip: (v) => { if (v) { build(); return S.openLoyaltySettings(truckId); } mem('fid.' + truckId, o.loyalty); set('loyalty', null, 'Carte de fidélité éteinte. Les tampons de vos clients sont gardés.'); } }),
          row({ ic: 'gift', name: 'Réduction LocalTruck', sub: 'Une petite réduction pour ceux qui viennent avec l’appli', on: !!(promo && promo.on), state: promo && C.promoLabel(promo), open: () => S.openPromoSettings(truckId), flip: App.guard(async (v) => { if (v && !promo) { build(); return S.openPromoSettings(truckId); } try { await store().setPromo(App.user().id, truckId, Object.assign({}, promo, { on: v })); ui.toast(v ? 'Réduction réactivée' : 'Réduction en pause', 'ok'); } finally { build(); } }) }),
          row({ ic: 'calendar', name: 'Privatisation et devis', sub: 'Badge « Privatisable », demandes d’événements', on: !!(o.private && o.private.on !== false), state: o.private && 'Jusqu’à ' + o.private.radius + ' km, ' + o.private.max + ' personnes', open: () => S.openPrivateSettings(truckId), flip: (v) => { if (v) { build(); return S.openPrivateSettings(truckId); } set('private', Object.assign({}, o.private, { on: false }), 'Privatisation éteinte'); } })),
        h('div', { class: 'sec' }, 'Pour vos clients'),
        h('div', { class: 'card' },
          row({ ic: 'chat', name: 'Messages des clients', sub: 'Vos clients peuvent vous écrire', on: !!t.chatOn, state: 'Vos clients peuvent vous écrire', flip: App.guard(async (v) => { try { await store().chatSettings(App.user().id, truckId, v); ui.toast(v ? 'Vos clients peuvent vous écrire' : 'Messages des clients éteints', 'ok'); } finally { build(); } }) }),
          row({ ic: 'phone', name: 'Bouton « Appeler »', sub: t.phone ? 'Sur votre fiche : ' + t.phone : 'Ajoutez d’abord votre téléphone dans votre fiche', on: !!o.call && !!t.phone, flip: (v) => { if (v && !t.phone) { build(); return ui.toast('Ajoutez d’abord votre téléphone dans « Modifier ma fiche ».', 'err'); } set('call', v || null, v ? 'Bouton « Appeler » affiché' : 'Bouton « Appeler » retiré'); } }),
          row({ ic: 'pin', name: 'Avis Google', sub: 'Un bouton vers vos avis Google', on: !!o.google, state: 'Le bouton est sur votre fiche', open: () => googleSheet(truckId, build), flip: (v) => { if (v) { build(); return googleSheet(truckId, build); } set('google', null, 'Bouton retiré'); } }),
          row({ ic: 'bell', name: 'Annonce la veille', sub: '« Demain midi, place du Martray » : vos abonnés sont prévenus la veille, vers 18 h', on: !!o.eve, flip: (v) => set('eve', v || null, v ? 'Vos abonnés seront prévenus la veille' : 'Annonce la veille éteinte') })),
        h('div', { class: 'sec' }, 'Pour vous'),
        h('div', { class: 'card' },
          row({ ic: 'clock', name: 'Rappel avant le service', sub: '« Tout est disponible ? », 30 minutes avant', on: !!o.remind, flip: (v) => set('remind', v || null, v ? 'Vous serez prévenu avant chaque service' : 'Rappel éteint') })),
        h('div', { style: { height: '24px' } }));
      body.scrollTop = keep;
    }
    return screen('Mes options', body, null, { refresh: build, onMount: build });
  };
  function googleSheet(truckId, after) {
    const inp = h('input', { class: 'inp', type: 'url', maxlength: '500', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://maps.app.goo.gl/…', value: opt(T(truckId)).google || '' }); let sh;
    sh = ui.openSheet('Avis Google', h('div', null, h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'Ouvrez votre établissement dans Google Maps, touchez « Partager », copiez le lien, puis collez-le ici.'), inp,
      h('button', { class: 'btn primary block mt16', type: 'button', onClick: App.guard(async () => { if (!inp.value.trim()) return ui.toast('Collez le lien de votre fiche Google.', 'err'); await store().setTruckOption(truckId, 'google', inp.value.trim()); sh.close(); after(); ui.toast('Bouton « Avis Google » affiché', 'ok'); }) }, 'Enregistrer')));
  }

  /* ========================================================== réglages de la commande (D5) */
  S.openOrderSettings = function (truckId) {
    const t = T(truckId); if (!t) return; const cur = opt(t).orders; const st = Object.assign({ step: 15, max: 6, lead: 20, auto: false, sound: true }, cur || {}, { on: true }); delete st.hold;
    const save = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => { save.disabled = true; try { await store().setTruckOption(truckId, 'orders', st); } finally { save.disabled = false; } App.pop(); ui.toast(cur && cur.on ? 'Réglages enregistrés' : 'Commande à emporter allumée : le bouton est sur votre fiche', 'ok'); }) }, cur && cur.on ? 'Enregistrer' : 'Allumer la commande');
    const body = h('div', { class: 'scroll pad' }, h('p', { class: 'muted small', style: { margin: '4px 0 12px' } }, cur && cur.on ? 'Vos clients paient toujours au camion.' : 'Ces réglages conviennent à la plupart des food trucks : vous pouvez les garder tels quels. Vos clients paient au camion.'),
      h('div', { class: 'card' }, stepper('Retrait toutes les', 'pendant mes créneaux', [5, 10, 15, 20, 30], st.step, (v) => v + ' min', (v) => { st.step = v; }), stepper('Commandes par créneau', 'au plus, téléphone compris', range(1, 50, 1), st.max, String, (v) => { st.max = v; }), stepper('Délai minimum', 'pour préparer une commande', [5, 10, 15, 20, 30, 45, 60, 90, 120, 180], st.lead, (v) => (v < 60 ? v + ' min' : v % 60 ? '1 h 30' : v / 60 + ' h'), (v) => { st.lead = v; }),
        switchRow('Accepter tout seul', 'Sinon, vous validez chaque commande', st.auto, (v) => { st.auto = v; }), switchRow('Sonnerie à chaque commande', 'Quand l’écran des commandes est ouvert', st.sound, (v) => { st.sound = v; })),
      h('div', { class: 'card mt12' }, h('button', { class: 'setting ligne', type: 'button', onClick: () => S.openSiteButton(truckId) }, icon('share', 20), h('span', { class: 'grow' }, h('b', { class: 'small' }, 'Bouton « Commander » pour mon site')), icon('right', 18)),
        h('div', { class: 'setting' }, icon('list', 20), h('div', { class: 'grow' }, h('div', { class: 'bold small' }, 'Tickets'), h('div', { class: 'tiny muted' }, 'L’écran des commandes peut les imprimer, sur les imprimantes connues de votre téléphone ou de votre ordinateur.')))),
      h('div', { style: { height: '16px' } }));
    return screen('Commande à emporter', body, h('div', { class: 'bottom-bar' }, save));
  };

  /** Lien et bouton « Commander » pour le site du food truck (D5, D17). */
  S.openSiteButton = function (truckId) {
    const t = T(truckId); if (!t) return; const url = 'https://localtruck.fr/?commander=' + (t.slug || t.id);
    const code = '<a href="' + url + '" style="display:inline-block;padding:14px 22px;border-radius:14px;background:#FF6A3D;color:#1b120d;font:700 16px sans-serif;text-decoration:none">Commander à emporter</a>';
    const copy = (txt, msg) => App.guard(async () => { ui.toast((await MFT.platform.copy(txt)) ? msg : 'Copie impossible sur cet appareil.', 'ok'); });
    const on = opt(t).orders && opt(t).orders.on;
    ui.openSheet('Bouton « Commander » pour mon site', h('div', null, on ? null : h('div', { class: 'card warn small' }, 'Allumez d’abord la commande à emporter dans « Mes options » : le bouton ouvrira votre fiche en attendant.'),
      h('p', { class: 'small muted' }, 'Le lien ouvre directement votre commande. Vous pouvez aussi le mettre sur Instagram ou Facebook.'), h('div', { class: 'card small lien-long' }, url),
      h('button', { class: 'btn primary block mt12', type: 'button', onClick: copy(url, 'Lien copié') }, icon('copy', 18), 'Copier le lien'),
      h('div', { class: 'sec' }, 'Pour la personne qui s’occupe de votre site'), h('div', { class: 'center' }, h('span', { class: 'btn primary', style: { pointerEvents: 'none' } }, 'Commander à emporter')), h('button', { class: 'btn block mt12', type: 'button', onClick: copy(code, 'Bouton copié : collez-le dans la page de votre site') }, icon('copy', 18), 'Copier le bouton')));
  };

  /* ========================================================== réglages de la fidélité (D8) */
  S.openLoyaltySettings = function (truckId) {
    const t = T(truckId); if (!t) return; const cur = opt(t).loyalty; const st = Object.assign({ goal: 10, reward: '' }, cur || mem('fid.' + truckId) || {});
    const pts = h('div'); const reward = h('input', { class: 'inp', maxlength: '80', placeholder: 'Ex. Une galette complète offerte', value: st.reward, onInput: (e) => { st.reward = e.target.value; paint(); } });
    const paint = () => pts.replaceChildren(h('b', null, 'Ma carte de fidélité'), h('div', { class: 'fid-pts' }, Array.from({ length: st.goal }, (_, i) => h('i', { class: i < 3 ? 'on' : '' }, i < 3 ? icon('star', 14) : null))), h('div', { class: 'small muted' }, '3 / ' + st.goal + ' · ' + (st.reward.trim() || 'votre récompense')));
    paint(); const stats = h('div');
    if (cur) store().truckLoyaltyStats(truckId).then((r) => { if (r && r.cards) stats.replaceChildren(h('div', { class: 'row gap8 mt12' }, [[r.cards, 'Cartes'], [r.stamps, 'Tampons donnés'], [r.rewards, 'Récompenses']].map(([n, l]) => h('div', { class: 'tile' }, h('b', null, n), h('span', null, l))))); }).catch(() => {});
    const save = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => { if (st.reward.trim().length < 3) { reward.focus(); return ui.toast('Écrivez la récompense.', 'err'); } await store().setTruckOption(truckId, 'loyalty', { goal: st.goal, reward: st.reward.trim() }); App.pop(); ui.toast(cur ? 'Carte de fidélité mise à jour' : 'Carte de fidélité allumée : elle est sur votre fiche', 'ok'); }) }, cur ? 'Enregistrer' : 'Allumer la carte de fidélité');
    const body = h('div', { class: 'scroll pad' }, h('div', { class: 'card mt8' }, stepper('Tampons pour la récompense', null, range(3, 20, 1), st.goal, String, (v) => { st.goal = v; paint(); }), h('div', { class: 'setting' }, icon('check', 18), h('div', { class: 'grow small muted' }, 'Un tampon par jour et par client au plus, pour éviter les abus.'))),
      ui.field('Récompense', reward), h('div', { class: 'sec' }, 'Ce que voient vos clients'), h('div', { class: 'card center' }, pts), stats, cur ? h('button', { class: 'btn block mt12', type: 'button', onClick: () => S.openScanner(truckId) }, icon('qr', 18), 'Scanner un client') : null, h('div', { style: { height: '16px' } }));
    return screen('Carte de fidélité', body, h('div', { class: 'bottom-bar' }, save));
  };

  /* ========================================================== réglages de la privatisation (D11) */
  const TYPES = [['mariage', 'Mariage'], ['anniversaire', 'Anniversaire'], ['entreprise', 'Repas d’entreprise'], ['bureaux', 'Au pied des bureaux'], ['autre', 'Autres événements']];
  S.openPrivateSettings = function (truckId) {
    const t = T(truckId); if (!t) return; const cur = opt(t).private; const on = !!(cur && cur.on !== false); const st = Object.assign({ radius: 30, max: 150, from: null, types: ['mariage', 'anniversaire', 'entreprise'], base: null }, cur ? C.clone(cur) : {}, { on: true });
    if (!st.base) { for (const k of store().weekKeys()) { const d = store().getDay(t, k); const p = d && (d.slots || [])[0] && d.slots[0].place; if (p && typeof p.lat === 'number') { st.base = { label: C.cityOf ? C.cityOf(p) : p.name, lat: p.lat, lng: p.lng }; break; } } }
    const types = h('div'); const base = h('div'); const err = h('div', { class: 'err' });
    const drawTypes = () => types.replaceChildren(ui.chipRow(TYPES.map(([value, label]) => ({ value, label })), st.types, (v) => { const i = st.types.indexOf(v); if (i >= 0) st.types.splice(i, 1); else st.types.push(v); drawTypes(); }, { wrap: true }));
    const drawBase = () => { if (st.base) return base.replaceChildren(h('div', { class: 'card row gap12' }, icon('pin', 20), h('div', { class: 'grow bold small' }, st.base.label || 'Votre commune'), h('span', { class: 'link small', role: 'button', tabindex: '0', onClick: () => { st.base = null; drawBase(); } }, 'Changer')));
      base.replaceChildren(U.geoSearchBox((x) => { st.base = { label: x.city || x.name, lat: x.lat, lng: x.lng }; drawBase(); }, { placeholder: 'Votre commune' }).el); };
    drawTypes(); drawBase();
    const from = h('input', { class: 'inp', type: 'number', inputmode: 'numeric', min: '1', max: '500', placeholder: 'Facultatif', value: st.from || '', onInput: (e) => { st.from = Number(e.target.value) || null; } });
    const save = h('button', { class: 'btn primary block lg', type: 'button', onClick: App.guard(async () => { err.textContent = !st.types.length ? 'Choisissez au moins un type d’événement.' : !st.base ? 'Indiquez votre commune de départ.' : ''; if (err.textContent) return; await store().setTruckOption(truckId, 'private', st); App.pop(); ui.toast(on ? 'Réglages enregistrés' : 'Badge « Privatisable » affiché sur votre fiche', 'ok'); }) }, on ? 'Enregistrer' : 'Allumer la privatisation');
    const steps = [10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000];
    const body = h('div', { class: 'scroll pad' }, h('div', { class: 'sec' }, 'Je pars de'), base, h('div', { class: 'card mt12' }, stepper('Je me déplace jusqu’à', null, [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200], st.radius, (v) => v + ' km', (v) => { st.radius = v; }), stepper('Jusqu’à combien de personnes', null, steps, st.max, String, (v) => { st.max = v; })),
      h('div', { class: 'sec' }, 'Événements'), types, st.types.includes('bureaux') ? null : h('div', { class: 'tiny muted mt8' }, '« Au pied des bureaux » : une entreprise vous propose de venir nourrir ses salariés.'), ui.field('Prix à partir de (€ par personne)', from), err, h('div', { style: { height: '16px' } }));
    return screen('Privatisation', body, h('div', { class: 'bottom-bar' }, save));
  };

  /* ========================================================== congés (D14) */
  const frDay = (k) => { const d = C.parseKey(k); return (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + C.MONTHS[d.getMonth()]; };
  const span = (a, b) => (a === b ? 'le ' + frDay(a) : 'du ' + (a.slice(0, 7) === b.slice(0, 7) ? (C.parseKey(a).getDate() === 1 ? '1er' : C.parseKey(a).getDate()) : frDay(a)) + ' au ' + frDay(b));
  U.closedLine = (t) => { const c = opt(t).closed; return c && c.to >= C.dateKey(store().now()) ? span(c.from, c.to).replace(/^./, (x) => x.toUpperCase()) : null; };
  S.openHolidays = function (truckId) {
    const t = T(truckId); if (!t) return; const today = C.dateKey(store().now()); const cur = opt(t).closed && opt(t).closed.to >= today ? opt(t).closed : null; const st = { from: cur ? cur.from : C.addDaysKey(today, 1), to: cur ? cur.to : C.addDaysKey(today, 7), notify: !cur && t.followerCount > 0 };
    const see = h('div', { class: 'card tint small' }); const err = h('div', { class: 'err' });
    const paint = () => { const ok = st.from && st.to && st.to >= st.from; see.replaceChildren(ok ? h('span', null, h('b', null, 'En congés jusqu’au ' + frDay(st.to)), ' · de retour le ' + C.fmtDayLong(C.addDaysKey(st.to, 1)).toLowerCase()) : 'Choisissez les deux dates.'); };
    const d = (k, lab) => ui.field(lab, h('input', { class: 'inp', type: 'date', min: today, value: st[k], onChange: (e) => { st[k] = e.target.value; if (k === 'from' && st.to < st.from) { st.to = st.from; to.querySelector('input').value = st.to; } paint(); } }));
    const to = d('to', 'Au'); const from = d('from', 'Du'); paint(); let sh;
    const n = store().followerCount(t.id);
    sh = ui.openSheet('Mes congés', h('div', null, h('div', { class: 'row gap12' }, h('div', { class: 'grow' }, from), h('div', { class: 'grow' }, to)),
      switchRow(n ? 'Prévenir mes ' + plural(n, 'abonné') : 'Prévenir mes abonnés', n ? 'Une alerte leur sera envoyée' : 'Aucun abonné pour le moment', st.notify, (v) => { st.notify = v; }),
      h('div', { class: 'lbl mt12 mb8' }, 'Ce que voient les clients'), see, h('div', { class: 'tiny muted mt8' }, 'Vos créneaux de ces jours disparaissent de la carte. Votre planning n’est pas effacé.'), err,
      h('button', { class: 'btn primary block mt16', type: 'button', onClick: App.guard(async () => {
        if (!st.from || !st.to || st.to < st.from) { err.textContent = 'Vérifiez les deux dates.'; return; } await store().setTruckOption(truckId, 'closed', { from: st.from, to: st.to }); let more = '';
        if (st.notify) { try { const r = await store().postNews(truckId, 'closure', 'En congés ' + span(st.from, st.to) + '. De retour le ' + C.fmtDayLong(C.addDaysKey(st.to, 1)).toLowerCase() + '.', true); more = r.notified ? ' · ' + plural(r.notified, 'abonné') + ' prévenu' + (r.notified > 1 ? 's' : '') : ''; } catch (e) { more = ' (abonnés non prévenus : ' + ((e && e.message) || 'réessayez') + ')'; } }
        sh.close(); App.refreshAll(); ui.toast('Congés enregistrés' + more, 'ok'); }) }, 'Enregistrer'),
      cur ? h('button', { class: 'btn block mt8', type: 'button', onClick: App.guard(async () => { await store().setTruckOption(truckId, 'closed', null); sh.close(); App.refreshAll(); ui.toast('Congés retirés : vos créneaux sont de nouveau visibles', 'ok'); }) }, 'Retirer ces congés') : null));
  };

  /* ========================================================== équipe et droits (D10) */
  const ROLES = [['all', 'Tout', 'Planning, carte, options, messages et chiffres'], ['service', 'Service seulement', 'Lieu du jour, ruptures, commandes et scan'], ['scan', 'Scan seulement', 'Cartes de fidélité et réductions']];
  U.roleName = (r) => (ROLES.find((x) => x[0] === r) || ROLES[0])[1];
  S.openTeam = function (truckId) {
    const body = h('div', { class: 'scroll pad' }); let list = null;
    const owner = () => { const t = T(truckId); const u = App.user(); return !!(t && u && t.ownerId === u.id); };
    const av = (m) => h('div', { class: 'avatar sm', style: { background: 'var(--s3)', color: 'var(--tx)' } }, (m.name || '?').charAt(0).toUpperCase());
    function memberSheet(m) {
      let sh; let r = m.role; const box = h('div', { class: 'col gap8' }); const draw = () => box.replaceChildren(...ROLES.map(([v, n, s]) => choice(n, s, r === v, () => { r = v; draw(); }))); draw();
      sh = ui.openSheet(m.name, h('div', null, h('div', { class: 'lbl mb8' }, 'Ce que cette personne peut faire'), box,
        h('button', { class: 'btn primary block mt16', type: 'button', onClick: App.guard(async () => { await store().setTeamRole(truckId, m.id, r); sh.close(); load(); ui.toast(m.name + ' : ' + U.roleName(r).toLowerCase(), 'ok'); }) }, 'Enregistrer'),
        h('button', { class: 'btn danger block mt8', type: 'button', onClick: App.guard(async () => { if (!(await ui.confirmDialog({ title: 'Retirer ' + m.name + ' ?', text: 'Cette personne n’aura plus accès à votre food truck.', okLabel: 'Retirer', danger: true }))) return; await store().removeTeamMember(App.user().id, truckId, m.id); sh.close(); load(); ui.toast(m.name + ' ne fait plus partie de l’équipe'); }) }, 'Retirer de l’équipe')));
    }
    function inviteSheet() {
      let sh; let r = 'service'; const mail = h('input', { class: 'inp', type: 'email', autocomplete: 'off', autocapitalize: 'none', placeholder: 'prenom@exemple.fr' }); const box = h('div', { class: 'col gap8' }); const draw = () => box.replaceChildren(...ROLES.map(([v, n, s]) => choice(n, s, r === v, () => { r = v; draw(); }))); draw();
      sh = ui.openSheet('Inviter un équipier', h('div', null, ui.field('Son adresse e-mail', mail, 'Cette personne doit d’abord créer son compte gratuit sur LocalTruck, avec cette adresse.'), h('div', { class: 'lbl mt12 mb8' }, 'Ce qu’elle pourra faire'), box,
        h('button', { class: 'btn primary block mt16', type: 'button', onClick: App.guard(async () => { const m = await store().teamInvite(truckId, mail.value, r); sh.close(); load(); ui.toast(m.name + ' fait maintenant partie de l’équipe', 'ok'); }) }, 'Ajouter à l’équipe')));
    }
    function build() {
      if (!list) return body.replaceChildren(h('div', { class: 'center muted mt24' }, h('span', { class: 'spin' }), ' Chargement…'));
      const u = App.user(); body.replaceChildren(h('div', { class: 'card mt8' }, list.map((m) => { const mine = u && m.id === u.id; const inner = [av(m), h('span', { class: 'grow' }, h('b', { class: 'small' }, m.name + (mine ? ' (moi)' : '')), h('span', { class: 'tiny muted', style: { display: 'block' } }, m.owner ? 'Propriétaire · tout' : U.roleName(m.role)))];
        return owner() && !m.owner ? h('button', { class: 'setting ligne', type: 'button', onClick: () => memberSheet(m) }, inner, icon('right', 18)) : h('div', { class: 'setting' }, inner); })),
      owner() ? h('button', { class: 'btn primary block mt16', type: 'button', onClick: inviteSheet }, icon('plus', 18), 'Inviter un équipier') : h('button', { class: 'btn block mt16', type: 'button', onClick: App.guard(async () => { if (!(await ui.confirmDialog({ title: 'Quitter cette équipe ?', text: 'Vous n’aurez plus accès à ce food truck.', okLabel: 'Quitter', danger: true }))) return; await store().removeTeamMember(u.id, truckId, u.id); App.render(); ui.toast('Vous avez quitté l’équipe'); }) }, 'Quitter l’équipe'), h('div', { style: { height: '24px' } }));
    }
    const load = () => store().teamList(truckId).then((l) => { list = l; build(); }).catch((e) => { if (!list) body.replaceChildren(h('div', { class: 'card mt16 small' }, (e && e.message) || 'Équipe indisponible.')); });
    return screen('Mon équipe', body, null, { onMount: () => { build(); load(); } });
  };

  /* ========================================================== inviter un food truck (D17) : aucun cadeau, seulement un merci */
  S.openInvite = function (truckId) {
    const t = T(truckId); if (!t || !t.slug) return ui.toast('Votre lien sera prêt dans un instant. Réessayez.', 'err'); const url = 'https://localtruck.fr/?invite=' + t.slug; const count = h('div', { class: 'small muted center mt12' });
    const text = t.name + ' vous invite sur LocalTruck, la carte gratuite des food trucks de France : ' + url;
    store().truckInvites(truckId).then((n) => { count.textContent = n ? plural(n, 'food truck') + (n > 1 ? ' ont' : ' a') + ' rejoint LocalTruck grâce à vous. Merci !' : 'Personne pour le moment. Envoyez votre lien à un collègue de marché !'; }).catch(() => {});
    ui.openSheet('Inviter un food truck', h('div', null, h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'Plus il y a de food trucks sur la carte, plus il y a de clients. L’inscription est gratuite.'), h('div', { class: 'card small lien-long' }, url),
      h('button', { class: 'btn primary block mt12', type: 'button', onClick: App.guard(async () => { if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } ui.toast((await MFT.platform.copy(text)) ? 'Invitation copiée' : 'Copie impossible sur cet appareil.', 'ok'); }) }, icon('share', 18), 'Envoyer l’invitation'),
      h('button', { class: 'btn block mt8', type: 'button', onClick: App.guard(async () => { ui.toast((await MFT.platform.copy(url)) ? 'Lien copié' : 'Copie impossible sur cet appareil.', 'ok'); }) }, icon('copy', 18), 'Copier le lien'), count));
  };
  /* Lien d'invitation ouvert : le nom du parrain est gardé 30 jours sur l'appareil, puis compté à la création de la fiche. */
  const INV = 'lt.parrain'; const slugOk = (x) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x || '') && x.length <= 60;
  U.keepInvite = (slug) => { if (!slugOk(slug)) return false; try { localStorage.setItem(INV, JSON.stringify({ slug, at: Date.now() })); } catch (e) { /* rien */ } return true; };
  U.claimInvite = async (truckId) => { let k = null; try { k = JSON.parse(localStorage.getItem(INV) || 'null'); localStorage.removeItem(INV); } catch (e) { /* rien */ } if (!k || Date.now() - k.at > 30 * 86400000) return null; try { return await store().claimInvite(truckId, k.slug); } catch (e) { return null; } };
  /** Adresses « ?invite=… » (parrainage) et « ?commander=… » (bouton du site d'un food truck), lues à l'ouverture. */
  App.openFromQuery = function () {
    const q = new URLSearchParams(location.search); const inv = q.get('invite'); const cmd = q.get('commander'); const org = q.get('organiser'); if (!inv && !cmd && !org) return;
    history.replaceState(null, '', location.pathname + location.hash);
    if (inv && U.keepInvite(inv) && !App.user()) return App.push(S.signupTruck());
    if (org && S.openOrganize) {      // « Demander des devis » d'une page du site (cahier 3.45, F2)
      if (!App.user() && !App.guest) { App.guest = true; App.render(); }
      if (App.mode !== 'client' && App.mode !== 'guest') return ui.toast('Un compte client permet d’organiser un événement.');
      App.setTab('events'); if (org === 'bureaux' || org === 'place') return S.openSpotForm({ kind: org });
      return S.openOrganize({ kind: org });
    }
    if (cmd && slugOk(cmd)) { if (!App.user() && !App.guest) { App.guest = true; App.render(); } Promise.resolve(store().resolveSlug(cmd)).then((r) => { if (!r || r.kind !== 'truck') return ui.toast('Ce food truck n’est pas sur LocalTruck.', 'err'); return Promise.resolve(store().fetchTruck ? store().fetchTruck(r.id) : null).then(() => { S.openFiche(r.id); const t = T(r.id); if (t && U.canOrder(t)) { if (App.user()) S.openOrder(t.id); else U.askAccount('commander chez ' + t.name, { kind: 'order', truckId: t.id }); } else if (t) ui.toast(t.name + ' ne prend pas de commande en ce moment.'); }); }).catch(() => {}); }
  };
})();
