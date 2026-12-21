/* LocalTruck – pages « Un food truck pour votre mariage / anniversaire / soirée / à domicile / en entreprise » (cahier 3.45, F2) :
 * /privatiser/, /privatiser/<événement>/ et /privatiser/<événement>/<département>/.
 * Un département a sa page quand un food truck privatisable y vient ; les départements bretons l'ont toujours, mais sans food truck elle n'est pas
 * proposée aux moteurs de recherche (pas de page vide dans Google). Le bouton « Demander des devis » ouvre « Organiser un événement » dans l'appli. */
'use strict';
const C = require('../src/renderer/js/core.js');
const V = require('../src/renderer/js/services.js');
const { DEPARTMENTS, REGIONS, slugify } = require('./seo-places.js');
const { kit, clip, fit, plural } = require('./seo-villes.js');
const CONTOURS = require('./departements.json');      // contours simplifiés (IGN ADMIN EXPRESS) : { code: [[ [lat, lng], … ], …] }

/* « dans le Morbihan », « en Ille-et-Vilaine », « dans les Landes », « dans l’Orne », « à Paris » */
const DANS = { 'dans l’': '01 02 03 10 11 12 27 34 36 38 60 61 89 91', 'dans les ': '04 05 06 08 13 22 40 64 65 66 78 79 88 92',
  'dans le ': '14 15 18 25 29 30 32 39 41 45 46 47 56 59 62 63 67 68 69 81 82 83 84 90 94 95', 'dans la ': '23 26 42 50 51 55 57 58 72 80 86', 'à ': '75 974 976' };
const PREP = {}; for (const [p, codes] of Object.entries(DANS)) codes.split(' ').forEach((c) => { PREP[c] = p; });
const dansDep = (code) => (PREP[code] || 'en ') + DEPARTMENTS[code];

const KINDS = [
  { slug: 'mariage', types: ['mariage'], app: 'mariage', h: 'Un food truck pour votre mariage', court: 'mariage', chip: 'Mariage',
    lead: 'Vin d’honneur, dîner, retour de noces : un food truck cuisine sur place, devant vos invités.',
    qs: [['Quand faut-il demander un devis pour un mariage ?', 'Dès que vous connaissez la date et la commune : les samedis de mai à septembre partent les premiers. Demander un devis est gratuit et ne vous engage à rien.'],
      ['Un seul food truck suffit-il pour tous les invités ?', 'Cela dépend du nombre d’invités et du temps de service. Indiquez le nombre de personnes et les horaires : chaque food truck vous dit ce qu’il peut assurer, et vous pouvez en faire venir plusieurs.']] },
  { slug: 'anniversaire', types: ['anniversaire'], app: 'anniversaire', h: 'Un food truck pour votre anniversaire', court: 'anniversaire', chip: 'Anniversaire',
    lead: 'Pas de cuisine à préparer, pas de vaisselle : le food truck vient chez vous ou dans votre salle, et vos invités choisissent.',
    qs: [['À partir de combien d’invités ?', 'Chaque food truck fixe ses conditions. Indiquez le nombre de personnes dans votre demande, même approximatif : il vous répond en fonction.']] },
  { slug: 'soiree-privee', types: ['autre', 'anniversaire'], app: 'autre', h: 'Un food truck pour votre soirée privée', court: 'soirée privée', chip: 'Soirée privée',
    lead: 'Crémaillère, fête de famille, départ, fête d’association : un food truck s’occupe du repas, vous profitez de la soirée.',
    qs: [['Peut-on commander pour toute la soirée à l’avance ?', 'Oui. Une fois le devis accepté, vous pouvez envoyer un lien à vos invités : chacun choisit son plat avant la date limite, sans compte et sans paiement.']] },
  { slug: 'a-domicile', types: ['anniversaire', 'mariage', 'autre'], app: 'autre', h: 'Un food truck à domicile', court: 'à domicile', chip: 'À domicile',
    lead: 'Un repas avec vos amis ou votre famille : le food truck s’installe dans votre cour, votre jardin ou devant chez vous.',
    qs: [['De quoi le food truck a-t-il besoin chez vous ?', 'D’un endroit plat et accessible pour se garer, et parfois d’une prise électrique. Chaque food truck vous précise ses besoins : décrivez les lieux dans votre message.'],
      ['Peut-il s’installer dans la rue ?', 'Sur un trottoir ou une place publique, il faut l’accord de la mairie. Dans votre cour ou votre jardin, votre accord suffit.']] },
  { slug: 'entreprise', types: ['entreprise'], app: 'entreprise', h: 'Un food truck pour votre entreprise', court: 'repas d’entreprise', chip: 'Entreprise',
    lead: 'Séminaire, inauguration, fête de fin d’année ou déjeuner d’équipe : un food truck vient sur votre parking.',
    qs: [['Et pour un food truck chaque semaine au pied des bureaux ?', 'C’est possible aussi : <a href="/?organiser=bureaux">proposez un emplacement au pied de vos bureaux</a>, les food trucks du coin vous répondent.']] },
];

