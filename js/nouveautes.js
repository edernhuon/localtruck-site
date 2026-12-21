/* LocalTruck – nouveautés en « stories » à l'ouverture (cahier 3.39, maquette validée le 19/12/2026).
 * Client et visiteur sans compte : Marchés de Noël (en saison), « Il n'était pas là ? », réduction LocalTruck.
 * Food truck : réduction LocalTruck. Administration : rien.
 * Montrées une seule fois par édition et par appareil (mémorisé sur l'appareil, rien n'est envoyé).
 * Gestes : toucher à droite = suivant, à gauche = précédent, appui long = pause, ✕ ou retour = fermer. */
(function () {
  'use strict';
  const MFT = window.MFT; const ui = MFT.ui; const { h, icon } = ui;
  const EDITION = '2026-12';
  const KEY = 'mft.nouveautes';
  const DUREE = 4600;                                                                     // ms par écran

  const lu = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const marquer = (qui) => { try { const s = lu(); s[qui] = EDITION; localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* stockage indisponible : tant pis */ } };
  const calme = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  /* ---------------------------------------------------------- illustrations (dessins fixes, aucune donnée réelle) */
  const SAPIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l4 5h-2.2l3.7 5h-2.3L19 17h-6v3.5h-2V17H5l3.8-5H6.5l3.7-5H8z"/></svg>';
  const OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
  const ROUTES = '<svg class="nv-routes" viewBox="0 0 354 520" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="rgba(255,255,255,.15)" stroke-width="3"><path d="M-10 190 C 80 170 150 230 370 210"/><path d="M110 -10 C 130 160 90 330 160 530"/><path d="M240 -10 C 230 130 280 240 260 420"/></g><g fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1.5"><path d="M0 110 L370 150"/><path d="M0 330 L370 290"/><path d="M50 0 L30 520"/><path d="M310 0 L340 520"/></g><path d="M200 380 C 270 360 330 410 370 380 L370 440 L200 440 Z" fill="rgba(60,110,150,.25)"/></svg>';
  const qr = (seed) => {
    let s = seed; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    return '<div class="nv-qr" aria-hidden="true">' + Array.from({ length: 121 }, (_, k) => {
      const x = k % 11, y = Math.floor(k / 11);
      if ((x < 3 && y < 3) || (x > 7 && y < 3) || (x < 3 && y > 7)) return (x % 2 === 1 && (y === 1 || y === 9)) ? '<i class="v"></i>' : '<i></i>';
      return r() > 0.5 ? '<i' + (r() > 0.7 ? ' class="f"' : '') + '></i>' : '<i class="v"></i>';
    }).join('') + '</div>';
  };
  const neige = Array.from({ length: 22 }, (_, i) => '<i style="left:' + ((i * 37) % 100) + '%;animation-duration:' + (3.5 + (i % 5) * 0.7) + 's;animation-delay:-' + ((i * 0.61) % 5).toFixed(2) + 's;width:' + (3 + (i % 3) * 2) + 'px;height:' + (3 + (i % 3) * 2) + 'px"></i>').join('');

  const ILLU = {
    noel: '<div class="nv-carte">' + ROUTES + '</div><div class="nv-mini" style="left:25%;top:58%">CR</div><div class="nv-mini" style="left:70%;top:29%">PA</div><div class="nv-mini" style="left:56%;top:70%">GB</div>'
      + '<div class="nv-pt nv-p1" style="left:34%;top:35%"><div class="b">' + SAPIN + '</div><div class="n">3</div></div><div class="nv-pt nv-p2" style="left:72%;top:48%"><div class="b">' + SAPIN + '</div></div>'
      + '<div class="nv-pt nv-p3" style="left:22%;top:75%"><div class="b">' + SAPIN + '</div><div class="n">5</div></div><div class="nv-pt nv-p4" style="left:65%;top:83%"><div class="b">' + SAPIN + '</div></div>'
      + '<div class="nv-chip-noel">' + SAPIN + ' Marchés de Noël</div><div class="nv-neige" aria-hidden="true">' + neige + '</div>',
    absent: '<div class="nv-fiche"><div class="row"><div class="av">CR</div><div><div class="t">Le Comptoir Roulant</div><div class="s">Burgers · 1,2 km</div></div></div>'
      + '<div class="lieu"><b>Ce soir · 18 h 30 – 21 h 30</b>Place du Marché</div><div class="nv-pasla">? Il n’était pas là ?</div></div><div class="nv-doigt"></div><div class="nv-onde"></div>'
      + '<div class="nv-toast"><div class="nv-ok">' + OK + '</div><div>Merci ! On vérifie le planning du Comptoir Roulant.</div></div>',
    reduc: '<div class="nv-carte">' + ROUTES + '</div><div class="nv-repere"><div class="bulle">GB</div><div class="pr">−1 €</div></div>'
      + '<div class="nv-code"><b>Mon code LocalTruck</b>' + qr(7) + '<div class="six">482 915</div></div><div class="nv-ruban">✓ Réduction accordée <span class="m">−1 €</span></div>',
    regle: '<div class="nv-reglage"><div class="l"><div class="t">Réduction LocalTruck</div><div class="nv-sw"></div></div>'
      + '<div class="nv-montant"><span class="a">−1 €</span><span>−2 €</span><span>−10 %</span></div>'
      + '<div class="pour">Pour qui ?</div><div class="nv-opt a"><i class="r"></i>Tous les clients LocalTruck</div><div class="nv-opt"><i class="r"></i>Nouveaux clients seulement</div></div>'
      + '<div class="nv-apercu"><div class="bulle">CR</div><div class="pr">−1 €</div><small>Ce que voient les clients sur la carte</small></div>',
    scan: '<div class="nv-viseur"><i class="c c1"></i><i class="c c2"></i><i class="c c3"></i><i class="c c4"></i>' + qr(3) + '<div class="nv-ligne"></div><div class="nv-valide">' + OK + '</div></div>'
      + '<div class="nv-bouton-scan">Scanner</div><div class="nv-accorde"><b>Réduction accordée</b><div class="m">−1 €</div><small>À retirer de l’addition</small></div>',
    stats: '<div class="nv-stats"><div class="k">Mes clients LocalTruck · ce mois</div><div class="nv-gros"></div><div class="gros-s">clients venus grâce à l’appli</div>'
      + '<div class="nv-barres">' + [30, 45, 38, 62, 80, 100].map((v, i) => '<div><i style="height:' + v + '%;animation-delay:' + (i * 0.06).toFixed(2) + 's"></i><span>' + ['L', 'M', 'M', 'J', 'V', 'S'][i] + '</span></div>').join('') + '</div>'
      + '<div class="nv-chiffres"><div><b>17</b><span>nouveaux clients</span></div><div><b>48</b><span>réductions accordées</span></div></div></div>',
  };

  /* ---------------------------------------------------------- écrans */
  function ecransClient() {
    const l = [];
    if (App().store.noelSeason && App().store.noelSeason()) l.push({ fond: 'noel', illu: 'noel', titre: 'Les marchés de Noël sont sur la carte', texte: 'Touchez le bouton vert : tous les marchés autour de vous, avec les food trucks présents. Jusqu’au 6 janvier.' });
    l.push({ fond: 'absent', illu: 'absent', titre: 'Un food truck n’était pas là ?', texte: 'Dites-le depuis sa fiche, en deux touches. On vérifie son planning pour que la carte reste juste pour tout le monde.' });
    l.push({ fond: 'reduc', illu: 'reduc', titre: 'Des réductions grâce à LocalTruck', texte: 'Repérez l’étiquette orange sur la carte. Au moment de payer, montrez votre code : le food truck vous fait la réduction. Compte gratuit nécessaire.' });
    return l;
  }
  function ecransTruck() {
    return [
      { fond: 'reduc', illu: 'regle', titre: 'Offrez une réduction LocalTruck', texte: 'Choisissez le montant, en euros ou en pourcentage. Elle apparaît sur la carte. Vous l’arrêtez quand vous voulez.' },
      { fond: 'reduc', illu: 'scan', titre: 'Scannez le code du client', texte: 'Touchez « Scanner », visez son code : l’appli vous dit quoi retirer. Le client paie chez vous, comme d’habitude.' },
      { fond: 'reduc', illu: 'stats', titre: 'Voyez ce que l’appli vous apporte', texte: 'Chaque semaine et chaque mois : les clients venus grâce à LocalTruck. Sans nom ni compte des clients.' },
    ];
  }
  const App = () => MFT.App;

  /** Ouvre les stories. qui = 'client' (client ou visiteur) ou 'truck'. */
  function ouvrir(qui) {
    const ecrans = qui === 'truck' ? ecransTruck() : ecransClient();
    if (!ecrans.length) return;
    const lent = calme(); let i = 0, pause = false, appui = 0, ferme = false;
    const bars = h('div', { class: 'nv-bars', 'aria-hidden': 'true' });
    const illu = h('div', { class: 'nv-illu', 'aria-hidden': 'true' });
    const titre = h('h3'); const texte = h('p');
    const corps = h('div', { class: 'nv-texte' }, h('span', { class: 'nv-k' }, 'Nouveau'), titre, texte);
    const pied = h('div', { class: 'nv-pied' });
    const story = h('div', { class: 'nv-story' + (lent ? ' calme' : '') },
      bars,
      h('div', { class: 'nv-tete' }, h('span', { class: 'nv-logo' }, 'LT'), h('b', null, 'Nouveautés'), h('button', { class: 'nv-x', type: 'button', 'aria-label': 'Fermer les nouveautés', onClick: (e) => { e.stopPropagation(); fermer(); } }, icon('close', 20))),
      illu, corps, pied,
      h('button', { class: 'nv-zone g', type: 'button', 'aria-label': 'Écran précédent', onClick: () => aller(i - 1) }),
      h('button', { class: 'nv-zone d', type: 'button', 'aria-label': 'Écran suivant', onClick: () => aller(i + 1) }));
    const root = h('div', { class: 'overlay nv-stories', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Nouveautés de LocalTruck' }, story);

    function dessiner() {
      const e = ecrans[i]; const dernier = i === ecrans.length - 1;
      story.className = 'nv-story ' + e.fond + (lent ? ' calme' : '') + (pause ? ' pause' : '');
      bars.replaceChildren(...ecrans.map((_, k) => h('i', { class: k < i ? 'fait' : k === i ? 'cur' : '' })));
      const cur = bars.children[i];
      if (!lent) { cur.style.animationDuration = DUREE + 'ms'; cur.addEventListener('animationend', () => { if (!ferme && ecrans[i] === e) aller(i + 1); }); }
      illu.innerHTML = ILLU[e.illu];                                                       // dessin fixe écrit ici, sans donnée venue de l'extérieur
      titre.textContent = e.titre; texte.textContent = e.texte;
      corps.style.animation = 'none'; void corps.offsetWidth; corps.style.animation = '';  // le texte remonte à chaque écran
      pied.replaceChildren(...(!dernier ? [h('div', { class: 'nv-suite' }, 'Touchez pour continuer ›')]
        : qui === 'truck'
          ? [h('button', { class: 'btn primary block nv-go', type: 'button', onClick: (ev) => { ev.stopPropagation(); fermer(); const t = App().activeTruck(); if (t && MFT.screens.openPromoSettings) MFT.screens.openPromoSettings(t.id); } }, 'Régler ma réduction'),
            h('button', { class: 'nv-plus-tard', type: 'button', onClick: (ev) => { ev.stopPropagation(); fermer(); } }, 'Plus tard')]
          : [h('button', { class: 'btn primary block nv-go', type: 'button', onClick: (ev) => { ev.stopPropagation(); fermer(); } }, 'C’est parti')]));
    }
    function aller(k) {
      if (ferme) return;
      if (k < 0) k = 0;
      if (k > ecrans.length - 1) { dernierFini(); return; }                              // après le dernier : il reste affiché avec son bouton
      i = k; pause = false; dessiner();
    }
    function dernierFini() { const cur = bars.children[i]; if (cur) cur.classList.replace('cur', 'fait'); }   // le dernier écran reste affiché avec son bouton
    function fermer() {
      if (ferme) return; ferme = true;
      document.removeEventListener('keydown', clavier, true);
      root.classList.add('sortie'); setTimeout(() => root.remove(), 180);
    }
    function clavier(e) {
      if (e.key === 'Escape') { e.preventDefault(); fermer(); }
      else if (e.key === 'ArrowRight') aller(i + 1);
      else if (e.key === 'ArrowLeft') aller(i - 1);
    }
    /* appui long = pause ; le bouton « retour » du téléphone (App.back) envoie un mousedown non tactile sur la feuille : fermer */
    root.addEventListener('mousedown', (e) => { if (!e.isTrusted) fermer(); });
    story.addEventListener('pointerdown', (e) => { if (e.target.closest('.nv-x, .nv-pied button')) return; appui = setTimeout(() => { pause = true; story.classList.add('pause'); }, 260); });
    const relache = (e) => {
      clearTimeout(appui);
      if (pause) { pause = false; story.classList.remove('pause'); if (e && e.target.closest('.nv-zone')) e.target.closest('.nv-zone')._noClick = true; }
    };
    story.addEventListener('pointerup', relache); story.addEventListener('pointercancel', relache); story.addEventListener('pointerleave', relache);
    story.querySelectorAll('.nv-zone').forEach((z) => z.addEventListener('click', (e) => { if (z._noClick) { z._noClick = false; e.stopImmediatePropagation(); } }, true));   // fin d'un appui long : pas de changement d'écran
    document.addEventListener('keydown', clavier, true);
    marquer(qui);
    dessiner();
    document.getElementById('app').appendChild(root);
    setTimeout(() => { const x = story.querySelector('.nv-x'); if (x) x.focus({ preventScroll: true }); }, 50);
  }

  /** Appelé après chaque affichage de l'appli (App.render). */
  function peutetre(mode) {
    const qui = mode === 'truck' ? 'truck' : (mode === 'client' || mode === 'guest') ? 'client' : null;      // administration et accueil : rien
    if (!qui || lu()[qui] === EDITION || navigator.webdriver) return;                     // navigateur piloté (parcours automatiques) : rien
    const u = App().user(); if (u && u.role === 'admin') return;                             // compte administrateur, même en vue food truck ou client : rien
    if (App().fromLink || /^#\/(truck|t)\//.test(location.hash || '')) return;                                // lien de fiche ou QR code : on laisse la fiche s'ouvrir, les nouveautés viendront à la prochaine ouverture
    if (document.querySelector('#app .overlay.locked, #app .nv-stories')) return;           // mise à jour obligatoire affichée, ou déjà ouvertes
    setTimeout(() => { if (!document.querySelector('#app .overlay.locked, #app .nv-stories') && App().mode === mode) ouvrir(qui); }, 700);   // la carte s'affiche d'abord
  }

  MFT.nouveautes = { peutetre, ouvrir, EDITION };
})();
