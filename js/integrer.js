/* LocalTruck – page /integrer/ (cahier 3.45, F3) : on choisit la commune, on copie une ligne. Rien n'est enregistré. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id); const box = $('choix'); const G = window.MFT && window.MFT.geo; if (!box || !G) return;
  const SITE = 'https://localtruck.fr/carte/'; let town = null, theme = 'jour', t = 0, n = 0;
  const aVille = (v) => (/^Le\s/.test(v) ? 'au ' + v.slice(3) : /^Les\s/.test(v) ? 'aux ' + v.slice(4) : 'à ' + v);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const query = () => '?ville=' + encodeURIComponent(town.city) + '&lat=' + town.lat.toFixed(3) + '&lng=' + town.lng.toFixed(3) + (theme === 'nuit' ? '&theme=nuit' : '');
  const line = () => '<iframe src="' + esc(SITE + query()) + '" title="Food trucks ' + esc(aVille(town.city)) + '" width="100%" height="520" style="border:0;border-radius:16px" loading="lazy"></iframe>';
  function show() {
    if (!town) return; $('ligne').textContent = line(); $('resultat').hidden = false; $('copie').textContent = 'Copier la ligne';
    const f = document.createElement('iframe'); f.src = '/carte/' + query(); f.title = 'Aperçu'; f.height = 520; f.loading = 'lazy'; $('apercu').replaceChildren(f);
  }
  const say = (msg) => { $('villes').replaceChildren(); $('aide').textContent = msg || ''; };
  $('commune').addEventListener('input', (e) => {
    const q = e.target.value.trim(); clearTimeout(t); const id = ++n; if (q.length < 3) return say('');
    t = setTimeout(() => G.towns(q).then((l) => {
      if (id !== n) return; if (!l.length) return say('Aucune commune trouvée. Vérifiez l’écriture ou tapez le code postal.');
      say(''); l.forEach((x) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = x.city + (x.postcode ? ' (' + x.postcode + ')' : ''); b.onclick = () => { town = x; $('commune').value = x.city; say(''); show(); $('resultat').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }; $('villes').appendChild(b); });
    }, () => { if (id === n) say('La recherche ne répond pas. Réessayez dans un instant.'); }), 300);
  });
  document.querySelectorAll('#couleurs button').forEach((b) => { b.onclick = () => { theme = b.dataset.theme; document.querySelectorAll('#couleurs button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); show(); }; });
  $('copie').onclick = () => {
    const done = () => { $('copie').textContent = 'Copié'; setTimeout(() => { $('copie').textContent = 'Copier la ligne'; }, 2500); };
    const select = () => { const r = document.createRange(); r.selectNodeContents($('ligne')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $('aide2').textContent = 'La ligne est sélectionnée : copiez-la avec Ctrl + C, ou un appui long sur téléphone.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(line()).then(done, select); else select();
  };
  box.hidden = false;
})();