/* un point est-il dans le département, et sinon à combien de kilomètres ? */
function inside(ring, p) { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if ((a > p.lat) !== (c > p.lat) && p.lng < (d - b) * (p.lat - a) / (c - a) + b) on = !on; } return on; }
function kmTo(code, p) {
  const rings = CONTOURS[code]; if (!rings) return Infinity; if (rings.some((r) => inside(r, p))) return 0;
  const kx = 111.32 * Math.cos(p.lat * Math.PI / 180), ky = 110.57; let best = Infinity;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = (r[j][1] - p.lng) * kx, ay = (r[j][0] - p.lat) * ky, bx = (r[i][1] - p.lng) * kx, by = (r[i][0] - p.lat) * ky; const dx = bx - ax, dy = by - ay; const l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Les food trucks privatisables parmi les lignes publiques de la base. */
function privatisables(trucks) {
  return (trucks || []).map((t) => {
    const p = t && !t.hidden && t.options && t.options.private; if (!p || p.on === false || !p.base || !Number.isFinite(p.base.lat) || !Number.isFinite(p.base.lng) || !(p.radius > 0)) return null;
    return { slug: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug || '') ? t.slug : '', id: t.id, color: /^#[0-9a-f]{3,8}$/i.test(t.color || '') ? t.color : '', name: String(t.name || '').slice(0, 60), cuisine: (t.cuisines || []).slice(0, 2).join(', '), radius: Math.round(p.radius), max: p.max || null, from: p.from > 0 ? p.from : null, types: p.types || [], base: p.base };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

function buildPrivatiser(trucks, T) {
  const { page, esc, SITE } = T; const K = kit(T); const files = {}; const urls = []; const all = privatisables(trucks);
  const add = (d, p, priority) => { files[d + '/index.html'] = page(Object.assign({ dir: d }, p)); if (!p.noindex) urls.push({ loc: SITE + '/' + d + '/', priority }); };
  const euros = (n) => String(n).replace('.', ',') + ' €';
  const item = (t) => '<li class="near glass"><span class="avatar" style="background:' + esc(V.colorOf(t)) + '" aria-hidden="true">' + esc(V.initials(t.name)) + '</span><span class="t">' + (t.slug ? '<a class="nm" href="/#/t/' + t.slug + '">' + esc(t.name) + '</a>' : '<b class="nm">' + esc(t.name) + '</b>')
    + '<span>Se déplace jusqu’à ' + t.radius + ' km' + (t.from ? ' · dès ' + euros(t.from) + ' / pers.' : '') + '</span>' + (t.cuisine || t.base.label ? '<span class="how">' + esc([t.cuisine, t.base.label ? 'part de ' + t.base.label : ''].filter(Boolean).join(' · ')) + '</span>' : '') + '</span></li>';
  const list = (l) => '<ul class="nears">' + l.map(item).join('') + '</ul>';
  const ask = (k, label) => '<p class="cta-row"><a class="cta" href="/?organiser=' + k.app + '">' + (label || 'Demander des devis') + '</a></p>';
  const steps = `<h2>Comment ça marche</h2>
<ol>
<li><strong>Décrivez votre événement</strong> : la date, la commune, le nombre de personnes et, si vous le souhaitez, votre budget.</li>
<li><strong>Choisissez des food trucks</strong> sur la carte de ceux qui viennent jusque chez vous, ou <strong>publiez votre demande</strong> : les intéressés vous répondent.</li>
<li><strong>Comparez les devis</strong>, posez vos questions dans la conversation, puis acceptez celui qui vous plaît.</li>
</ol>`;
  const FAQ = [['Combien coûte un food truck privatisé ?', 'Chaque food truck fixe ses prix. Certains affichent un prix de départ par personne sur leur fiche ; le devis dépend du menu, du nombre de personnes et de la distance.'],
    ['LocalTruck prend-il une commission ?', 'Non. Le service est gratuit : le devis vient directement du food truck, et vous le réglez directement.']];
  const deps = (k) => { const mine = all.filter((t) => t.types.some((x) => k.types.includes(x))); return Object.keys(DEPARTMENTS).filter((c) => CONTOURS[c]).map((code) => ({ code, list: mine.map((t) => ({ t, d: kmTo(code, t.base) })).filter((x) => x.d <= x.t.radius).sort((a, b) => a.d - b.d || a.t.name.localeCompare(b.t.name, 'fr')).map((x) => x.t) })).filter((x) => x.list.length || REGIONS.some((r) => r.departments.includes(x.code))); };
  const depSlug = (code) => slugify(DEPARTMENTS[code]);

  add('privatiser', {
    title: 'Privatiser un food truck : mariage, anniversaire, entreprise | LocalTruck',
    desc: 'Un food truck pour votre mariage, votre anniversaire, votre soirée ou votre entreprise : décrivez l’événement et recevez les devis directement. Gratuit.',
    h1: 'Privatiser un food truck', h1Html: 'Privatiser un <span class="ac">food truck</span>', ld: [K.crumbs([['LocalTruck', ''], ['Privatiser', 'privatiser']])], top: K.trail([['LocalTruck', ''], ['Privatiser', null]]),
    body: `
<p class="lead">Mariage, anniversaire, soirée ou repas d’équipe : un food truck vient cuisiner chez vous. <strong>Gratuit, sans commission</strong> : vous recevez les devis directement des food trucks.</p>
<p class="cta-row"><a class="cta" href="/?organiser=evenement">Demander des devis</a></p>
<h2>Votre événement</h2>
<ul class="cols">${KINDS.map((k) => '<li><a href="/privatiser/' + k.slug + '/">' + esc(k.chip) + '</a></li>').join('')}</ul>
${steps}
${all.length ? '<h2>Food trucks privatisables</h2>' + list(all.slice(0, 24)) : ''}
<h2>Questions fréquentes</h2>
${K.qa(FAQ)}
${pro()}`,
  }, '0.7');

  for (const k of KINDS) {
    const ds = deps(k); const mine = all.filter((t) => t.types.some((x) => k.types.includes(x))); const dir = 'privatiser/' + k.slug; const up = [['LocalTruck', ''], ['Privatiser', 'privatiser']];
    const chips = (skip) => { const l = ds.filter((x) => x.code !== skip); return l.length ? '<h2>Par département</h2>' + K.chips(l.map((x) => ['/' + dir + '/' + depSlug(x.code) + '/', DEPARTMENTS[x.code], x.list.length])) : ''; };
    add(dir, {
      title: fit(70, k.h + ' : devis gratuits | LocalTruck', k.h + ' | LocalTruck'), desc: clip(k.h + ' : ' + k.lead.split(' : ')[0].toLowerCase().replace(/\.$/, '') + '. Décrivez l’événement, recevez les devis directement des food trucks. Gratuit, sans commission.', 170),
      h1: k.h, ld: [K.crumbs(up.concat([[k.chip, dir]]))], top: K.trail(up.concat([[k.chip, null]])),
      body: `
<p class="lead">${k.lead} <strong>Gratuit, sans commission</strong> : vous recevez les devis directement des food trucks.</p>
${ask(k)}
${mine.length ? '<h2>Food trucks privatisables</h2>' + list(mine.slice(0, 24)) : ''}
${steps}
${chips()}
<h2>Questions fréquentes</h2>
${K.qa(k.qs.concat(FAQ))}
<h2>Un autre événement ?</h2>
${K.chips(KINDS.filter((x) => x !== k).map((x) => ['/privatiser/' + x.slug + '/', x.chip]))}
${pro()}`,
    }, '0.6');
    for (const { code, list: l } of ds) {
      const ou = dansDep(code); const d = dir + '/' + depSlug(code);
      add(d, {
        title: fit(70, k.h + ' ' + ou + ' | LocalTruck', k.h + ' ' + ou, 'Food truck ' + k.court + ' ' + ou), desc: clip((l.length ? plural(l.length, 'food truck', 'food trucks') + ' à privatiser ' + ou + ' (' + k.court + '). ' : 'Food truck ' + k.court + ' ' + ou + '. ') + 'Décrivez votre événement et recevez les devis directement. Gratuit, sans commission.', 170),
        h1: k.h + ' ' + ou, h1Html: esc(k.h) + ' ' + K.accent(ou, DEPARTMENTS[code]), noindex: !l.length, ld: [K.crumbs(up.concat([[k.chip, dir], [DEPARTMENTS[code], d]]))], top: K.trail(up.concat([[k.chip, dir], [DEPARTMENTS[code], null]])),
        body: `
<p class="lead">Gratuit, sans commission : vous recevez les devis directement des food trucks.</p>
${ask(k)}
<h2>Food trucks privatisables</h2>
${l.length ? list(l.slice(0, 40)) : '<p class="vide glass">Aucun food truck ne propose encore cette formule ' + esc(ou) + '. Publiez votre demande : ceux qui s’inscrivent peuvent vous répondre.</p>'}
${steps}
${chips(code)}
<h2>Questions fréquentes</h2>
${K.qa(k.qs.concat(FAQ))}
<p>Voir aussi les <a href="/food-trucks/">food trucks par ville</a>.</p>
${pro()}`,
      }, '0.6');
    }
  }
  function pro() { return '<section class="box glass"><span class="lbl">Vous tenez un food truck ?</span><h2>Recevez des demandes près de chez vous</h2><p>Indiquez jusqu’où vous vous déplacez et pour quels événements : les demandes arrivent dans l’appli, sans commission.</p><p><a class="btn primary" href="/pour-les-food-trucks/">Créer ma fiche</a></p></section>'; }
  return { files, urls };
}

module.exports = { buildPrivatiser, privatisables, kmTo, dansDep, KINDS };
