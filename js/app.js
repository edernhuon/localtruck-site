/* LocalTruck – application : routeur, position, notifications, démarrage. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui;

  const App = (MFT.App = {
    store: null, stack: [], tabs: {}, tabName: null, tabDefs: [], nav: null, mode: null,
    pos: null, posListeners: [], filters: { moment: 'tonight', dateKey: null, cuisine: 'Tout', text: '', radiusKm: 12, veg: false, promo: false },
    geoTried: false, activeTruckId: null, shown: new Set(), _refreshQueued: false, guest: false, adminAsTruck: false,
  });
  const $root = () => document.getElementById('app');

  /* ---------------------------------------------------------- démarrage */
  App.startTs = Date.now();
  App.start = async function () {
    const cfg = window.MFT_CONFIG || {}; const P = MFT.platform;
    const cloud = !!(cfg.supabaseUrl && cfg.supabaseKey && MFT.cloud) && !P.forceLocal;
    if (cloud) App.store = new MFT.cloud.CloudStore({ url: cfg.supabaseUrl, key: cfg.supabaseKey, onError: (m) => ui.toast(m, 'err'), onSyncState: (s) => App.syncBanner(s) });
    else App.store = new C.Store({ adapter: { load: () => P.load(), save: (s) => P.save(s) } });
    await App.store.init();
    App.filters.moment = App.defaultMoment();
    // venu d'un lien précis (« Demander des devis », « Commander », invitation) : ni nouveautés ni « Où êtes-vous ? » par-dessus la page demandée
    App.fromLink = /[?&](invite|commander|organiser)=/.test(location.search); if (App.fromLink) App.geoTried = true;
    try { if (localStorage.getItem('mft.invite') === '1') App.guest = true; } catch (e) { /* stockage indisponible : on repasse par l'accueil */ }   // visiteur sans compte déjà venu : la carte s'ouvre directement
    App.store.subscribe(() => App.queueRefresh());
    window.addEventListener('beforeunload', () => App.store.flush());
    if (cloud) App.store.startSync();
    setInterval(() => App.tick(), 30000);
    App.render();
    window.addEventListener('hashchange', () => App.openFromHash());
    App.openFromHash(); if (App.openFromQuery) App.openFromQuery();      // ?invite=…, ?commander=… (cahier 3.45)
    if (MFT.updates) MFT.updates.start();
    if (MFT.funnel) MFT.funnel.start();
    if (MFT.presence) MFT.presence.start();
    if (MFT.push) MFT.push.start();
  };
  /** Bandeau « hors connexion » : les modifications sont gardées et renvoyées dès que le réseau revient. */
  App.syncBanner = function (state) {
    const old = document.getElementById('offline-banner');
    if (state === 'offline') { if (!old) $root().appendChild(h('div', { id: 'offline-banner', class: 'offline-banner' }, 'Hors connexion · envoi dès le retour du réseau')); }
    else if (old) old.remove();
  };
  /** Lien de partage d'une fiche : https://localtruck.fr/t/<adresse courte> (ou, sans adresse courte, https://…/#/truck/<id>). Il ouvre directement la fiche. */
  App.shareLink = function (truck) {
    const cfg = window.MFT_CONFIG || {}; const web = /^https?:/.test(location.protocol) && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
    if (truck && truck.slug) return (cfg.shareBase || (web ? location.origin + '/' : 'https://localtruck.fr/')) + 't/' + truck.slug;
    const base = cfg.shareBase || (web ? location.origin + location.pathname : 'localtruck://');
    return base + (base.endsWith('//') ? '' : '') + '#/truck/' + truck.id;
  };
  /** Lien court d'une fiche repérée sans compte : https://localtruck.fr/t/<nom> (la page 404 de GitHub Pages renvoie vers #/t/<nom>) ; …/reprendre ouvre directement la reprise. */
  App.openListingFromHash = function () {
    const m = /^#\/t\/([a-z0-9]+(?:-[a-z0-9]+)*)(\/reprendre)?$/.exec(location.hash || ''); if (!m || m[1].length > 60) return false;
    if (!App.user() && !App.guest) { App.guest = true; App.render(); return true; }
    history.replaceState(null, '', location.pathname + location.search);
    const slug = m[1]; const claim = !!m[2]; const st = App.store;
    Promise.resolve(st.resolveSlug(slug)).then((r) => {
      if (!r) return ui.toast('Cette fiche n’existe plus.', 'err');
      if (r.kind === 'truck') return claim ? MFT.screens.openFiche(r.id) : MFT.screens.openQr(r.id);   // food truck inscrit : choix « la carte » / « la fiche » (QR code de l'affiche)
      MFT.screens.openListing(slug); if (claim) MFT.screens.claimListing(r.listing);
    });
    return true;
  };
  App.openFromHash = function () {
    if (App.openListingFromHash()) return;
    const mc = /^#\/chat\/([0-9a-fA-F-]{36})$/.exec(location.hash || '');      // notification d'un message touchée : la conversation s'ouvre (cahier 3.44)
    if (mc) { if (!App.user()) return; history.replaceState(null, '', location.pathname + location.search); if (MFT.screens.openChat) MFT.screens.openChat(mc[1]); return; }
    if (/^#\/commandes$/.test(location.hash || '')) {      // notification d'une commande : la liste du client, ou celle du food truck (cahier 3.45)
      if (!App.user()) return; history.replaceState(null, '', location.pathname + location.search); const S = MFT.screens;
      if (App.mode === 'truck' && S.openTruckOrders) S.openTruckOrders(); else if (S.openOrders) S.openOrders(); return;
    }
    if (/^#\/evenements$/.test(location.hash || '')) {      // notification d'un devis
      if (!App.user()) return; history.replaceState(null, '', location.pathname + location.search); const S = MFT.screens;
      if (App.mode === 'truck' && S.openTruckRequests) S.openTruckRequests(); else if (S.openEvents) S.openEvents(); return;
    }
    if (/^#\/emplacements$/.test(location.hash || '')) {      // notification d'un emplacement : food truck intéressé, ou réponse de l'organisateur
      if (!App.user()) return; history.replaceState(null, '', location.pathname + location.search); const S = MFT.screens;
      if (App.mode === 'truck' && S.openSpots) S.openSpots(); else if (S.openMySpots) S.openMySpots(); return;
    }
    const m = /^#\/truck\/([0-9a-fA-F-]{36})$/.exec(location.hash || ''); if (!m) return;
    if (!App.user() && !App.guest) { App.guest = true; App.render(); return; }      // lien partagé : la fiche s'ouvre sans exiger de compte (App.render rappelle cette fonction)
    history.replaceState(null, '', location.pathname + location.search);
    MFT.screens.openFiche(m[1]);
  };
  /** « Voir sans compte » : consultation seule (carte, fiches, avis, événements). */
  /** Moment proposé à l'ouverture : « Maintenant » (cahier 3.38, maquette validée le 19/12/2026) ; un appui sur le bouton change de moment. */
  App.defaultMoment = function () { return 'now'; };
  /** « Retour à l'accueil » : l'appli ne s'ouvre plus directement sur la carte. */
  App.leaveGuest = function () { App.guest = false; try { localStorage.removeItem('mft.invite'); } catch (e) { /* rien */ } App.render(); };
  App.enterGuest = function () { App.guest = true; try { localStorage.setItem('mft.invite', '1'); } catch (e) { /* rien */ } App.render(); };
  /** Action demandée sans compte (suivre, me prévenir, noter, signaler) : gardée 30 min et faite juste après la création du compte ou la connexion,
   *  pour que le client n'ait pas à retrouver le food truck. Gardée aussi sur l'appareil (lien de confirmation ouvert depuis l'e-mail). */
  App.setIntent = function (it) {
    App.intent = it ? Object.assign({ at: Date.now() }, it) : null;
    try { if (App.intent) localStorage.setItem('mft.intent', JSON.stringify(App.intent)); else localStorage.removeItem('mft.intent'); } catch (e) { /* rien */ }
  };
  App.resumeIntent = function () {
    let it = App.intent; if (!it) { try { it = JSON.parse(localStorage.getItem('mft.intent') || 'null'); } catch (e) { it = null; } }
    App.setIntent(null);
    const u = App.user(); if (!it || !u || u.role !== 'client' || !(Date.now() - it.at < 30 * 60000)) return false;
    const S = MFT.screens; const U = MFT.util; const st = App.store; const t = it.truckId ? st.getTruck(it.truckId) : null;
    if (it.kind === 'follow' && t) { if (!(u.favorites || []).includes(t.id)) st.toggleFollow(u.id, t.id); S.openFiche(t.id); ui.toast('Vous suivez ' + t.name, 'ok'); if (U.followed) U.followed(); }
    else if (it.kind === 'review' && t) S.openFiche(t.id, { review: true });
    else if (it.kind === 'report' && t) { S.openFiche(t.id); U.openReportSheet({ type: 'truck', id: t.id, title: 'Signaler ' + t.name }); }
    else if (it.kind === 'zone') U.openZoneSheet(it.center ? { center: it.center } : {});
    else if (it.kind === 'promo' && t && S.openPromoCode) { S.openFiche(t.id); S.openPromoCode(t.id); }      // réduction LocalTruck (cahier 3.36)
    else if (it.kind === 'chat' && t && S.openChatWithTruck) { S.openFiche(t.id); S.openChatWithTruck(t.id); }      // « Écrire » sur une fiche, sans compte (cahier 3.44)
    else if (it.kind === 'order' && t && S.openOrder) { S.openFiche(t.id); S.openOrder(t.id); }      // commande, carte de fidélité, envie (cahier 3.45)
    else if (it.kind === 'stamp' && t && S.openStamp) { S.openFiche(t.id); S.openStamp(t.id); }
    else if ((it.kind === 'event' || it.kind === 'quote') && U.resumeEvent) U.resumeEvent(it);      // demande de devis commencée sans compte
    else if (it.kind === 'spot' && S.openSpotForm) S.openSpotForm({ resume: true });      // emplacement commencé sans compte
    else if (it.kind === 'wish' && t) { st.wishOrder(t.id).then(() => ui.toast('Merci ! ' + t.name + ' verra que vous aimeriez commander.', 'ok')).catch(() => {}); S.openFiche(t.id); }
    else if (it.kind === 'team' && S.openTeamChat) S.openTeamChat({ draft: it.draft || '', subject: it.subject || null });      // « Dites-le nous » d'un secteur, sans compte (cahier 3.46)
    else return false;
    return true;
  };
  App.tick = function () { App.refreshAll(); App.checkProximity(); if (MFT.push) MFT.push.sync(); };

  /* ---------------------------------------------------------- routeur */
  App.user = () => App.store.currentUser();
  App.myTrucks = () => { const u = App.user(); return u ? App.store.managedTrucks(u.id) : []; };
  App.activeTruck = () => {
    const l = App.myTrucks(); if (!l.length) return null;
    return l.find((t) => t.id === App.activeTruckId) || l[0];
  };

  App.render = function () {
    const root = $root(); root.querySelectorAll('#seo-fallback, #splash, .screen, .nav, .overlay:not(.locked), .vue-client').forEach((e) => e.remove()); root.classList.remove('avec-vue-client');      // #seo-fallback et #splash : texte et animation affichés avant le démarrage (voir index.html)
    Object.values(App.tabs).forEach((t) => t.destroy && t.destroy());
    App.tabs = {}; App.stack.forEach((s) => s.destroy && s.destroy()); App.stack = []; App.tabName = null; App.nav = null;
    const u = App.user();
    if (u) App.guest = false;
    App.store.setGuest(!u && App.guest);
    if (!u && !App.guest) { App.mode = null; App.viewAsClient = false; App.adminAsTruck = false; App.shown = new Set(); App.push(MFT.screens.welcome()); if (MFT.updates) MFT.updates.syncLock(); return; }
    // compte admin : 100 % administration (cahier 3.47) ; « Voir comme un client » ouvre l'appli d'un client, avec un bandeau pour revenir
    if (!u) App.mode = 'guest';
    else if (u.role === 'admin') { App.adminAsTruck = false; App.mode = App.viewAsClient ? 'client' : 'admin'; }
    else App.mode = (App.myTrucks().length && !App.viewAsClient) ? 'truck' : 'client';
    App.shown = new Set(u ? App.store.notificationsOf(u.id).map((n) => n.key || n.id) : []);
    const role = App.mode === 'truck' && MFT.util.myRole ? MFT.util.myRole(App.activeTruck()) : 'all';      // membre de l'équipe : accès limité (cahier 3.45)
    const defs = {
      guest: [['map', 'Carte', 'map'], ['events', 'Événements', 'calendar'], ['account', 'Compte', 'user']],
      client: [['map', 'Carte', 'map'], ['favorites', 'Favoris', 'heart'], ['events', 'Événements', 'calendar'], ['alerts', 'Alertes', 'bell'], ['profile', 'Compte', 'user']],
      truck: [['home', 'Accueil', 'home'], ['planning', 'Planning', 'calendar'], ['menu', 'Ma carte', 'list'], ['stats', 'Stats', 'chart'], ['account', 'Compte', 'user']],
      admin: [['reports', 'À traiter', 'flag'], ['trucks', 'Fiches', 'truck'], ['posters', 'Affiches', 'qr'], ['map', 'Carte', 'map'], ['activity', 'Activité', 'clock'], ['account', 'Compte', 'user']],
    }[App.mode].filter((d) => role === 'all' || ['home', 'account'].includes(d[0]));
    App.tabDefs = defs;
    App.nav = h('nav', { class: 'nav' }, defs.map(([id, label, ic]) => h('button', { 'data-tab': id, title: label, 'aria-label': label, onClick: () => App.setTab(id) }, icon(ic), h('span', null, label), id === 'alerts' || id === 'reports' ? h('span', { class: 'dot hide' }) : null)));
    root.appendChild(App.nav);
    if (u && u.role === 'admin' && App.mode === 'client') {      // bandeau orange de la vue client (maquette A7) : un appui ramène à l'administration
      root.classList.add('avec-vue-client');
      root.appendChild(h('button', { class: 'vue-client', type: 'button', onClick: () => App.leaveClientView() }, h('b', null, 'Vue client'), h('span', null, 'Revenir à l’admin ›')));
    }
    if (MFT.desktop) MFT.desktop.decorate(App.nav, App.mode);      // version ordinateur : apparence et connexion dans la barre du haut
    App.setTab(defs[0][0]);
    const unread = App.mode === 'client' && u ? App.store.unreadCount(u.id) : 0;
    if (unread) ui.toast('Vous avez ' + unread + ' alerte' + (unread > 1 ? 's' : '') + ' non lue' + (unread > 1 ? 's' : ''));
    App.updateBadge();
    App.checkProximity();
    if (MFT.nouveautes) MFT.nouveautes.peutetre(App.mode);      // nouveautés en « stories », une seule fois (cahier 3.39) ; avant openFromHash, qui efface le lien de fiche
    App.openFromHash();
    if (MFT.updates) MFT.updates.syncLock();
  };
  App.enterClientView = function () { App.viewAsClient = true; App.render(); };
  App.leaveClientView = function () { App.viewAsClient = false; App.adminAsTruck = false; App.render(); };
  App.setTab = function (id) {
    const leaving = App.tabs[App.tabName];
    if (leaving && id !== App.tabName && leaving.dirty && leaving.dirty()) {      // planning modifié mais pas enregistré : on demande
      ui.confirmDialog({ title: 'Changements non enregistrés', text: 'Votre planning a été modifié. Enregistrer et publier avant de quitter ?', okLabel: 'Enregistrer', cancelLabel: 'Ne pas enregistrer' })
        .then(App.guard(async (ok) => { if (ok === null) return; if (ok) leaving.saveAll(); else leaving.discard(); App.setTab(id); }));      // appui à côté : on reste sur le planning
      return;
    }
    if (App.stack.length) App.popAll();
    App.tabName = id;
    Object.entries(App.tabs).forEach(([k, t]) => { t.el.style.display = k === id ? '' : 'none'; });
    if (!App.tabs[id]) {
      const scr = MFT.screens[App.mode + '_' + id]();
      scr.el.classList.add('screen', 'with-nav'); scr.el.style.zIndex = 1;
      $root().insertBefore(scr.el, App.nav); App.tabs[id] = scr; if (scr.onMount) scr.onMount();
    }
    App.nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
    const t = App.tabs[id]; if (t.onShow) t.onShow(); if (t.refresh) t.refresh();
  };
  App.push = function (scr) {
    scr.el.classList.add('screen'); scr.el.style.zIndex = 40 + App.stack.length;
    $root().appendChild(scr.el); App.stack.push(scr); if (scr.onMount) scr.onMount(); if (scr.onShow) scr.onShow();
    return scr;
  };
  App.pop = function () {
    const s = App.stack.pop(); if (!s) return; if (s.destroy) s.destroy(); s.el.remove();
    const top = App.stack[App.stack.length - 1] || App.tabs[App.tabName]; if (top) { if (top.onShow) top.onShow(); if (top.refresh) top.refresh(); }
  };
  /** Retour (bouton du téléphone) : ferme la feuille ouverte, sinon l'écran du dessus, sinon revient à l'onglet d'accueil. */
  App.back = function () {
    const ovs = document.querySelectorAll('#app .overlay');
    if (ovs.length) { ovs[ovs.length - 1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; }
    if (App.stack.length > (App.mode === null ? 1 : 0)) { App.pop(); return true; }      // l'accueil (écran de départ sans compte) ne se ferme pas
    if (App.tabDefs.length && App.tabName && App.tabName !== App.tabDefs[0][0]) { App.setTab(App.tabDefs[0][0]); return true; }
    return false;
  };
  App.popAll = function () { while (App.stack.length) { const s = App.stack.pop(); if (s.destroy) s.destroy(); s.el.remove(); } };
  App.backBtn = (label) => h('button', { class: 'icon-btn', 'aria-label': label || 'Retour', onClick: () => App.pop() }, icon('back'));

  App.queueRefresh = function () { if (App._refreshQueued) return; App._refreshQueued = true; queueMicrotask(() => { App._refreshQueued = false; App.refreshAll(); }); };
  App.refreshAll = function () {
    if (!App.store.currentUser() && !App.guest) return;
    if (MFT.push) MFT.push.sync();
    const list = [...App.stack]; if (App.tabs[App.tabName]) list.unshift(App.tabs[App.tabName]);
    list.forEach((s) => { try { if (s.refresh) s.refresh(); } catch (e) { console.error(e); } });
    App.updateBadge(); App.fireNative();
  };
  App.updateBadge = function () {
    const u = App.user(); if (!u || !App.nav) return;
    const paint = (dot, n) => { if (!dot) return; dot.textContent = n > 9 ? '9+' : n; dot.classList.toggle('hide', !n); };
    paint(App.nav.querySelector('[data-tab="alerts"] .dot'), App.store.unreadCount(u.id));
    // administration : messages de l'équipe pas encore lus sur « À traiter » (cahier 3.44)
    paint(App.nav.querySelector('[data-tab="reports"] .dot'), App.mode === 'admin' && App.store.chatUnread ? App.store.chatUnread((c) => c.kind === 'team' && c.side === 'other') : 0);
    if (MFT.chat && MFT.chat.paint) MFT.chat.paint();      // bulle « Messages » de Compte et de l'Accueil
  };
  App.fireNative = function () {
    const u = App.user(); if (!u) return;
    const fresh = []; let chatN = null;
    App.store.notificationsOf(u.id).forEach((n) => {
      const k = n.key || n.id; if (App.shown.has(k)) return; App.shown.add(k);
      if (n.type === 'chat') {      // nouveau message (cahier 3.44) : rien si la conversation est déjà ouverte, sinon un message « Répondre »
        const cid = String(n.key || '').split(':')[1];
        if (MFT.chat && MFT.chat.openId === cid) return;
        if (App.store.isCloud && n.createdAt < App.startTs - 120000) return;
        if (document.hasFocus()) chatN = Object.assign({}, n, { cid });
        else if (!(MFT.push && MFT.push.isActive()) && !(u.prefs && u.prefs.nativeNotifs === false)) MFT.platform.notify('LocalTruck', n.text);
        return;
      }
      if (App.store.isCloud && n.createdAt < App.startTs - 120000) return;          // alerte arrivée avant l'ouverture : déjà signalée par le badge
      if (u.prefs && u.prefs.nativeNotifs === false) return;
      if (document.hasFocus()) fresh.push(n);
      else if (!(MFT.push && MFT.push.isActive())) MFT.platform.notify('LocalTruck', n.text);          // avec les notifications « application fermée », le serveur l'a déjà envoyée : pas de doublon
    });
    if (chatN) ui.toast(chatN.text, null, { ms: 4500, action: { label: 'Répondre', fn: () => MFT.screens.openChat && MFT.screens.openChat(chatN.cid) } });
    // plusieurs alertes d'un coup (ouverture de l'appli) : un seul message groupé, pas une pile qui couvre la carte
    // d'autres arrivent pendant qu'il est affiché : on remplace le message par le nouveau total
    if (!fresh.length) return;
    const g = App._alertToast; const prev = g && Date.now() < g.until ? g.n : 0; if (prev) g.t.close();
    const n = prev + fresh.length; const ms = n > 1 ? 5000 : 2600;
    const t = n === 1 ? ui.toast(fresh[0].text, null, { ms }) : ui.toast(n + ' nouvelles alertes', null, Object.assign({ ms }, App.tabDefs.some((d) => d[0] === 'alerts') ? { action: { label: 'Voir', fn: () => App.setTab('alerts') } } : null));
    App._alertToast = { n, t, until: Date.now() + ms };
  };

  /* ---------------------------------------------------------- position et géocodage (jamais enregistrées) */
  App.setPos = function (pos) {
    App.pos = pos ? { lat: pos.lat, lng: pos.lng, label: pos.label || '', source: pos.source || 'manual', at: Date.now() } : null;
    App.posListeners.forEach((fn) => fn(App.pos)); App.checkProximity(); App.tellWidget();
  };
  /** Application Android : la position affichée est confiée au widget « Ouverts autour de moi », s'il est posé (elle reste dans le téléphone). Ailleurs : rien. */
  App.tellWidget = function () {
    try {
      const c = window.Capacitor; const w = c && c.Plugins && c.Plugins.WidgetOuverts; const p = App.pos; if (!p || !w || typeof w.position !== 'function') return;
      Promise.resolve(w.position({ lat: p.lat, lng: p.lng, lieu: p.label === 'Ma position' ? '' : p.label, gps: p.source === 'gps' })).catch(() => {});
    } catch (e) { /* ignore */ }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) App.tellWidget(); });
  App.onPos = (fn) => { App.posListeners.push(fn); return () => { App.posListeners = App.posListeners.filter((x) => x !== fn); }; };
  /** Application Android (mobile/native/LocalisationPlugin.java) : localisation du téléphone coupée → Android propose de l'activer. Absente (site, ancienne version) : rien. */
  const locPlugin = () => { try { const c = window.Capacitor; const p = c && c.Plugins && c.Plugins.Localisation; return p && typeof p.activer === 'function' ? p : null; } catch (e) { return null; } };
  App.locate = async function () {
    const lp = locPlugin(); let justOn = false;
    if (lp) {
      let r = null; try { r = await lp.activer(); } catch (e) { /* on tente quand même */ }
      if (r && r.on === false) { const err = new Error('Localisation du téléphone désactivée.'); err.code = 2; throw err; }
      justOn = !!(r && r.demande);
    }
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Géolocalisation indisponible.'));
      navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, source: 'gps' }), (e) => reject(e), { enableHighAccuracy: false, timeout: justOn ? 15000 : 8000, maximumAge: 60000 });      // localisation tout juste activée : le téléphone met quelques secondes à se situer
    });
  };
  App.geoSearch = async function (q) {
    try { return await MFT.geo.search(q); } catch (e) { ui.toast('Recherche d’adresse indisponible : vérifiez votre connexion.', 'err'); return []; }
  };
  App.reverse = async function (lat, lng) { try { return await MFT.geo.reverse(lat, lng); } catch (e) { return null; } };
  App.placeFromGeo = function (r) {
    const a = r.address || {}; const road = a.road || a.pedestrian || a.square || a.footway || a.path || a.cycleway || '';
    const city = a.city || a.town || a.village || a.municipality || a.hamlet || '';
    const name = (r.name && r.name !== road ? r.name : '') || road || a.neighbourhood || a.suburb || city || (r.label || '').split(',')[0];
    const address = [a.house_number, road, [a.postcode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || r.label || '';
    return { name, address, lat: r.lat, lng: r.lng, city };
  };
  App.checkProximity = function () {
    const u = App.user(); if (!u || App.mode === 'admin' || !App.pos) return;
    const created = App.store.proximityAlerts(u.id, App.pos);
    if (created.length) App.updateBadge();
  };
  /** Itinéraire vers un lieu : en attendant nos propres itinéraires (cahier 3.33), ouvre l'appli de cartes du téléphone
   *  (lien universel : appli Google Maps si elle est installée, sinon son site), à pied à moins de 2 km. */
  App.directionsUrl = function (slot) {
    const to = slot.place.lat + ',' + slot.place.lng;
    const km = App.pos ? C.haversine(App.pos.lat, App.pos.lng, slot.place.lat, slot.place.lng) : 5;
    return 'https://www.google.com/maps/dir/?api=1&destination=' + to + '&travelmode=' + (km < 2 ? 'walking' : 'driving');
  };
  App.openRoute = function (truck, slot) {
    App.store.track(truck.id, 'route'); MFT.platform.openExternal(App.directionsUrl(slot)).then((ok) => { if (!ok) ui.toast('Impossible d’ouvrir l’itinéraire.', 'err'); });
  };
  App.shareText = function (truck) {
    const s = App.store.summary(truck); let when = '';
    if (s && s.slot) when = (s.key === C.dateKey(App.store.now()) ? 'ce soir' : App.store.relDay(s.key)) + ' à ' + (s.slot.place.name || s.slot.place.address) + ', ' + C.fmtHours(s.slot);
    return truck.name + (when ? ' sera ' + when + '. ' : '. ') + 'Retrouvez-le sur LocalTruck : ' + App.shareLink(truck);
  };

  /* Gestion centralisée des erreurs métier */
  App.guard = function (fn) {
    return async function (...a) {
      try { return await fn.apply(this, a); }
      catch (e) { if (e instanceof C.UserError) ui.toast(e.message, 'err'); else { console.error(e); ui.toast('Une erreur est survenue : ' + (e && e.message || e), 'err'); } }
    };
  };

  document.addEventListener('DOMContentLoaded', () => { App.start().catch((e) => { console.error(e); document.body.textContent = 'Erreur au démarrage : ' + e.message; }); });
})();
