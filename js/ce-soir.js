/* LocalTruck – pages « ce midi / ce soir / demain » du site : la liste écrite dans la nuit est remplacée par le programme du moment (cahier 3.45, F1).
 * Rien n'est demandé au visiteur et rien n'est enregistré. Sans réponse de la base : la liste de la nuit reste, sauf si elle date d'un autre jour. */
(function () {
  'use strict';
  const box = document.getElementById('services'); const M = window.MFT || {}; const V = M.services; const C = M.core; if (!box || !V || !C) return;
  const d = box.dataset; const centre = { lat: Number(d.lat), lng: Number(d.lng) }; const KM = Number(d.km) || 15, ICI = Number(d.ici) || 4;
  const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const known = new Map([...document.querySelectorAll('a.nm[href^="/food-truck/"]')].map((a) => [a.getAttribute('href').split('/')[2], a.getAttribute('href')]));
  const href = (s) => known.get(s.slug) || (s.slug ? '/#/t/' + s.slug : '');
  const empty = (t) => '<p class="vide glass">' + V.esc(t) + '</p>';
  let data = null;

  function draw() {
    const now = Date.now(); const today = C.dateKey(new Date(now)); const key = d.meal === 'demain' ? C.addDaysKey(today, 1) : today;
    const title = document.getElementById('jour'); const week = document.getElementById('semaine');
    if (title) title.textContent = d.ville + ' · ' + V.dayText(key);
    const on = (k) => V.near(V.day(data, k), centre, KM).filter((s) => !d.zone || slug(V.zoneOf(s.place)) === d.zone).map((s) => (d.zone ? Object.assign(s, { km: null }) : s))
      .sort((a, b) => (a.stale - b.stale) || ((a.km >= ICI) - (b.km >= ICI)) || V.byTime(a, b));
    const list = V.atMeal(on(key), d.meal).filter((s) => s.end > now);
    box.innerHTML = list.length ? V.listHtml(list.slice(0, 30), { href, now }) : empty(d.vide);
    if (week) {
      const next = [1, 2, 3, 4, 5, 6].flatMap((n) => on(C.addDaysKey(today, n)).filter((s) => d.zone || s.km < ICI)).slice(0, 14);
      week.innerHTML = next.length ? '<h2>Les prochains jours</h2>' + V.listHtml(next, { href, day: (k) => V.dayText(k) }) : '';
    }
  }
  const load = () => V.load(window.MFT_CONFIG, centre, KM + 2).then((x) => { data = x; draw(); });
  load().catch(() => {
    const today = C.dateKey(new Date()); if (d.day === (d.meal === 'demain' ? C.addDaysKey(today, 1) : today)) return;      // la liste de la nuit est encore celle du bon jour
    box.innerHTML = empty('Le programme du jour n’a pas pu être chargé. Ouvrez la carte pour voir qui est là.');
  });
  setInterval(() => { if (data && !document.hidden) draw(); }, 60000);                                   // « Ouvert maintenant », service terminé
  setInterval(() => { if (!document.hidden) load().catch(() => { /* on garde la dernière liste */ }); }, 600000);
})();
