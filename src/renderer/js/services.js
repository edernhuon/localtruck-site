/* LocalTruck – « qui est là, quand et où » à partir des données publiques (cahier 3.45, F1 et F3) : food trucks inscrits (planning, semaine type, marchés)
 * et fiches repérées (habitudes). Un seul calcul pour les pages « ce midi / ce soir / demain » du site (scripts/seo-jour.js et js/ce-soir.js)
 * et pour la carte à intégrer (carte/). Même règles que l'appli : jour annoncé, puis semaine type ; congés, annulations et services terminés retirés.
 * Fonctionne sous Node et dans le navigateur, sans compte et sans rien enregistrer. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else { root.MFT = root.MFT || {}; root.MFT.services = factory(root.MFT.core); }
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const NOON = [11 * 60, 15 * 60], EVENING = [18 * 60, 24 * 60];      // « Ce midi » : 11 h – 15 h comme dans l'appli ; « Ce soir » : après 18 h
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const slugOk = (s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(s || ''));
  const HM = /^([01]?\d|2[0-3]):[0-5]\d$/;
  const okPos = (p) => p && typeof p.lat === 'number' && typeof p.lng === 'number' && isFinite(p.lat) && isFinite(p.lng);
  const txt = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n || 120);

  /** « ZA de Kerpont », « zone des Champs Blancs », « ZI du Prat » dans un lieu ; '' sinon. */
  function zoneOf(place) {
    const m = /(?:^|[\s,(])((?:ZAC|ZA|ZI|ZC|[Zz]one(?: d[’']activités| artisanale| industrielle| commerciale)?|[Pp]arc d[’']activités) (?:de la |de l[’']|de |du |des |d[’'])?[A-ZÀ-Ý0-9][^,()·]{1,40})/.exec(String(place || ''));
    if (!m) return ''; const z = txt(m[1], 60); return z.charAt(0).toUpperCase() + z.slice(1);
  }
  /** Horaires annoncés d'un marché ce jour-là (ligne de la base), null s'il est fermé. */
  function marketDay(m, key) {
    if (!m || m.status !== 'active') return null;
    return C.marketHours({ from: m.date_from, to: m.date_to, start: m.start_time, end: m.end_time, special: m.special || {}, closedDays: m.closed_days || [] }, key);
  }

  /** Un food truck inscrit (ligne de la base), un jour donné : ses créneaux. */
  function ofTruck(t, key, markets) {
    if (!t || t.hidden) return [];
    const explicit = t.planning && t.planning[key]; const busy = explicit && (explicit.slots || []).some((s) => s.live || s.cancelled || s.endedAt || s.delayMin || s.moved || s.market);
    if (!busy && C.closedAt({ options: t.options || {} }, key)) return [];
    let slots = null;
    if (!busy) for (const m of markets || []) {
      const x = (m.market_trucks || []).find((y) => y.truck_id === t.id && (!(y.days || []).length || y.days.includes(key))); const hrs = x && marketDay(m, key); if (!hrs) continue;
      slots = [{ start: x.start_time || hrs.start, end: x.end_time || hrs.end, place: Object.assign({}, m.place, { name: m.name }) }]; break;
    }
    const day = explicit || (t.weekly && t.weekly[C.weekdayOf(key)]);
    if (!slots) slots = day && !day.rest ? day.slots || [] : [];
    return slots.filter((s) => s && !s.cancelled && !s.endedAt && HM.test(s.start) && HM.test(s.end) && okPos(s.place)).map((s) => {
      const iv = C.slotInterval(key, s); const name = txt(s.place.name || s.place.address, 80); const city = txt(C.cityOf(s.place), 60);
      return { kind: 'truck', id: t.id, slug: slugOk(t.slug) ? t.slug : '', name: txt(t.name, 60), cuisine: txt((t.cuisines || [])[0], 40), color: /^#[0-9a-f]{3,8}$/i.test(t.color || '') ? t.color : '', key,
        place: name, city: city === name ? '' : city, address: txt(s.place.address, 160), lat: s.place.lat, lng: s.place.lng, start: iv.start, end: iv.end, exact: true, sure: true, stale: false };
    });
  }
  /** Une fiche repérée (habitudes relevées), un jour donné. `stale` : relevé de plus de 14 jours, à confirmer. `exact` : les heures sont écrites. */
  function ofListing(l, key) {
    const out = []; if (!l || !slugOk(l.slug)) return out;
    const noon = new Date(C.parseKey(key)); noon.setHours(12);
    const stale = !C.usualFresh({ usualAt: String(l.usual_at || l.usualAt || '') }, noon); const pos = l.usual_pos || l.usualPos || [];
    (Array.isArray(l.usual) ? l.usual : []).forEach((raw, i) => {
      const exact = /\d\s*h/.test(String(raw));
      for (const sl of C.usualSlots([raw], [pos[i]])) {
        if (!sl.days.includes(C.weekdayOf(key))) continue;
        for (const [a, b] of sl.ranges) {
          const d = C.parseKey(key); const at = (m) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, m).getTime();
          const p = sl.pos || (okPos({ lat: Number(l.lat), lng: Number(l.lng) }) ? { lat: Number(l.lat), lng: Number(l.lng), approx: true } : null);
          out.push({ kind: 'listing', id: l.id || l.slug, slug: l.slug, name: txt(l.name, 60), cuisine: txt(String(l.cuisine || '').split(',')[0], 40), color: '', key, place: txt(sl.place, 90), city: sl.place ? '' : txt(l.city, 60), home: txt(l.city, 60), address: '',
            lat: p ? p.lat : null, lng: p ? p.lng : null, start: at(a), end: at(b <= a ? b + 1440 : b), exact, sure: false, stale });
        }
      }
    });
    return out;
  }

  const minutesAt = (ms, key) => Math.round((ms - C.parseKey(key).getTime()) / 6e4);
  const overlaps = (s, [a, b]) => minutesAt(s.start, s.key) < b && minutesAt(s.end, s.key) > a;
  /** Garde les services du midi ou du soir ('midi' | 'soir' ; autre : toute la journée). */
  const atMeal = (list, meal) => (meal === 'midi' ? list.filter((s) => overlaps(s, NOON)) : meal === 'soir' ? list.filter((s) => overlaps(s, EVENING)) : list);
  const byTime = (a, b) => (a.stale - b.stale) || (b.sure - a.sure) || a.start - b.start || a.name.localeCompare(b.name, 'fr');
  /** Tous les services d'un jour : data = { trucks, listings, markets } (lignes publiques de la base). Un food truck compte une seule fois par lieu et par heure. */
  function day(data, key) {
    const out = []; const seen = new Set();
    for (const s of [].concat(...(data.trucks || []).map((t) => ofTruck(t, key, data.markets)), ...(data.listings || []).map((l) => ofListing(l, key)))) {
      const k = [s.id, s.start, s.end, s.place].join('|'); if (!seen.has(k)) { seen.add(k); out.push(s); }
    }
    return out.sort(byTime);
  }
  /** Les services près d'un point, avec la distance `km` (lieux sans position : écartés). */
  const near = (list, c, radius) => list.filter(okPos).map((s) => Object.assign({}, s, { km: C.haversine(c.lat, c.lng, s.lat, s.lng) })).filter((s) => s.km <= radius);

  /** « 18 h 30 – 21 h 30 », ou « le soir » quand seules les habitudes sans heure sont connues. */
  function hours(s) {
    if (s.exact) { const h = (ms) => { const d = new Date(ms); return d.getHours() + '\u00a0h' + (d.getMinutes() ? '\u00a0' + String(d.getMinutes()).padStart(2, '0') : ''); }; return h(s.start) + ' – ' + h(s.end); }
    const a = minutesAt(s.start, s.key); return a >= 17 * 60 ? 'le soir' : a >= 11 * 60 ? 'le midi' : 'en journée';
  }
  const DOW = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const dayText = (key) => { const d = C.parseKey(key); return DOW[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MONTHS[d.getMonth()]; };

  /* ------------------------------------------------------------------ affichage (pages du site) : texte échappé, aucune coordonnée */
  const STOP = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'chez', 'et', 'au', 'aux', 'a', 'the']);
  function initials(name) {
    const w = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); const k = w.filter((x) => !STOP.has(x.toLowerCase())); const u = k.length ? k : w;
    return u.length ? (u[0][0] + (u[1] ? u[1][0] : (u[0][1] || ''))).toUpperCase() : '?';
  }
  const PALETTE = ['#FFC83D', '#3DDC97', '#8DB6FF', '#FF8E68', '#FFD76B', '#5BE3A6', '#C9B6FF'];
  const colorOf = (s) => s.color || PALETTE[[...String(s.slug || s.id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
  /** o.href(s) : adresse de la fiche ; o.day : écrit le jour (« Mercredi ») ; o.now : ajoute « Ouvert » pendant le service. */
  function itemHtml(s, o) {
    o = o || {}; const link = o.href ? o.href(s) : s.slug ? '/#/t/' + s.slug : ''; const where = [s.place, s.city].filter(Boolean).join(', ') || s.home || '';
    const when = (o.day ? (o.day(s.key) + ', ') : '') + hours(s); const open = o.now && s.sure && o.now >= s.start && o.now < s.end;
    return '<li class="near glass svc' + (s.stale ? ' old' : '') + '"><span class="avatar" style="background:' + esc(colorOf(s)) + '" aria-hidden="true">' + esc(initials(s.name)) + '</span><span class="t">'
      + (link ? '<a class="nm" href="' + esc(link) + '">' + esc(s.name) + '</a>' : '<b class="nm">' + esc(s.name) + '</b>')
      + '<span>' + esc(where) + (where ? ' · ' : '') + '<strong>' + esc(when) + '</strong></span><span class="how">' + (open ? 'Ouvert maintenant' : s.sure ? '' : s.stale ? 'Habitude ancienne, à confirmer' : 'D’habitude à cet endroit') + '</span></span>'
      + (s.km != null && s.km >= 3 ? '<span class="km">à ' + Math.round(s.km) + ' km</span>' : '') + '</li>';
  }
  const listHtml = (list, o) => '<ul class="nears">' + list.map((s) => itemHtml(s, o)).join('') + '</ul>';

  /* ------------------------------------------------------------------ lecture des données publiques (navigateur et Node) */
  async function load(cfg, center, radiusKm, opt) {
    const sig = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout((opt && opt.timeout) || 12000) : undefined;
    const head = { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' }; const body = JSON.stringify({ p_lat: center.lat, p_lng: center.lng, p_radius_km: radiusKm });
    const get = async (p) => { const r = await p; if (!r.ok) throw new Error('Réponse ' + r.status); const j = await r.json(); if (!Array.isArray(j)) throw new Error('Réponse inattendue'); return j; };
    const rpc = (fn) => get(fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + fn, { method: 'POST', headers: head, body, signal: sig }));
    const today = C.dateKey(new Date());
    const [trucks, listings, markets] = await Promise.all([rpc('nearby_trucks'), rpc('nearby_listings'),
      get(fetch(cfg.supabaseUrl + '/rest/v1/markets?select=*,market_trucks(truck_id,days,start_time,end_time)&status=eq.active&date_to=gte.' + today + '&limit=300', { headers: { apikey: cfg.supabaseKey }, signal: sig })).catch(() => [])]);
    return { trucks, listings, markets };
  }

  return { day, atMeal, near, ofTruck, ofListing, zoneOf, hours, dayText, itemHtml, listHtml, initials, colorOf, load, esc, byTime };
});
