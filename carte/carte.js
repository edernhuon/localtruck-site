/* LocalTruck – carte à intégrer sur le site d'une mairie ou d'un office de tourisme (cahier 3.45, F3).
 * Adresse : https://localtruck.fr/carte/?ville=Pontivy&lat=48.07&lng=-2.97 (facultatif : &km=10, &theme=nuit). La ligne à copier est préparée par /integrer/.
 * Page de lecture seule : aucun compte, aucun cookie, rien d'enregistré sur l'appareil. Les liens s'ouvrent dans un nouvel onglet, sur localtruck.fr. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const V = MFT.services; const { h } = MFT.ui; const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const num = (k, a, b) => { const n = Number(q.get(k)); return q.get(k) !== null && q.get(k) !== '' && isFinite(n) && n >= a && n <= b ? n : null; };
  const theme = q.get('theme') === 'nuit' ? 'dark' : 'light'; document.documentElement.setAttribute('data-theme', theme); MFT.theme = { resolved: () => theme };
  const ville = /^[\p{L}\d][\p{L}\d '’().-]{0,50}$/u.test(q.get('ville') || '') ? q.get('ville') : '';
  const lat = num('lat', 41, 51.5), lng = num('lng', -5.5, 10), km = num('km', 2, 30) || 10;
  const aVille = (v) => (/^Le\s/.test(v) ? 'au ' + v.slice(3) : /^Les\s/.test(v) ? 'aux ' + v.slice(4) : 'à ' + v);
  $('titre').textContent = ville ? 'Food trucks ' + aVille(ville) : 'Food trucks';
  const say = (t) => $('liste').replaceChildren(h('p', { class: 'mu' }, t));
  if (lat === null || lng === null) { $('plan').remove(); $('quand').remove(); say('Cette carte est mal réglée : il manque la commune. Reprenez la ligne à copier sur localtruck.fr/integrer.'); return; }

  window.MFT_CONFIG.carteWorker = '../vendor/maplibre/maplibre-gl-csp-worker.js';
  const map = new MFT.MapView({ lat, lng, zoom: 12, zoomControls: true, ctrlsBottom: 12 }); $('plan').appendChild(map.el);
  // la page de la mairie doit pouvoir défiler sans que la carte attrape le doigt ou la molette : un premier appui l'active
  const voile = h('button', { id: 'voile', type: 'button', onClick: () => voile.remove() }, h('span', null, (window.matchMedia && matchMedia('(hover: hover)').matches ? 'Cliquez' : 'Touchez') + ' pour explorer la carte')); $('plan').appendChild(voile);

  let data = null, mode = 'jour', sel = null, fitted = '';
  const setMode = (m) => { mode = m; sel = null; fitted = ''; draw(); };
  const link = (s) => (s.slug ? 'https://localtruck.fr/#/t/' + s.slug : s.kind === 'truck' ? 'https://localtruck.fr/#/truck/' + s.id : 'https://localtruck.fr/');
  const spot = (s) => s.id + '|' + s.lat.toFixed(4) + '|' + s.lng.toFixed(4);
  const color = (s) => V.colorOf(s);
  function services() {
    const now = Date.now(); const today = C.dateKey(new Date(now)); const days = mode === 'jour' ? [0] : [0, 1, 2, 3, 4, 5, 6];
    return days.flatMap((n) => V.near(V.day(data, C.addDaysKey(today, n)), { lat, lng }, km)).filter((s) => s.end > now && !s.stale);
  }
  function draw() {
    $('quand').replaceChildren(...[['jour', 'Aujourd’hui'], ['semaine', 'Cette semaine']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(mode === v), onClick: () => setMode(v) }, t)));
    if (!data) return; const now = Date.now(); const list = services();
    const places = new Map(); for (const s of list) { const k = spot(s); if (!places.has(k)) places.set(k, s); }      // un repère par food truck et par lieu : son prochain passage
    map.setMarkers([...places].map(([k, s]) => { const st = now >= s.start ? 'open' : s.start - now < 3 * 3600e3 ? 'soon' : 'later'; return { id: k, lat: s.lat, lng: s.lng, selected: sel === k, sig: st + s.name,
      el: MFT.pins.truckPin({ name: s.name }, st, { now }), onClick: () => { sel = k; draw(); const el = document.querySelector('#liste .on'); if (el) el.scrollIntoView({ block: 'nearest' }); } }; }));
    if (fitted !== mode && places.size) { fitted = mode; map.invalidate(); map.fitBounds([...places.values()].map((s) => ({ lat: s.lat, lng: s.lng })).concat([{ lat, lng }]), { top: 60, bottom: 40, left: 40, right: 60 }, 14, true); }
    if (!list.length) return say((mode === 'jour' ? 'Aucun food truck annoncé aujourd’hui ' : 'Aucun food truck annoncé cette semaine ') + (ville ? aVille(ville) : 'ici') + ' pour l’instant.');
    const out = []; let day = '';
    for (const s of list.slice(0, 60)) {
      if (mode === 'semaine' && s.key !== day) { day = s.key; const t = V.dayText(day); out.push(h('h2', null, day === C.dateKey(new Date(now)) ? 'Aujourd’hui' : t.charAt(0).toUpperCase() + t.slice(1))); }
      const on = now >= s.start && s.sure;
      out.push(h('a', { href: link(s), target: '_blank', rel: 'noopener', class: sel === spot(s) ? 'on' : null }, h('span', { class: 'av', style: { background: color(s) }, 'aria-hidden': 'true' }, V.initials(s.name)),
        h('span', { class: 't' }, h('b', null, s.name), [s.place, s.city].filter(Boolean).join(', ') + ' · ' + V.hours(s)), on ? h('span', { class: 'st' }, 'Ouvert') : null));
    }
    $('liste').replaceChildren(...out);
  }
  const load = () => V.load(window.MFT_CONFIG, { lat, lng }, km + 2).then((d) => { data = d; draw(); });
  const first = () => load().catch(() => { say('La liste n’a pas pu être chargée.'); $('liste').appendChild(h('button', { type: 'button', class: 'btn', onClick: () => { say('Chargement…'); first(); } }, 'Réessayer')); });
  draw(); first();
  setInterval(() => { if (data && !document.hidden) draw(); }, 60000);
  setInterval(() => { if (!document.hidden) load().catch(() => { /* on garde la dernière liste */ }); }, 600000);
})();
