/* LocalTruck – réduction LocalTruck sur présentation du QR code (cahier 3.36).
 * Le food truck choisit sa réduction ; le client montre un code qui change toutes les 30 s ; le food truck le scanne (ou tape ses 6 chiffres).
 * Chaque code accepté compte un client amené par LocalTruck. Aucun argent ne passe par LocalTruck ; le food truck ne voit que des chiffres. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const POLL_MS = 4000;
  const isNetwork = (e) => !!(e && (e.network || e.code === 'network'));
  const ordinal = (n) => (n === 1 ? '1er' : n + 'ᵉ');
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const fmtMoney = (v) => C.fmtEuros(Math.round((Number(v) || 0) * 100));

  /* ---------------------------------------------------------- chiffres du food truck (gardés 30 s pour ne pas redemander à chaque rafraîchissement) */
  const statsCache = new Map();
  function loadStats(truckId, force) {
    const c = statsCache.get(truckId);
    if (!force && c && (c.p || Date.now() - c.at < 30000)) return c.p || Promise.resolve(c.v);
    const me = App.user(); if (!me || !store().promoStats) return Promise.resolve(null);
    const p = store().promoStats(me.id, truckId).then((v) => { statsCache.set(truckId, { at: Date.now(), v }); return v; }, (e) => { statsCache.delete(truckId); throw e; });
    statsCache.set(truckId, { at: c ? c.at : 0, v: c ? c.v : null, p });
    return p;
  }
  const cachedStats = (truckId) => { const c = statsCache.get(truckId); return c ? c.v : null; };

  /* ========================================================== CÔTÉ CLIENT */
  /** Bandeau orange de la fiche : montant, conditions et bouton « Afficher mon code » (o.button : client, hors aperçu). */
  U.promoBanner = function (t, o) {
    o = o || {}; const p = C.cleanPromo(t.promo); if (!p || !p.on) return null;
    const open = () => { const u = App.user(); if (!u) return U.askAccount('profiter de la réduction de ' + t.name, { kind: 'promo', truckId: t.id }); S.openPromoCode(t.id); };
    return h('div', { class: 'card promo-card' },
      h('div', { class: 'row', style: { alignItems: 'flex-start' } },
        h('div', { class: 'grow' }, h('div', { class: 'promo-k' }, 'Réduction LocalTruck'), h('div', { class: 'promo-big' }, C.promoLabel(p)),
          h('div', { class: 'small mt4' }, 'sur votre commande, en montrant votre code au moment de payer.')),
        h('div', { class: 'promo-ic', 'aria-hidden': 'true' }, icon('gift', 26))),
      h('div', { class: 'tiny muted mt8' }, C.promoTerms(p)),
      o.button ? h('button', { class: 'btn primary block mt12', onClick: open }, icon('qr', 18), 'Afficher mon code') : null);
  };

  /** Le code à montrer : plein écran, change toutes les 30 s, code à 6 chiffres en secours. */
  S.openPromoCode = function (truckId) {
    const u = App.user(); const t = store().getTruck(truckId); if (!u || !t) return;
    let alive = true, timer = 0, clock = 0, left = 30, last = null, wake = null, shownCode = '';
    const amount = h('div', { class: 'promo-code-amt' }, C.promoLabel(t.promo));
    const body = h('div', { class: 'promo-code-body' });
    const canvas = document.createElement('canvas'); canvas.className = 'promo-qr'; canvas.setAttribute('role', 'img');
    const bar = h('i'); const gauge = h('div', { class: 'promo-gauge' }, bar);
    const next = h('div', { class: 'tiny muted center' });
    const backup = h('div', { class: 'promo-backup' });
    const keepAwake = async () => { try { if (navigator.wakeLock && !wake) wake = await navigator.wakeLock.request('screen'); } catch (e) { /* l'écran peut s'éteindre : sans gravité */ } };
    const paintClock = () => { bar.style.width = Math.max(0, Math.min(100, left / 30 * 100)) + '%'; next.textContent = 'Nouveau code dans ' + left + ' s'; };
    function state(kind, title, text, extra) {
      body.replaceChildren(h('div', { class: 'promo-state ' + kind }, h('div', { class: 'promo-dot' }, kind === 'ok' ? icon('check', 54) : kind === 'wait' ? icon('clock', 44) : '!'),
        h('div', { class: 'bold', style: { fontSize: '19px' } }, title), text ? h('div', { class: 'small muted mt8' }, text) : null, extra || null,
        h('button', { class: 'btn block mt24', onClick: () => App.pop() }, 'Fermer')));
    }
    function paint() {
      const r = last; if (!r) return;
      if (r.promo) amount.textContent = C.promoLabel(r.promo);
      if (r.status === 'ok') {
        if (r.code !== shownCode || !body.contains(canvas)) {
          shownCode = r.code; MFT.qr.draw(canvas, C.promoQrText(r.code), 8); canvas.setAttribute('aria-label', 'Code QR de réduction ' + C.fmtPromoCode(r.code));
          backup.replaceChildren(h('div', { class: 'tiny muted' }, 'Code de secours'), h('div', { class: 'promo-digits' }, C.fmtPromoCode(r.code)));
          body.replaceChildren(h('div', { class: 'promo-qr-wrap' }, canvas), gauge, next, backup,
            h('div', { class: 'card mt16 small' }, 'Montrez ce code au food truck ', h('b', null, 'avant de payer'), '. Il le scanne avec son appli LocalTruck et retire ' + C.promoLabel(r.promo).slice(1) + ' de votre commande.'));
        }
        paintClock();
      } else if (r.status === 'done') { if (navigator.vibrate) navigator.vibrate(80); state('ok', 'Réduction accordée', 'Le food truck a validé votre code. Bon appétit !'); stop(); }
      else if (r.status === 'used') { state('warn', r.why === 'new' ? 'Réservée aux nouveaux clients' : 'Déjà utilisée aujourd’hui', r.why === 'new' ? 'Vous avez déjà profité de la réduction de ce food truck.' : 'Une réduction par jour chez ce food truck. À demain !'); stop(); }
      else { state('warn', 'Réduction coupée', 'Ce food truck ne propose plus de réduction pour le moment.'); stop(); }
    }
    async function load() {
      if (!alive) return;
      try { last = await store().promoCode(u.id, truckId); left = last.nextIn || 30; paint(); }
      catch (e) {
        if (isNetwork(e)) { if (!shownCode) state('wait', 'Pas de connexion', 'Il faut Internet pour afficher votre code. Il apparaîtra dès que la connexion revient.'); }
        else { state('warn', 'Code indisponible', (e && e.message) || 'Réessayez dans un instant.'); stop(); return; }
      }
      if (alive) timer = setTimeout(load, POLL_MS);
    }
    function stop() { alive = false; clearTimeout(timer); clearInterval(clock); }
    const el = h('div', { class: 'col promo-code-screen' },
      h('div', { class: 'topbar' }, h('button', { class: 'icon-btn', 'aria-label': 'Fermer', onClick: () => App.pop() }, icon('close')), h('h1', { class: 'grow center' }, 'Mon code'), h('div', { style: { width: '40px' } })),
      h('div', { class: 'scroll pad' }, h('div', { class: 'center' }, h('div', { class: 'tiny muted promo-name' }, t.name), amount), body));
    body.append(h('div', { class: 'center muted small mt24' }, 'Chargement du code…'));
    return App.push({ el,
      onMount: () => { keepAwake(); load(); clock = setInterval(() => { if (left > 1) { left--; if (last && last.status === 'ok') paintClock(); } }, 1000); },
      destroy: () => { stop(); try { if (wake) wake.release(); } catch (e) { /* rien */ } } });
  };

  /* ========================================================== CÔTÉ FOOD TRUCK */
  /** Carte de l'accueil du food truck : créer sa réduction, ou scanner un client. */
  U.promoHomeCard = function (t) {
    const p = C.cleanPromo(t.promo);
    if (!p) return h('div', { class: 'card promo-home mt12' }, h('div', { class: 'row gap12' }, h('div', { class: 'promo-ic' }, icon('gift', 24)), h('div', { class: 'grow' }, h('div', { class: 'bold' }, 'Réduction LocalTruck'), h('div', { class: 'small muted' }, 'Offrez une petite réduction aux clients qui viennent avec l’appli : vous saurez combien de clients LocalTruck vous amène.'))),
      h('button', { class: 'btn block mt12', onClick: () => S.openPromoSettings(t.id) }, icon('gift', 18), 'Créer ma réduction'));
    if (!p.on) return h('div', { class: 'card promo-home mt12' }, h('div', { class: 'row gap12' }, h('div', { class: 'grow' }, h('div', { class: 'tiny bold muted', style: { letterSpacing: '.1em' } }, 'RÉDUCTION EN PAUSE'), h('div', { class: 'bold mt4' }, C.promoLabel(p) + ' avec LocalTruck'), h('div', { class: 'small muted' }, 'Vos clients ne la voient plus.'))),
      h('div', { class: 'row gap8 mt12' }, h('button', { class: 'btn grow', onClick: () => S.openPromoSettings(t.id) }, 'Réglages'), h('button', { class: 'btn primary grow', onClick: App.guard(async () => { await store().setPromo(App.user().id, t.id, Object.assign({}, p, { on: true })); ui.toast('Réduction réactivée', 'ok'); }) }, 'Réactiver')));
    const week = h('span', null, ''); const paintWeek = (v) => { week.textContent = v ? (v.week ? plural(v.week, 'client') + ' cette semaine' : 'Aucun client cette semaine') : ''; };
    paintWeek(cachedStats(t.id)); loadStats(t.id).then(paintWeek).catch(() => {});
    return h('div', { class: 'card tint promo-home mt12' },
      h('div', { class: 'tiny bold', style: { color: 'var(--ac-tx)', letterSpacing: '.1em' } }, 'RÉDUCTION LOCALTRUCK'),
      h('div', { class: 'row gap12', style: { alignItems: 'baseline' } }, h('div', { class: 'promo-big' }, C.promoLabel(p)), h('div', { class: 'small bold grow', style: { textAlign: 'right', color: 'var(--ac-tx)' } }, week)),
      h('div', { class: 'tiny muted' }, C.promoTerms(p)),
      h('button', { class: 'btn primary block lg mt12', onClick: () => S.openPromoScan(t.id) }, icon('qr', 20), 'Scanner un client'),
      h('div', { class: 'row gap8 mt8' }, h('button', { class: 'btn grow', onClick: () => S.openPromoSettings(t.id) }, 'Réglages'), h('button', { class: 'btn grow', onClick: () => App.setTab('stats') }, icon('chart', 18), 'Mes chiffres')));
  };

  /** Régler sa réduction : euros ou pourcentage, montant, minimum d'achat, qui en profite ; peut être coupée à tout moment. */
  S.openPromoSettings = function (truckId) {
    const t = store().getTruck(truckId); if (!t) return;
    const st = Object.assign({ on: true, kind: 'eur', amount: 1, min: 0, who: 'all' }, C.cleanPromo(t.promo) || {});
    const body = h('div', { class: 'scroll pad' });
    const steps = () => (st.kind === 'pct' ? C.PROMO_PCT : C.PROMO_EUR);
    const label = () => (st.kind === 'pct' ? st.amount + ' %' : fmtMoney(st.amount));
    const move = (d) => { const s = steps(); let i = s.indexOf(st.amount); if (i < 0) i = s.findIndex((x) => x >= st.amount); i = C.clamp((i < 0 ? s.length - 1 : i) + d, 0, s.length - 1); st.amount = s[i]; draw(); };
    const seg = (items, cur, pick) => h('div', { class: 'seg' }, items.map(([v, l]) => h('button', { class: cur === v ? 'on' : '', onClick: () => { pick(v); draw(); } }, l)));
    const choice = (v, title, sub) => h('button', { class: 'choice' + (st.who === v ? ' on' : ''), onClick: () => { st.who = v; draw(); } }, h('span', { class: 'r' }), h('span', { class: 'grow' }, h('span', { class: 'bold small', style: { display: 'block' } }, title), h('span', { class: 'tiny muted' }, sub)));
    function draw() {
      body.replaceChildren(
        h('div', { class: 'card row gap12 mt8' }, h('div', { class: 'grow' }, h('div', { class: 'bold' }, 'Réduction active'), h('div', { class: 'small muted' }, 'Visible sur la carte et sur votre fiche')), ui.toggle(st.on, (v) => { st.on = v; })),
        h('div', { class: 'lbl mt16' }, 'Type de réduction'),
        h('div', { class: 'mt8' }, seg([['eur', 'En euros'], ['pct', 'En pourcentage']], st.kind, (v) => { if (v !== st.kind) { st.kind = v; st.amount = v === 'pct' ? 10 : 1; } })),
        h('div', { class: 'promo-step mt12' }, h('button', { class: 'icon-btn fill', 'aria-label': 'Moins', onClick: () => move(-1) }, '−'), h('b', null, label()), h('button', { class: 'icon-btn fill', 'aria-label': 'Plus', onClick: () => move(1) }, '+')),
        h('div', { class: 'lbl mt16' }, 'Minimum d’achat'),
        h('div', { class: 'mt8' }, seg(C.PROMO_MIN.map((m) => [m, m ? m + ' €' : 'Aucun']), st.min, (v) => { st.min = v; })),
        h('div', { class: 'lbl mt16' }, 'Qui en profite ?'),
        h('div', { class: 'col gap8 mt8' }, choice('all', 'Tous les clients LocalTruck', 'Une fois par jour et par client'), choice('new', 'Nouveaux clients seulement', 'Une seule fois par client')),
        h('div', { class: 'card tint mt16 small' }, 'Vos clients verront : ', h('b', null, C.promoLabel(st)), ' · ' + C.promoTerms(st) + '.'),
        h('p', { class: 'tiny muted mt8' }, 'LocalTruck ne gère aucun paiement : vous retirez la réduction au moment d’encaisser. Vous ne voyez jamais le nom ni le compte de vos clients, seulement des chiffres.'),
        h('button', { class: 'btn primary block lg mt16', style: { marginBottom: '24px' }, onClick: App.guard(async () => { await store().setPromo(App.user().id, t.id, st); App.pop(); ui.toast(st.on ? 'Réduction enregistrée : vos clients la voient' : 'Réduction en pause', 'ok'); }) }, 'Enregistrer'));
    }
    draw();
    return App.push({ el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Réduction LocalTruck')), body) });
  };

  /** Scanner le code du client : appareil photo (appli Android : lecteur de Google ; navigateur : détecteur intégré) ou saisie des 6 chiffres. */
  S.openPromoScan = (truckId) => S.openScanner(truckId);
  const LOY_WHY = { off: 'Votre carte de fidélité est éteinte : allumez-la dans « Mes options ».', bad: 'Ce code n’est pas un code de fidélité.', unknown: 'Ce code n’existe pas. Demandez au client d’ouvrir de nouveau sa carte.', used: 'Ce code a déjà servi. Demandez au client d’en afficher un nouveau.', expired: 'Ce code a expiré. Demandez au client d’en afficher un nouveau.', today: 'Ce client a déjà eu son tampon aujourd’hui.' };
  /** Un seul scanner pour la carte de fidélité et la réduction (cahier 3.45, D9) : le code QR dit de quoi il s'agit ; à la main, on choisit. */
  S.openScanner = function (truckId) {
    const t = store().getTruck(truckId); if (!t) return; const loyOn = !!(t.options && t.options.loyalty); const promoOn = C.promoOn(t); let kind = loyOn && !promoOn ? 'loy' : 'promo';
    const read = (txt) => { const code = C.promoCodeFrom(txt); return code ? { code, kind: /^LT-FIDELITE:/i.test(txt) ? 'loy' : /^LT-REDUC:/i.test(txt) ? 'promo' : kind } : null; };
    const take = (x) => (x.kind === 'loy' ? stamp(x.code) : redeem(x.code));
    const native = () => { const cap = window.Capacitor; return cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Scanner ? cap.Plugins.Scanner : null; };
    const webOk = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && 'BarcodeDetector' in window);
    let stream = null, loop = 0, busy = false, detector = null, alive = true;
    const video = h('video', { class: 'promo-video', playsinline: '', muted: '', autoplay: '' }); video.muted = true;
    const cam = h('div', { class: 'promo-cam' }, video, h('div', { class: 'promo-viseur' }));
    const msg = h('div', { class: 'small center promo-cam-msg' }, 'Visez le code affiché sur le téléphone du client');
    const area = h('div', { class: 'promo-scan-area' });
    const stopCam = () => { cancelAnimationFrame(loop); clearTimeout(loop); if (stream) stream.getTracks().forEach((x) => x.stop()); stream = null; };
    async function startCam() {
      if (!webOk() || stream) return;
      try {
        if (!detector) { const fm = BarcodeDetector.getSupportedFormats ? await BarcodeDetector.getSupportedFormats() : ['qr_code']; if (!fm.includes('qr_code')) throw new Error('qr'); detector = new BarcodeDetector({ formats: ['qr_code'] }); }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (!alive) return stopCam();
        video.srcObject = stream; await video.play().catch(() => {});
        const scan = async () => {
          if (!stream || !alive) return;
          if (!busy && video.readyState >= 2) { try { const found = await detector.detect(video); const x = found.map((b) => read(b.rawValue)).find(Boolean); if (x) { stopCam(); return take(x); } } catch (e) { /* image suivante */ } }
          loop = setTimeout(scan, 250);
        };
        scan();
      } catch (e) { stopCam(); msg.textContent = 'Appareil photo indisponible : tapez le code à 6 chiffres.'; }
    }
    async function scanNative() {
      try { const r = await native().scan(); const x = r && read(r.text); if (x) return take(x); if (r && r.text) ui.toast('Ce code n’est pas un code LocalTruck.', 'err'); }
      catch (e) { if (!/annul|cancel/i.test(String(e && e.message))) ui.toast('Scan impossible : tapez le code à 6 chiffres.', 'err'); }
    }
    function typeCode() {
      let sh; const inp = h('input', { class: 'inp promo-type', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', placeholder: '000 000', 'aria-label': 'Code à 6 chiffres' });
      const go = () => { const code = C.promoCodeFrom(inp.value) || inp.value.replace(/\D/g, ''); sh.close(); take({ code, kind }); }; const which = h('div', { class: 'mb8' }); const drawKind = () => which.replaceChildren(ui.chipRow([{ value: 'loy', label: 'Carte de fidélité' }, { value: 'promo', label: 'Réduction' }], kind, (v) => { kind = v; drawKind(); }, { wrap: true })); if (loyOn && promoOn) drawKind();
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      sh = ui.openSheet('Code à 6 chiffres', h('div', null, h('p', { class: 'muted small', style: { margin: '0 0 10px' } }, 'Les chiffres sont sous le code QR, sur le téléphone du client.'), which, inp, h('button', { class: 'btn primary block mt16', onClick: go }, 'Valider')));
      setTimeout(() => inp.focus(), 60);
    }
    async function redeem(code) {
      if (busy) return; busy = true; area.replaceChildren(h('div', { class: 'center muted mt24' }, 'Vérification du code…'));
      try { const r = await store().redeemPromo(App.user().id, truckId, code); if (r.ok) statsCache.delete(truckId); result(r); }
      catch (e) { result({ ok: false, error: (e && e.message) || 'Réessayez dans un instant.' }); }
      finally { busy = false; }
    }
    /** Carte de fidélité : le tampon, ou la récompense si la carte est complète. */
    async function stamp(code) {
      if (busy) return; busy = true; area.replaceChildren(h('div', { class: 'center muted mt24' }, 'Vérification du code…'));
      try { stamped(await store().loyaltyScan(truckId, code), code); } catch (e) { stamped({ ok: false, error: (e && e.message) || 'Réessayez dans un instant.' }); } finally { busy = false; }
    }
    const again = () => area.append(h('button', { class: 'btn primary block lg mt24', onClick: () => start() }, icon('qr', 20), 'Scanner le client suivant'), h('button', { class: 'btn block mt8', onClick: typeCode }, 'Taper le code à 6 chiffres'));
    function stamped(r, code, given) {
      stopCam(); const dots = (n, goal) => h('div', { class: 'fid-pts' }, Array.from({ length: goal }, (x, i) => h('i', { class: i < n ? 'on' : '' }, i < n ? icon('star', 16) : null)));
      if (!r.ok) { area.replaceChildren(h('div', { class: 'promo-state warn' }, h('div', { class: 'promo-dot' }, '!'), h('div', { class: 'bold', style: { fontSize: '19px' } }, r.why === 'today' ? 'Déjà un tampon aujourd’hui' : 'Code refusé'), h('div', { class: 'small mt8' }, r.error || LOY_WHY[r.why] || 'Réessayez.'))); again(); return; }
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]); const who = r.name || 'Client';
      if (r.ready && !given) {
        area.replaceChildren(h('div', { class: 'promo-state ok' }, h('div', { class: 'promo-dot' }, icon('gift', 52)), h('div', { class: 'promo-res-amt' }, 'Carte complète !'), h('div', { class: 'bold', style: { fontSize: '19px' } }, who + ' a gagné : ' + r.reward), dots(r.goal, r.goal)),
          h('button', { class: 'btn primary block lg mt16', onClick: App.guard(async () => { const x = await store().loyaltyReward(truckId, code); stamped(Object.assign({}, r, { stamps: x.stamps, ready: false }), code, true); }) }, 'Récompense donnée'), h('button', { class: 'btn block mt8', onClick: () => start() }, 'Plus tard : il garde sa récompense')); return;
      }
      area.replaceChildren(h('div', { class: 'promo-state ok' }, h('div', { class: 'promo-dot' }, icon('check', 56)), h('div', { class: 'promo-res-amt' }, given ? 'Bon appétit !' : '+ 1 tampon'), h('div', { class: 'bold', style: { fontSize: '19px' } }, given ? 'Récompense donnée à ' + who : who + ' : ' + r.stamps + ' / ' + r.goal), dots(r.stamps, r.goal), h('div', { class: 'small muted' }, given ? 'Sa carte repart à zéro.' : 'Encore ' + plural(r.goal - r.stamps, 'tampon') + ' pour : ' + r.reward))); again();
    }
    function result(r) {
      stopCam();
      if (r.ok) {
        if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
        const p = r.promo || C.cleanPromo(t.promo); const what = p.kind === 'pct' ? p.amount + ' %' : fmtMoney(p.amount);
        area.replaceChildren(h('div', { class: 'promo-state ok' }, h('div', { class: 'promo-dot' }, icon('check', 56)), h('div', { class: 'promo-res-amt' }, C.promoLabel(p)), h('div', { class: 'bold', style: { fontSize: '19px' } }, 'Réduction accordée'),
          h('div', { class: 'small muted mt4' }, 'Retirez ' + what + ' de la commande' + (p.min ? ' (dès ' + p.min + ' € d’achat)' : '') + '.'),
          r.total ? h('div', { class: 'card row gap12 mt16', style: { textAlign: 'left' } }, h('div', { class: 'promo-ic' }, icon('gift', 22)), h('div', { class: 'grow' }, h('div', { class: 'bold' }, ordinal(r.total) + ' client venu grâce à LocalTruck'), h('div', { class: 'small muted' }, (r.first ? 'Nouveau client' : 'Client revenu') + ' · ' + plural(r.week, 'client') + ' cette semaine'))) : null));
      } else {
        area.replaceChildren(h('div', { class: 'promo-state warn' }, h('div', { class: 'promo-dot' }, '!'), h('div', { class: 'bold', style: { fontSize: '19px' } }, 'Code refusé'),
          h('div', { class: 'small mt8' }, r.error || C.PROMO_WHY[r.why] || 'Réessayez.')));
      }
      area.append(h('button', { class: 'btn primary block lg mt24', onClick: () => start() }, icon('qr', 20), 'Scanner le client suivant'), h('button', { class: 'btn block mt8', onClick: typeCode }, 'Taper le code à 6 chiffres'));
    }
    function start() {
      if (native()) { area.replaceChildren(h('div', { class: 'promo-state' }, h('div', { class: 'promo-dot neutral' }, icon('qr', 46)), h('div', { class: 'bold', style: { fontSize: '18px' } }, 'Scanner un client'), h('div', { class: 'small muted mt8' }, 'Visez le code affiché sur le téléphone du client.')),
        h('button', { class: 'btn primary block lg mt24', onClick: scanNative }, icon('camera', 20), 'Ouvrir l’appareil photo'), h('button', { class: 'btn block mt8', onClick: typeCode }, 'Taper le code à 6 chiffres')); scanNative(); return; }
      if (webOk()) { msg.textContent = 'Visez le code affiché sur le téléphone du client'; area.replaceChildren(cam, msg, h('button', { class: 'btn block mt16', onClick: typeCode }, 'Taper le code à 6 chiffres')); startCam(); return; }
      area.replaceChildren(h('div', { class: 'promo-state' }, h('div', { class: 'promo-dot neutral' }, icon('qr', 46)), h('div', { class: 'bold', style: { fontSize: '18px' } }, 'Valider un client'), h('div', { class: 'small muted mt8' }, 'Le scan par l’appareil photo n’est pas disponible sur cet appareil : tapez les 6 chiffres affichés sous le code du client.')),
        h('button', { class: 'btn primary block lg mt24', onClick: typeCode }, 'Taper le code à 6 chiffres'));
    }
    const el = h('div', { class: 'col promo-scan-screen' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Scanner un client')), h('div', { class: 'scroll pad' }, area));
    return App.push({ el, onMount: start, destroy: () => { alive = false; stopCam(); } });
  };

  /** Statistiques du food truck : clients venus grâce à LocalTruck (jamais de nom ni de compte). */
  U.promoStatsSection = function (t) {
    const host = h('div');
    const paint = (v) => {
      const p = C.cleanPromo(t.promo);
      if (!v) { host.replaceChildren(); return; }
      if (!v.total && !p) { host.replaceChildren(h('div', { class: 'sec' }, 'Clients venus grâce à LocalTruck'), h('div', { class: 'card small muted' }, 'Créez une réduction LocalTruck pour savoir combien de clients l’appli vous amène.', h('button', { class: 'btn block mt12', onClick: () => S.openPromoSettings(t.id) }, icon('gift', 18), 'Créer ma réduction'))); return; }
      const max = Math.max(1, ...v.weeks.map((w) => w.n));
      const given = v.eur ? fmtMoney(v.eur) + (v.pct ? ' + ' + v.pct + ' en %' : '') : String(v.pct);
      host.replaceChildren(h('div', { class: 'sec' }, 'Clients venus grâce à LocalTruck'),
        h('div', { class: 'row gap8', style: { alignItems: 'stretch' } }, h('div', { class: 'tile' }, h('b', null, v.week), h('span', null, 'Cette semaine')), h('div', { class: 'tile' }, h('b', null, v.month), h('span', null, 'Ce mois-ci')), h('div', { class: 'tile' }, h('b', null, v.total), h('span', null, 'Depuis le début'))),
        v.weeks.length ? h('div', { class: 'card mt8' }, h('div', { class: 'bars' }, v.weeks.map((w, i) => h('div', { class: 'bar' + (i === v.weeks.length - 1 ? ' now' : '') }, h('b', null, w.n || ''), h('i', { style: { height: Math.max(3, w.n / max * 78) + 'px', opacity: w.n ? 1 : .25 } }), C.fmtDayShort(w.w))))) : null,
        h('div', { class: 'card mt8' }, h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Nouveaux clients'), h('b', null, v.first)), h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Clients revenus'), h('b', null, v.total - v.first)), h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Réductions accordées'), h('b', null, given))),
        h('div', { class: 'tiny muted mt8' }, 'Chaque code scanné compte un client. Seuls des chiffres : vous ne voyez ni le nom ni le compte de vos clients.'));
    };
    paint(cachedStats(t.id)); loadStats(t.id).then(paint).catch(() => {});
    return host;
  };

  /* ========================================================== ADMINISTRATION */
  let adminCache = null;
  U.promoAdminCard = function () {
    const host = h('div');
    const paint = (v) => {
      if (v === undefined) return;
      if (v === null) { host.replaceChildren(h('div', { class: 'sec' }, 'Réductions LocalTruck'), h('div', { class: 'card small muted' }, 'Bientôt disponible : lancez le script SQL 19 dans Supabase.')); return; }
      host.replaceChildren(h('div', { class: 'sec' }, 'Réductions LocalTruck'),
        h('div', { class: 'small muted' }, 'Clients amenés par la réduction LocalTruck, tous food trucks confondus.'),
        h('div', { class: 'row gap8 mt8', style: { alignItems: 'stretch' } }, h('div', { class: 'tile' }, h('b', null, v.week), h('span', null, 'Cette semaine')), h('div', { class: 'tile' }, h('b', null, v.month), h('span', null, 'Ce mois-ci')), h('div', { class: 'tile' }, h('b', null, v.total), h('span', null, 'Depuis le début'))),
        h('div', { class: 'card mt8' }, h('div', { class: 'kv' }, h('span', { class: 'muted' }, 'Food trucks avec une réduction active'), h('b', null, v.on)),
          v.trucks.length ? h('button', { class: 'btn block mt8', onClick: () => detail(v) }, 'Détail par food truck') : null));
    };
    const detail = (v) => ui.openSheet('Réductions par food truck', h('div', { class: 'list' }, v.trucks.map((x) => h('div', { class: 'item', style: { cursor: 'pointer' }, onClick: App.guard(async () => { if (!store().getTruck(x.id) && store().fetchTruck) await store().fetchTruck(x.id); if (store().getTruck(x.id)) S.openFiche(x.id); }) },
      h('div', { class: 'grow' }, h('div', { class: 'bold small' }, x.name), h('div', { class: 'tiny muted' }, (x.promo ? C.promoLabel(x.promo) + (x.promo.on ? '' : ' · en pause') : 'Plus de réduction') + ' · ' + x.first + ' nouveaux')),
      h('div', { style: { textAlign: 'right' } }, h('b', null, x.total), h('div', { class: 'tiny muted' }, x.week + ' cette semaine'))))));
    paint(adminCache ? adminCache.v : undefined);
    if (store().adminPromoStats && (!adminCache || Date.now() - adminCache.at > 30000)) store().adminPromoStats().then((v) => { adminCache = { at: Date.now(), v }; paint(v); }).catch(() => {});
    return host;
  };
})();
