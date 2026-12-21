/* LocalTruck – messagerie façon Messenger (cahier 3.44, maquettes M1 à M8 validées le 21/12/2026).
 * Une seule présentation partout : client ↔ food truck, compte ↔ équipe LocalTruck, et côté administration.
 * Bulles (les miennes à droite en orange), photos rondes, « Vu », trois points quand l'autre écrit, réactions d'un appui long.
 * Tout passe par la base en ligne (partie 20) : sans elle, la bulle n'apparaît pas. */
(function () {
  'use strict';
  const MFT = window.MFT; const ui = MFT.ui; const { h, icon } = ui; const App = MFT.App;
  const S = MFT.screens; const U = MFT.util; const store = () => App.store;
  const POLL_MS = 3000, LIST_POLL_MS = 10000, HOUR = 3600000;
  const REACTIONS = ['❤', '👍', '😂', '😮', '😢'];
  const showR = (r) => (r === '❤' ? '❤️' : r || '');      // cœur en couleur à l'écran (la base garde le signe simple)
  const SUBJECTS = [['missing', '🚚 Un food truck manque'], ['question', '❓ Une question'], ['problem', '⚠ Un problème'], ['idea', '💡 Une idée']];
  const subjectLabel = (s) => (SUBJECTS.find((x) => x[0] === s) || [null, ''])[1];
  const COLORS = ['#5b6cc2', '#2f8f6b', '#a0528c', '#c0793a', '#3d8fb0', '#8a6bd1'];
  const colorOf = (id) => { let n = 0; for (const ch of String(id || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[n % COLORS.length]; };
  const chat = (MFT.chat = { openId: null });

  /* ---------------------------------------------------------- heures */
  const two = (n) => String(n).padStart(2, '0');
  const hm = (ts) => { const d = new Date(ts); return two(d.getHours()) + ':' + two(d.getMinutes()); };
  const dayStart = (ts) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const daysAgo = (ts) => Math.round((dayStart(Date.now()) - dayStart(ts)) / 86400000);
  function shortWhen(ts) {
    const n = daysAgo(ts); const d = new Date(ts);
    if (n <= 0) return hm(ts);
    if (n === 1) return 'hier';
    if (n < 7) return d.toLocaleDateString('fr-FR', { weekday: 'short' });
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  function sepWhen(ts) {
    const n = daysAgo(ts);
    return (n <= 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })) + ' ' + hm(ts);
  }
  const firstName = () => { const u = App.user(); return ((u && u.name) || '').trim().split(/\s+/)[0] || ''; };

  /* ---------------------------------------------------------- qui parle, avec quelle photo */
  const isOpen = (t) => { try { const s = store().summary(t); return !!(s && s.status === 'open'); } catch (e) { return false; } };
  function truckAv(id, name, logo, cls) {
    const t = id ? store().getTruck(id) : null; const lg = (t && t.logo) || logo; const el = h('div', { class: cls });
    if (lg) el.style.background = '#222 center/cover url(' + lg + ')';
    else { el.style.background = (t && t.color) || '#3a2a20'; el.textContent = ((t && t.name) || name || '?').trim().charAt(0).toUpperCase(); }
    if (t && isOpen(t)) el.appendChild(h('i', { class: 'ouv', title: 'Ouvert en ce moment' }));
    return el;
  }
  /** Photo de l'autre personne de la conversation (celle qu'on ne voit pas à droite). */
  function avatarOf(c, size) {
    const cls = 'cav' + (size ? ' ' + size : '');
    if (c.kind === 'team' && c.side === 'user') return h('div', { class: cls + ' lt' }, 'LT');
    if (c.kind === 'truck' && c.side === 'user') return truckAv(c.truckId, c.truckName, c.truckLogo, cls);
    if (c.kind === 'team' && c.userTrucks.length) { const t = c.userTrucks[0]; return truckAv(t.id, t.name, t.logo, cls); }
    const el = h('div', { class: cls }, (c.userName || '?').trim().charAt(0).toUpperCase()); el.style.background = colorOf(c.userId); return el;
  }
  function titleOf(c) {
    if (c.side === 'user') return c.kind === 'team' ? 'Équipe LocalTruck' : (c.truckName || 'Food truck');
    if (c.kind === 'team' && c.userTrucks.length) return c.userTrucks[0].name;
    return c.userName || 'Client';
  }
  function subtitleOf(c) {
    if (c.side === 'user') {
      if (c.kind === 'team') return 'Répond en général sous 24 h';
      const t = store().getTruck(c.truckId); return (t && isOpen(t) ? 'Ouvert · ' : '') + 'répond en général dans la journée';
    }
    if (c.side === 'watch') return 'Conversation signalée · lecture seule';
    if (c.kind === 'team') return (c.userTrucks.length ? 'Food truck' : 'Client') + (c.subject ? ' · ' + subjectLabel(c.subject) : '');
    return c.followsSince ? 'Vous suit depuis ' + new Date(c.followsSince).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'Client';
  }
  const mySideOf = (c) => (c.side === 'user' ? 'user' : 'other');

  /* ---------------------------------------------------------- bulle « Messages » avec son chiffre orange */
  function myUnread() { return store().chatUnread((c) => c.side !== 'watch'); }
  function paintBubble(b) {
    b.classList.toggle('hide', !store().chatSupported());      // script SQL 20 pas encore lancé : pas de bulle
    const n = myUnread(); const nb = b.querySelector('.nb'); if (!nb) return;
    nb.textContent = n > 9 ? '9+' : String(n); nb.classList.toggle('hide', !n);
    b.setAttribute('aria-label', n ? 'Messages, ' + n + ' non lu' + (n > 1 ? 's' : '') : 'Messages');
  }
  chat.paint = () => document.querySelectorAll('#app .chat-bubble').forEach(paintBubble);
  /** Bulle en haut à droite de Compte (client) et de l'Accueil (food truck). Rien sans compte ou sans la base en ligne. */
  U.chatBubble = function () {
    if (!App.user() || !store().chatSupported()) return null;
    const b = h('button', { class: 'icon-btn chat-bubble', 'aria-label': 'Messages', onClick: () => S.openChatList() }, icon('chat'), h('span', { class: 'nb hide' }));
    paintBubble(b); return b;
  };

  /* ---------------------------------------------------------- liste des conversations (M1 client, M5 food truck) */
  S.openChatList = function () { if (App.user()) App.push(listScreen()); };
  function conversationsFor() {
    const truckMode = App.mode === 'truck';
    const list = store().chats().filter((c) => (truckMode ? c.side === 'other' && c.kind === 'truck' : c.side === 'user' && c.kind === 'truck'));
    const team = store().chats().find((c) => c.kind === 'team' && c.side === 'user');
    return { team, list };
  }
  function convRow(c, o) {
    o = o || {}; const mine = c.lastSide && c.lastSide === mySideOf(c);
    const txt = c.lastSide ? (mine ? 'Vous : ' : '') + c.lastText + ' · ' + shortWhen(c.lastAt) : (o.empty || '');
    return h('button', { class: 'conv' + (c.unread ? ' nl' : ''), type: 'button', onClick: () => (o.onClick ? o.onClick() : openConv(c)) },
      avatarOf(c),
      h('div', { class: 'g' }, h('b', null, titleOf(c), o.tag || null), h('span', { class: 'm' }, txt)),
      c.unread ? h('i', { class: 'pt0', title: 'Non lu' }) : (o.pin ? h('span', { class: 'epingle', title: 'Épinglé' }, '📌') : null));
  }
  function teamVirtual() { return { id: null, kind: 'team', side: 'user', userTrucks: [], lastSide: null, unread: false }; }
  function listScreen() {
    const body = h('div', { class: 'scroll pad' }); let q = ''; let onlyUnread = false; let timer = null;
    const search = h('input', { class: 'inp chat-search', type: 'search', placeholder: 'Rechercher', 'aria-label': 'Rechercher une conversation' });
    search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); build(); });
    function build() {
      const u = App.user(); if (!u) return; const truckMode = App.mode === 'truck'; const keep = body.scrollTop;
      const { team, list } = conversationsFor();
      const match = (c) => !q || titleOf(c).toLowerCase().includes(q) || (c.lastText || '').toLowerCase().includes(q);
      const rows = list.filter(match).filter((c) => !onlyUnread || c.unread).map((c) => convRow(c));
      const teamRow = !q || 'équipe localtruck'.includes(q) ? convRow(team || teamVirtual(), { pin: true, empty: 'Une question, une idée ? Écrivez-nous', onClick: team ? null : () => S.openTeamChat() }) : null;
      const unreadN = list.filter((c) => c.unread).length;
      const kids = [search];
      if (truckMode) kids.push(h('div', { class: 'chips mt8' },
        h('button', { class: 'chip' + (onlyUnread ? '' : ' on'), type: 'button', onClick: () => { onlyUnread = false; build(); } }, 'Tous'),
        h('button', { class: 'chip' + (onlyUnread ? ' on' : ''), type: 'button', onClick: () => { onlyUnread = true; build(); } }, 'Non lus' + (unreadN ? ' · ' + unreadN : ''))));
      kids.push(h('div', { class: 'conv-list mt8' }, onlyUnread ? null : teamRow, rows));
      if (!rows.length && !q) kids.push(h('div', { class: 'small muted center mt16' }, truckMode
        ? (truckMode && App.activeTruck() && App.activeTruck().chatOn ? 'Aucun message de client pour l’instant.' : 'Allumez « Messages des clients » pour que vos clients puissent vous écrire.')
        : 'Pour écrire à un food truck : bouton « Écrire » sur sa fiche.'));
      if (truckMode && App.activeTruck()) kids.push(truckSettingsCard(App.activeTruck(), build));
      body.replaceChildren(...kids); body.scrollTop = keep;
    }
    const tick = () => { if (!document.hidden) store().loadChats(true).catch(() => {}); };
    return {
      el: h('div', { class: 'col' }, h('div', { class: 'topbar' }, App.backBtn(), h('h1', null, 'Messages')), body),
      refresh: build, onMount: () => { build(); tick(); timer = setInterval(tick, LIST_POLL_MS); }, destroy: () => clearInterval(timer),
    };
  }
  /** Réglages du food truck, sous la liste (M5) : messages des clients et réponses toutes prêtes. */
  function truckSettingsCard(t, after) {
    const u = App.user();
    return h('div', { class: 'card mt16' },
      h('div', { class: 'setting', style: { padding: '4px 0', border: 0 } }, icon('chat'),
        h('div', { class: 'grow' }, h('div', { class: 'bold small' }, 'Messages des clients'),
          h('div', { class: 'tiny muted' }, t.chatOn ? 'Vos clients voient « répond en général dans la journée ». L’équipe LocalTruck peut toujours vous écrire.' : 'Éteint : les clients ne peuvent pas vous écrire. L’équipe LocalTruck, si.')),
        ui.toggle(!!t.chatOn, App.guard(async (v) => { await store().chatSettings(u.id, t.id, v); ui.toast(v ? 'Vos clients peuvent vous écrire' : 'Messages des clients éteints', 'ok'); if (after) after(); }))),
      h('button', { class: 'btn block sm mt8', type: 'button', onClick: () => quickSheet(t) }, 'Réponses toutes prêtes'));
  }
  function quickSheet(t) {
    const u = App.user(); const cur = (t.chatQuick || []).slice(0, 6); let sh;
    const inputs = [0, 1, 2, 3, 4, 5].map((i) => h('input', { class: 'inp', maxlength: '60', value: cur[i] || '', placeholder: i < 3 ? 'Ex. : On est là ce soir' : 'Facultatif' }));
    sh = ui.openSheet('Réponses toutes prêtes', h('div', null,
      h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, 'Elles s’affichent au-dessus de la zone d’écriture : un appui suffit pour répondre pendant le service.'),
      h('div', { class: 'col gap8' }, inputs),
      h('button', { class: 'btn primary block mt16', type: 'button', onClick: App.guard(async () => { await store().chatSettings(u.id, t.id, null, inputs.map((x) => x.value.trim()).filter(Boolean)); sh.close(); ui.toast('Réponses enregistrées', 'ok'); }) }, 'Enregistrer')));
  }

  /* ---------------------------------------------------------- ouvrir une conversation */
  function openConv(c) { if (!c.id) return S.openTeamChat(); App.push(convScreen(c)); }
  S.openTeamChat = App.guard(async function (opts) {
    if (!App.user()) return U.askAccount('écrire à l’équipe LocalTruck', opts && opts.draft ? { kind: 'team', draft: opts.draft, subject: opts.subject || null } : null);
    const f = convScreen(await store().chatOpenTeam(), opts && opts.draft ? opts : null); App.push(f);
    if (opts && opts.draft) setTimeout(() => { const ta = f.el.querySelector('.chat-inp'); if (ta) { ta.dispatchEvent(new Event('input')); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }, 50);
  });
  S.openChatWithTruck = App.guard(async function (truckId) {
    const t = store().getTruck(truckId);
    if (!App.user()) return U.askAccount('écrire à ' + (t ? t.name : 'ce food truck'), { kind: 'chat', truckId });
    App.push(convScreen(await store().chatOpenTruck(truckId)));
  });
  S.openConversation = (c) => App.push(convScreen(c));      // discussion autour d'un devis (cahier 3.45)
  S.openChat = function (convId) {
    const find = () => store().chats().find((x) => x.id === convId);
    if (find()) return openConv(find());
    store().loadChats(true).then(() => { if (find()) openConv(find()); else ui.toast('Conversation introuvable.', 'err'); }).catch(() => ui.toast('Conversation indisponible.', 'err'));
  };
  U.chatConvRow = convRow; U.chatTitle = titleOf; U.chatSubject = subjectLabel;

  /* ---------------------------------------------------------- une conversation, en plein écran (M2, M3, M4, M6, M8) */
  function convScreen(conv, o) {
    o = o || {}; let c = conv; let msgs = []; let after = 0; let timer = null; let sending = false; let loaded = false; let footSig = ''; let headSig = ''; let filSig = ''; let bar = null;
    const fil = h('div', { class: 'fil' }); const scroll = h('div', { class: 'scroll chat-scroll' }, fil);
    const head = h('div', { class: 'chd' }); const foot = h('div', { class: 'chat-foot' });
    const el = h('div', { class: 'col chat-screen' }, head, scroll, foot);
    const ta = h('textarea', { class: 'chat-inp', rows: '1', maxlength: '1000', placeholder: 'Aa', 'aria-label': 'Votre message' });
    if (o.draft) ta.value = o.draft;      // texte de départ (secteur touché, cahier 3.46) : la personne le complète
    const sendBtn = h('button', { class: 'chat-send', type: 'button', 'aria-label': 'Envoyer', onClick: () => send(ta.value) }, icon('send'));
    const thumb = h('button', { class: 'chat-thumb', type: 'button', 'aria-label': 'Envoyer un pouce levé', onClick: () => send('👍') }, '👍');
    const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 96) + 'px'; };
    const paintSend = () => { const has = !!ta.value.trim(); sendBtn.style.display = has ? '' : 'none'; thumb.style.display = has ? 'none' : ''; };
    ta.addEventListener('input', () => { grow(); paintSend(); if (ta.value.trim()) store().chatTyping(c.id); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !coarse()) { e.preventDefault(); send(ta.value); } });      // ordinateur : Entrée envoie ; téléphone : Entrée passe à la ligne
    const mySide = () => mySideOf(c);
    const writable = () => (c.side === 'user' || c.side === 'other') && !c.blocked && !(c.kind === 'truck' && c.side === 'user' && c.chatOn === false);

    function paintHead() {      // redessiné seulement si quelque chose change : un appui sur Retour ou ⓘ n'est jamais perdu
      const t = c.truckId ? store().getTruck(c.truckId) : null; const sig = [titleOf(c), subtitleOf(c), c.truckLogo, t && t.logo, t && isOpen(t)].join('|');
      if (sig === headSig) return; headSig = sig;
      head.replaceChildren(
        h('button', { class: 'ret', type: 'button', 'aria-label': 'Retour', onClick: () => App.pop() }, icon('back')),
        avatarOf(c, 'p'),
        h('div', { class: 'g' }, h('b', null, titleOf(c)), h('span', { class: 'm' }, subtitleOf(c))),
        h('button', { class: 'inf', type: 'button', 'aria-label': 'Informations sur la conversation', onClick: () => infoSheet() }, 'i'));
    }
    function group(side, list) {
      const mine = side === mySide();
      return h('div', { class: 'lg' + (mine ? ' mien' : '') }, mine ? null : avatarOf(c, 'xs'), h('div', { class: 'bs' }, list.map((m) => bubble(m, mine))));
    }
    function bubble(m, mine) {
      const b = h('div', { class: 'bu' + (m.reaction ? ' reac' : '') + (m.temp ? ' temp' : ''), 'data-r': showR(m.reaction) }, m.body);
      if (!mine && !m.fake && writable()) pressToReact(b, m);
      return b;
    }
    function paint(force) {
      const sig = JSON.stringify([loaded, c.typing, c.seenAt, c.blocked, msgs.map((m) => [m.id, m.reaction, m.temp ? 1 : 0])]);
      if (!force && sig === filSig) return; filSig = sig;
      const atBottom = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 90;
      const kids = [];
      if (c.kind === 'team' && c.side === 'user') {      // accueil de l'équipe (M3) : il n'est pas enregistré, il s'affiche toujours en haut
        kids.push(h('div', { class: 'accueil' }, h('div', { class: 'cav big lt' }, 'LT'), h('b', null, 'Équipe LocalTruck'), h('div', { class: 'tiny muted' }, 'Une vraie personne vous répond ici.')));
        kids.push(group('other', [{ id: 'w1', body: 'Bonjour' + (firstName() ? ' ' + firstName() : '') + ' 👋', fake: true }, { id: 'w2', body: 'De quoi voulez-vous nous parler ?', fake: true }]));
      }
      let prevAt = 0; let grp = null; let side = null;
      const flush = () => { if (grp) kids.push(group(side, grp)); grp = null; };
      msgs.forEach((m) => {
        if (!prevAt || m.at - prevAt > HOUR) { flush(); kids.push(h('div', { class: 'h' }, sepWhen(m.at))); }
        if (!grp || side !== m.side) { flush(); grp = []; side = m.side; }
        grp.push(m); prevAt = m.at;
      });
      flush();
      const last = msgs[msgs.length - 1];
      if (last && !last.temp && last.side === mySide() && c.side !== 'watch' && c.seenAt && c.seenAt >= last.at) kids.push(h('div', { class: 'vu' }, 'Vu' + (daysAgo(c.seenAt) <= 0 ? ' à ' + hm(c.seenAt) : '')));
      if (c.typing) kids.push(h('div', { class: 'lg' }, avatarOf(c, 'xs'), h('div', { class: 'tape', 'aria-label': 'En train d’écrire' }, h('i'), h('i'), h('i'))));
      if (loaded && !msgs.length && !(c.kind === 'team' && c.side === 'user')) kids.push(h('div', { class: 'small muted center mt16' }, c.side === 'user' ? 'Écrivez votre premier message à ' + titleOf(c) + '.' : 'Aucun message.'));
      fil.replaceChildren(...kids);
      if (atBottom || !loaded) scroll.scrollTop = scroll.scrollHeight;
    }
    function quickChips() {
      const u = App.user(); const chips = [];
      if (c.kind === 'team' && c.side === 'user' && !msgs.length) SUBJECTS.forEach(([id, label]) => chips.push([label, () => send(label, id)]));
      else if (c.kind === 'truck' && c.side === 'other') { const t = store().getTruck(c.truckId); ((t && t.chatQuick) || []).forEach((q) => chips.push([q, () => send(q)])); }
      else if (c.kind === 'team' && c.side === 'other' && u && u.role === 'admin') {
        if (c.subject === 'missing' && store().directSupported()) chips.push(['🏅 Ajouté : +30 points', App.guard(async () => { ui.toast(await store().adminPointsMissing(c.id) ? '+30 points donnés' : 'Déjà fait aujourd’hui', 'ok'); })]);
        if (c.subject === 'missing') chips.push(['＋ Créer une fiche provisoire', () => { App.popAll(); App.setTab('trucks'); ui.toast('Créez la fiche provisoire depuis « Fiches ».'); }]);
        chips.push(c.status === 'done' ? ['↺ Remettre à traiter', () => setStatus('open')] : ['✓ Marquer traité', () => setStatus('done')]);
      }
      return chips.length ? h('div', { class: 'rapides' }, chips.map(([label, fn]) => h('button', { type: 'button', onClick: fn }, label))) : null;
    }
    function paintFoot(force) {
      const t = c.kind === 'truck' ? store().getTruck(c.truckId) : null;
      const sig = [c.side, c.blocked, c.chatOn, c.status, c.subject, msgs.length ? 1 : 0, t && (t.chatQuick || []).join('|')].join('/');
      if (!force && sig === footSig) return; footSig = sig;
      const kids = [];
      if (c.side === 'watch') kids.push(h('div', { class: 'chat-note' }, 'Conversation signalée : vous la lisez sans pouvoir y écrire.'),
        h('button', { class: 'btn sm block mt8', type: 'button', onClick: App.guard(async () => { await store().resolveReports(App.user().id, 'conversation', c.id, 'dismiss'); ui.toast('Signalement classé', 'ok'); App.pop(); }) }, 'Classer le signalement'));
      else if (c.blocked) kids.push(h('div', { class: 'chat-note' }, c.blocked === mySide() ? 'Vous avez bloqué cette conversation.' : 'Cette conversation est bloquée.'),
        c.blocked === mySide() ? h('button', { class: 'btn sm block mt8', type: 'button', onClick: App.guard(async () => { await store().chatBlock(c.id, false); c = Object.assign({}, c, { blocked: null }); paintFoot(true); paint(); }) }, 'Débloquer') : null);
      else if (c.kind === 'truck' && c.side === 'user' && c.chatOn === false) kids.push(h('div', { class: 'chat-note' }, 'Ce food truck ne reçoit plus de messages pour le moment.'));
      else kids.push(quickChips(), h('div', { class: 'saisie' }, h('div', { class: 'f' }, ta), sendBtn, thumb));
      foot.replaceChildren(...kids.filter(Boolean)); paintSend();
    }
    async function setStatus(st) { await App.guard(async () => { await store().chatSetStatus(c.id, st); c = Object.assign({}, c, { status: st }); ui.toast(st === 'done' ? 'Marqué traité' : 'Remis à traiter', 'ok'); paintFoot(true); })(); }

    async function send(text, subject) {
      text = String(text || '').trim(); if (!text || sending || !writable()) return;
      if (!subject && o.subject && !c.subject) subject = o.subject;
      sending = true; const typed = text === ta.value.trim();
      const temp = { id: 'tmp' + Date.now(), side: mySide(), body: text, at: Date.now(), temp: true };
      msgs.push(temp); if (typed) { ta.value = ''; grow(); } paintSend(); paint(); scroll.scrollTop = scroll.scrollHeight;
      try {
        const m = await store().chatSend(c.id, text, subject);
        msgs = msgs.filter((x) => x !== temp); if (!msgs.some((x) => x.id === m.id)) msgs.push(m); msgs.sort((a, b) => a.at - b.at);
        c = Object.assign({}, c, { lastSide: m.side, lastAt: m.at, subject: subject || c.subject });
      } catch (e) {
        msgs = msgs.filter((x) => x !== temp); ui.toast((e && e.message) || 'Message non envoyé.', 'err');
        if (typed && !ta.value) { ta.value = text; grow(); paintSend(); }
      } finally { sending = false; paint(); paintFoot(); }
    }
    async function poll(first) {
      if (!first && document.hidden) return;
      try {
        const r = await store().chatMessages(c.id, first ? 0 : after - 5000);      // 5 s de marge : un message enregistré pendant la lecture n'est pas perdu
        after = r.now; c = Object.assign({}, c, r.conv);
        r.messages.forEach((m) => { const i = msgs.findIndex((x) => x.id === m.id); if (i >= 0) msgs[i] = m; else msgs.push(m); });
        msgs.sort((a, b) => a.at - b.at); loaded = true;
        paintHead(); paint(); paintFoot();
      } catch (e) {
        if (first) { loaded = true; paint(); ui.toast((e && e.message) || 'Conversation indisponible.', 'err'); }
      }
    }

    /* réactions : appui long (ou clic droit) sur un message de l'autre côté */
    function pressToReact(b, m) {
      let t = null; const stop = () => { if (t) clearTimeout(t); t = null; };
      b.addEventListener('pointerdown', () => { stop(); t = setTimeout(() => { t = null; reactBar(m, b); }, 450); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); stop(); reactBar(m, b); });
    }
    const outside = (e) => { if (bar && !bar.contains(e.target)) closeBar(); };
    function closeBar() { if (bar) bar.remove(); bar = null; document.removeEventListener('pointerdown', outside, true); }
    function reactBar(m, b) {
      closeBar(); const r = b.getBoundingClientRect(); const host = el.getBoundingClientRect();
      bar = h('div', { class: 'react-bar', role: 'menu', 'aria-label': 'Réagir au message' }, REACTIONS.map((x) => h('button', { type: 'button', class: m.reaction === x ? 'on' : '', 'aria-label': 'Réagir ' + x, onClick: App.guard(async () => {
        closeBar(); const nv = m.reaction === x ? null : x; const old = m.reaction; m.reaction = nv; paint();
        try { await store().chatReact(m.id, nv); } catch (e) { m.reaction = old; paint(); throw e; }
      }) }, showR(x))));
      bar.style.top = Math.max(64, r.top - host.top - 50) + 'px'; bar.style.left = Math.max(8, Math.min(r.left - host.left, host.width - 236)) + 'px';
      el.appendChild(bar); setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    }

    /* ⓘ : la fiche, signaler, bloquer ; côté administration, le compte et « traité » */
    function infoSheet() {
      const u = App.user(); const items = []; let sh;
      const btn = (ic, label, fn, cls) => h('button', { class: 'btn block' + (cls ? ' ' + cls : ''), type: 'button', onClick: () => { sh.close(); fn(); } }, icon(ic), label);
      if (c.kind === 'truck' && c.side === 'user') items.push(btn('truck', 'Voir sa fiche', () => S.openFiche(c.truckId)));
      if (c.kind === 'truck' && c.side !== 'user' && App.mode === 'admin') items.push(btn('truck', 'Voir la fiche du food truck', () => S.openFiche(c.truckId)));
      if (c.kind === 'team' && c.side === 'other') {
        items.push(h('div', { class: 'card small' }, h('div', { class: 'bold' }, c.userName || 'Compte'),
          h('div', { class: 'muted mt4' }, c.userTrucks.length ? 'Compte food truck : ' + c.userTrucks.map((t) => t.name).join(', ') : 'Compte client'),
          c.email ? h('div', { class: 'muted mt4', style: { userSelect: 'text' } }, c.email) : null,
          c.subject ? h('div', { class: 'muted mt4' }, 'Sujet : ' + subjectLabel(c.subject)) : null));
        if (c.userTrucks[0]) items.push(btn('truck', 'Voir la fiche', () => S.openFiche(c.userTrucks[0].id)));
        items.push(btn('check', c.status === 'done' ? 'Remettre à traiter' : 'Marquer traité', () => setStatus(c.status === 'done' ? 'open' : 'done')));
      }
      if (c.kind === 'truck' && (c.side === 'user' || c.side === 'other')) {
        items.push(btn('flag', 'Signaler la conversation', () => reportFlow()));
        if (!c.blocked) items.push(btn('close', 'Bloquer', () => blockFlow(), 'danger'));
        else if (c.blocked === mySide()) items.push(btn('check', 'Débloquer', App.guard(async () => { await store().chatBlock(c.id, false); c = Object.assign({}, c, { blocked: null }); paintFoot(true); paint(); })));
      }
      if (c.kind === 'team' && c.side === 'user') items.push(h('div', { class: 'small muted' }, 'Vos messages sont lus seulement par l’équipe LocalTruck. Elle vous répond ici ; un e-mail vous prévient si vous n’avez pas ouvert l’appli.'));
      if (c.kind === 'truck' && c.side === 'user') items.push(h('div', { class: 'small muted' }, 'Ni votre numéro ni votre e-mail ne sont transmis au food truck.'));
      sh = ui.openSheet(titleOf(c), h('div', { class: 'col gap8' }, items));
    }
    function reportFlow() {
      const note = h('textarea', { class: 'inp', maxlength: '300', placeholder: 'Ce qui ne va pas (facultatif)' });
      ui.confirmDialog({ title: 'Signaler cette conversation ?', text: 'L’équipe LocalTruck pourra la lire pour vérifier. La personne n’est pas prévenue.', content: note, okLabel: 'Signaler' })
        .then(App.guard(async (ok) => { if (!ok) return; await store().chatReport(c.id, note.value); ui.toast('Merci, la conversation a été signalée.', 'ok'); }));
    }
    function blockFlow() {
      ui.confirmDialog({ title: 'Bloquer cette conversation ?', text: 'Plus aucun message ne pourra être envoyé, d’un côté comme de l’autre. Vous pourrez débloquer plus tard.', okLabel: 'Bloquer', danger: true })
        .then(App.guard(async (ok) => { if (!ok) return; await store().chatBlock(c.id, true); c = Object.assign({}, c, { blocked: mySide() }); paintFoot(true); paint(); ui.toast('Conversation bloquée'); }));
    }

    return {
      el,
      refresh: () => { paintHead(); paintFoot(); },
      onMount: () => { chat.openId = c.id; paintHead(); paint(); paintFoot(true); poll(true); timer = setInterval(() => poll(false), POLL_MS); if (!coarse()) setTimeout(() => { try { ta.focus(); } catch (e) { /* rien */ } }, 50); },
      destroy: () => { clearInterval(timer); closeBar(); if (chat.openId === c.id) chat.openId = null; },
    };
  }
})();
