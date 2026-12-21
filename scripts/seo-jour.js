/* LocalTruck – pages « Food trucks ce midi / ce soir / demain à <ville> » et pages des zones d'activité (cahier 3.45, F1).
 * Fabriquées chaque nuit avec le programme du jour, puis remises à jour dans le navigateur du visiteur (js/ce-soir.js) avec le même calcul (js/services.js).
 * Une ville a ses trois pages quand au moins un lieu y est connu dans la semaine : pas de page vide. Une page dont la ville n'a jamais
 * de service à ce moment-là reste accessible mais n'est pas proposée aux moteurs de recherche. */
'use strict';
const C = require('../src/renderer/js/core.js');
const V = require('../src/renderer/js/services.js');
const { slugify } = require('./seo-places.js');
const { kit, aVille, clip, fit } = require('./seo-villes.js');

const KM = 15;            // la ville et ses environs
const KM_ICI = 4;         // « à <ville> » : le lieu est dans la ville
const MEALS = [['ce-midi', 'midi', 'ce midi', 'Ce midi'], ['ce-soir', 'soir', 'ce soir', 'Ce soir'], ['demain', 'demain', 'demain', 'Demain']];
const SCRIPTS = ['/js/config.js', '/js/core.js', '/js/services.js', '/js/ce-soir.js'];

