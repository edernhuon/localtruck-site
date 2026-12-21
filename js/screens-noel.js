/* LocalTruck – mode marchés de Noël (cahier 3.14), en saison seulement (20 novembre → 6 janvier).
 * Bouton et repères sapin sur la carte, marchés en tête de l'onglet Événements, fiche d'un marché,
 * « Je serai au marché » pour les food trucks, « Proposer un marché » (publié après vérification par l'administration). */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const NS = 'http://www.w3.org/2000/svg';
  const today = () => C.dateKey(store().now());

  /** Sapin plein (le jeu d'icônes de l'appli est au trait). */
  function tree(size) {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'sapin'); s.setAttribute('aria-hidden', 'true');
    if (size) { s.style.width = size + 'px'; s.style.height = size + 'px'; }
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M12 2l4 5h-2.2l3.7 5h-2.3L19 17h-6v3.5h-2V17H5l3.8-5H6.5l3.7-5H8z'); s.appendChild(p);
    return s;
  }
  U.noelTree = tree;
  MFT.pins.marketPin = (count, selected) => h('div', { class: 'pin-mk' + (selected ? ' sel' : '') }, h('div', { class: 'b' }, tree(24)), count ? h('div', { class: 'n' }, count) : null, h('div', { class: 'q' }));

  const hm = (x) => C.fmtHM(x);
  const dist = (m) => (App.pos ? C.haversine(App.pos.lat, App.pos.lng, m.place.lat, m.place.lng) : null);
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const shortDate = (k) => { const d = C.parseKey(k); return d.getDate() + ' ' + MON[d.getMonth()]; };

  /** État du jour : { open, text } — « Ouvert · jusqu'à 20h », « Dès 14h », « Fermé aujourd'hui · ouvre samedi »… */
  function marketNow(m) {
    const now = store().now(); const k = C.dateKey(now); const hrs = C.marketHours(m, k);
    const cur = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    if (hrs && cur >= hrs.start && cur < hrs.end) return { open: true, text: 'Ouvert · jusqu’à ' + hm(hrs.end) };
    if (hrs && cur < hrs.start) return { open: false, text: 'Dès ' + hm(hrs.start) };
    const next = C.marketDays(m, C.addDaysKey(k, 1))[0];
    return { open: false, text: next ? 'Ouvre ' + U.dayWord(next).toLowerCase() : 'Terminé' };
  }
  U.marketNow = marketNow;
  /** Résumé des horaires du jour pour une ligne de liste. */
  function todayLine(m) {
    const k = today(); const hrs = C.marketHours(m, k);
    if (k < m.from) return 'Du ' + shortDate(m.from) + ' au ' + shortDate(m.to);
    return hrs ? 'Aujourd’hui ' + hm(hrs.start) + ' – ' + hm(hrs.end) : marketNow(m).text;
  }

  /** Ligne d'un marché (carte et onglet Événements). */
  U.marketRow = function (m, o) {
    o = o || {}; const n = store().marketTrucks(m.id).length; const d = dist(m); const st = marketNow(m);
    return h('div', { class: 'item mk-row' + (o.selected ? ' sel' : ''), onClick: () => S.openMarket(m.id) },
      h('div', { class: 'ic-noel' }, tree(24)),
      h('div', { class: 'grow', style: { minWidth: 0 } },
        h('div', { class: 't ell' }, m.name),
        h('div', { class: 's ell' }, (m.place.name || m.place.address || '') + (d != null ? ' · ' + C.fmtDist(d) : '')),
        h('div', { class: 's' }, o.listMode ? h('span', { class: st.open ? 'mk-open' : '' }, st.text) : todayLine(m), ' · ', plural(n, 'food truck'))),
      icon('right'));
  };

  /* ---------------------------------------------------------- onglet Événements : bandeau + marchés en tête */
  U.noelEventsBlock = function () {
    if (!store().noelSeason()) return null;
    const list = store().upcomingMarkets(App.pos || App.lastMapCenter || null, App.pos ? 60 : null).slice(0, 8).map((x) => x.market);
    return h('div', { class: 'col gap12' },
      h('div', { class: 'noel-banner' }, h('div', { class: 'ic-noel' }, tree(24)),
        h('div', { class: 'grow' }, h('div', { class: 'bold' }, 'C’est la saison des marchés de Noël'), h('div', { class: 'small muted' }, 'Les food trucks présents, jour par jour.'))),
      list.length ? h('div', { class: 'list' }, list.map((m) => U.marketRow(m))) : h('div', { class: 'small muted' }, 'Aucun marché de Noël connu près d’ici pour l’instant.'),
      h('button', { class: 'btn block', onClick: () => U.openMarketForm() }, tree(18), 'Proposer un marché de Noël'));
  };

  /** Présence d'un food truck sur le marché : « ouvert », « aujourd'hui dès 11h », « samedi »… */
  function presence(m, x) {
    const now = store().now(); const k = C.dateKey(now); const day = x.days[0]; if (!day) return '';
    if (day !== k) return U.dayWord(day).toLowerCase();
    const hrs = C.marketHours(m, k); const a = x.start || hrs.start, b = x.end || hrs.end;
    const cur = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    return cur >= a && cur < b ? 'ouvert' : cur < a ? 'aujourd’hui dès ' + hm(a) : x.days[1] ? U.dayWord(x.days[1]).toLowerCase() : '';
  }

  /* ---------------------------------------------------------- fiche d'un marché */
  const LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  function weekRow(m, days) {
    const k0 = today(); const wd = (C.weekdayOf(k0) + 6) % 7; const monday = C.addDaysKey(k0, -wd);
    return h('div', { class: 'mk-week', 'aria-label': 'Jours de présence cette semaine' }, LETTERS.map((L, i) => {
      const k = C.addDaysKey(monday, i); const on = days.includes(k); const closed = !C.marketHours(m, k);
      return h('span', { class: (on ? 'on' : '') + (closed ? ' off' : '') + (k === k0 ? ' today' : ''), title: C.fmtDayLong(k) }, L);
    }));
  }
  function marketScreen(id) {
    const body = h('div', { class: 'scroll' }); const bottom = h('div', { class: 'bottom-bar' });
    const el = h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', { class: 'ell' }, 'Marché de Noël')), body, bottom);
    function draw() {
      const m = store().getMarket(id); if (!m) { body.replaceChildren(ui.empty('🎄', 'Marché introuvable', 'Il a peut-être été retiré.')); bottom.replaceChildren(); return; }
      const u = App.user(); const d = dist(m); const st = marketNow(m); const trucks = store().marketTrucks(m.id);
      const following = u && store().isFollowingMarket(u.id, m.id);
      const k0 = today();
      const next7 = Array.from({ length: 7 }, (_, i) => C.addDaysKey(k0, i)).filter((k) => k >= m.from && k <= m.to);
      const specials = Object.keys(m.special || {}).filter((k) => k >= k0 && !next7.includes(k)).sort();
      body.replaceChildren(
        h('div', { class: 'pad mt8' },
          h('span', { class: 'tag noel' }, tree(12), 'Marché de Noël'),
          h('h2', { style: { fontSize: '22px', margin: '10px 0 4px' } }, m.name),
          h('div', { class: 'small muted' }, (m.place.name || m.place.address || '') + (d != null ? ' · ' + C.fmtDist(d) : '') + ' · du ' + shortDate(m.from) + ' au ' + shortDate(m.to)),
          h('div', { class: 'mt8' }, h('span', { class: 'tag ' + (st.open ? 'open' : 'soon') }, st.text))),
        h('div', { class: 'pad mt16' }, h('div', { class: 'sec', style: { margin: 0 } }, 'Food trucks présents (' + trucks.length + ')'),
          trucks.length ? h('div', { class: 'list mt8' }, trucks.map((x) => {
            const s = presence(m, x);
            return h('div', { class: 'item', onClick: () => S.openFiche(x.truck.id) }, ui.avatar(x.truck, 'sm'),
              h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 't ell' }, x.truck.name), h('div', { class: 's ell' }, x.truck.cuisines.join(', ') + (s ? ' · ' + s : '')), weekRow(m, x.days)), icon('right'));
          })) : h('div', { class: 'small muted mt8' }, 'Aucun food truck n’a encore annoncé sa présence.')),
        h('div', { class: 'pad mt24' }, h('div', { class: 'sec', style: { margin: 0 } }, 'Horaires'),
          h('div', { class: 'card mt8 col gap8' },
            next7.map((k) => { const hrs = C.marketHours(m, k); return h('div', { class: 'row small' + (k === k0 ? ' bold' : '') }, h('span', { class: 'grow' }, k === k0 ? 'Aujourd’hui, ' + C.DOW_LONG[C.weekdayOf(k)] : C.fmtDayLong(k)), h('span', { class: hrs ? '' : 'muted' }, hrs ? hm(hrs.start) + ' – ' + hm(hrs.end) : 'fermé')); }),
            specials.map((k) => { const hrs = C.marketHours(m, k); return h('div', { class: 'row small' }, h('span', { class: 'grow' }, C.fmtDayLong(k)), h('span', { class: hrs ? '' : 'muted' }, hrs ? hm(hrs.start) + ' – ' + hm(hrs.end) : 'fermé')); })),
          h('div', { class: 'tiny muted mt8' }, 'Dates et horaires donnés par l’organisateur ou les offices de tourisme.'),
          m.website ? h('a', { class: 'small', href: '#', onClick: (e) => { e.preventDefault(); MFT.platform.openExternal(m.website); } }, 'Site de l’organisateur') : null),
        h('div', { style: { height: '24px' } }));
      const route = () => MFT.platform.openExternal(App.directionsUrl({ place: m.place }));
      const follow = App.guard(async () => {
        if (!u) return U.askAccount('être prévenu quand un food truck s’ajoute à ce marché');
        const on = await store().toggleMarketFollow(u.id, m.id); ui.toast(on ? 'Vous serez prévenu quand un food truck s’y ajoute' : 'Vous ne suivez plus ce marché', on ? 'ok' : undefined); draw();
      });
      const mine = App.myTrucks().length ? App.activeTruck() : null;
      bottom.replaceChildren(
        h('button', { class: 'btn grow', onClick: route }, icon('route'), 'Itinéraire'),
        mine ? h('button', { class: 'btn primary grow', onClick: () => U.openJoinMarket(mine, m.id, draw) }, tree(18), store().truckMarkets(mine.id).some((x) => x.marketId === m.id) ? 'Ma présence' : 'J’y serai')
          : h('button', { class: 'btn grow' + (following ? '' : ' primary'), onClick: follow }, icon(following ? 'check' : 'bell'), following ? 'Suivi' : 'Suivre'));
    }
    return { el, refresh: draw, onMount: draw };
  }
  S.openMarket = function (id) { const f = marketScreen(id); App.push(f); return f; };

  /* ---------------------------------------------------------- « Je serai au marché » (food truck) */
  U.openJoinMarket = function (t, marketId, onDone) {
    const sm = store().summary(t); const ref = (sm && sm.slot && sm.slot.place) || App.pos || App.lastMapCenter || null;
    const near = store().upcomingMarkets(ref, ref ? 30 : null).map((x) => x.market);
    if (marketId && !near.some((m) => m.id === marketId)) { const m = store().getMarket(marketId); if (m) near.unshift(m); }
    const cur = (id) => store().truckMarkets(t.id).find((x) => x.marketId === id);
    const st = { id: marketId || (near[0] && near[0].id) || null, all: true, days: new Set(), own: false, start: '', end: '', notify: false };
    const load = () => { const x = st.id && cur(st.id); st.all = !x || !x.days.length; st.days = new Set(x ? x.days : []); st.own = !!(x && x.start); st.start = (x && x.start) || ''; st.end = (x && x.end) || ''; };
    load();
    const body = h('div', { class: 'col' }); let sh;
    const draw = () => {
      const m = st.id ? store().getMarket(st.id) : null;
      const open = m ? C.marketDays(m, today()) : [];
      const allDays = m ? (() => { const out = []; for (let k = m.from > today() ? m.from : today(); k <= m.to && out.length < 45; k = C.addDaysKey(k, 1)) out.push(k); return out; })() : [];
      const sp = m ? Object.entries(m.special || {}).filter(([k, v]) => !v.closed && k >= today()) : [];
      const own1 = h('input', { class: 'inp', type: 'time', value: st.start || (m ? m.start : ''), onChange: (e) => { st.start = e.target.value; } });
      const own2 = h('input', { class: 'inp', type: 'time', value: st.end || (m ? m.end : ''), onChange: (e) => { st.end = e.target.value; } });
      const joined = m && cur(m.id);
      body.replaceChildren(
        h('div', { class: 'lbl' }, 'Marché de Noël'),
        near.length ? h('select', { class: 'inp mt8', onChange: (e) => { st.id = e.target.value; load(); draw(); } }, near.map((x) => h('option', { value: x.id, selected: x.id === st.id }, x.name)))
          : h('div', { class: 'small muted mt8' }, 'Aucun marché connu à moins de 30 km.'),
        h('div', { class: 'tiny muted mt4' }, 'Marchés à moins de 30 km. Le vôtre n’y est pas ? ', h('a', { href: '#', onClick: (e) => { e.preventDefault(); sh.close(); U.openMarketForm('truck'); } }, 'Le proposer')),
        m ? [
          h('div', { class: 'lbl mt16' }, 'Mes jours de présence'),
          h('label', { class: 'check mt8' }, h('input', { type: 'checkbox', checked: st.all, onChange: (e) => { st.all = e.target.checked; if (!st.all && !st.days.size) open.forEach((k) => st.days.add(k)); draw(); } }), 'Tous les jours d’ouverture du marché'),
          st.all ? null : h('div', { class: 'chips wrap mt8' }, allDays.map((k) => { const ok = open.includes(k); const d = C.parseKey(k);
            return h('button', { class: 'chip' + (st.days.has(k) ? ' on' : ''), disabled: !ok, type: 'button', onClick: () => { st.days.has(k) ? st.days.delete(k) : st.days.add(k); draw(); } }, C.DOW_LONG[d.getDay()].slice(0, 3) + '. ' + d.getDate() + (ok ? '' : ' · fermé')); })),
          h('div', { class: 'lbl mt16' }, 'Horaires'),
          h('label', { class: 'check mt8' }, h('input', { type: 'radio', name: 'mkh', checked: !st.own, onChange: () => { st.own = false; draw(); } }), 'Ceux du marché (' + hm(m.start) + ' – ' + hm(m.end) + (sp.length ? ', ' + sp.map(([k, v]) => hm(v.start) + ' – ' + hm(v.end) + ' le ' + C.parseKey(k).getDate()).join(', ') : '') + ')'),
          h('label', { class: 'check' }, h('input', { type: 'radio', name: 'mkh', checked: st.own, onChange: () => { st.own = true; draw(); } }), 'Mes propres horaires'),
          st.own ? h('div', { class: 'row gap12' }, h('div', { class: 'grow' }, ui.field('De', own1)), h('div', { class: 'grow' }, ui.field('à', own2))) : null,
          h('div', { class: 'setting mt8', style: { padding: '8px 0' } }, icon('bell'), h('div', { class: 'grow bold small' }, 'Prévenir mes abonnés'), ui.toggle(st.notify, (v) => { st.notify = v; })),
          h('button', { class: 'btn primary block mt16', onClick: App.guard(async () => {
            const u = App.user();
            const r = await store().joinMarket(u.id, t.id, m.id, { days: st.all ? [] : [...st.days], start: st.own ? (st.start || m.start) : null, end: st.own ? (st.end || m.end) : null, notify: st.notify });
            sh.close(); ui.toast('Présence publiée au ' + m.name + (r.notified ? ' · ' + r.notified + ' abonné(s) prévenu(s)' : ''), 'ok'); if (onDone) onDone();
          }) }, 'Enregistrer et publier'),
          joined ? h('button', { class: 'btn danger block mt8', onClick: App.guard(async () => { await store().leaveMarket(App.user().id, t.id, m.id); sh.close(); ui.toast('Présence retirée'); if (onDone) onDone(); }) }, 'Je n’y serai plus') : null,
          h('div', { class: 'tiny muted mt8' }, 'Le lieu et les horaires sont remplis automatiquement dans votre planning.'),
        ] : null);
    };
    draw(); sh = ui.openSheet('Je serai au marché', body); return sh;
  };

  /** Carte « Marché de Noël » en haut d'un jour du planning (food truck). */
  U.noelPlanningCard = function (t, key, onChange) {
    const day = store().getDay(t, key); const mk = day && day.source === 'market' && day.slots[0] ? store().getMarket(day.slots[0].market) : null;
    return h('div', { class: 'card noel-card mt8 row gap12' }, h('div', { class: 'ic-noel sm' }, tree(20)),
      h('div', { class: 'grow', style: { minWidth: 0 } }, mk ? [h('div', { class: 'bold small ell' }, 'Au ' + mk.name), h('div', { class: 'tiny muted' }, hm(day.slots[0].start) + ' – ' + hm(day.slots[0].end) + ' · repris automatiquement')]
        : [h('div', { class: 'bold small' }, 'Marchés de Noël'), h('div', { class: 'tiny muted' }, 'Indiquez vos jours sur un marché proche.')]),
      h('button', { class: 'btn sm' + (mk ? '' : ' primary'), onClick: () => U.openJoinMarket(t, mk ? mk.id : null, onChange) }, mk ? 'Modifier' : 'Je serai au marché'));
  };

  /* ---------------------------------------------------------- proposer un marché */
  U.openMarketForm = function (role) {
    const u = App.user(); if (!u) return U.askAccount('proposer un marché de Noël');
    const k0 = today();
    const st = { name: '', from: k0, to: k0, start: '11:00', end: '20:00', place: null, website: '', role: role || (App.myTrucks().length ? 'truck' : 'visitor') };
    const name = h('input', { class: 'inp', maxlength: '80', placeholder: 'Ex. Village de Noël', onInput: (e) => { st.name = e.target.value; } });
    const from = h('input', { class: 'inp', type: 'date', min: k0, value: k0, onChange: (e) => { st.from = e.target.value; if (st.to < st.from) { st.to = st.from; to.value = st.to; } } });
    const to = h('input', { class: 'inp', type: 'date', min: k0, value: k0, onChange: (e) => { st.to = e.target.value; } });
    const s1 = h('input', { class: 'inp', type: 'time', value: st.start, onChange: (e) => { st.start = e.target.value; } });
    const s2 = h('input', { class: 'inp', type: 'time', value: st.end, onChange: (e) => { st.end = e.target.value; } });
    const web = h('input', { class: 'inp', type: 'url', maxlength: '200', placeholder: 'https://…', onInput: (e) => { st.website = e.target.value; } });
    const roles = h('div'); const drawRoles = () => roles.replaceChildren(ui.chipRow([{ value: 'organizer', label: 'L’organisateur' }, { value: 'truck', label: 'Un food truck présent' }, { value: 'visitor', label: 'Un visiteur' }], st.role, (v) => { st.role = v; drawRoles(); }, { wrap: true })); drawRoles();
    let sheet;
    const placeBtn = h('button', { class: 'btn block', type: 'button', style: { justifyContent: 'flex-start' }, onClick: () => {
      sheet.hide();
      const picker = U.locationPicker({ title: 'Lieu du marché', confirmLabel: 'Choisir ce lieu', place: st.place, onConfirm: (p) => { st.place = p; placeBtn.replaceChildren(icon('pin'), p.name); } });
      const prev = picker.destroy; picker.destroy = () => { if (prev) prev.call(picker); sheet.show(); };
      App.push(picker);
    } }, icon('pin'), 'Choisir le lieu sur la carte');
    const go = h('button', { class: 'btn primary block mt16', onClick: App.guard(async () => {
      const m = await store().proposeMarket(u.id, st); sheet.close();
      ui.toast(m.status === 'active' ? 'Marché publié' : 'Merci ! Le marché sera visible après vérification.', 'ok');
    }) }, 'Envoyer');
    sheet = ui.openSheet('Proposer un marché', h('div', null, ui.field('Nom du marché', name), ui.field('Lieu', placeBtn),
      h('div', { class: 'row gap12' }, h('div', { class: 'grow' }, ui.field('Du', from)), h('div', { class: 'grow' }, ui.field('Au', to))),
      h('div', { class: 'row gap12' }, h('div', { class: 'grow' }, ui.field('Ouvre à', s1)), h('div', { class: 'grow' }, ui.field('Ferme à', s2))),
      ui.field('Site ou page de l’organisateur (facultatif)', web), h('div', { class: 'lbl' }, 'Vous êtes'), roles, go,
      h('div', { class: 'tiny muted mt8', style: { textAlign: 'center' } }, 'Visible après vérification, en général sous 24 h.')));
    return sheet;
  };

  /* ---------------------------------------------------------- administration : marchés proposés */
  U.adminMarkets = function (onChange) {
    const u = App.user(); if (!u || u.role !== 'admin') return null;
    const list = store().pendingMarkets(); if (!list.length) return null;
    return h('div', { class: 'col gap12' }, h('div', { class: 'sec', style: { margin: '6px 0 0' } }, 'Marchés de Noël proposés (' + list.length + ')'),
      list.map((m) => h('div', { class: 'card col gap8' },
        h('div', { class: 'row gap12' }, h('div', { class: 'ic-noel sm' }, tree(20)), h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'bold ell' }, m.name), h('div', { class: 'small muted' }, (m.place.name || m.place.address) + ' · du ' + shortDate(m.from) + ' au ' + shortDate(m.to) + ' · ' + hm(m.start) + ' – ' + hm(m.end)))),
        h('div', { class: 'tiny muted' }, 'Proposé par ' + ({ organizer: 'l’organisateur', truck: 'un food truck', visitor: 'un visiteur' }[m.role] || 'un visiteur') + (m.website ? ' · ' + m.website : '')),
        h('div', { class: 'row gap8' },
          h('button', { class: 'btn primary sm', onClick: App.guard(async () => { await store().setMarketStatus(u.id, m.id, 'active'); ui.toast('Marché publié', 'ok'); if (onChange) onChange(); }) }, 'Publier'),
          h('button', { class: 'btn sm', onClick: App.guard(async () => { await store().setMarketStatus(u.id, m.id, 'hidden'); ui.toast('Proposition écartée'); if (onChange) onChange(); }) }, 'Écarter')))));
  };
})();
