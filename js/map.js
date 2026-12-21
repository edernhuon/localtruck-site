/* LocalTruck – carte interactive : NOTRE fond de carte (cahier 3.33 et 3.42, tuiles vectorielles de toute la France fabriquées par LocalTruck
 * à partir des données publiques de l'IGN, dessinées avec nos couleurs) ; si l'appareil ne sait pas le dessiner, un fond uni quadrillé.
 * Glisser pour déplacer, molette / double-clic / pincement pour zoomer, repères HTML, cercle de rayon.
 * Les gestes et les repères restent gérés ici ; la bibliothèque de carte ne fait que dessiner le fond. */
(function () {
  'use strict';
  const MFT = window.MFT; const C = MFT.core; const { h, icon } = MFT.ui;
  const CFG = () => window.MFT_CONFIG || {};
  let vecOk = null;
  /* La carte de France est en morceaux par région (cahier 3.42) : regions.json (dans le morceau principal) dit, pour chaque
   * « tuile mère », dans quel morceau chercher les tuiles plus détaillées. Une tuile absente donne une tuile vide. */
  let plan = null;
  const lirePlan = () => plan || (plan = fetch(CFG().carteUrl + '/regions.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((p) => { if (!p) setTimeout(() => { plan = null; }, 30000); return p; }));      // échec : nouvel essai dans 30 s
  async function tuileMorceau(params, abort) {
    const [z, x, y] = params.url.slice('ltcarte://'.length).split('/').map(Number);
    let base = CFG().carteUrl; const p = await lirePlan();
    if (p && z > p.z) {
      const mx = (x >> (z - p.z)) - p.x0, my = (y >> (z - p.z)) - p.y0;
      const c = mx >= 0 && mx < p.w && my >= 0 ? p.grille[my * p.w + mx] : null;
      if (c && p.depots[c]) base = p.depots[c];
    }
    const r = await fetch(base + '/tuiles/' + z + '/' + x + '/' + y + '.pbf', { signal: abort && abort.signal });
    if (r.status === 404) return { data: new ArrayBuffer(0) };
    if (!r.ok) throw new Error('tuile ' + r.status);
    return { data: await r.arrayBuffer() };
  }
  /** Notre fond vectoriel est-il utilisable ? (bibliothèque chargée, adresse des tuiles connue, WebGL présent) */
  function vectorOk() {
    if (vecOk !== null) return vecOk;
    vecOk = false;
    try {
      if (!window.maplibregl || !CFG().carteUrl || !MFT.mapStyle) return false;
      const c = document.createElement('canvas'); vecOk = !!(c.getContext('webgl2') || c.getContext('webgl'));
      if (vecOk && window.maplibregl.setWorkerUrl) window.maplibregl.setWorkerUrl(CFG().carteWorker || 'vendor/maplibre/maplibre-gl-csp-worker.js');
      if (vecOk && window.maplibregl.addProtocol) { window.maplibregl.addProtocol('ltcarte', tuileMorceau); MFT.carteMorceaux = true; }
    } catch (e) { vecOk = false; }
    return vecOk;
  }

  const SECTEUR_ZOOM = 11;      // secteurs en pointillés (cahier 3.46) : seulement de près, à l'échelle d'une ville
  const AIMANT_PX = 60;      // environ 1 cm sur un téléphone : distance où ma position s'aimante au milieu de la carte (cahier 3.43)

  class MapView {
    constructor(opts) {
      this.o = Object.assign({ lat: 46.6, lng: 2.4, zoom: 6, minZoom: 3, maxZoom: 19, zoomControls: true, onLocate: null, onClick: null, ctrlsBottom: 14 }, opts || {});
      this.center = { lat: this.o.lat, lng: this.o.lng }; this.zoom = this.o.zoom;
      this.w = 0; this.h = 0; this.markers = new Map(); this.handlers = {}; this.circle = null; this.userDot = null; this.sectors = new Map(); this.zones = new Map();
      this._raf = 0; this._moved = false; this._justDragged = false; this._ptrs = new Map(); this._wheelAcc = 0; this._wheelT = 0;
      this.layerGrid = h('div', { class: 'layer grid' });
      this.vec = vectorOk(); this.layerVec = h('div', { class: 'layer vec' });
      this.layerOver = h('div', { class: 'layer', style: { pointerEvents: 'none' } });
      this.layerMarkers = h('div', { class: 'layer', style: { pointerEvents: 'none' } });
      this.ctrls = h('div', { class: 'ctrls', style: { bottom: this.o.ctrlsBottom + 'px' } });
      if (this.o.onLocate) this.ctrls.appendChild(this._locBtn = h('button', { class: 'loc', 'aria-label': 'Ma position', 'aria-pressed': 'false', title: 'Ma position', onClick: () => this.o.onLocate() }, icon('locate')));      // plein quand ma position est aimantée
      if (this.o.zoomControls) {
        this.ctrls.appendChild(h('button', { 'aria-label': 'Zoom +', onClick: () => this.zoomBy(1) }, icon('plus')));
        this.ctrls.appendChild(h('button', { 'aria-label': 'Zoom −', onClick: () => this.zoomBy(-1) }, icon('minus')));
      }
      this.el = h('div', { class: 'map', tabindex: '-1' }, this.layerGrid, this.layerVec, this.layerOver, this.layerMarkers, this.ctrls);
      this.hors = null;      // message « hors de la zone couverte », créé à la demande
      this._bind();
      this._ro = new ResizeObserver(() => requestAnimationFrame(() => { this._measure(); if (this.glMap) this.glMap.resize(); this.render(); }));
      this._ro.observe(this.el);
    }

    /* ------------------------------------------------------------ événements */
    on(evt, fn) { (this.handlers[evt] = this.handlers[evt] || []).push(fn); return this; }
    emit(evt, a) { (this.handlers[evt] || []).forEach((fn) => fn(a)); }
    _measure() { this.w = this.el.clientWidth; this.h = this.el.clientHeight; }
    getCenter() { return { lat: this.center.lat, lng: this.center.lng }; }
    getZoom() { return this.zoom; }
    /** Origine pixel (coin haut-gauche) de la vue au zoom courant. */
    _origin() { const p = C.project(this.center.lat, this.center.lng, this.zoom); return { x: p.x - this.w / 2, y: p.y - this.h / 2 }; }
    pointToLatLng(px, py) { const o = this._origin(); return C.unproject(o.x + px, o.y + py, this.zoom); }
    latLngToPoint(lat, lng) { const o = this._origin(); const p = C.project(lat, lng, this.zoom); return { x: p.x - o.x, y: p.y - o.y }; }

    _bind() {
      const el = this.el;
      const ignore = (t) => t.closest && t.closest('.ctrls, .hors-zone');
      el.addEventListener('pointerdown', (e) => {
        if (ignore(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
        if (e.isPrimary) this._ptrs.clear();          // nouveau geste : on oublie un doigt dont le lever aurait été perdu
        cancelAnimationFrame(this._anim);             // le doigt reprend la main sur un déplacement animé
        this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const rect = el.getBoundingClientRect();
        if (this._ptrs.size === 1) {
          this._drag = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
          this._moved = false; el.classList.add('drag');
        } else if (this._ptrs.size === 2) {
          this._drag = null;                          // deux doigts : on zoome, on ne glisse plus
          const [a, b] = [...this._ptrs.values()];
          this._pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: this.zoom, cx: (a.x + b.x) / 2 - rect.left, cy: (a.y + b.y) / 2 - rect.top, done: false };
        }
      });
      window.addEventListener('pointermove', this._onMove = (e) => {
        if (!this._ptrs.has(e.pointerId)) return;
        this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this._pinch && this._ptrs.size >= 2) {
          const [a, b] = [...this._ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
          const steps = Math.round(Math.log2(d / this._pinch.d0));
          const target = C.clamp(this._pinch.z0 + steps, this.o.minZoom, this.o.maxZoom);
          if (target !== this.zoom) { this.zoomAt(this._pinch.cx, this._pinch.cy, target); this._moved = true; }
          return;
        }
        if (this._drag && this._ptrs.size === 1) {
          const d = this._drag;
          if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
          d.moved = true; this._moved = true;
          // la carte suit le doigt depuis sa dernière position, au zoom actuel (avant : depuis le début du geste, au zoom du début :
          // après un pincement, glisser envoyait la carte à l'autre bout du monde)
          const p = C.project(this.center.lat, this.center.lng, this.zoom);
          this.center = C.unproject(p.x - (e.clientX - d.lx), p.y - (e.clientY - d.ly), this.zoom); d.lx = e.clientX; d.ly = e.clientY;
          this._clampCenter(); this._schedule(); this.emit('move', this.getCenter());
        }
      });
      window.addEventListener('pointerup', this._onUp = (e) => {
        if (!this._ptrs.has(e.pointerId)) return;
        this._ptrs.delete(e.pointerId);
        if (this._ptrs.size === 1 && this._pinch) {       // fin du pincement, un doigt reste posé : il reprend le glissement là où il est
          const p = [...this._ptrs.values()][0]; this._drag = { sx: p.x, sy: p.y, lx: p.x, ly: p.y, moved: true };
        }
        if (this._ptrs.size < 2) this._pinch = null;
        if (this._ptrs.size === 0) {
          el.classList.remove('drag');
          const d = this._drag; this._drag = null;
          if (d && d.moved || this._moved) { this._justDragged = true; setTimeout(() => { this._justDragged = false; }, 60); this.emit('moveend', this.getCenter()); this.recaler(true); }      // lâchée à moins d'1 cm : ma position revient au milieu
          else if (d && e.target.closest && !e.target.closest('.marker, .ctrls, .hors-zone') && this.o.onClick) {
            const r = el.getBoundingClientRect(); this.o.onClick(this.pointToLatLng(e.clientX - r.left, e.clientY - r.top));
          }
        }
      });
      window.addEventListener('pointercancel', this._onCancel = (e) => { this._ptrs.delete(e.pointerId); this._drag = null; this._pinch = null; el.classList.remove('drag'); });
      el.addEventListener('wheel', (e) => {
        e.preventDefault();
        const now = performance.now(); if (now - this._wheelT > 250) this._wheelAcc = 0; this._wheelT = now;
        this._wheelAcc += e.deltaY;
        if (Math.abs(this._wheelAcc) >= 50) {
          const r = el.getBoundingClientRect(); const dir = this._wheelAcc < 0 ? 1 : -1; this._wheelAcc = 0;
          this.zoomAt(e.clientX - r.left, e.clientY - r.top, this.zoom + dir);
        }
      }, { passive: false });
      el.addEventListener('dblclick', (e) => { if (ignore(e.target) || e.target.closest('.marker')) return; const r = el.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, this.zoom + 1); });
    }
    destroy() {
      window.removeEventListener('pointermove', this._onMove); window.removeEventListener('pointerup', this._onUp); window.removeEventListener('pointercancel', this._onCancel);
      this._ro.disconnect(); cancelAnimationFrame(this._raf); this.el.remove();
      if (this._themeObs) this._themeObs.disconnect();
      if (this.glMap) { try { this.glMap.remove(); } catch (e) { /* déjà libérée */ } this.glMap = null; }
    }

    /* ------------------------------------------------------------ vue */
    _clampCenter() { this.center.lat = C.clamp(this.center.lat, -84, 84); this.center.lng = ((this.center.lng + 180) % 360 + 360) % 360 - 180; }
    setView(lat, lng, zoom, silent) {
      this.center = { lat, lng }; if (zoom != null) this.zoom = C.clamp(Math.round(zoom), this.o.minZoom, this.o.maxZoom);
      this._clampCenter(); if (!this.w) this._measure(); this.render(); if (!silent) this.emit('moveend', this.getCenter());
    }
    zoomBy(d) { this.zoomAt(this.w / 2, this.h / 2, this.zoom + d); }
    zoomAt(px, py, nz) {
      nz = C.clamp(nz, this.o.minZoom, this.o.maxZoom); if (nz === this.zoom) return;
      if (this.magnet) { const d = this._dotPt(); if (d) { px = d.x; py = d.y; } }      // ma position aimantée : on zoome autour d'elle, elle ne bouge pas (deux doigts, « + », « − », molette)
      const g = this.pointToLatLng(px, py); this.zoom = nz;
      const gp = C.project(g.lat, g.lng, nz);
      this.center = C.unproject(gp.x - (px - this.w / 2), gp.y - (py - this.h / 2), nz); this._clampCenter();
      this.render(); this.emit('zoom', nz);
      clearTimeout(this._zt); this._zt = setTimeout(() => this.emit('moveend', this.getCenter()), 180);
    }
    panTo(lat, lng, ms) {
      const from = C.project(this.center.lat, this.center.lng, this.zoom), to = C.project(lat, lng, this.zoom);
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      if (dist < 2) return; if (dist > Math.max(this.w, this.h) * 1.5) return this.setView(lat, lng, this.zoom, true);
      const t0 = performance.now(); ms = ms || 320; cancelAnimationFrame(this._anim);
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
        this.center = C.unproject(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e, this.zoom); this.render();
        if (k < 1) this._anim = requestAnimationFrame(step); else this.emit('moveend', this.getCenter());
      };
      this._anim = requestAnimationFrame(step);
    }
    /** Ajuste la vue pour contenir tous les points ; `pad` = marges (px) occupées par des éléments d'interface. */
    fitBounds(points, pad, maxZoom, silent) {
      if (!this.w) this._measure();
      pad = Object.assign({ top: 60, bottom: 60, left: 40, right: 40 }, pad || {}); maxZoom = maxZoom || 16;
      if (!points.length) return;
      const lats = points.map((p) => p.lat), lngs = points.map((p) => p.lng);
      const b = { s: Math.min(...lats), n: Math.max(...lats), w: Math.min(...lngs), e: Math.max(...lngs) };
      const aw = Math.max(80, this.w - pad.left - pad.right), ah = Math.max(80, this.h - pad.top - pad.bottom);
      let z = maxZoom;
      for (; z > this.o.minZoom; z--) { const a = C.project(b.n, b.w, z), c = C.project(b.s, b.e, z); if (c.x - a.x <= aw && c.y - a.y <= ah) break; }
      const a = C.project(b.n, b.w, z), c = C.project(b.s, b.e, z);
      const bx = (a.x + c.x) / 2, by = (a.y + c.y) / 2;
      this.zoom = z; this.center = C.unproject(bx + (pad.right - pad.left) / 2, by + (pad.bottom - pad.top) / 2, z); this._clampCenter();
      this.render(); if (!silent) this.emit('moveend', this.getCenter());
    }
    setCtrlsBottom(px) { this.ctrls.style.bottom = px + 'px'; }
    invalidate() { this._measure(); this.render(); }

    /* ------------------------------------------------------------ repères */
    setMarkers(list) {
      const seen = new Set();
      list.forEach((m) => {
        seen.add(m.id);
        let rec = this.markers.get(m.id);
        if (!rec) {
          const wrap = h('div', { class: 'marker' }); wrap.style.pointerEvents = 'auto';
          wrap.addEventListener('click', (e) => { e.stopPropagation(); if (this._justDragged) return; const r = this.markers.get(m.id); if (r && r.data.onClick) r.data.onClick(r.data); });
          this.layerMarkers.appendChild(wrap); rec = { wrap, data: m, sig: null }; this.markers.set(m.id, rec);
        }
        rec.data = m;
        const sig = m.sig == null ? null : m.sig;
        if (sig === null || sig !== rec.sig) { rec.wrap.replaceChildren(m.el); rec.sig = sig; }
        rec.wrap.classList.toggle('sel', !!m.selected); rec.wrap.style.zIndex = m.z || (m.selected ? 5 : 3);
      });
      for (const [id, rec] of this.markers) if (!seen.has(id)) { rec.wrap.remove(); this.markers.delete(id); }
      this._place();
    }
    setUser(pos) {
      if (!pos) { if (this.userDot) { this.userDot.wrap.remove(); this.userDot = null; } return; }
      if (!this.userDot) { const wrap = h('div', { class: 'marker', style: { zIndex: 2 } }, h('div', { class: 'user-dot' })); this.layerMarkers.appendChild(wrap); this.userDot = { wrap }; }
      this.userDot.pos = pos; this._place(); this._aimantEtat();
    }

    /* ------------------------------------------------------------ ma position aimantée (cahier 3.43, maquette 2026-12-point-aimante validée le 20/12/2026)
     * Ma position (GPS ou lieu choisi) est aimantée quand elle est à moins d'environ 1 cm du milieu de la carte visible (option anchor :
     * entre la recherche et le volet) : on zoome alors autour d'elle ; pousser la carte de plus d'1 cm l'en détache ; lâchée à moins d'1 cm, elle s'y recale. */
    _anchorPt() { const a = this.o.anchor && this.o.anchor(this.w, this.h); return a || { x: this.w / 2, y: this.h / 2 }; }
    _dotPt() { const u = this.userDot && this.userDot.pos; return u && this.w ? this.latLngToPoint(u.lat, u.lng) : null; }
    _aimantEtat() {
      if (this.gel) return;      // carte cachée (liste en plein écran) : ma position garde son état
      const d = this._dotPt(), a = this._anchorPt();
      const on = !!d && Math.hypot(d.x - a.x, d.y - a.y) <= AIMANT_PX;
      if (on === !!this.magnet) return;
      this.magnet = on; if (this._locBtn) { this._locBtn.classList.toggle('on', on); this._locBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    }
    /** Ma position aimantée : la remet exactement au milieu de la carte visible (animé ou non). `suivre` : le milieu vient de bouger
     *  (volet monté ou descendu) : elle reste aimantée et le suit, sans être jugée sur le nouveau milieu. */
    recaler(anime, suivre) {
      if (!suivre) this._aimantEtat(); if (!this.magnet) return;
      const d = this._dotPt(), a = this._anchorPt(); if (!d || Math.hypot(d.x - a.x, d.y - a.y) < 1) return;
      const c = this.pointToLatLng(this.w / 2 + d.x - a.x, this.h / 2 + d.y - a.y);
      if (anime) this.panTo(c.lat, c.lng, 220); else { this.center = c; this._clampCenter(); this.render(); }
    }
    /** Secteurs en pointillés : [{ id, lat, lng, r (mètres), label }]. Dessinés sous les repères, visibles de près seulement. */
    setSectors(list) {
      const seen = new Set();
      (list || []).forEach((x) => {
        seen.add(x.id); let rec = this.sectors.get(x.id);
        if (!rec) { const el = h('div', { class: 'secteur' }, h('em')); this.layerOver.appendChild(el); rec = { el }; this.sectors.set(x.id, rec); }
        rec.data = x; if (rec.el.firstChild.textContent !== x.label) rec.el.firstChild.textContent = x.label || '';
      });
      for (const [id, rec] of this.sectors) if (!seen.has(id)) { rec.el.remove(); this.sectors.delete(id); }
      this._place();
    }
    /** Le secteur sous ce point (le plus petit s'il y en a plusieurs), si les secteurs sont visibles. */
    sectorAt(ll) {
      if (this.zoom < SECTEUR_ZOOM || !ll) return null; let best = null;
      for (const rec of this.sectors.values()) { const d = C.haversine(ll.lat, ll.lng, rec.data.lat, rec.data.lng) * 1000; if (d <= rec.data.r && (!best || rec.data.r < best.r)) best = rec.data; }
      return best;
    }
    setCircles(list) {      // rayons de plusieurs food trucks (cahier 3.45) : [{id, lat, lng, km, cls}]
      const seen = new Set();
      list.forEach((z) => { seen.add(z.id); let r = this.zones.get(z.id); if (!r) { r = { el: h('div') }; this.layerOver.appendChild(r.el); this.zones.set(z.id, r); } r.data = z; r.el.className = 'circle ' + (z.cls || ''); });
      for (const [id, r] of this.zones) if (!seen.has(id)) { r.el.remove(); this.zones.delete(id); }
      this._place();
    }
    setCircle(pos, km) {
      if (!pos || !km) { if (this.circle) { this.circle.el.remove(); this.circle = null; } return; }
      if (!this.circle) { this.circle = { el: h('div', { class: 'circle' }) }; this.layerOver.appendChild(this.circle.el); }
      this.circle.pos = pos; this.circle.km = km; this._place();
    }
    _place() {
      if (!this.w) return; const o = this._origin(); const z = this.zoom;
      const visible = [];
      for (const rec of this.markers.values()) {
        const p = C.project(rec.data.lat, rec.data.lng, z); const x = p.x - o.x, y = p.y - o.y; rec.x = x; rec.y = y;
        rec.wrap.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        const off = x < -60 || y < -80 || x > this.w + 60 || y > this.h + 60;
        rec.wrap.style.display = off ? 'none' : '';
        if (!off && !rec.data.selected && !rec.data.noCluster) visible.push(rec);      // noCluster : repère toujours seul (marchés de Noël)
      }
      if (this.o.cluster) this._cluster(this.zoom < 16 ? visible : []);      // de près (zoom 16 et plus), plus de regroupement : chaque repère se touche
      if (this.userDot && this.userDot.pos) { const p = C.project(this.userDot.pos.lat, this.userDot.pos.lng, z); this.userDot.wrap.style.transform = 'translate(' + (p.x - o.x).toFixed(1) + 'px,' + (p.y - o.y).toFixed(1) + 'px)'; }
      if (this.sectors.size) {
        const show = z >= SECTEUR_ZOOM;
        for (const rec of this.sectors.values()) {
          const x = rec.data; const s = rec.el.style;
          if (!show) { s.display = 'none'; continue; }
          const mpp = 156543.03392 * Math.cos(x.lat * Math.PI / 180) / Math.pow(2, z); const r = x.r / mpp; const p = C.project(x.lat, x.lng, z);
          const px = p.x - o.x, py = p.y - o.y; const off = px + r < 0 || py + r < 0 || px - r > this.w || py - r > this.h || r > 4000;
          s.display = off ? 'none' : ''; if (off) continue;
          s.width = s.height = (2 * r).toFixed(1) + 'px'; s.transform = 'translate(' + (px - r).toFixed(1) + 'px,' + (py - r).toFixed(1) + 'px)';
          rec.el.classList.toggle('petit', r < 70);
        }
      }
      for (const r of this.zones.values()) {
        const mpp = 156543.03392 * Math.cos(r.data.lat * Math.PI / 180) / Math.pow(2, z); const d = r.data.km * 1000 / mpp; const p = C.project(r.data.lat, r.data.lng, z); const s = r.el.style;
        s.display = d > 6000 ? 'none' : ''; s.width = s.height = (2 * d).toFixed(1) + 'px'; s.transform = 'translate(' + (p.x - o.x - d).toFixed(1) + 'px,' + (p.y - o.y - d).toFixed(1) + 'px)';
      }
      if (this.circle) {
        const mpp = 156543.03392 * Math.cos(this.circle.pos.lat * Math.PI / 180) / Math.pow(2, z); const r = this.circle.km * 1000 / mpp;
        const p = C.project(this.circle.pos.lat, this.circle.pos.lng, z);
        const s = this.circle.el.style; s.display = r > 6000 ? 'none' : ''; s.width = s.height = (2 * r).toFixed(1) + 'px'; s.transform = 'translate(' + (p.x - o.x - r).toFixed(1) + 'px,' + (p.y - o.y - r).toFixed(1) + 'px)';
      }
    }

    /** Repères trop proches à l'écran (moins de 44 px) : remplacés par une pastille chiffrée ; la toucher zoome sur eux.
     *  Le repère sélectionné n'est jamais regroupé. Calcul par cases de 44 px (rapide même avec des centaines de repères). */
    _cluster(recs) {
      const R = 44; const cells = new Map(); const groups = [];
      for (const rec of recs) {
        const cx = Math.floor(rec.x / R), cy = Math.floor(rec.y / R); let g = null;
        for (let dx = -1; dx <= 1 && !g; dx++) for (let dy = -1; dy <= 1 && !g; dy++) { const l = cells.get((cx + dx) + ':' + (cy + dy)); if (l) g = l.find((q) => Math.hypot(q.x - rec.x, q.y - rec.y) < R) || null; }
        if (g) g.items.push(rec);
        else { g = { x: rec.x, y: rec.y, items: [rec] }; groups.push(g); const k = cx + ':' + cy; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(g); }
      }
      this._clusterEls = this._clusterEls || []; let used = 0;
      for (const g of groups) {
        if (g.items.length < 2) continue;
        g.items.forEach((r) => { r.wrap.style.display = 'none'; });
        const x = g.items.reduce((s, r) => s + r.x, 0) / g.items.length, y = g.items.reduce((s, r) => s + r.y, 0) / g.items.length;
        let el = this._clusterEls[used];
        if (!el) {
          el = h('button', { class: 'marker cluster-wrap', type: 'button' }, h('span', { class: 'cluster' }));
          el.style.pointerEvents = 'auto';
          el.addEventListener('click', (e) => { e.stopPropagation(); if (this._justDragged) return; const pts = el._items.map((r) => ({ lat: r.data.lat, lng: r.data.lng })); if (this.o.onCluster) this.o.onCluster(pts); else this.fitBounds(pts, null, 18); });
          this.layerMarkers.appendChild(el); this._clusterEls.push(el);
        }
        el._items = g.items; el.style.display = ''; el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        el.firstChild.textContent = g.items.length; el.firstChild.classList.toggle('open', g.items.some((r) => r.data.open));
        el.setAttribute('aria-label', g.items.length + ' food trucks à cet endroit : zoomer');
        used++;
      }
      for (let i = used; i < this._clusterEls.length; i++) this._clusterEls[i].style.display = 'none';
    }

    /* ------------------------------------------------------------ rendu des tuiles */
    _schedule() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); }); }
    /** Crée le fond vectoriel au premier dessin (il faut connaître la taille). En cas d'échec : ancien fond en images. */
    _gl() {
      if (this.glMap || !this.vec) return this.glMap;
      try {
        const theme = () => (MFT.theme && MFT.theme.resolved()) || 'dark';
        this._glTheme = theme();
        this.glMap = new window.maplibregl.Map({
          container: this.layerVec, style: MFT.mapStyle.style(this._glTheme, CFG().carteUrl),
          center: [this.center.lng, this.center.lat], zoom: this.zoom - 1, interactive: false, attributionControl: false,
          trackResize: false, renderWorldCopies: false, fadeDuration: 0, maxTileCacheSize: 400,
        });
        this.glMap.on('error', () => { /* tuile absente ou réseau coupé : la carte garde ce qu'elle a */ });
        // changement nuit / jour : nouveau style, puis on force le dessin (sinon la carte peut garder l'ancien rendu jusqu'au prochain déplacement)
        const redraw = () => { if (this.glMap) { this.glMap.triggerRepaint(); this._schedule(); } };
        this._themeObs = new MutationObserver(() => { const t = theme(); if (t !== this._glTheme && this.glMap) { this._glTheme = t; this.glMap.setStyle(MFT.mapStyle.style(t, CFG().carteUrl)); this.glMap.once('styledata', redraw); redraw(); setTimeout(redraw, 250); } });
        this._themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      } catch (e) { this.vec = false; this.glMap = null; }
      return this.glMap;
    }
    /** Hors de la zone couverte (la France métropolitaine, Corse comprise), de près : message clair au lieu d'une carte vide
     *  (cahier 3.33, textes de la maquette 2026-12-carte-france validée le 20/12/2026, cahier 3.42).
     *  Grande carte : message complet + « Voir la carte de France » (+ « Changer de lieu » si l'écran le propose) ; petite carte : une ligne. */
    _zone() {
      const out = this.zoom >= 9 && !MFT.mapStyle.inZone(this.center.lat, this.center.lng);
      if (!out) { if (this.hors) this.hors.style.display = 'none'; return; }
      const big = this.h >= 420;
      if (!this.hors || this.hors._big !== big) {
        if (this.hors) this.hors.remove();
        const Z = MFT.mapStyle.ZONE;
        const seeZone = () => this.fitBounds([{ lat: Z[1], lng: Z[0] }, { lat: Z[3], lng: Z[2] }], { top: 150, bottom: 110, left: 16, right: 16 }, 6);   // marges : barre de recherche en haut, volet en bas
        this.hors = big
          ? h('div', { class: 'hors-zone' }, h('div', { class: 'hz-card' },
              h('div', { class: 'hz-carte', 'aria-hidden': 'true' }),
              h('h2', null, 'LocalTruck est disponible en France'),
              h('p', null, 'Pour l’instant, la carte couvre la France métropolitaine, Corse comprise.'),
              h('button', { class: 'btn primary block', type: 'button', onClick: seeZone }, 'Voir la carte de France'),
              this.o.onChangePlace ? h('button', { class: 'btn block mt8', type: 'button', onClick: () => this.o.onChangePlace() }, 'Changer de lieu') : null))
          : h('div', { class: 'hors-zone petit' }, h('button', { class: 'hz-ligne', type: 'button', onClick: seeZone }, 'Carte disponible en France pour l’instant'));
        this.hors._big = big; this.el.appendChild(this.hors);
      }
      this.hors.style.display = '';
    }
    render() {
      if (!this.w || !this.h) { this._measure(); if (!this.w) return; }
      if (this.vec && this._gl()) {      // notre carte : même centre, même échelle (tuiles de 512 px : zoom − 1)
        this.glMap.jumpTo({ center: [this.center.lng, this.center.lat], zoom: this.zoom - 1 });
        this._zone(); this._place(); this._aimantEtat(); return;
      }
      this._place(); this._aimantEtat();       // sans dessin possible : fond uni quadrillé, repères seulement
    }
  }

  /* ------------------------------------------------------------ repères prêts à l'emploi */
  /* Repère d'un food truck : couleur = état (vert : ouvert, orange : bientôt, gris : plus tard, bleu : fiche provisoire sans habitude connue)
   * et petite animation qui le dit : fumée de grill (ouvert), anneau qui se remplit + heure / temps restant (bientôt), Zzz / prochaine ouverture (plus tard).
   * opts : { selected, suspect, label, start (ms, début du créneau), now (ms), listing (fiche provisoire : bleue si aucun horaire connu) }. */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const RING_LEN = 2 * Math.PI * 19;
  function ring(frac) {
    const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'ring'); svg.setAttribute('viewBox', '0 0 44 44'); svg.setAttribute('aria-hidden', 'true');
    const c = (cls) => { const e = document.createElementNS(SVGNS, 'circle'); e.setAttribute('cx', '22'); e.setAttribute('cy', '22'); e.setAttribute('r', '19'); e.setAttribute('class', cls); return e; };
    const bg = c('rb'); const fg = c('rf'); fg.style.strokeDasharray = RING_LEN.toFixed(1); fg.style.strokeDashoffset = (RING_LEN * (1 - frac)).toFixed(1);
    svg.append(bg, fg); return svg;
  }
  function truckPin(truck, status, opts) {
    opts = opts || {};
    const st = status === 'open' ? 'open' : status === 'soon' ? 'soon' : (status == null && opts.listing) ? 'info' : 'later';
    const C = MFT.core; const now = opts.now || Date.now();
    // fiche provisoire avec horaires connus : même repère qu'un food truck inscrit (cahier 3.32) ; sans horaires : bleu
    const p = h('div', { class: 'pin ' + st + (st === 'info' ? ' ls' : '') + (opts.selected ? ' sel' : '') + (opts.suspect ? ' sus' : '') },
      h('div', { class: 'b' }), h('div', { class: 'l' }, opts.label || (truck.name || '?').trim().charAt(0).toUpperCase()));
    if (st === 'open') p.appendChild(h('div', { class: 'fx smoke', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')));
    if (st === 'soon' && opts.start && C) {
      p.appendChild(ring(Math.max(0.04, Math.min(1, 1 - (opts.start - now) / (3 * 3600e3)))));
      p.appendChild(h('div', { class: 'tl a1' }, C.pinTime(opts.start, now)));
      p.appendChild(h('div', { class: 'tl a2' }, C.pinUntil(opts.start, now)));
    }
    if (st === 'later') {
      p.appendChild(h('div', { class: 'fx zzz' + (opts.start ? ' a1' : ''), 'aria-hidden': 'true' }, h('i', null, 'z'), h('i', null, 'z'), h('i', null, 'z')));
      if (opts.start && C) p.appendChild(h('div', { class: 'tl a2' }, C.pinTime(opts.start, now)));
    }
    if (opts.suspect) p.appendChild(h('div', { class: 'sx' }, '!'));
    if (opts.promo) p.appendChild(h('div', { class: 'pr' }, opts.promo));      // réduction LocalTruck (cahier 3.36) : « −1 € » sous le repère
    return p;
  }
  function numPin(label, today) { return h('div', { class: 'pin num' + (today ? ' today' : '') }, h('div', { class: 'b' }), h('div', { class: 'l' }, label)); }

  MFT.MapView = MapView; MFT.pins = { truckPin, numPin };
})();