/** data = { places, trucks, markets } ; today = 'AAAA-MM-JJ' (heure de Paris). Rend la fonction attendue par buildVilles (extra.jour). */
function planJour(data, T, today) {
  const { SITE, esc } = T; const K = kit(T);
  return function (cities) {
    const rows = { trucks: data.trucks || [], markets: data.markets || [], listings: data.places || [] };
    const keys = [0, 1, 2, 3, 4, 5, 6].map((n) => C.addDaysKey(today, n)); const byKey = new Map(keys.map((k) => [k, V.day(rows, k)]));
    const dist = (c, s) => (s.lat == null ? Infinity : C.haversine(c.geo.lat, c.geo.lng, s.lat, s.lng));
    const bySlug = new Map(); cities.forEach((c) => { const k = slugify(c.name); if (!bySlug.has(k)) bySlug.set(k, []); bySlug.get(k).push(c); });
    /** La ville d'un service : son nom écrit dans le lieu, sinon la commune la plus proche. */
    const home = (s) => {
      for (const part of [s.city].concat(s.place.split(/[,()·]/)).map((x) => slugify(x || '').replace(/^marche-(?:de|d|du)-/, '')).filter(Boolean)) {
        const c = (bySlug.get(part) || []).map((x) => [x, dist(x, s)]).filter((x) => x[1] <= 15).sort((a, b) => a[1] - b[1])[0]; if (c) return c[0];
      }
      let best = null, d = KM_ICI; for (const c of cities) { const k = dist(c, s); if (k < d) { d = k; best = c; } } return best;
    };
    const week = new Map(); const zones = new Map();      // ville → { midi, soir, tout } (services de la semaine) ; ville + zone → ses services
    for (const k of keys) for (const s of byKey.get(k)) {
      const c = home(s); if (!c) continue; if (!week.has(c.dir)) week.set(c.dir, { c, midi: 0, soir: 0, demain: 0 }); const w = week.get(c.dir);
      w.demain++; if (V.atMeal([s], 'midi').length) w.midi++; if (V.atMeal([s], 'soir').length) w.soir++;
      const z = V.zoneOf(s.place); if (z) { const d = c.dir + '/' + slugify(z); if (!zones.has(d)) zones.set(d, { c, z, dir: d }); }
    }

    const listings = new Set(rows.listings.map((l) => l.slug)); const href = (s) => (s.kind === 'listing' && listings.has(s.slug) ? '/food-truck/' + s.slug + '/' : s.slug ? '/#/t/' + s.slug : '');
    const tabs = (dir, on) => '<nav class="tabs" aria-label="Moment">' + MEALS.map(([slug, , , label]) => '<a href="/' + dir + '/' + slug + '/"' + (slug === on ? ' aria-current="page"' : '') + '>' + label + '</a>').join('') + '</nav>';
    const ld = (list, items) => [K.crumbs(items)].concat(list.length ? [{ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: list.slice(0, 20).map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name + (s.place ? ', ' + s.place : '') })) }] : []);
    const cta = '<p class="cta-row"><a class="cta" href="/">Voir la carte en direct</a></p>';
    const section = (attrs, inner) => '<div id="services"' + Object.entries(attrs).map(([k, v]) => ' data-' + k + '="' + esc(v) + '"').join('') + '>' + inner + '</div>';
    const semaine = (list) => '<div id="semaine">' + (list.length ? '<h2>Les prochains jours</h2>' + V.listHtml(list.slice(0, 14), { href, day: (k) => V.dayText(k) }) : '') + '</div>';
    const NOTE = '<p class="mu">Un food truck annonce parfois son emplacement le jour même, ou change au dernier moment : la carte, elle, est à jour en direct.</p>';

    return {
      /** Raccourcis posés sur la page de la ville. */
      links: (dir, city) => (week.has(dir) ? '<h2>Le programme ' + esc(aVille(city)) + '</h2>' + K.chips(MEALS.map(([slug, , , label]) => ['/' + dir + '/' + slug + '/', label]).concat([...zones.values()].filter((z) => z.c.dir === dir).map((z) => ['/' + z.dir + '/', z.z]))) : ''),
      pages(add) {
        for (const w of week.values()) {
          const c = w.c; const av = aVille(c.name);
          const around = (k) => V.near(byKey.get(k), c.geo, KM).sort((a, b) => (a.stale - b.stale) || ((a.km >= KM_ICI) - (b.km >= KM_ICI)) || V.byTime(a, b));
          const next = keys.slice(1).flatMap((k) => around(k).filter((s) => s.km < KM_ICI));
          for (const [slug, meal, word, label] of MEALS) {
            const key = meal === 'demain' ? keys[1] : keys[0]; const list = V.atMeal(around(key), meal); const d = c.dir + '/' + slug; const trail = c.up.concat([[c.name, c.dir], [label, d]]);
            add(d, {
              title: fit(70, 'Food trucks ' + word + ' ' + av + ' (' + c.code + ') | LocalTruck', 'Food trucks ' + word + ' ' + av + ' (' + c.code + ')'),
              desc: clip('Quel food truck ' + word + ' ' + av + ' ? Les lieux et les horaires, mis à jour chaque jour, ' + av + ' et à moins de ' + KM + ' km. Gratuit, sans compte.', 170),
              h1: 'Food trucks ' + word + ' ' + av, h1Html: 'Food trucks ' + word + ' ' + K.accent(av, c.name),
              noindex: !w[meal], scripts: SCRIPTS, ld: ld(list, trail),
              top: K.trail(c.up.concat([[c.name, c.dir], [label, null]])),
              body: `
<p class="lead jour"><strong id="jour">${esc(c.name)} · ${esc(V.dayText(key))}</strong></p>
${tabs(c.dir, slug)}
${section({ meal, day: key, lat: c.geo.lat, lng: c.geo.lng, km: KM, ici: KM_ICI, ville: c.name, vide: 'Personne n’est annoncé ' + word + ' ' + av + ' pour l’instant.' }, list.length ? V.listHtml(list.slice(0, 30), { href }) : '<p class="vide glass">Personne n’est annoncé ' + word + ' ' + esc(av) + ' pour l’instant.</p>')}
${cta}
${NOTE}
${semaine(next)}
<p>Tous les <a href="/${c.dir}/">food trucks ${esc(av)}</a></p>
${K.proBox(esc(av))}`,
            }, '0.6');
          }
        }
        for (const z of zones.values()) {
          const av = aVille(z.c.name); const mine = (k) => V.near(byKey.get(k), z.c.geo, KM).filter((s) => slugify(V.zoneOf(s.place)) === slugify(z.z)).map((s) => Object.assign(s, { km: null }));
          const list = V.atMeal(mine(keys[0]), 'midi'); const next = keys.slice(1).flatMap(mine); const trail = z.c.up.concat([[z.c.name, z.c.dir], [z.z, z.dir]]);
          add(z.dir, {
            title: fit(70, 'Food trucks ce midi, ' + z.z + ' (' + z.c.name + ') | LocalTruck', 'Food trucks ce midi, ' + z.z + ' (' + z.c.name + ')', 'Food trucks ce midi, ' + z.z),
            desc: clip('Où manger ce midi dans la ' + z.z.replace(/^Zone/, 'zone').replace(/^Parc/, 'parc') + ', ' + av + ' ? Les food trucks du jour et de la semaine, avec leurs horaires. Gratuit, sans compte.', 170).replace('dans la parc', 'dans le parc'),
            h1: 'Food trucks ce midi, ' + z.z, h1Html: 'Food trucks ce midi, <span class="ac">' + esc(z.z) + '</span>',
            scripts: SCRIPTS, ld: ld(list, trail), top: K.trail(z.c.up.concat([[z.c.name, z.c.dir], [z.z, null]])),
            body: `
<p class="lead jour"><strong id="jour">${esc(z.c.name)} · ${esc(V.dayText(keys[0]))}</strong></p>
${section({ meal: 'midi', day: keys[0], lat: z.c.geo.lat, lng: z.c.geo.lng, km: KM, ici: KM, ville: z.c.name, zone: slugify(z.z), vide: 'Personne n’est annoncé ce midi dans cette zone pour l’instant.' }, list.length ? V.listHtml(list, { href }) : '<p class="vide glass">Personne n’est annoncé ce midi dans cette zone pour l’instant.</p>')}
${cta}
${NOTE}
${semaine(next)}
<p>Aussi : <a href="/${z.c.dir}/ce-midi/">tous les food trucks ce midi ${esc(av)}</a></p>
<section class="box glass"><span class="lbl">Vous travaillez dans la zone ?</span><h2>Faites venir un food truck</h2><p>Proposez un emplacement au pied de vos bureaux : les food trucks du coin vous répondent. C’est gratuit.</p><p><a class="btn primary" href="/?organiser=bureaux">Proposer un emplacement</a></p></section>`,
          }, '0.5');
        }
      },
    };
  };
}

module.exports = { planJour };
