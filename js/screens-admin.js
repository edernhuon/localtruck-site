/* LocalTruck – espace administration : signalements, fiches, carte, journal d'activité, compte. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store; const me = () => App.user();
  const reasonLabel = (id, type) => ((type === 'review' ? C.REVIEW_REPORT_REASONS : C.REPORT_REASONS).find((r) => r.id === id) || { label: id }).label;

  /* Demandes de suppression de compte : l'administrateur valide (données effacées) ou refuse (compte réactivé). */
  U.deletionCards = function (rebuild) {
    const reqs = store().deletionRequests ? store().deletionRequests() : []; if (!reqs.length) return [];
    const decide = (r, action) => App.guard(async () => {
      const ok = await ui.confirmDialog(action === 'approve'
        ? { title: 'Supprimer définitivement ce compte ?', text: '« ' + r.name + ' » : toutes ses données' + (r.trucks.length ? ' et ses fiches (' + r.trucks.join(', ') + ')' : '') + ' seront effacées. Cette action est irréversible.', okLabel: 'Supprimer définitivement', danger: true }
        : { title: 'Refuser la demande ?', text: '« ' + r.name + ' » retrouvera son compte' + (r.trucks.length ? ' et ses fiches visibles' : '') + ' et en sera informé.', okLabel: 'Refuser la demande' });
      if (!ok) return;
      await store().decideDeletion(me().id, r.id, action); ui.toast(action === 'approve' ? 'Compte supprimé' : 'Demande refusée', 'ok'); rebuild();
    });
    return [h('div', { class: 'sec' }, 'Demandes de suppression de compte (' + reqs.length + ')'),
      h('div', { class: 'list', style: { marginBottom: '16px' } }, reqs.map((r) => h('div', { class: 'card warn', 'data-delreq': r.id },
        h('div', { class: 'row gap8' }, h('span', { class: 'bold' }, r.name), h('span', { class: 'tag' }, r.role === 'truck' ? 'Food truck' : 'Client')),
        h('div', { class: 'tiny muted mt4' }, [r.email, 'demandé ' + ui.ago(r.requestedAt)].filter(Boolean).join(' · ')),
        h('div', { class: 'small mt8' }, (r.trucks.length ? 'Fiche : ' + r.trucks.join(', ') + ' · ' : '') + r.reviews + ' avis'),
        h('div', { class: 'row gap8 mt12' }, h('button', { class: 'btn danger sm', onClick: decide(r, 'approve') }, icon('trash', 16), 'Valider la suppression'), h('button', { class: 'btn sm', onClick: decide(r, 'refuse') }, 'Refuser')))))];
  };

  /* « Il n'était pas là ? » (cahier 3.34) : absences signalées, regroupées par fiche et par créneau. */
  const absReason = (id) => (C.ABSENCE_REASONS.find((r) => r.id === id) || { label: id }).label;
  function absenceCards(list, reload) {
    if (list === undefined) return [h('div', { class: 'muted small' }, 'Chargement…')];
    if (list === null) return [ui.empty('🛠️', 'Bientôt disponible', 'Les absences signalées arriveront ici dès que le script SQL 18 aura été lancé dans Supabase.')];
    if (!list.length) return [ui.empty('✅', 'Aucune absence signalée', 'Quand un client signale qu’un food truck n’était pas au rendez-vous, ça arrive ici.')];
    return [h('p', { class: 'muted small', style: { margin: '4px 0 12px' } }, 'Signalé par les clients avec « Il n’était pas là ? ». Pour une fiche non inscrite, corrigez le planning en envoyant de nouvelles données ; pour un food truck inscrit, il a reçu une alerte.'),
      h('div', { class: 'list' }, list.map((g) => {
        const t = g.type === 'truck' ? store().getTruck(g.id) : null;
        const open = () => { if (g.type === 'truck') S.openFiche(g.id); else if (g.slug) S.openListing(g.slug); };
        return h('div', { class: 'card' },
          h('div', { class: 'row gap12' }, t ? ui.avatar(t, 'sm') : h('div', { class: 'avatar sm', style: { background: 'var(--s3)', color: 'var(--tx)' } }, C.listingInitials(g.name)),
            h('div', { class: 'grow' }, h('div', { class: 'bold' }, g.name), h('div', { class: 'tiny muted' }, (g.type === 'truck' ? 'Food truck inscrit' : 'Fiche non inscrite') + (g.city ? ' · ' + g.city : ''))),
            h('span', { class: 'tag' + (g.count > 1 ? ' sus' : '') }, g.count + ' signalement' + (g.count > 1 ? 's' : ''))),
          h('div', { class: 'small mt8' }, 'Prévu : ' + C.fmtDayShort(g.slotDate) + (g.slot ? ' · ' + g.slot : '')),
          h('div', { class: 'row gap8 mt8', style: { flexWrap: 'wrap' } }, Object.entries(g.reasons).map(([k, n]) => h('span', { class: 'tag' }, absReason(k) + ' · ' + n))),
          g.comments.map((x) => h('div', { class: 'small muted mt8', style: { borderLeft: '3px solid var(--ac)', paddingLeft: '10px', fontStyle: 'italic', userSelect: 'text' } }, '« ' + x + ' »')),
          h('div', { class: 'row gap8 mt12', style: { flexWrap: 'wrap' } },
            h('button', { class: 'btn sm grow', disabled: g.type === 'listing' && !g.slug, onClick: open }, 'Voir la fiche'),
            h('button', { class: 'btn primary sm grow', onClick: () => correctSheet(g, reload) }, 'Corriger'),
            h('button', { class: 'btn sm', onClick: App.guard(async () => { await store().resolveAbsences(g.type, g.id, g.slotDate, g.slot); ui.toast('Classé', 'ok'); reload(); }) }, 'Classer')));
      }))];
  }

  /* « Corriger » : fiche non inscrite → ses lignes d'horaires ; food truck inscrit → retirer le créneau de ses semaines habituelles.
   * Une fois corrigé, les signalements de ce créneau sont classés. */
  function correctSheet(g, reload) {
    let sh; const done = async (msg) => { await store().resolveAbsences(g.type, g.id, g.slotDate, g.slot); sh.close(); ui.toast(msg, 'ok'); reload(); };
    if (g.type === 'listing') {
      const rows = h('div', { class: 'col gap8' });
      const addRow = (text, pos) => { const inp = h('input', { class: 'inp', maxlength: '140', value: text || '', placeholder: 'Ex. : Ven. midi : Concarneau, place du Marché' }); inp._orig = text || ''; inp._pos = pos || null;
        const row = h('div', { class: 'row gap8' }, h('div', { class: 'grow' }, inp), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retirer cette ligne', onClick: () => row.remove() }, icon('trash', 18))); rows.appendChild(row); };
      (g.usual.length ? g.usual : ['']).forEach((x, i) => addRow(x, g.usualPos[i]));
      const save = h('button', { class: 'btn primary block mt12', onClick: App.guard(async () => {
        const inputs = [...rows.querySelectorAll('input')]; const usual = []; const pos = [];
        inputs.forEach((x) => { const v = x.value.replace(/\s+/g, ' ').trim(); if (!v) return; usual.push(v); pos.push(v === x._orig ? x._pos : null); });
        if (usual.length > 10) { ui.toast('10 lignes au plus.', 'err'); return; }
        await store().adminSetListingUsual(g.id, usual, pos); await done('Planning corrigé');
      }) }, 'Enregistrer et classer');
      sh = ui.openSheet('Corriger le planning', h('div', null,
        h('p', { class: 'muted small', style: { margin: '0 0 12px' } }, g.name + ' · signalé : ' + C.fmtDayShort(g.slotDate) + (g.slot ? ' · ' + g.slot : '')),
        rows, h('button', { class: 'btn sm mt8', type: 'button', onClick: () => { if (rows.children.length < 10) addRow('', null); } }, icon('plus', 16), 'Ajouter une ligne'),
        h('p', { class: 'tiny muted mt8' }, 'Une ligne modifiée ou ajoutée n’a pas de position : son repère reste dans la ville du food truck jusqu’au prochain envoi de données.'), save));
      return sh;
    }
    const t = store().getTruck(g.id);
    if (!t) { ui.toast('Ce food truck n’est plus chargé sur cet appareil. Ouvrez sa fiche puis réessayez.', 'err'); return null; }
    sh = ui.openSheet('Corriger le planning', h('div', null,
      h('p', { class: 'muted small', style: { margin: '0 0 12px' } }, t.name + ' · signalé : ' + C.fmtDayShort(g.slotDate) + (g.slot ? ' · ' + g.slot : '')),
      h('p', { class: 'small', style: { margin: '0 0 12px' } }, 'Le food truck a déjà reçu une alerte. Si ce créneau revient chaque semaine mais n’a plus lieu, vous pouvez le retirer de ses semaines habituelles.'),
      h('button', { class: 'btn primary block', onClick: App.guard(async () => {
        const ok = await ui.confirmDialog({ title: 'Retirer ce créneau ?', text: '« ' + g.slot + ' » ne sera plus répété chaque semaine sur la fiche de ' + t.name + '. Ses autres créneaux ne changent pas.', okLabel: 'Retirer' });
        if (!ok) return;
        const removed = await store().dropWeeklySlot(me().id, t.id, g.slotDate, g.slot);
        if (!removed) { ui.toast('Ce créneau n’est pas répété chaque semaine : rien à retirer.', 'err'); return; }
        await done('Créneau retiré des semaines habituelles');
      }) }, 'Retirer des semaines habituelles'),
      h('button', { class: 'btn block mt8', onClick: () => { sh.close(); S.openFiche(t.id); } }, 'Voir la fiche')));
    return sh;
  }

  S.admin_reports = function () {
    const body = h('div', { class: 'scroll pad' });
    let tab = 'reports'; let reqs = null, spots = null; let abs;      // abs : undefined = chargement, null = script SQL 18 pas lancé, [] = liste
    const loadAbs = () => { if (!store().adminAbsences) { abs = []; return; } store().adminAbsences().then((l) => { abs = l; build(); }).catch(() => { abs = abs || []; build(); }); };
    // « À traiter » (cahier 3.44 et 3.45, maquettes A1 et M7) : tout ce qui attend une action, avec un chiffre sur chaque sujet
    const loadDem = () => Promise.all([store().adminRequests().then((l) => { reqs = l; }).catch(() => {}), store().adminSpots().then((l) => { spots = l; }).catch(() => {})]).then(() => build());
    const segBar = (nRep, nMsg, nDem) => h('div', { class: 'seg', style: { marginBottom: '12px' } },
      h('button', { class: tab === 'reports' ? 'on' : '', onClick: () => { tab = 'reports'; build(); } }, 'Signalés' + (nRep ? ' · ' + nRep : '')),
      h('button', { class: tab === 'msgs' ? 'on' : '', onClick: () => { tab = 'msgs'; build(); store().loadChats(true).catch(() => {}); } }, 'Messages' + (nMsg ? ' · ' + nMsg : '')),
      h('button', { class: tab === 'dem' ? 'on' : '', onClick: () => { tab = 'dem'; build(); loadDem(); } }, 'Demandes' + (nDem ? ' · ' + nDem : '')));
    const teamChats = () => (store().chatSupported() ? store().chats().filter((c) => c.kind === 'team' && c.side === 'other') : []);
    function msgsView(list) {
      if (!store().chatSupported()) return [ui.empty('🛠️', 'Bientôt disponible', 'Les messages arriveront ici dès que le script SQL 20 aura été lancé dans Supabase.')];
      const tag = (c) => h('span', { class: 'ctag' + (c.userTrucks.length ? ' ft' : '') }, c.userTrucks.length ? 'food truck' : 'client');
      const row = (c) => U.chatConvRow(Object.assign({}, c, { lastText: (c.subject ? U.chatSubject(c.subject) + ' · ' : '') + c.lastText }), { tag: tag(c) });
      const todo = list.filter((c) => c.status !== 'done'); const done = list.filter((c) => c.status === 'done');
      return [todo.length ? h('div', { class: 'conv-list' }, todo.map(row)) : ui.empty('✅', 'Aucun message en attente', 'Les messages des clients et des food trucks à l’équipe LocalTruck arriveront ici.'),
        done.length ? h('div', { class: 'sec' }, h('span', { class: 'small bold' }, 'Traités')) : null,
        done.length ? h('div', { class: 'conv-list' }, done.map(row)) : null];
    }
    function build() {
      const keep = body.scrollTop; const reports = store().openReports(); const groups = new Map(); const delCards = U.deletionCards(build).concat(U.listingRemovalCards ? U.listingRemovalCards(build) : [], U.adminMarkets ? [U.adminMarkets(build)].filter(Boolean) : []);
      reports.forEach((r) => { const k = r.targetType + ':' + r.targetId; if (!groups.has(k)) groups.set(k, { type: r.targetType, id: r.targetId, items: [] }); groups.get(k).items.push(r); });
      const cards = [...groups.values()].map((g) => {
        let head, actions = [];
        if (g.type === 'truck') {
          const t = store().getTruck(g.id); if (!t) return null; const n = store().reportCount(t.id);
          head = h('div', { class: 'row gap12' }, ui.avatar(t, 'sm'), h('div', { class: 'grow' }, h('div', { class: 'row gap8' }, h('span', { class: 'bold' }, t.name), n > C.SUSPECT_THRESHOLD ? ui.suspectIcon() : null), h('div', { class: 'tiny muted' }, 'Fiche food truck' + (t.hidden ? ' · masquée' : ''))), h('span', { class: 'tag ' + (n > C.SUSPECT_THRESHOLD ? 'sus' : '') }, n + ' signalement' + (n > 1 ? 's' : '')));
          actions = [h('button', { class: 'btn sm', onClick: () => S.openFiche(t.id) }, icon('eye', 16), 'Voir la fiche'), h('button', { class: 'btn sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'truck', t.id, 'dismiss'); ui.toast('Signalements classés : le point d’exclamation est retiré'); }) }, 'Classer sans suite'), h('button', { class: 'btn danger sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'truck', t.id, 'hide'); ui.toast('Fiche masquée'); }) }, 'Masquer la fiche')];
        } else if (g.type === 'review') {
          const r = store().db.reviews.find((x) => x.id === g.id); if (!r) return null; const t = store().getTruck(r.truckId);
          head = h('div', null, h('div', { class: 'row gap8' }, ui.stars(r.rating, 15), h('span', { class: 'small bold' }, r.userName), h('span', { class: 'tiny muted' }, '· avis sur ' + (t ? t.name : '?'))), h('div', { class: 'small mt4', style: { userSelect: 'text' } }, r.text || '(sans texte)'));
          actions = [h('button', { class: 'btn danger sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'review', r.id, 'delete'); ui.toast('Avis supprimé'); }) }, icon('trash', 16), 'Supprimer l’avis'), h('button', { class: 'btn sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'review', r.id, 'dismiss'); }) }, 'Classer sans suite')];
        } else if (g.type === 'conversation') {      // messagerie (cahier 3.44) : l'administration peut la lire tant que le signalement est ouvert
          const c = store().chats().find((x) => x.id === g.id);
          head = h('div', { class: 'row gap12' }, h('div', { class: 'avatar sm quiet' }, '💬'), h('div', { class: 'grow' }, h('div', { class: 'bold' }, 'Conversation signalée'), h('div', { class: 'tiny muted' }, c ? (c.userName || 'Client') + ' ↔ ' + (c.truckName || 'food truck') : 'Entre un client et un food truck')));
          actions = [h('button', { class: 'btn sm', onClick: () => S.openChat(g.id) }, icon('eye', 16), 'Lire la conversation'), h('button', { class: 'btn sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'conversation', g.id, 'dismiss'); ui.toast('Signalement classé'); }) }, icon('check', 16), 'Classer')];
        } else {
          const e = store().db.events.find((x) => x.id === g.id); if (!e) return null;
          head = h('div', null, h('div', { class: 'bold' }, e.name), h('div', { class: 'tiny muted' }, 'Événement · ' + C.fmtDayLong(e.date) + ' · ' + e.place.name));
          actions = [h('button', { class: 'btn danger sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'event', e.id, 'delete'); ui.toast('Événement supprimé'); }) }, 'Supprimer l’événement'), h('button', { class: 'btn sm', onClick: App.guard(async () => { await store().resolveReports(me().id, 'event', e.id, 'dismiss'); }) }, 'Classer sans suite')];
        }
        return h('div', { class: 'card' }, head, h('div', { class: 'mt12 col gap8' }, g.items.map((r) => h('div', { class: 'small', style: { borderLeft: '3px solid var(--bd)', paddingLeft: '10px' } }, h('b', null, reasonLabel(r.reason, g.type)), h('span', { class: 'muted' }, ' · ' + r.userName + ' · ' + ui.ago(r.createdAt, store().now())), r.comment ? h('div', { class: 'muted', style: { userSelect: 'text' } }, r.comment) : null))), h('div', { class: 'row gap8 mt12', style: { flexWrap: 'wrap' } }, actions));
      }).filter(Boolean);
      const chats = teamChats(); const nMsg = chats.filter((c) => c.status !== 'done').length;
      const nAbs = abs && abs.length ? abs.length : 0; const evt = U.adminRequestCards ? U.adminRequestCards(reqs, spots, loadDem) : []; const nDem = delCards.length + (reqs || []).filter(U.requestTodo || (() => false)).length;
      let view;
      if (tab === 'msgs') view = msgsView(chats);
      else if (tab === 'dem') view = delCards.length || evt.length ? delCards.concat(evt) : [ui.empty('✅', 'Aucune demande en attente', 'Les demandes d’événements, les emplacements et marchés proposés, les suppressions de compte et les retraits de fiche arriveront ici.')];
      else view = [h('p', { class: 'muted small', style: { margin: '4px 0 12px' } }, 'Une fiche signalée par plus de ' + C.SUSPECT_THRESHOLD + ' utilisateurs différents affiche automatiquement un point d’exclamation « suspect » aux clients.'),
        cards.length ? h('div', { class: 'list' }, cards) : ui.empty('✅', 'Aucun signalement en attente', 'Tout est calme. Les signalements de fiches, d’avis et d’événements arriveront ici.'),
        nAbs ? h('div', { class: 'sec' }, h('span', { class: 'small bold' }, 'Absences signalées · ' + nAbs)) : null, ...(nAbs ? absenceCards(abs, loadAbs) : [])];
      body.replaceChildren(segBar(cards.length + nAbs, nMsg, nDem), ...view, h('div', { style: { height: '24px' } }));
      body.scrollTop = keep;
    }
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar', style: { paddingLeft: '16px' } }, h('h1', null, 'À traiter')), body), refresh: build, onMount: () => { build(); loadAbs(); loadDem(); store().loadChats(true).catch(() => {}); } };
  };

  /* Onglet « Fiches » séparé en deux (cahier 3.35) : les food trucks (fiches et comptes), puis les clients (nom, e-mail, inscription, dernière visite). */
  S.admin_trucks = function () {
    let q = ''; let tab = 'trucks'; let acc;      // acc : undefined = chargement, null = script SQL 18 pas lancé, sinon { clients, trucks }
    let testIds = new Set();      // comptes de test (cahier 3.47, script SQL 21)
    const loadTests = () => { if (!store().isCloud || !store().adminSupported || !store().adminSupported()) return; store().adminTestAccounts().then((l) => { testIds = new Set(l.map((a) => a.id)); draw(); }).catch(() => {}); };
    function clientSheet(a) {
      let sh; const acct = { id: a.id, name: a.name, isTest: testIds.has(a.id) };
      sh = ui.openSheet(a.name || 'Client', h('div', { class: 'col gap8' }, h('div', { class: 'small muted', style: { userSelect: 'text' } }, [a.email, since(a), seen(a)].filter(Boolean).join(' · ')),
        acct.isTest ? h('span', { class: 'tag test', style: { alignSelf: 'flex-start' } }, 'Compte de test') : null,
        U.adminTestToggle(acct, () => { sh.close(); loadTests(); }) || h('div', { class: 'tiny muted' }, 'Comptes de test : disponible dès que le script SQL 21 aura été lancé dans Supabase.')));
    }
    const body = h('div', { class: 'scroll pad' }); const list = h('div', { class: 'list mt12' }); const segHost = h('div');
    const input = h('input', { type: 'search', 'aria-label': 'Rechercher', placeholder: 'Nom, e-mail ou food truck', onInput: (e) => { q = C.norm(e.target.value); if (tab === 'census') census.search(); else draw(); } });
    const loadAcc = () => { if (!store().adminAccounts) { acc = null; return; } store().adminAccounts().then((r) => { acc = r; draw(); }).catch(() => { if (acc === undefined) acc = null; draw(); }); };
    const seen = (a) => (a.deletionRequestedAt ? 'suppression demandée' : a.lastSeen ? 'vu' + ' ' + ui.ago(a.lastSeen) : 'pas encore revenu');
    const since = (a) => (a.createdAt ? 'Inscrit le ' + C.fmtDateShort(a.createdAt) : '');
    function drawSeg() {
      const nT = store().db.trucks.length, nC = acc && acc.clients ? acc.clients.length : null;
      const chip = (id, label) => h('button', { class: 'chip' + (tab === id ? ' on' : ''), type: 'button', onClick: () => { if (tab === id) return; tab = id; draw(); if (id === 'listings') loadListings(); if (id === 'census') census.load(true); } }, label);
      segHost.replaceChildren(h('div', { class: 'chips' }, chip('trucks', 'Inscrits · ' + nT), chip('listings', 'Non inscrits' + (listings ? ' · ' + listings.length : '')),
        chip('census', 'Recensés' + (census.total != null ? ' · ' + census.total.toLocaleString('fr-FR') : '')), chip('clients', 'Clients' + (nC != null ? ' · ' + nC : ''))));
      input.placeholder = tab === 'clients' ? 'Nom ou e-mail' : tab === 'census' ? 'Nom, commune ou département' : tab === 'listings' ? 'Nom ou ville' : 'Nom, e-mail ou food truck';
    }
    // Non inscrits : les fiches provisoires (partie 12), toute la France
    let listings = null;
    const loadListings = () => { if (listings || !store().allListings) return; store().allListings().then((l) => { listings = l || []; draw(); }).catch(() => { listings = []; draw(); }); };
    function drawListings() {
      if (!store().isCloud) { list.replaceChildren(ui.empty('🛠️', 'Avec le service en ligne seulement', 'Les fiches provisoires sont dans la base en ligne.')); return; }
      if (!listings) { list.replaceChildren(h('div', { class: 'muted small' }, 'Chargement…')); return; }
      const rows = listings.filter((l) => !q || C.norm(l.name + ' ' + l.city + ' ' + l.department).includes(q)).sort((a, b) => (a.city || '').localeCompare(b.city || '', 'fr') || a.name.localeCompare(b.name, 'fr'));
      list.replaceChildren(...(rows.length ? rows.slice(0, 300).map((l) => U.listingRow({ listing: l }, { onClick: () => S.openListing(l.slug) })) : [ui.empty('🚚', 'Aucune fiche provisoire', q ? 'Aucun résultat pour cette recherche.' : 'Les fiches provisoires apparaîtront ici.')]),
        rows.length > 300 ? h('div', { class: 'tiny muted center mt8' }, '300 premières affichées : précisez la recherche.') : null);
    }
    const census = U.censusView(() => q, list, () => drawSeg(), () => tab === 'census');
    function drawTrucks() {
      const byOwner = new Map((acc && acc.trucks ? acc.trucks : []).map((a) => [a.id, a]));
      const trucks = store().db.trucks.filter((t) => { const o = store().getUser(t.ownerId); const a = byOwner.get(t.ownerId); return !q || C.norm(t.name + ' ' + t.cuisines.join(' ') + ' ' + ((o && o.email) || '') + ' ' + ((a && (a.email + ' ' + a.name)) || '')).includes(q); });
      const items = trucks.map((t) => { const n = store().reportCount(t.id); const owner = store().getUser(t.ownerId); const a = byOwner.get(t.ownerId);
        return h('div', { class: 'item', onClick: () => S.openFiche(t.id) }, ui.avatar(t, 'sm'), h('div', { class: 'grow' }, h('div', { class: 'row gap8' }, h('span', { class: 't ell' }, t.name), n > C.SUSPECT_THRESHOLD ? ui.suspectIcon() : null),
          h('div', { class: 's ell' }, a ? [a.name, a.email].filter(Boolean).join(' · ') : (owner && (owner.email || owner.name)) || (t.demo ? 'démo' : '')),
          a ? h('div', { class: 'tiny muted' }, [since(a), seen(a), a.truck && a.truck.members ? a.truck.members + ' équipier' + (a.truck.members > 1 ? 's' : '') : ''].filter(Boolean).join(' · ')) : null,
          h('div', { class: 'row gap8 mt4', style: { flexWrap: 'wrap' } }, t.verified ? h('span', { class: 'tag ver' }, 'Vérifié') : h('span', { class: 'tag unv' }, 'Non vérifié'), t.hidden ? h('span', { class: 'tag cancelled' }, 'Masquée') : null, n ? h('span', { class: 'tag' + (n > C.SUSPECT_THRESHOLD ? ' sus' : '') }, n + ' signalement' + (n > 1 ? 's' : '')) : null, t.demo ? (store().isCloud ? h('span', { class: 'tag test' }, 'Test') : h('span', { class: 'tag' }, 'démo')) : null)), icon('right')); });
      // comptes food truck sans fiche (inscription pas terminée)
      const orphans = (acc && acc.trucks ? acc.trucks : []).filter((a) => !a.truck && (!q || C.norm(a.name + ' ' + a.email).includes(q))).map((a) =>
        h('div', { class: 'item' }, h('div', { class: 'avatar sm', style: { background: 'var(--s3)', color: 'var(--tx)' } }, '?'), h('div', { class: 'grow' }, h('div', { class: 't ell' }, 'Sans fiche'), h('div', { class: 's ell' }, [a.name, a.email].filter(Boolean).join(' · ')), h('div', { class: 'tiny muted' }, [since(a), 'fiche pas encore créée'].filter(Boolean).join(' · '))), h('span', { class: 'tag' }, 'À suivre')));
      const all = items.concat(orphans);
      list.replaceChildren(...(all.length ? all : [ui.empty('🚚', 'Aucune fiche', q ? 'Aucun résultat pour cette recherche.' : 'Les fiches des food trucks apparaîtront ici.')]));
    }
    function drawClients() {
      if (acc === undefined) { list.replaceChildren(h('div', { class: 'muted small' }, 'Chargement…')); return; }
      if (acc === null) { list.replaceChildren(ui.empty('🛠️', 'Bientôt disponible', 'La liste des clients apparaîtra dès que le script SQL 18 aura été lancé dans Supabase.')); return; }
      const rows = acc.clients.filter((a) => !q || C.norm(a.name + ' ' + a.email).includes(q));
      const ini = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
      list.replaceChildren(...(rows.length ? rows.slice(0, 500).map((a) => h('div', { class: 'item', onClick: () => clientSheet(a) }, h('div', { class: 'avatar sm', style: { background: 'var(--s3)', color: 'var(--tx)', borderRadius: '50%' } }, ini(a.name)),
        h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 't ell' }, a.name), h('div', { class: 's ell', style: { userSelect: 'text' } }, a.email), h('div', { class: 'tiny muted' }, [since(a), seen(a)].filter(Boolean).join(' · '))),
        testIds.has(a.id) ? h('span', { class: 'tag test' }, 'Test') : null, a.deletionRequestedAt ? h('span', { class: 'tag soon' }, 'À traiter') : null)) : [ui.empty('👤', 'Aucun client', q ? 'Aucun résultat pour cette recherche.' : 'Les comptes clients apparaîtront ici.')]),
        rows.length > 500 ? h('div', { class: 'tiny muted center mt8' }, '500 premiers affichés : précisez la recherche.') : null);
    }
    function draw() { drawSeg(); if (tab === 'clients') drawClients(); else if (tab === 'listings') drawListings(); else if (tab === 'census') census.draw(); else drawTrucks(); }
    function build() { draw(); }
    body.append(segHost, h('div', { class: 'searchbar', style: { marginTop: '12px' } }, icon('search', 20), input), list, h('p', { class: 'tiny muted mt12' }, 'Visible de l’administration seulement. Jamais de position.'));
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar', style: { paddingLeft: '16px' } }, h('h1', null, 'Fiches')), body), refresh: build, onMount: () => { build(); loadAcc(); loadTests(); if (store().isCloud) census.load(true); } };
  };

  /* ---- Recensés (cahier 3.46, maquettes A3 et A4) : le recensement d'Edern et son suivi, lus page par page sur le serveur */
  const CENSUS = [['todo', 'À vérifier', 'a'], ['contacted', 'Contacté', 'p'], ['registered', 'Inscrit', 'c'], ['inactive', 'Plus en activité', 'x'], ['not_truck', 'Pas un food truck', 'x']];
  const censusLabel = (st) => (CENSUS.find((x) => x[0] === st) || CENSUS[0])[1];
  U.censusView = function (getQ, list, onCounts, active) {
    let status = 'todo'; let items = []; let counts = {}; let busy = false; let more = false; let missing = false; let timer = null; let seq = 0;
    const api = { total: null };
    const linksTxt = (x) => [x.instagram ? 'Instagram' : '', x.facebook ? 'Facebook' : '', x.website ? 'site' : ''].filter(Boolean).join(' · ') || 'aucun lien';
    api.load = function (reset) {
      if (!store().isCloud || (store().censusSupported && !store().censusSupported())) { missing = true; api.draw(); return; }
      if (busy && !reset) return; const my = ++seq; busy = true; if (reset) { items = []; more = false; } api.draw();
      store().adminCensus(getQ(), status, reset ? 0 : items.length, 100).then((r) => {
        if (my !== seq) return; counts = r.counts || {}; api.total = r.total; items = (reset ? [] : items).concat(r.items); more = r.items.length === 100;
      }).catch((e) => { if (my === seq) { if (store().censusSupported && !store().censusSupported()) missing = true; else ui.toast((e && e.message) || 'Liste indisponible.', 'err'); } })
        .then(() => { if (my === seq) { busy = false; api.draw(); onCounts(); } });
    };
    api.search = () => { clearTimeout(timer); timer = setTimeout(() => api.load(true), 300); };
    api.draw = function () {
      if (active && !active()) return;
      if (missing) { list.replaceChildren(ui.empty('🛠️', 'Bientôt disponible', store().isCloud ? 'Le recensement arrive dès que le script SQL 22 et son import auront été lancés dans Supabase.' : 'Avec le service en ligne seulement.')); return; }
      const chips = h('div', { class: 'chips' }, ...CENSUS.map(([id, label]) => h('button', { class: 'chip' + (status === id ? ' on' : ''), type: 'button', onClick: () => { if (status === id) return; status = id; api.load(true); } },
        label + (counts[id] ? ' · ' + Number(counts[id]).toLocaleString('fr-FR') : ''))));
      const rows = items.map((x) => h('div', { class: 'item', role: 'button', tabindex: '0', onClick: () => censusSheet(x, () => api.load(true)) },
        h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 't ell' }, x.masked ? 'Nom masqué' : x.name),
          h('div', { class: 's ell' }, [x.commune + (x.department ? ' (' + x.department + ')' : ''), linksTxt(x)].join(' · ')),
          x.listing || x.truckName || !x.placed ? h('div', { class: 'tiny muted' }, x.truckName ? 'Fiche : ' + x.truckName : x.listing ? 'Déjà une fiche provisoire sur la carte' : 'Hors de la carte (outre-mer ou commune introuvable)') : null),
        h('span', { class: 'tag' + (x.status === 'registered' ? ' ver' : x.status === 'contacted' ? ' soon' : x.status === 'todo' ? '' : ' cancelled') }, censusLabel(x.status))));
      list.replaceChildren(chips, ...(rows.length ? rows : [busy ? h('div', { class: 'muted small mt8' }, 'Chargement…') : ui.empty('🔎', 'Aucun food truck recensé ici', getQ() ? 'Aucun résultat pour cette recherche.' : 'Rien dans cet état.')]),
        more ? h('button', { class: 'btn block mt8', type: 'button', disabled: busy, onClick: () => api.load(false) }, busy ? 'Chargement…' : 'Voir plus') : null);
    };
    return api;
  };
  /** A4 : un recensé ouvert. L'état change en un geste ; « Inscrit » le relie à la fiche du food truck. */
  function censusSheet(x, after) {
    let sh; const open = (url) => MFT.platform.openExternal(url).then((ok) => { if (!ok) ui.toast('Impossible d’ouvrir le lien.', 'err'); });
    const save = async (patch, msg) => { await store().adminCensusSet(x.id, patch); Object.assign(x, patch); if (msg) ui.toast(msg, 'ok'); paint(); after(); };
    const note = h('textarea', { class: 'inp', rows: '3', maxlength: '1000', placeholder: 'Ex. : message envoyé le 21/12, en attente.' }); note.value = x.note || '';
    const body = h('div', { class: 'col gap8' });
    function pickTruck() {
      let ps; const inp = h('input', { class: 'inp', type: 'search', placeholder: 'Nom du food truck inscrit' }); const res = h('div', { class: 'list mt8' });
      const draw = () => { const qq = C.norm(inp.value); const ts = store().db.trucks.filter((t) => !qq || C.norm(t.name).includes(qq)).slice(0, 30);
        res.replaceChildren(...(ts.length ? ts.map((t) => h('div', { class: 'item', onClick: App.guard(async () => { ps.close(); await save({ status: 'registered', truckId: t.id, truckName: t.name }, 'Relié à ' + t.name); }) }, ui.avatar(t, 'sm'), h('div', { class: 'grow t ell' }, t.name))) : [h('div', { class: 'small muted' }, 'Aucune fiche à ce nom.')])); };
      inp.addEventListener('input', draw); ps = ui.openSheet('Relier à une fiche', h('div', null, inp, res)); draw(); setTimeout(() => inp.focus(), 50);
    }
    function paint() {
      const links = [];
      if (x.instagram) links.push(h('button', { class: 'btn sm', type: 'button', onClick: () => open(C.socialUrl('instagram', x.instagram)) }, icon('instagram', 16), 'Instagram'));
      if (x.facebook) links.push(h('button', { class: 'btn sm', type: 'button', onClick: () => open('https://www.facebook.com/search/top?q=' + encodeURIComponent(x.facebook)) }, 'f · ' + x.facebook));
      if (x.website) links.push(h('button', { class: 'btn sm', type: 'button', onClick: () => open(x.website) }, 'Site web'));
      body.replaceChildren(
        h('div', { class: 'small muted', style: { marginTop: '-4px', userSelect: 'text' } }, x.commune + (x.postcode ? ' (' + x.postcode + ')' : '') + (x.departmentName ? ' · ' + x.departmentName : '')),
        links.length ? h('div', { class: 'row gap8', style: { flexWrap: 'wrap' } }, links) : h('div', { class: 'small muted' }, 'Aucun lien dans le recensement.'),
        h('div', { class: 'sec' }, h('span', null, 'État')),
        h('div', { class: 'chips' }, ...CENSUS.map(([id, label]) => h('button', { class: 'chip' + (x.status === id ? ' on' : ''), type: 'button', onClick: App.guard(async () => {
          if (id === x.status) return;
          if (id === 'registered') return pickTruck();
          await save({ status: id, truckId: null, truckName: '' }, label);
        }) }, label))),
        x.status === 'registered' ? h('div', { class: 'card small' }, 'Relié à la fiche ', h('b', null, x.truckName || '?'), ' · ', h('span', { class: 'link', onClick: () => { sh.close(); if (x.truckId) S.openFiche(x.truckId); } }, 'Voir la fiche')) : null,
        h('div', { class: 'sec' }, h('span', null, 'Note privée')), note,
        h('button', { class: 'btn sm', type: 'button', style: { alignSelf: 'flex-start' }, onClick: App.guard(async () => { await save({ note: note.value.trim() }, 'Note enregistrée'); }) }, 'Enregistrer la note'),
        h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'bold' }, 'Compté dans le secteur de ' + (x.commune || 'sa commune')),
          h('div', { class: 'tiny muted' }, !x.placed ? 'Hors de la carte : pas de secteur.' : x.listing ? 'Déjà une fiche provisoire sur la carte : pas compté.' : x.status === 'todo' || x.status === 'contacted' ? (x.inSector ? 'Il fait partie des ' + x.sectorN + ' du secteur.' : 'Retiré du secteur.') : 'Pas compté dans cet état.')),
          ui.toggle(x.inSector, App.guard(async (on) => { await save({ inSector: on }, on ? 'Compté dans le secteur' : 'Retiré du secteur'); }))),
        h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { class: 'bold' }, 'Nom affiché aux clients'), h('div', { class: 'tiny muted' }, x.masked ? 'Nom masqué (« 1 autre food truck »)' : 'Nom commercial')),
          ui.toggle(!x.masked, App.guard(async (on) => { await save({ masked: !on }, on ? 'Nom affiché' : 'Nom masqué'); }))));
    }
    paint(); sh = ui.openSheet(x.name, body);
  }

  /* ---- Audience : compteurs anonymes (ouvertures, comptes, installations…) et zones « Prévenez-moi » */
  const FUNNEL_STEPS = [
    ['visit', 'Ouvertures'], ['fiche', 'Fiches consultées'], ['wall', 'Compte demandé (sans compte)'], ['signup', 'Comptes clients créés'],
    ['follow', 'Food trucks suivis'], ['zone', 'Zones « Prévenez-moi »'], ['install_shown', 'Installation proposée'], ['install_click', 'Installation touchée'], ['installed', 'Installations terminées'],
  ];
  const PLATFORM_NAMES = { web: 'site', pwa: 'site installé', apk: 'APK' };
  const pct = (a, b) => (b ? (Math.round(a / b * 1000) / 10).toString().replace('.', ',') + ' %' : '–');
  U.audienceCard = function () {
    const a = store().audience && store().audience(); if (!a) return null;
    const rows = a.funnel || []; const sum = (step, k) => rows.filter((r) => r.step === step).reduce((t, r) => t + (r[k] || 0), 0);
    const split = (step) => ['web', 'pwa', 'apk'].map((p) => [p, rows.filter((r) => r.step === step && r.platform === p).reduce((t, r) => t + (r.d30 || 0), 0)]).filter(([, n]) => n).map(([p, n]) => PLATFORM_NAMES[p] + ' ' + n).join(' · ');
    const cell = (txt, bold) => h(bold ? 'b' : 'span', { class: bold ? '' : 'small muted', style: { width: '44px', textAlign: 'right', flex: 'none' } }, txt);
    const line = ([step, label]) => h('div', { class: 'kv', style: { alignItems: 'flex-start', gap: '6px' }, 'data-step': step },
      h('span', { class: 'muted grow', style: { minWidth: 0 } }, label, split(step) ? h('div', { class: 'tiny' }, split(step)) : null), cell(sum(step, 'd7')), cell(sum(step, 'd30'), true));
    const zones = a.zone_top || [];
    return h('div', null,
      h('div', { class: 'sec' }, 'Audience (anonyme)'),
      h('div', { class: 'card' },
        h('div', { class: 'kv', style: { gap: '6px', paddingTop: 0 } }, h('span', { class: 'grow' }), cell('7 j'), cell('30 j')),
        FUNNEL_STEPS.map(line),
        h('div', { class: 'sep', style: { margin: '10px 0' } }),
        h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Ouvertures → comptes créés (30 j)'), h('b', null, pct(sum('signup', 'd30'), sum('visit', 'd30')))),
        h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Abonnements aux food trucks (total)'), h('b', null, (a.follows || 0) + ' pour ' + (a.clients || 0) + ' client' + ((a.clients || 0) > 1 ? 's' : ''))),
        h('div', { class: 'tiny muted mt8' }, 'Chaque appareil compte au plus une fois par jour et par étape. Aucun identifiant n’est enregistré.')),
      h('div', { class: 'sec' }, 'Clients qui attendent un food truck'),
      h('div', { class: 'card' },
        h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Zones « Prévenez-moi »'), h('b', null, a.zones || 0)),
        zones.length ? zones.map((z) => h('div', { class: 'kv' }, h('span', { class: 'muted' }, z.label), h('b', null, z.n))) : h('div', { class: 'small muted' }, 'Aucune zone pour l’instant. Les villes les plus demandées apparaîtront ici : elles disent où recruter des food trucks.')));
  };

  /* ---- Présence en direct : combien de personnes sont là, quels COMPTES sont connectés, et l'affluence (réservé à l'administration) */
  const PRES_ROLE = { client: 'Client', truck: 'Food truck', admin: 'Administrateur' };
  const PRES_PLAT = { web: 'site', pwa: 'site installé', apk: 'APK' };
  const presCache = { at: 0, data: null, busy: null };
  /** Dernier état connu (relu au plus toutes les 10 s) : sert à la carte du compte et à la page « En ligne ». */
  async function loadPresence(force) {
    if (!force && presCache.data && Date.now() - presCache.at < 10000) return presCache.data;
    if (presCache.busy) return presCache.busy;
    presCache.busy = store().adminPresence().then((d) => { presCache.data = d; presCache.at = Date.now(); return d; }).finally(() => { presCache.busy = null; });
    return presCache.busy;
  }
  const presMissing = (e) => e && !e.network && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429;
  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

  U.presenceCard = function () {
    if (!store().isCloud) return null;
    const big = h('div', { class: 'disp', style: { fontSize: '34px', lineHeight: 1 } }, '…'); const sub = h('div', { class: 'small muted mt4' }, 'Lecture en cours…');
    const card = h('div', { class: 'card', 'data-presence': '' }, h('div', { class: 'row gap12' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), h('div', { class: 'grow' }, big, sub), h('button', { class: 'btn sm', onClick: () => App.push(S.admin_presence()) }, 'Détail', icon('right', 16))));
    loadPresence().then((d) => { big.textContent = String(d.total); sub.textContent = plural(d.accounts, 'compte', 'comptes') + ' · ' + plural(d.guests, 'visiteur sans compte', 'visiteurs sans compte'); })
      .catch((e) => { big.textContent = '–'; sub.textContent = presMissing(e) ? 'Script « 10-presence.sql » pas encore exécuté dans Supabase.' : 'Indisponible pour le moment.'; });
    return h('div', null, h('div', { class: 'sec' }, 'En ligne en ce moment'), card);
  };

  S.admin_presence = function () {
    let data = null; let state = 'loading'; let timer = 0; let alive = true;
    const body = h('div', { class: 'scroll pad' });
    async function load() {
      try { data = await loadPresence(true); state = 'ok'; } catch (e) { state = presMissing(e) ? 'missing' : (data ? 'ok' : 'error'); }
      if (alive) draw();
    }
    const hm = (ts) => { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ' h'; };
    function chart(items, label, valueOf) {
      const max = Math.max(1, ...items.map(valueOf));
      return h('div', { class: 'bars', style: { height: '120px', gap: items.length > 14 ? '3px' : '8px' } }, items.map((it) => h('div', { class: 'bar' },
        items.length > 14 ? null : h('b', null, valueOf(it) || ''),
        h('i', { style: { height: Math.max(3, valueOf(it) / max * 72) + 'px', opacity: valueOf(it) ? 1 : .25 } }), label(it))));
    }
    function draw() {
      const keep = body.scrollTop; const nodes = [];
      if (state === 'missing') nodes.push(ui.empty('🛠️', 'Présence pas encore activée', 'Exécutez le script « 10-presence.sql » dans le SQL Editor de Supabase, puis revenez ici.'));
      else if (state === 'error' || !data) nodes.push(ui.empty(state === 'loading' ? '⏳' : '📡', state === 'loading' ? 'Chargement…' : 'Indisponible pour le moment', state === 'loading' ? '' : 'Vérifiez la connexion ; la page se remet à jour toute seule.'));
      else {
        const d = data; const now = Date.parse(d.at) || Date.now();
        nodes.push(h('div', { class: 'card', 'data-pres-total': d.total },
          h('div', { class: 'row gap12' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), h('div', { class: 'grow' }, h('div', { class: 'disp', style: { fontSize: '40px', lineHeight: 1 } }, String(d.total)), h('div', { class: 'small muted mt4' }, d.total > 1 ? 'personnes en ligne' : 'personne en ligne'))),
          h('div', { class: 'sep', style: { margin: '12px 0 4px' } }),
          h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Comptes connectés'), h('b', null, d.accounts)),
          h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Visiteurs sans compte'), h('b', null, d.guests))));
        nodes.push(h('div', { class: 'sec' }, 'Comptes connectés (' + d.users.length + ')'));
        nodes.push(d.users.length
          ? h('div', { class: 'list' }, d.users.map((u) => h('div', { class: 'item', 'data-pres-user': u.id, style: { cursor: 'default' } },
            h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'row gap8' }, h('span', { class: 't ell', style: { userSelect: 'text' } }, u.name || 'Sans nom'), h('span', { class: 'tag' }, PRES_ROLE[u.role] || u.role)),
              h('div', { class: 'tiny muted mt4' }, 'Connecté depuis ' + Math.max(1, Math.round((now - Date.parse(u.since)) / 60000)) + ' min · ' + (PRES_PLAT[u.platform] || u.platform) + ' · actif ' + ui.ago(Date.parse(u.last_seen), now))))))
          : h('div', { class: 'card small muted' }, 'Aucun compte connecté pour l’instant.'));
        // 24 dernières heures : une barre par heure (pic de la tranche)
        const startH = new Date(now); startH.setMinutes(0, 0, 0); const hours = [];
        for (let i = 23; i >= 0; i--) { const t = startH.getTime() - i * 3600000; const row = (d.hours || []).find((x) => Math.abs(Date.parse(x.h) - t) < 1800000); hours.push({ t, total: row ? row.total : 0, accounts: row ? row.accounts : 0 }); }
        const peak = hours.reduce((m, x) => (x.total > m.total ? x : m), hours[0]);
        nodes.push(h('div', { class: 'sec' }, 'Affluence, dernières 24 h'));
        nodes.push(h('div', { class: 'card', 'data-pres-hours': '' }, chart(hours, (x) => ((new Date(x.t).getHours()) % 6 === 0 ? String(new Date(x.t).getHours()) : ''), (x) => x.total),
          h('div', { class: 'tiny muted mt8' }, peak.total ? 'Pic : ' + plural(peak.total, 'personne', 'personnes') + ' vers ' + hm(peak.t) + '.' : 'Pas encore d’affluence enregistrée.')));
        // 14 derniers jours
        const days = []; const today = C.dateKey(store().now());
        for (let i = 13; i >= 0; i--) { const k = C.addDaysKey(today, -i); const row = (d.days || []).find((x) => x.day === k); days.push({ k, total: row ? row.total : 0 }); }
        nodes.push(h('div', { class: 'sec' }, 'Pic par jour, 14 derniers jours'));
        nodes.push(h('div', { class: 'card', 'data-pres-days': '' }, chart(days, (x) => C.DOW_SHORT[C.parseKey(x.k).getDay()].slice(0, 1), (x) => x.total)));
      }
      nodes.push(h('p', { class: 'tiny muted', style: { margin: '16px 0 24px' } }, 'Seuls les comptes connectés sont nommés, et uniquement ici. Les visiteurs sans compte ne sont comptés que par un nombre : aucun nom, aucune adresse IP, aucune position. Une personne est « en ligne » si son appli a envoyé un signal dans les 2 min 30 ; la page se met à jour toutes les 15 secondes.'));
      body.replaceChildren(...nodes); body.scrollTop = keep;
    }
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'En ligne')), body),
      onMount: () => { draw(); load(); timer = setInterval(load, 15000); }, destroy: () => { alive = false; clearInterval(timer); } };
  };

  /* ---------------------------------------------------------- sécurité : alertes urgentes (script SQL 11) */
  const secCache = { at: 0, data: null, busy: null };
  async function loadSecurity(force) {
    if (!force && secCache.data && Date.now() - secCache.at < 10000) return secCache.data;
    if (secCache.busy) return secCache.busy;
    secCache.busy = store().adminSecurity().then((d) => { secCache.data = d; secCache.at = Date.now(); return d; }).finally(() => { secCache.busy = null; });
    return secCache.busy;
  }
  const SEC_LABELS = [[/^cap:/, 'Plafond atteint'], [/^signups$/, 'Inscriptions en masse'], [/^emails$/, 'E-mails en rafale'], [/^flood:/, 'Afflux d’appels'], [/^quota-db$/, 'Base de données presque pleine'],
    [/^quota-mau$/, 'Utilisateurs actifs : plafond proche'], [/^presence-rows$/, 'Table des présences'], [/^reports$/, 'Signalements en rafale'], [/^admin-role:/, 'Nouvel administrateur'], [/^test$/, 'Alerte test']];
  const secLabel = (k) => { const m = SEC_LABELS.find((x) => x[0].test(String(k))); return m ? m[1] : 'Alerte'; };

  U.securityCard = function () {
    if (!store().isCloud) return null;
    const big = h('div', { class: 'disp', style: { fontSize: '22px', lineHeight: 1.1 } }, '…'); const sub = h('div', { class: 'small muted mt4' }, 'Lecture en cours…');
    const card = h('div', { class: 'card', 'data-security': '' }, h('div', { class: 'row gap12' }, icon('bell', 22), h('div', { class: 'grow' }, big, sub), h('button', { class: 'btn sm', onClick: () => App.push(S.admin_security()) }, 'Détail', icon('right', 16))));
    loadSecurity().then((d) => {
      const week = (d.alerts || []).filter((a) => Date.now() - Date.parse(a.at) < 7 * 86400000 && a.kind !== 'test');
      big.textContent = week.length ? plural(week.length, 'alerte cette semaine', 'alertes cette semaine') : 'Aucune alerte';
      sub.textContent = d.devices ? 'Alertes urgentes reçues sur ' + plural(d.devices, 'appareil', 'appareils') + '.' : 'Aucun appareil abonné : vous ne recevrez pas les alertes en urgence.';
    }).catch((e) => { big.textContent = '–'; sub.textContent = presMissing(e) ? 'Script « 11-securite.sql » pas encore exécuté dans Supabase.' : 'Indisponible pour le moment.'; });
    return h('div', null, h('div', { class: 'sec' }, 'Sécurité'), card);
  };

  S.admin_security = function () {
    let data = null; let state = 'loading'; let alive = true; let sending = false;
    const body = h('div', { class: 'scroll pad' });
    async function load() {
      try { data = await loadSecurity(true); state = 'ok'; } catch (e) { state = presMissing(e) ? 'missing' : (data ? 'ok' : 'error'); }
      if (alive) draw();
    }
    const sendTest = App.guard(async () => {
      if (sending) return; sending = true; draw();
      try { await store().adminTestAlert(); ui.toast('Alerte test envoyée : vous la recevez dans quelques secondes.', 'ok'); await load(); } finally { sending = false; if (alive) draw(); }
    });
    function draw() {
      const keep = body.scrollTop; const nodes = [];
      if (state === 'missing') nodes.push(ui.empty('🛠️', 'Sécurité pas encore activée', 'Exécutez le script « 11-securite.sql » dans le SQL Editor de Supabase, puis revenez ici.'));
      else if (state === 'error' || !data) nodes.push(ui.empty(state === 'loading' ? '⏳' : '📡', state === 'loading' ? 'Chargement…' : 'Indisponible pour le moment', state === 'loading' ? '' : 'Vérifiez la connexion, puis revenez sur cette page.'));
      else {
        const d = data; const now = Date.parse(d.at) || Date.now();
        nodes.push(h('div', { class: 'card', 'data-sec-status': '' },
          h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Surveillance (chaque minute)'), h('b', null, d.watching ? 'Active' : 'À activer')),
          h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Appareils abonnés aux alertes'), h('b', null, String(d.devices))),
          h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Plafonds par minute'), h('b', null, d.caps && d.caps.presence ? d.caps.presence + ' · ' + d.caps.funnel : '–')),
          d.devices ? null : h('p', { class: 'small', style: { margin: '10px 0 0', color: 'var(--rd-tx)' } }, 'Aucun appareil de ce compte n’est abonné aux notifications : vous ne recevrez PAS les alertes en urgence. Ouvrez le site installé sur votre téléphone, connectez-vous avec ce compte et activez les notifications.'),
          d.watching ? null : h('p', { class: 'small muted', style: { margin: '10px 0 0' } }, 'La surveillance par minute n’est pas planifiée (extension pg_cron absente) : les plafonds fonctionnent, mais pas les détections.'),
          h('button', { class: 'btn primary block mt12', disabled: sending, onClick: sendTest }, icon('bell'), sending ? 'Envoi…' : 'Envoyer une alerte test')));
        nodes.push(h('div', { class: 'sec' }, 'Dernières alertes (' + (d.alerts || []).length + ')'));
        nodes.push((d.alerts || []).length
          ? h('div', { class: 'list' }, d.alerts.map((a) => h('div', { class: 'item', 'data-sec-alert': a.kind, style: { cursor: 'default' } },
            h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'row gap8' }, h('span', { class: 't', style: { userSelect: 'text' } }, secLabel(a.kind)), h('span', { class: 'tiny muted' }, ui.ago(Date.parse(a.at), now))),
              h('div', { class: 'small mt4', style: { userSelect: 'text', whiteSpace: 'normal' } }, a.detail)))))
          : h('div', { class: 'card small muted' }, 'Aucune alerte pour l’instant. C’est bon signe.'));
        nodes.push(h('p', { class: 'tiny muted', style: { margin: '16px 0 24px' } }, 'Surveillé chaque minute : inscriptions en masse, rafales d’e-mails de confirmation, afflux d’appels, plafonds du forfait gratuit (base de données, utilisateurs actifs), vague de signalements, nouveau compte administrateur. Les tentatives de connexion répétées (brute force) ne laissent pas de trace dans la base : elles sont freinées par les limites de Supabase et visibles dans Supabase › Logs › Auth.'));
      }
      body.replaceChildren(...nodes); body.scrollTop = keep;
    }
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Sécurité')), body),
      onMount: () => { draw(); load(); }, destroy: () => { alive = false; } };
  };

  /* Compte admin : 100 % administration (cahier 3.47, maquette A6 validée le 21/12/2026).
   * Plus de « Mon food truck » : voir comme un client, comptes de test, « Très actifs », chiffres, sécurité, apparence. */
  S.admin_account = function () {
    const body = h('div', { class: 'scroll pad' }); let tests;      // tests : undefined = pas encore lu, null = indisponible, sinon la liste
    const loadTests = () => { if (!store().adminSupported || !store().adminSupported()) { tests = null; return; } store().adminTestAccounts().then((l) => { tests = l; build(); }).catch(() => { tests = null; build(); }); };
    const row = (ic, title, sub, fn) => h('button', { type: 'button', onClick: fn }, h('span', { class: 'ic', 'aria-hidden': 'true' }, ic), h('span', { class: 'g' }, h('b', null, title), sub ? h('span', { class: 'm' }, sub) : null), icon('right', 18, 'chev'));
    const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
    function testsLabel() {
      if (!store().isCloud) return 'Avec le service en ligne seulement';
      if (tests === undefined) return '…';
      if (tests === null) return 'Après le script SQL 21';
      const c = tests.filter((a) => a.role === 'client').length; const t = tests.filter((a) => a.role !== 'client').length;
      return (tests.length ? plural(c, 'client') + ' · ' + plural(t, 'food truck') : 'Aucun pour l’instant') + ' · invisibles du public';
    }
    function build() {
      const u = App.user(); if (!u) return; const keep = body.scrollTop;
      body.replaceChildren(
        h('div', { class: 'card' }, h('div', { class: 'row gap12' }, h('div', { class: 'avatar', style: { background: 'var(--ac)' } }, (u.name || '?').charAt(0).toUpperCase()),
          h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'bold ell' }, u.name), h('div', { class: 'small muted' }, 'Administrateur')))),
        h('div', { class: 'card mt12 adm-menu' },
          row('👁', 'Voir comme un client', 'L’appli telle que la voit un client', () => App.enterClientView()),
          row('🧪', 'Comptes de test', testsLabel(), () => testSheet()),
          row('★', 'Très actifs (Vedette)', 'Calcul automatique chaque semaine', () => App.push(vedetteScreen())),
          row('📊', 'Chiffres de la plateforme', 'Comptes, fiches, visites, réductions', () => App.push(simpleScreen('Chiffres de la plateforme', () => [platformCard(), U.presenceCard(), U.audienceCard(), U.promoAdminCard ? U.promoAdminCard() : null]))),
          row('🔒', 'Sécurité', 'Alertes et protections du service', () => App.push(simpleScreen('Sécurité', () => [U.securityCard()])))),
        ...S.appearanceBlock(),
        ...U.testSection(),
        U.updateCard(),
        h('div', { class: 'col gap8 mt16', style: { paddingBottom: '24px' } }, h('button', { class: 'btn block', onClick: () => S.passwordSheet() }, 'Changer le mot de passe'), h('button', { class: 'btn block', onClick: () => { store().logout(); App.render(); } }, icon('logout'), 'Se déconnecter')));
      body.scrollTop = keep;
    }
    function platformCard() {
      const db = store().db;
      return h('div', { class: 'card' }, (store().isCloud
        ? (() => { const a = store().adminStats || {}; return [['Comptes clients', a.clients || 0], ['Comptes food trucks', a.truck_accounts || 0], ['Food trucks', a.trucks || 0], ['Dont masqués', a.hidden || 0], ['Dont suspects', a.suspect || 0], ['Avis', a.reviews || 0], ['Événements à venir', a.events || 0], ['Signalements en attente', a.open_reports || 0]]; })()
        : [['Comptes', db.users.filter((x) => !x.demo).length], ['Food trucks', db.trucks.length], ['Avis', db.reviews.length], ['Événements à venir', store().upcomingEvents().length], ['Signalements en attente', store().openReports().length]])
        .map(([k, v]) => h('div', { class: 'kv' }, h('span', { class: 'muted' }, k), h('b', null, String(v)))));
    }
    function testSheet() {
      let sh;
      const list = (tests || []).map((a) => h('div', { class: 'setting' }, h('div', { class: 'grow', style: { minWidth: 0 } },
        h('div', { class: 'bold ell' }, a.name + (a.trucks.length ? ' · ' + a.trucks.map((t) => t.name).join(', ') : '')), h('div', { class: 'tiny muted ell' }, (a.role === 'client' ? 'Client' : 'Food truck') + (a.email ? ' · ' + a.email : ''))),
        h('button', { class: 'btn sm', type: 'button', onClick: App.guard(async () => { await store().adminSetTest(a.id, false); sh.close(); ui.toast(a.name + ' redevient un compte normal', 'ok'); loadTests(); }) }, 'Retirer')));
      sh = ui.openSheet('Comptes de test', h('div', null,
        h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'Un compte de test sert à essayer l’appli. Ses fiches sont invisibles du public, et ce qu’il fait ne compte dans aucun chiffre. Les comptes de test se voient entre eux : le client de test peut suivre le food truck de test.'),
        tests === null ? h('div', { class: 'card warn small' }, 'Disponible dès que le script SQL 21 aura été lancé dans Supabase.') : null,
        list.length ? h('div', { class: 'card' }, list) : (tests ? h('div', { class: 'small muted' }, 'Aucun compte de test pour l’instant.') : null),
        h('div', { class: 'card mt12 small' }, h('div', { class: 'bold' }, 'Ajouter un compte de test'), h('div', { class: 'muted mt4' }, 'Créez le compte normalement (inscription client ou food truck), puis dans « Fiches », appuyez dessus : « Marquer comme compte de test ».'))));
    }
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar', style: { paddingLeft: '16px' } }, h('h1', null, 'Compte')), body), refresh: build, onMount: () => { build(); loadTests(); } };
  };
  /** Écran simple poussé depuis le Compte admin (chiffres, sécurité) : les cartes se redessinent à chaque mise à jour des données. */
  function simpleScreen(title, cards) {
    const body = h('div', { class: 'scroll pad' });
    const build = () => { const keep = body.scrollTop; const list = cards().filter(Boolean); body.replaceChildren(...(list.length ? list : [ui.empty('🛠️', 'Rien à afficher', 'Avec le service en ligne seulement.')]), h('div', { style: { height: '24px' } })); body.scrollTop = keep; };
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, title)), body), refresh: build, onMount: build };
  }
  /** Marquer / démarquer un compte de test (depuis « Fiches »). */
  U.adminTestToggle = function (account, after) {
    if (!store().isCloud || !store().adminSupported || !store().adminSupported()) return null;
    return h('button', { class: 'btn block', type: 'button', onClick: App.guard(async () => {
      const on = !account.isTest;
      if (on && !(await ui.confirmDialog({ title: 'Marquer « ' + account.name + ' » comme compte de test ?', text: 'Ses fiches deviennent invisibles du public, et ce qu’il fait ne compte plus dans les chiffres. Vous pourrez le retirer plus tard.', okLabel: 'Marquer' }))) return;
      await store().adminSetTest(account.id, on); ui.toast(on ? 'Compte de test : invisible du public' : 'Compte redevenu normal', 'ok'); if (after) after();
    }) }, '🧪 ', account.isTest ? 'Retirer des comptes de test' : 'Marquer comme compte de test');
  };

  /* « Très actifs » (Vedette, cahier 3.45, maquette A8) : note sur 100 calculée chaque lundi d'après les infos à jour. Badge à partir de 70. */
  function vedetteScreen() {
    const body = h('div', { class: 'scroll pad' }); let data; let busy = false;      // data : undefined = chargement, null = indisponible
    const load = (re) => { busy = true; build(); store().adminVedette(re).then((d) => { data = d; }).catch((e) => { data = null; if (re) ui.toast((e && e.message) || 'Calcul impossible.', 'err'); }).then(() => { busy = false; build(); }); };
    const part = (label, v, max) => h('div', { class: 'kv' }, h('span', { class: 'muted' }, label), h('b', null, v == null ? 'pas de message reçu' : v + ' / ' + max));
    function detailSheet(x) {
      let sh; const d = x.details || {};
      sh = ui.openSheet(x.name, h('div', null,
        h('div', { class: 'vd-row' }, h('div', { class: 'grow bold' }, x.city || 'Ville inconnue'), h('div', { class: 'vd-score' }, x.score, h('small', null, ' / 100'))),
        h('div', { class: 'card mt12' }, part('Planning rempli 7 jours à l’avance', d.plan, 30), part('Carte des produits à jour', d.menu, 20), part('Présence confirmée le jour même', d.live, 25), part('Réponses aux messages des clients', d.msg, 25)),
        h('p', { class: 'tiny muted' }, 'Sans message reçu, la note se calcule sur les trois autres points. Badge « Très actif sur LocalTruck » à partir de 70 / 100.'),
        h('button', { class: 'btn block mt8' + (x.off ? '' : ' danger'), type: 'button', onClick: App.guard(async () => { await store().adminVedetteOff(x.truckId, !x.off); sh.close(); ui.toast(x.off ? x.name + ' réintégré' : x.name + ' écarté : plus de badge', 'ok'); load(false); }) },
          x.off ? 'Réintégrer ce food truck' : 'Écarter ce food truck (abus)'),
        h('button', { class: 'btn block mt8', type: 'button', onClick: () => { sh.close(); S.openFiche(x.truckId); } }, 'Voir la fiche')));
    }
    function build() {
      const keep = body.scrollTop; const kids = [];
      kids.push(h('p', { class: 'small muted', style: { margin: '0 0 12px' } }, 'Le badge « Très actif sur LocalTruck » récompense les food trucks qui tiennent leurs infos à jour. Calcul automatique chaque lundi. Gratuit. Le classement de la liste ne change pas.'));
      if (data === undefined) kids.push(h('div', { class: 'muted small' }, 'Chargement…'));
      else if (data === null) kids.push(ui.empty('🛠️', 'Bientôt disponible', store().isCloud ? 'La note des food trucks arrive dès que le script SQL 21 aura été lancé dans Supabase.' : 'Avec le service en ligne seulement.'));
      else {
        const active = data.items.filter((x) => x.veryActive); const others = data.items.filter((x) => !x.veryActive);
        const item = (x) => h('button', { class: 'card block mt8', type: 'button', style: { textAlign: 'left', width: '100%' }, onClick: () => detailSheet(x) },
          h('div', { class: 'vd-row' }, ui.avatar({ name: x.name, logo: x.logo, color: x.color }, 'sm'), h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'bold ell' }, x.name), h('div', { class: 'tiny muted' }, 'Cette semaine' + (x.city ? ' · ' + x.city : '') + (x.off ? ' · écarté' : ''))),
            h('div', { class: 'vd-score' }, x.score, h('small', null, ' / 100'))),
          h('div', { class: 'vd-bar' }, h('i', { style: { width: x.score + '%' } })));
        kids.push(h('div', { class: 'sec' }, h('span', null, '★ Très actifs · ' + active.length)));
        kids.push(...(active.length ? active.map(item) : [h('div', { class: 'small muted' }, 'Aucun food truck à 70 / 100 ou plus cette semaine.')]));
        if (others.length) { kids.push(h('div', { class: 'sec' }, h('span', null, 'Les autres · ' + others.length))); kids.push(...others.slice(0, 100).map(item)); }
        kids.push(h('div', { class: 'card mt16 small' }, h('div', { class: 'bold' }, 'Ce qui compte'),
          h('div', { class: 'muted mt4' }, '• Planning rempli 7 jours à l’avance (30 points)'), h('div', { class: 'muted' }, '• Carte des produits à jour (20 points)'),
          h('div', { class: 'muted' }, '• Présence confirmée le jour même, en lançant son service dans l’appli (25 points)'), h('div', { class: 'muted' }, '• Réponses aux messages des clients (25 points)')));
      }
      kids.push(h('button', { class: 'btn block mt16', type: 'button', disabled: busy || data === null, onClick: () => load(true) }, icon('refresh'), busy ? 'Calcul…' : 'Recalculer maintenant'), h('div', { style: { height: '24px' } }));
      body.replaceChildren(...kids); body.scrollTop = keep;
    }
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Très actifs')), body), onMount: () => { build(); if (!store().isCloud) { data = null; build(); } else load(false); } };
  }

  /* ================================================================ JOURNAL D'ACTIVITÉ */
  // type d'évènement → [groupe de filtre, icône, couleur]
  const ACT = {
    signup_client: ['accounts', 'user', 'blue'], signup_truck: ['accounts', 'truck', 'blue'], account_deleted: ['accounts', 'trash', 'grey'],
    truck_created: ['trucks', 'plus', 'green'], product_added: ['trucks', 'list', 'green'], product_removed: ['trucks', 'list', 'grey'], team_added: ['trucks', 'users', 'green'], truck_deleted: ['trucks', 'trash', 'grey'],
    announce: ['places', 'pin', 'orange'], event_created: ['places', 'calendar', 'orange'],
    review: ['reports', 'check', 'blue'], report: ['reports', 'flag', 'red'], truck_suspect: ['reports', 'alert', 'red'],
    truck_hidden: ['admin', 'eye', 'red'], truck_shown: ['admin', 'eye', 'green'], truck_verified: ['admin', 'shield', 'green'], truck_unverified: ['admin', 'shield', 'grey'],
    deletion_requested: ['accounts', 'trash', 'red'], deletion_cancelled: ['accounts', 'trash', 'grey'], deletion_refused: ['admin', 'trash', 'grey'],
  };
  const ACT_FILTERS = [['all', 'Tout'], ['accounts', 'Inscriptions'], ['trucks', 'Fiches et cartes'], ['places', 'Lieux et événements'], ['reports', 'Avis et signalements'], ['admin', 'Modération']];
  const ACT_COLORS = { blue: ['var(--ver-bg)', 'var(--ver-tx)'], green: ['var(--gr-bg)', 'var(--gr-tx)'], orange: ['var(--ac-tint)', 'var(--ac-tx)'], red: ['var(--rd-bg)', 'var(--rd-tx)'], grey: ['var(--s2)', 'var(--mu)'] };

  S.admin_activity = function () {
    let filter = 'all'; let loadingMore = false; let exhausted = false;
    const chips = h('div', { class: 'chips', style: { padding: '0 12px 8px' } });
    const body = h('div', { class: 'scroll pad' });
    const dayLabel = (ts) => {
      const k = C.dateKey(new Date(ts)); const today = C.dateKey(store().now());
      return k === today ? 'Aujourd’hui' : k === C.addDaysKey(today, -1) ? 'Hier' : C.fmtDayLong(k);
    };
    function drawChips() {
      chips.replaceChildren(...ACT_FILTERS.map(([id, label]) => h('button', { class: 'chip' + (filter === id ? ' on' : ''), onClick: () => { filter = id; drawChips(); build(); } }, label)));
    }
    function row(a) {
      const [, ic, col] = ACT[a.kind] || ['all', 'info', 'grey']; const [bg, fg] = ACT_COLORS[col];
      const canOpen = a.truckId && store().getTruck(a.truckId);
      return h('div', { class: 'item', style: { cursor: canOpen ? 'pointer' : 'default', alignItems: 'flex-start' }, onClick: () => { if (canOpen) S.openFiche(a.truckId); } },
        h('div', { style: { width: '36px', height: '36px', borderRadius: '12px', background: bg, color: fg, display: 'grid', placeItems: 'center', flex: 'none' } }, icon(ic, 18)),
        h('div', { class: 'grow', style: { minWidth: 0 } },
          h('div', { class: 'small', style: { color: 'var(--tx)', userSelect: 'text', lineHeight: 1.35 } }, a.text),
          h('div', { class: 'tiny muted mt4' }, ui.ago(a.at, store().now()), a.city ? ' · ' + a.city : '')),
        canOpen ? icon('right', 18) : null);
    }
    function build() {
      const keep = body.scrollTop; const st = store(); const feed = st.activityFeed();
      const shown = feed.filter((a) => filter === 'all' || (ACT[a.kind] || ['all'])[0] === filter);
      const nodes = [];
      if (!st.isCloud) nodes.push(ui.empty('📜', 'Journal disponible en ligne', 'Le journal d’activité est tenu par la base de données en ligne ; la version locale de test n’en a pas.'));
      else if (st.activityState === 'missing') nodes.push(ui.empty('🛠️', 'Journal pas encore activé', 'Exécutez le script « 3-activity.sql » dans le SQL Editor de Supabase pour activer le journal, puis revenez ici.'));
      else if (!shown.length) nodes.push(ui.empty('🕊️', feed.length ? 'Rien dans cette catégorie' : 'Aucune activité pour l’instant', feed.length ? 'Essayez un autre filtre, ou chargez des évènements plus anciens.' : 'Les inscriptions, nouvelles fiches, produits ajoutés et annonces d’emplacement apparaîtront ici.'));
      else {
        let last = null; let group = null;
        shown.forEach((a) => {
          const d = dayLabel(a.at);
          if (d !== last) { last = d; nodes.push(h('div', { class: 'sec' }, d)); group = h('div', { class: 'list' }); nodes.push(group); }
          group.append(row(a));
        });
      }
      if (st.isCloud && st.activityState === 'ok' && feed.length >= 100 && !exhausted) {
        nodes.push(h('button', { class: 'btn block mt12', disabled: loadingMore, onClick: App.guard(async () => {
          loadingMore = true; try { const n = await st.loadMoreActivity(); if (n < 100) exhausted = true; } finally { loadingMore = false; build(); }
        }) }, 'Afficher les évènements plus anciens'));
      }
      nodes.push(h('p', { class: 'tiny muted', style: { margin: '16px 0 24px' } }, 'Ce journal n’est visible que de l’administration. Il garde 90 jours d’historique et ne contient aucune position de client.'));
      body.replaceChildren(...nodes); body.scrollTop = keep;
    }
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar', style: { paddingLeft: '16px' } }, h('h1', null, 'Activité')), chips, body), refresh: build, onMount: () => { drawChips(); build(); } };
  };

  /* ================================================================ CARTE DE TOUTES LES FICHES */
  S.admin_map = function () {
    // toute la France, sans dépendre de la position (cahier 3.47) : fiches annoncées, food trucks recensés, marchés de Noël
    let moment = 'any'; let selectedId = null; let results = []; let fitted = false; let listings = []; let markets = [];
    const map = new MFT.MapView({ lat: 46.6, lng: 2.4, zoom: 6, zoomControls: true });
    map.el.style.position = 'absolute'; map.el.style.inset = '0';
    const mapHost = h('div', { class: 'admin-map' }, map.el);
    const chips = h('div', { class: 'chips' });
    const count = h('div', { class: 'small muted' });
    const list = h('div', { class: 'list' });
    const panel = h('div', { class: 'admin-list' }, h('div', { class: 'row', style: { padding: '10px 16px 4px' } }, h('div', { class: 'bold grow' }, 'Sur la carte'), count), h('div', { style: { padding: '0 12px 16px' } }, list));
    const MOMENTS = [['any', '7 jours'], ['now', 'Maintenant'], ['tonight', 'Ce soir'], ['tomorrow', 'Demain']];
    function drawChips() { chips.replaceChildren(...MOMENTS.map(([id, label]) => h('button', { class: 'chip' + (moment === id ? ' on' : ''), onClick: () => { moment = id; fitted = false; drawChips(); refresh(); } }, label))); }
    function compute() {
      results = store().queryTrucks({ moment, center: null, includeHidden: true });
      markets = store().upcomingMarkets ? store().upcomingMarkets(null, null).map((x) => x.market) : [];
      if (selectedId && !results.some((r) => r.truck.id === selectedId)) selectedId = null;
    }
    function select(id, pan) { selectedId = id; draw(); const r = results.find((x) => x.truck.id === id); if (r && pan) map.panTo(r.slot.place.lat, r.slot.place.lng); const row = list.querySelector('.item.sel'); if (row) row.scrollIntoView({ block: 'nearest' }); }
    function draw() {
      const pl = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
      count.textContent = [pl(results.length, 'annonce'), listings.length ? pl(listings.length, 'fiche provisoire').replace('fiche provisoires', 'fiches provisoires') : '', markets.length ? pl(markets.length, 'marché') : ''].filter(Boolean).join(' · ');
      drawSectors();
      const nowMs = +store().now();
      map.setMarkers(results.map((r) => { const sel = r.truck.id === selectedId; return { id: r.truck.id, lat: r.slot.place.lat, lng: r.slot.place.lng, selected: sel, sig: [r.status, sel, r.suspect, r.truck.hidden, r.truck.name.charAt(0)].join('|'), el: MFT.pins.truckPin(r.truck, r.status, { selected: sel, suspect: r.suspect }), onClick: () => select(r.truck.id, false) }; })
        .concat(listings.map((l) => { const p = C.listingPinPos(l, nowMs); const ls = C.listingStatus(l, nowMs); return { id: 'l:' + l.slug, lat: p.lat, lng: p.lng, z: 2, sig: ['l', l.name.charAt(0), ls ? ls.status : ''].join('|'), el: U.listingPin(l, false, ls, nowMs), onClick: () => S.openListing(l.slug) }; }))
        .concat(markets.filter((m) => m.place && isFinite(m.place.lat)).map((m) => { const n = store().marketTrucks(m.id).length; return { id: 'mk:' + m.id, lat: m.place.lat, lng: m.place.lng, noCluster: true, z: 6, sig: ['mk', n].join('|'), el: MFT.pins.marketPin(n, false), onClick: () => S.openMarket(m.id) }; })));
      list.replaceChildren();
      if (!results.length) list.append(ui.empty('🗺️', 'Aucune annonce', 'Aucune fiche n’a d’emplacement annoncé sur cette période.'));
      results.forEach((r) => {
        const sel = r.truck.id === selectedId;
        const row = U.truckRow(r, { selected: sel, onClick: () => select(r.truck.id, true),
          actions: sel ? [h('button', { class: 'btn primary sm', onClick: (e) => { e.stopPropagation(); S.openFiche(r.truck.id); } }, 'Voir la fiche')] : null });
        if (r.truck.hidden) { const t = row.querySelector('.row'); if (t) t.append(h('span', { class: 'tag cancelled' }, 'Masquée')); }
        list.append(row);
      });
      if (markets.length) { list.append(h('div', { class: 'sec' }, h('span', null, 'Marchés de Noël · ' + markets.length))); markets.forEach((m) => list.append(U.marketRow(m, { listMode: true }))); }
      if (listings.length) {
        list.append(h('div', { class: 'sec' }, h('span', null, 'Fiches provisoires · ' + listings.length)));
        [...listings].sort((a, b) => (a.city || '').localeCompare(b.city || '', 'fr') || a.name.localeCompare(b.name, 'fr')).slice(0, 300).forEach((l) => list.append(U.listingRow({ listing: l }, { onClick: () => S.openListing(l.slug) })));
        if (listings.length > 300) list.append(h('div', { class: 'tiny muted center mt8' }, '300 premiers affichés (par ville). Tous sont sur la carte.'));
      }
    }
    /** Cadre la carte sur tout ce qu'elle montre (toute la France dès qu'il y a des recensés). */
    function fit() {
      const pts = results.map((r) => ({ lat: r.slot.place.lat, lng: r.slot.place.lng })).concat(listings.map((l) => C.listingPinPos(l, +store().now())), markets.filter((m) => m.place && isFinite(m.place.lat)).map((m) => ({ lat: m.place.lat, lng: m.place.lng })));
      if (pts.length) map.fitBounds(pts, { top: 24, bottom: 24, left: 30, right: 30 }, 12, true);
    }
    function refresh() { compute(); draw(); if (!fitted && results.length + listings.length + markets.length) { fitted = true; fit(); } }
    // secteurs des food trucks recensés (cahier 3.46) : de près, comme sur la carte des clients ; un appui ouvre la fiche du secteur
    const drawSectors = () => map.setSectors((store().sectorsNear ? store().sectorsNear(map.getCenter(), 40) : []).map((x) => ({ id: x.id, lat: x.lat, lng: x.lng, r: x.r, label: pl2(x.n) + ' dans ce secteur' })));
    const pl2 = (n) => n + ' recensé' + (n > 1 ? 's' : '');
    map.on('moveend', () => { if (store().ensureSectors && map.getZoom() >= 10) store().ensureSectors(map.getCenter()); drawSectors(); });
    map.o.onClick = (ll) => { const x = map.sectorAt(ll); const it = x && store().sectorsNear(map.getCenter(), 40).find((y) => y.id === x.id); if (it) U.openSectorSheet(it); };
    const loadListings = () => { if (!store().allListings) return; store().allListings().then((l) => { listings = (l || []).filter((x) => isFinite(x.lat) && isFinite(x.lng)); fitted = false; refresh(); }).catch(() => {}); };
    return { el: h('div', { class: 'col' }, h('div', { class: 'topbar', style: { paddingLeft: '16px' } }, h('h1', null, 'Carte')), h('div', { style: { padding: '0 12px 8px' } }, chips), mapHost, panel),
      map, destroy: () => map.destroy(), refresh, onShow: () => map.invalidate(), onMount: () => { drawChips(); map.invalidate(); refresh(); loadListings(); } };
  };
})();
