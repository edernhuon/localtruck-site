/* LocalTruck – style de NOTRE carte (cahier 3.33) : nuit « Ardoise et craie », jour « Marine bretonne » (choisis le 18/12/2026 parmi 10 maquettes :
 * docs/maquettes/a-valider/2026-12-styles-carte.html). Rues dessinées au trait, sans bordure, trait de côte : un style à nous.
 * Données : tuiles vectorielles de toute la France fabriquées par LocalTruck à partir des données IGN, en morceaux par région (dépôts localtruck-carte*, cahier 3.42).
 * Les niveaux de zoom de ce style sont ceux de la bibliothèque de carte (tuiles de 512 px) : zoom de l'appli − 1. */
(function () {
  'use strict';
  const MFT = (window.MFT = window.MFT || {});

  // o : finesse des rues (1 = largeur d'origine), verdure affichée, noms des villes en capitales
  const PALETTES = {
    dark: { o: { scale: 0.55, verts: false, maj: false },          // ardoise : rues tracées à la craie sur fond vert ardoise
      land: '#1E2724', sea: '#151D1B', water: '#151D1B', park: '#222D29', wood: '#222D29', bldg: '#25302C', bldgLine: '#2C3732',
      r3: 'rgba(238,234,222,.5)', r2: 'rgba(238,234,222,.72)', r1: '#F2EEE3', r0: '#FFD27A', path: 'rgba(238,234,222,.28)', rail: 'rgba(238,234,222,.3)',
      lab: 'rgba(242,238,227,.82)', lab2: 'rgba(242,238,227,.55)', town: '#F2EEE3', sealab: 'rgba(242,238,227,.5)', halo: '#1E2724', coast: 'rgba(242,238,227,.6)' },
    light: { o: { scale: 0.6, verts: true, maj: true },             // marine bretonne : terre blanche, mer bleu marine, rues en bleu
      land: '#FBFAF6', sea: '#1F3A5F', water: '#1F3A5F', park: '#EEF1EA', wood: '#E8ECE3', bldg: '#EFEDE6', bldgLine: '#E2DFD6',
      r3: 'rgba(31,58,95,.35)', r2: 'rgba(31,58,95,.6)', r1: '#1F3A5F', r0: '#1F3A5F', path: 'rgba(31,58,95,.25)', rail: 'rgba(31,58,95,.3)',
      lab: '#1F3A5F', lab2: '#6B7F9A', town: '#12243D', sealab: 'rgba(255,255,255,.75)', sealabHalo: '#1F3A5F', halo: '#FBFAF6', coast: '#1F3A5F' },
  };
  const ZONE = [-5.3, 41.3, 9.7, 51.15];            // France métropolitaine, Corse comprise (ouest, sud, est, nord)

  const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
  const F_REG = ['Noto Sans Regular'], F_MED = ['Noto Sans Medium'], F_IT = ['Noto Sans Italic'];
  const exp = (stops) => ['interpolate', ['exponential', 1.5], ['zoom']].concat(stops);
  const lin = (stops) => ['interpolate', ['linear'], ['zoom']].concat(stops);
  const cls = (list) => ['match', ['get', 'class'], list, true, false];

  // largeurs des routes (px) selon le zoom, avant finesse du thème
  const WS = {
    major: [6, 0.6, 9, 1.4, 12, 3, 15, 9, 17, 22, 19, 60],
    mid: [8, 0.4, 11, 1.2, 13, 2.4, 15, 7, 17, 17, 19, 48],
    minor: [11, 0.4, 13, 1, 15, 4.5, 17, 12, 19, 34],
    service: [13, 0.4, 15, 2, 17, 6, 19, 18],
  };

  function style(theme, base) {
    const p = PALETTES[theme === 'light' ? 'light' : 'dark']; const o = p.o;
    const W = {}; for (const n in WS) W[n] = exp(WS[n].map((v, i) => (i % 2 ? v * o.scale : v)));
    const road = (id, classes, color, width, extra) => Object.assign({
      id, type: 'line', source: 'lt', 'source-layer': 'transportation',
      filter: ['all', cls(classes), ['!=', ['get', 'brunnel'], 'tunnel']],
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width },
    }, extra || {});
    const label = (id, filter, size, color, font, extra) => ({
      id, type: 'symbol', source: 'lt', 'source-layer': 'place', filter,
      layout: Object.assign({ 'text-field': NAME, 'text-font': font, 'text-size': size, 'text-max-width': 8, 'text-padding': 4,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 1000], 'text-transform': o.maj ? 'uppercase' : 'none' }, extra || {}),          // rang : les communes les plus peuplées passent d'abord
      paint: { 'text-color': color, 'text-halo-color': p.halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.4 },
    });
    return {
      version: 8, name: 'LocalTruck ' + theme,
      glyphs: base + '/polices/{fontstack}/{range}.pbf',
      sources: { lt: { type: 'vector', tiles: [MFT.carteMorceaux ? 'ltcarte://{z}/{x}/{y}' : base + '/tuiles/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, bounds: [-90, 0, 40, 72] } },   // zone des tuiles fabriquées (mer et pays voisins en vue éloignée)
      layers: [
        { id: 'fond', type: 'background', paint: { 'background-color': p.land } },
        ...(o.verts ? [
          { id: 'bois', type: 'fill', source: 'lt', 'source-layer': 'landcover', filter: cls(['wood', 'forest']), paint: { 'fill-color': p.wood, 'fill-opacity': lin([6, 0.4, 12, 0.8]) } },
          { id: 'verdure', type: 'fill', source: 'lt', 'source-layer': 'landcover', filter: cls(['grass', 'wetland']), paint: { 'fill-color': p.park, 'fill-opacity': 0.55 } },
          { id: 'parcs-usage', type: 'fill', source: 'lt', 'source-layer': 'landuse', filter: cls(['cemetery', 'pitch', 'stadium', 'playground', 'garden']), paint: { 'fill-color': p.park, 'fill-opacity': 0.8 } },
          { id: 'parcs', type: 'fill', source: 'lt', 'source-layer': 'park', paint: { 'fill-color': p.park, 'fill-opacity': 0.7 } },
        ] : []),
        { id: 'mer', type: 'fill', source: 'lt', 'source-layer': 'water', filter: cls(['ocean']), paint: { 'fill-color': p.sea } },
        { id: 'eau', type: 'fill', source: 'lt', 'source-layer': 'water', filter: ['!', cls(['ocean'])], paint: { 'fill-color': p.water } },
        { id: 'cours-eau', type: 'line', source: 'lt', 'source-layer': 'waterway', minzoom: 8, paint: { 'line-color': p.water, 'line-width': lin([8, 0.5, 12, 1.2, 16, 3, 19, 8]) } },
        { id: 'cote', type: 'line', source: 'lt', 'source-layer': 'water', paint: { 'line-color': p.coast, 'line-width': lin([10, 0.6, 14, 1.3, 18, 2.2]) } },      // trait de côte et bords de l'eau
        { id: 'batiments', type: 'fill', source: 'lt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': p.bldg, 'fill-outline-color': p.bldgLine, 'fill-opacity': lin([13, 0, 14, 1]) } },
        // tunnels : discrets
        { id: 'tunnels', type: 'line', source: 'lt', 'source-layer': 'transportation', filter: ['==', ['get', 'brunnel'], 'tunnel'], minzoom: 12, paint: { 'line-color': p.r3, 'line-width': W.minor, 'line-opacity': 0.5, 'line-dasharray': [1, 0.6] } },
        { id: 'chemins', type: 'line', source: 'lt', 'source-layer': 'transportation', filter: cls(['path', 'track']), minzoom: 13, paint: { 'line-color': p.path, 'line-width': lin([13, 0.6, 16, 1.4, 19, 3]), 'line-dasharray': [2, 1.5] } },
        { id: 'rail', type: 'line', source: 'lt', 'source-layer': 'transportation', filter: cls(['rail', 'transit']), minzoom: 9, paint: { 'line-color': p.rail, 'line-width': lin([9, 0.6, 14, 1.4, 18, 2.4]), 'line-dasharray': [3, 2] } },
        { id: 'bacs', type: 'line', source: 'lt', 'source-layer': 'transportation', minzoom: 10, filter: cls(['ferry']), paint: { 'line-color': p.coast, 'line-width': 1.2, 'line-dasharray': [3, 3], 'line-opacity': 0.7 } },
        // routes au trait, sans bordure, des petites aux grandes
        road('services', ['service'], p.r3, W.service, { minzoom: 13 }),
        road('petites', ['minor'], p.r3, W.minor, { minzoom: 11 }),
        road('moyennes', ['secondary', 'tertiary'], p.r2, W.mid, { minzoom: 8 }),
        road('grandes', ['primary', 'trunk'], p.r1, W.major),
        road('autoroutes', ['motorway'], p.r0, W.major),
        // noms
        { id: 'noms-mer', type: 'symbol', source: 'lt', 'source-layer': 'water_name', layout: { 'text-field': NAME, 'text-font': F_IT, 'text-size': lin([8, 11, 14, 14]), 'text-letter-spacing': 0.2, 'text-max-width': 6 }, paint: { 'text-color': p.sealab, 'text-halo-color': p.sealabHalo || p.halo, 'text-halo-width': 1 } },
        { id: 'noms-rues', type: 'symbol', source: 'lt', 'source-layer': 'transportation_name', minzoom: 13,
          filter: cls(['primary', 'secondary', 'tertiary', 'minor', 'trunk', 'service']),
          layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': F_REG, 'text-size': lin([13, 10, 16, 12.5, 18, 14]), 'text-letter-spacing': 0.04, 'text-padding': 6 },
          paint: { 'text-color': p.lab, 'text-halo-color': p.halo, 'text-halo-width': 1.4 } },
        label('noms-quartiers', cls(['suburb', 'neighbourhood', 'quarter', 'hamlet', 'isolated_dwelling', 'locality']), lin([11, 10, 15, 12]), p.lab2, F_MED, { 'text-letter-spacing': 0.12 }),
        label('noms-villages', cls(['village']), lin([9, 10.5, 13, 13, 16, 15]), p.lab, F_MED, { 'text-letter-spacing': 0.14 }),
        label('noms-villes', cls(['town']), lin([7, 11, 11, 14, 15, 18]), p.town, F_MED, { 'text-letter-spacing': 0.16 }),
        label('noms-grandes-villes', cls(['city']), lin([5, 11, 9, 15, 13, 20]), p.town, F_MED, { 'text-letter-spacing': 0.18 }),
      ],
    };
  }

  /** Vrai si le point est dans la zone couverte par notre carte. */
  const inZone = (lat, lng) => (MFT.core && MFT.core.isInFrance ? MFT.core.isInFrance(lat, lng) : lng >= ZONE[0] && lng <= ZONE[2] && lat >= ZONE[1] && lat <= ZONE[3]);

  MFT.mapStyle = { style, ZONE, inZone, PALETTES };
})();
