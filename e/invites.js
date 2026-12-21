/* LocalTruck – page des invités (cahier 3.45, maquette B13) : sans compte, sans paiement. Adresse : localtruck.fr/e/<nom du lien>
 * (la page 404 du site renvoie vers /e/#<nom>). Le choix est gardé sur l'appareil de l'invité, qui peut le changer jusqu'à la date limite. */
(function () {
  'use strict';
  var cfg = window.MFT_CONFIG || {}; var page = document.getElementById('page'); var slug = decodeURIComponent((location.hash || '').replace(/^#\/?/, '')).toLowerCase();
  var MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var day = function (k) { var p = String(k || '').split('-'); return p.length === 3 ? Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] : ''; };
  function el(tag, attrs) {
    var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { if (k === 'onclick' || k === 'oninput') e[k] = attrs[k]; else if (attrs[k] != null) e.setAttribute(k, attrs[k]); });
    Array.prototype.slice.call(arguments, 2).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e;
  }
  function show() { page.replaceChildren.apply(page, Array.prototype.slice.call(arguments).filter(Boolean)); }
  function rpc(fn, args) {
    return fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok) throw new Error((j && r.status === 400 && j.message) || 'Réponse impossible pour le moment. Réessayez.'); return j; });
    }, function () { throw new Error('Pas de connexion Internet. Réessayez.'); });
  }
  var KEY = 'lt.invite.' + slug; var me = {}; try { me = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { me = {}; }
  function newKey() { var a = new Uint8Array(18); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { /* navigation privée : le choix reste valable, il ne pourra pas être changé */ } }

  function head(ev) {
    var av = el('span', { style: ev.color && /^#[0-9a-f]{3,8}$/i.test(ev.color) ? 'background:' + ev.color : null }); if (ev.logo && /^(https:\/\/|data:image\/)/.test(ev.logo)) av.appendChild(el('img', { src: ev.logo, alt: '' })); else av.textContent = (ev.truck || '?').charAt(0).toUpperCase();
    return [el('h1', null, ev.title), el('p', { class: 'mu' }, day(ev.day)), el('div', { class: 'ft' }, av, el('div', null, el('b', null, ev.truck), el('div', { class: 'mu sm' }, 's’occupe du repas')))];
  }
  function done(ev) {
    show.apply(null, head(ev).concat([el('div', { class: 'ok' }, el('b', null, 'C’est noté, ' + me.name + ' !'), el('p', { style: 'margin:6px 0 0' }, 'Votre choix : ' + me.dish + '.'), ev.closed ? null : el('button', { class: 'lk', type: 'button', onclick: function () { form(ev); } }, 'Changer mon choix'))]));
  }
  function form(ev) {
    if (ev.closed) { if (me.dish && me.sent) return done(ev); show.apply(null, head(ev).concat([el('div', { class: 'ok' }, 'Les choix sont terminés. Voyez avec l’organisateur.')])); return; }
    var name = el('input', { id: 'prenom', maxlength: '30', autocomplete: 'given-name', value: me.name || '' }); var dish = me.dish || ''; var err = el('p', { class: 'err', role: 'alert' }); var box = el('div', { class: 'pl', role: 'radiogroup', 'aria-label': 'Plats' });
    function draw() { box.replaceChildren.apply(box, ev.dishes.map(function (d) { var on = d.name === dish; return el('button', { type: 'button', role: 'radio', 'aria-checked': String(on), onclick: function () { dish = d.name; draw(); } }, el('div', null, el('b', null, d.name), d.desc ? el('span', { class: 'mu sm' }, d.desc) : null), el('em', null, on ? 'Choisi ✓' : 'Choisir')); })); }
    draw();
    var go = el('button', { class: 'go', type: 'button', onclick: function () {
      var n = name.value.trim(); err.textContent = ''; if (!n) { err.textContent = 'Écrivez votre prénom.'; name.focus(); return; } if (!dish) { err.textContent = 'Choisissez un plat.'; return; }
      go.disabled = true; var key = me.key || newKey();
      rpc('event_choose', { p_slug: slug, p_key: key, p_name: n, p_dish: dish }).then(function () { me = { key: key, name: n, dish: dish, sent: true }; keep(); done(ev); window.scrollTo(0, 0); }, function (e) { err.textContent = e.message; go.disabled = false; });
    } }, 'Valider mon choix');
    show.apply(null, head(ev).concat([el('h2', null, 'Choisissez votre plat'), el('p', { class: 'mu sm' }, 'Avant le ' + day(ev.until) + '. Sans compte et sans paiement.'), el('label', { for: 'prenom' }, 'Votre prénom'), name, box, err, go, el('p', { class: 'mu sm', style: 'margin-top:14px' }, 'Votre prénom et votre choix sont vus par l’organisateur, puis effacés 30 jours après. En cas d’allergie, prévenez l’organisateur.')]));
  }
  function start() {
    if (!/^[a-z0-9-]{4,60}$/.test(slug)) { show(el('h1', null, 'Lien incomplet'), el('p', { class: 'mu' }, 'Rouvrez le lien envoyé par l’organisateur.')); return; }
    rpc('event_public', { p_slug: slug }).then(function (ev) {
      if (!ev) { show(el('h1', null, 'Ce lien n’est plus valable'), el('p', { class: 'mu' }, 'L’événement est passé ou annulé. Voyez avec l’organisateur.')); return; }
      document.title = ev.title + ' – LocalTruck'; if (me.sent && me.dish) done(ev); else form(ev);
    }, function (e) { show(el('h1', null, 'Page indisponible'), el('p', { class: 'mu' }, e.message), el('button', { class: 'go', type: 'button', onclick: start }, 'Réessayer')); });
  }
  window.addEventListener('hashchange', function () { location.reload(); });
  start();
})();
