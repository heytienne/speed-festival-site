/* Speed Festival — scripts du site
   Tous les contenus viennent des fichiers du dossier content/ (modifiables depuis le back-office admin/).
   Mode aperçu (?apercu=1) : les brouillons non publiés du back-office s'affichent à la place.
   Ce script les charge puis remplit la page : textes, line-up, billetterie, infos, replay, partenaires, ordre des blocs. */
(function () {
  'use strict';

  var FICHIERS = ['general', 'accueil', 'programmation', 'billetterie', 'infos', 'replay', 'partenaires', 'apropos'];
  var FACULTATIFS = { apropos: true }; /* fichiers ajoutés plus tard : leur absence ne bloque pas le site */
  var COULEURS = { orange: '#FF5500', jaune: '#F1FF00', vert: '#00FF97', rose: '#FC8AFD', bleu: '#00BFFF', marron: '#804240', noir: '#000000', creme: '#FFF8E6', blanc: '#FFFFFF' };
  var SCENES = { arena: { stage: 'SPEED ARENA', color: '#FF5500' }, boiler: { stage: 'BOILER VROOM', color: '#00FF97' } };

  /* ---------- Outils ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* Texte saisi dans le back-office : [[...]] = passage à compléter (surligné), retours à la ligne conservés */
  function txt(s) {
    return esc(s).replace(/\[\[(.+?)\]\]/g, '<span class="im-todo">$1</span>')
      /* [texte du lien](https://…) devient un lien cliquable */
      .replace(/\[([^\[\]]+)\]\(((?:https?:\/\/|mailto:|tel:|#)[^\s()]+)\)/g, function (m, label, href) {
        return '<a class="txt-link" href="' + href + '"' + (/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : '') + '>' + label + '</a>';
      })
      .replace(/\n/g, '<br>');
  }
  function col(name, fallback) { return COULEURS[name] || (/^#[0-9a-f]{3,8}$/i.test(name || '') ? name : (fallback || '#FF5500')); }
  /* Les images envoyées par le back-office arrivent en « /assets/img/... » : on les rend relatives (le site vit dans un sous-dossier sur GitHub Pages) */
  function img(p) { return p ? String(p).replace(/^\/+/, '') : ''; }
  function get(obj, path) { return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj); }
  function $(id) { return document.getElementById(id); }
  /* Liens saisis dans le back-office : uniquement http(s), mailto, tel, ancres et chemins du site */
  function url(u) {
    u = String(u || '').trim();
    if (/^javascript:|^data:|^vbscript:/i.test(u)) return '';
    return /^(https?:\/\/|mailto:|tel:|#|\/|[\w.-]+(\/|\.html|$))/i.test(u) ? u : '';
  }
  var APERCU = /[?&]apercu=1(&|$)/.test(location.search);

  function charger() {
    return Promise.all(FICHIERS.map(function (f) {
      return fetch(APERCU ? 'admin/api.php?a=apercu&f=' + f : 'content/' + f + '.json', { cache: 'no-cache', credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error(f + ' : ' + r.status); return r.json(); })
        .catch(function (e) { if (FACULTATIFS[f]) return {}; throw e; });
    })).then(function (list) {
      var d = {};
      FICHIERS.forEach(function (f, i) { d[f] = list[i]; });
      d.benevoles = (d.accueil.blocs || []).filter(function (b) { return b.type === 'benevoles'; })[0] || {};
      d.presse = (d.accueil.blocs || []).filter(function (b) { return b.type === 'presse'; })[0] || {};
      return d;
    });
  }

  /* ---------- Textes simples (attributs data-c / data-href / data-src) ---------- */
  function remplirTextes(d) {
    document.querySelectorAll('[data-c]').forEach(function (el) {
      var v = get(d, el.getAttribute('data-c'));
      if (typeof v === 'string' && v !== '') el.textContent = v;
    });
    document.querySelectorAll('[data-href]').forEach(function (el) {
      var v = get(d, el.getAttribute('data-href'));
      v = url(v);
      if (v) { el.href = v; if (/^https?:/.test(v)) { el.target = '_blank'; el.rel = 'noopener'; } }
    });
    document.querySelectorAll('[data-src]').forEach(function (el) {
      var v = get(d, el.getAttribute('data-src')); if (v) el.src = img(v);
    });
  }

  /* ---------- Compte à rebours : 0 = ouverture (heure de Paris) ---------- */
  function compteARebours(depart) {
    var iso = depart || '2027-08-27T18:00';
    if (!/[+-]\d\d:?\d\d$|Z$/.test(iso)) iso += (iso.length <= 16 ? ':00' : '') + '+02:00'; /* heure d'été de Paris */
    var cible = Date.parse(iso);
    function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
    function tick() {
      var left = Math.max(0, (cible || 0) - Date.now()), totalMin = Math.floor(left / 60000);
      $('cd-j').textContent = pad(Math.floor(totalMin / 1440), 3);
      $('cd-h').textContent = pad(Math.floor((totalMin % 1440) / 60), 2);
      $('cd-m').textContent = pad(totalMin % 60, 2);
    }
    tick(); setInterval(tick, 30000);
  }

  /* ---------- Ordre et visibilité des blocs de l'accueil ---------- */
  var SECTIONS = { 'compte-a-rebours': 'compte-a-rebours', programmation: 'grille', infos: 'infos', replay: 'replay', projet: 'projet', valeurs: 'valeurs', billetterie: 'billetterie', benevoles: 'benevoles', presse: 'presse', partenaires: 'partenaires' };
  function blocLibre(b) {
    var fond = col(b.fond, '#FFF8E6'), sombre = /^(noir|marron)$/.test(b.fond || '');
    var s = document.createElement('section');
    s.className = 'bloc-libre' + (sombre ? ' is-dark' : '') + (b.type === 'annonce' ? ' bloc-annonce' : '');
    s.style.background = fond;
    if (b.type === 'annonce') {
      s.innerHTML = '<div class="bl-in"><p class="t bl-annonce">' + txt(b.texte) + '</p>' +
        (b.bouton_texte ? '<a class="t bl-btn" href="' + esc(url(b.bouton_lien) || '#') + '">' + esc(b.bouton_texte) + '</a>' : '') + '</div>';
    } else {
      s.innerHTML = '<div class="bl-in' + (b.image ? ' has-img' : '') + '"><div class="bl-txt">' +
        (b.surtitre ? '<p class="bl-kicker">' + esc(b.surtitre) + '</p>' : '') +
        (b.titre ? '<h2 class="t bl-title">' + esc(b.titre) + '</h2>' : '') +
        (b.texte ? '<p class="bl-p">' + txt(b.texte) + '</p>' : '') +
        (b.bouton_texte ? '<a class="t bl-btn" href="' + esc(url(b.bouton_lien) || '#') + '">' + esc(b.bouton_texte) + '</a>' : '') +
        '</div>' + (b.image ? '<div class="bl-img"><img src="' + esc(img(b.image)) + '" alt="" class="ph"></div>' : '') + '</div>';
    }
    return s;
  }
  function ordonnerBlocs(blocs) {
    if (!blocs || !blocs.length) return;
    var footer = document.querySelector('footer'), parent = footer.parentNode, vus = {};
    Object.keys(SECTIONS).forEach(function (k) { var el = $(SECTIONS[k]); if (el) el.hidden = true; });
    blocs.forEach(function (b) {
      var id = SECTIONS[b.type], el;
      if (id) {
        if (vus[id] || !(el = $(id))) return;
        vus[id] = true;
        el.hidden = b.visible === false;
        parent.insertBefore(el, footer);
        var suite = document.querySelector('[data-suit="' + b.type + '"]');
        if (suite) { suite.hidden = el.hidden; parent.insertBefore(suite, footer); }
      } else if ((b.type === 'texte-libre' || b.type === 'annonce') && b.visible !== false) {
        parent.insertBefore(blocLibre(b), footer);
      }
    });
    /* Les rubriques masquées disparaissent aussi du menu */
    Object.keys(SECTIONS).forEach(function (k) {
      var el = $(SECTIONS[k]); if (!el || !el.hidden) return;
      var c = document.querySelector('[data-suit="' + k + '"]'); if (c) c.hidden = true;
      document.querySelectorAll('nav a[href="#' + SECTIONS[k] + '"]').forEach(function (a) { var li = a.closest('li'); if (li) li.hidden = true; });
    });
  }

  /* ---------- Grille de départ ---------- */
  var JOURS = {};
  function minutes(h) { var p = String(h || '0').toLowerCase().split(/[h:]/); var m = (+p[0] || 0) * 60 + (+p[1] || 0); return m < 12 * 60 ? m + 1440 : m; }
  var luScene = 'all';
  function heure(h) { return String(h || '').toUpperCase(); }
  function slot(a) {
    var sc = SCENES[a.scene] || SCENES.arena;
    return { name: a.nom, scene: SCENES[a.scene] ? a.scene : 'arena', stage: sc.stage, color: sc.color, t0: minutes(a.debut),
      start: heure(a.debut), end: heure(a.fin), time: (a.debut || '') + ' → ' + (a.fin || ''), style: String(a.style || '').trim(), info: a };
  }
  /* Une ligne par set : heure de début / fin, nom, pastille de scène. Séparateur « minuit » avant le premier set après 00h. */
  function ligne(day) { var minuit = false; return function (a, i) {
    if (luScene !== 'all' && a.scene !== luScene) return '';
    var sep = '';
    if (!minuit && a.t0 >= 1440) { minuit = true; sep = '<div class="t lu-mid" aria-hidden="true">MINUIT</div>'; }
    return '<li>' + sep + '<button type="button" class="lu-row" data-day="' + day + '" data-i="' + i + '" aria-haspopup="dialog" aria-label="' + esc(a.name + ', ' + a.time + ', ' + a.stage) + ' : voir la fiche artiste">' +
      '<span class="t lu-time"><b>' + esc(a.start) + '</b><span>' + esc(a.end) + '</span></span>' +
      '<span class="lu-who"><span class="t lu-name">' + esc(a.name) + '</span>' +
        '<span class="lu-meta"><span class="lu-stg" style="background:' + a.color + ';"><i></i>' + a.stage + '</span>' +
        (a.style ? '<span class="lu-style">' + esc(a.style) + '</span>' : '') + '</span></span>' +
      '<span class="t lu-go" aria-hidden="true"><span class="lu-go-l">FICHE&#160;</span>→</span></button></li>';
  }; }
  function court(label, nom) { var m = String(label || '').match(/^\s*(\S{1,3})\S*\s+(\S+)/); return (m ? m[1] + ' ' + m[2] : label || '') + (nom ? ' · ' + nom : ''); }
  function luRender() {
    ['ven', 'sam'].forEach(function (day) { $(day + '-list').innerHTML = (JOURS[day] ? JOURS[day].list : []).map(ligne(day)).join(''); });
  }
  function luDay(day) {
    document.querySelector('.lu-days').setAttribute('data-day', day);
    document.querySelectorAll('.lu-tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-day') === day)); });
  }
  function grille(p) {
    /* Line-up pas encore annoncée : message d'attente à la place des artistes (interrupteur « annoncee » du back-office) */
    var annoncee = p.annoncee !== false;
    $('lu-attente').hidden = annoncee;
    $('lu-contenu').hidden = !annoncee;
    $('lu-intro').hidden = !annoncee;
    if (!annoncee) {
      if (p.attente_titre) $('lu-att-titre').textContent = p.attente_titre;
      if (p.attente_texte) $('lu-att-texte').innerHTML = txt(p.attente_texte);
      return;
    }
    ['ven', 'sam'].forEach(function (day) {
      var list = (p.artistes || []).filter(function (a) { return a.jour === day && a.nom && a.publie !== false; })
        .sort(function (x, y) { return minutes(x.debut) - minutes(y.debut); }).map(slot);
      JOURS[day] = { list: list, label: day === 'ven' ? p.vendredi : p.samedi };
      $('lu-tab-' + day).textContent = court(day === 'ven' ? p.vendredi : p.samedi, day === 'ven' ? p.vendredi_nom : p.samedi_nom);
    });
    luRender();
    ['ven', 'sam'].forEach(function (day) { $('ca-chip-' + day).textContent = court(day === 'ven' ? p.vendredi : p.samedi, ''); });
    caRender();
  }

  /* ---------- Carrousel des artistes ----------
     Une carte par artiste (ordre chronologique, vendredi puis samedi). Sans photo presse,
     une photo de l'édition 2025 sert de visuel provisoire. Défilement natif (glisser au doigt) + flèches. */
  var PROVISOIRES = ['assets/img/p350.jpg', 'assets/img/p166.jpg', 'assets/img/p448.jpg', 'assets/img/p723.jpg', 'assets/img/p444.jpg', 'assets/img/p159.jpg', 'assets/img/p013.jpg'];
  var caDay = 'all', CA = [], caVp = $('ca-vp'), caTrack = $('ca-track');
  var REDUIT = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function caRender() {
    CA = [];
    ['ven', 'sam'].forEach(function (day) {
      (JOURS[day] ? JOURS[day].list : []).forEach(function (a, i) {
        var g = (day === 'sam' && JOURS.ven ? JOURS.ven.list.length : 0) + i;
        if (caDay === 'all' || caDay === day) CA.push({ day: day, i: i, a: a, g: g });
      });
    });
    caTrack.innerHTML = CA.map(function (x, k) {
      var a = x.a, presse = a.info.photo ? img(a.info.photo) : '', ph = presse || PROVISOIRES[x.g % PROVISOIRES.length];
      var jour = court(JOURS[x.day].label, '');
      return '<li class="ca-item"><button type="button" class="ca-card" data-k="' + k + '" aria-haspopup="dialog" style="--c:' + a.color + ';" aria-label="' +
          esc(a.name + ', ' + (JOURS[x.day].label || '') + ', ' + a.time + ', ' + a.stage) + ' : voir la fiche artiste">' +
        '<span class="ca-ph"><img src="' + esc(ph) + '" alt="" loading="lazy"><span class="ca-tint"></span>' +
          '<span class="t ca-slot">' + esc(jour.toUpperCase()) + ' · <b>' + esc(a.start) + '</b></span>' +
          (presse ? '' : '<span class="ca-prov">VISUEL PROVISOIRE</span>') + '</span>' +
        '<span class="ca-plate"><span class="t ca-nm">' + esc(a.name) + '</span>' +
          '<span class="ca-meta"><span class="ca-stg"><i></i>' + a.stage + '</span>' + (a.style ? '<span>' + esc(a.style) + '</span>' : '') + '</span></span>' +
        '</button></li>';
    }).join('');
    caVp.scrollLeft = 0;
    caUpdate();
  }
  function caUpdate() {
    var items = caTrack.children, n = items.length, right = caVp.getBoundingClientRect().right + 2, vus = 0;
    for (var k = 0; k < n; k++) if (items[k].getBoundingClientRect().right <= right) vus = k + 1;
    vus = Math.max(vus, n ? 1 : 0);
    $('ca-count').textContent = pad2(vus) + ' / ' + pad2(n);
    $('ca-bar').style.width = (n ? Math.round(vus / n * 100) : 0) + '%';
    var debut = caVp.scrollLeft <= 2, fin = caVp.scrollLeft + caVp.clientWidth >= caVp.scrollWidth - 2;
    $('ca-prev').disabled = debut; $('ca-next').disabled = fin;
  }
  var caTick = false;
  caVp.addEventListener('scroll', function () { if (caTick) return; caTick = true; requestAnimationFrame(function () { caTick = false; caUpdate(); }); }, { passive: true });
  window.addEventListener('resize', caUpdate);
  function caScroll(dir) { caVp.scrollBy({ left: dir * Math.max(200, caVp.clientWidth * 0.9), behavior: REDUIT ? 'auto' : 'smooth' }); }
  $('ca-prev').addEventListener('click', function () { caScroll(-1); });
  $('ca-next').addEventListener('click', function () { caScroll(1); });
  document.querySelectorAll('.ca-chip').forEach(function (c) {
    c.addEventListener('click', function () {
      caDay = c.getAttribute('data-day');
      document.querySelectorAll('.ca-chip').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
      caRender();
    });
  });
  $('ca-more').addEventListener('click', function () {
    var h = $('horaires'), ouvrir = h.hidden;
    h.hidden = !ouvrir;
    this.setAttribute('aria-expanded', String(ouvrir));
    this.textContent = ouvrir ? 'Masquer les horaires ↑' : 'Voir les horaires →';
    if (ouvrir) h.scrollIntoView({ behavior: REDUIT ? 'auto' : 'smooth', block: 'start' });
  });

  document.querySelectorAll('.lu-tab').forEach(function (t) {
    t.addEventListener('click', function () { luDay(t.getAttribute('data-day')); });
  });
  document.querySelectorAll('.lu-chip').forEach(function (c) {
    c.addEventListener('click', function () {
      luScene = c.getAttribute('data-scene');
      document.querySelectorAll('.lu-chip').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
      luRender();
    });
  });

  /* ---------- Popup fiche artiste ---------- */
  var am = $('artist-modal'), amOpener = null;
  function initials(name) { return name.split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 3).toUpperCase(); }
  var PLAY = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#000"></circle><path d="M10 7.5v9l7-4.5z" fill="#fff"></path></svg>';
  var amListe = [], amPos = 0;
  function ordreComplet() {
    var l = [];
    ['ven', 'sam'].forEach(function (day) { (JOURS[day] ? JOURS[day].list : []).forEach(function (a, i) { l.push({ day: day, i: i }); }); });
    return l;
  }
  /* liste = ordre de navigation « précédent / suivant » dans la fiche (celui du carrousel ou des horaires) */
  function openArtist(dayKey, i, btn, liste) {
    var a = JOURS[dayKey].list[i], info = a.info;
    amOpener = btn;
    amListe = liste && liste.length ? liste : ordreComplet();
    amPos = Math.max(0, amListe.findIndex(function (x) { return x.day === dayKey && x.i === i; }));
    var nb = amListe.length, pv = amListe[(amPos - 1 + nb) % nb], nx = amListe[(amPos + 1) % nb];
    $('am-nav').hidden = nb < 2;
    $('am-prev').textContent = '← ' + JOURS[pv.day].list[pv.i].name;
    $('am-prev').setAttribute('aria-label', 'Artiste précédent : ' + JOURS[pv.day].list[pv.i].name);
    $('am-next').textContent = JOURS[nx.day].list[nx.i].name + ' →';
    $('am-next').setAttribute('aria-label', 'Artiste suivant : ' + JOURS[nx.day].list[nx.i].name);
    am.style.setProperty('--am-color', a.color);
    $('am-kicker').textContent = '→ LINE-UP · ' + a.stage;
    $('am-name').textContent = a.name;
    $('am-day').textContent = JOURS[dayKey].label || '';
    $('am-time').textContent = a.time;
    $('am-style').textContent = a.style;
    $('am-style').hidden = !a.style;
    $('am-stage').textContent = a.stage;
    $('am-bio').innerHTML = txt(info.bio || 'Présentation de l’artiste à venir.');
    $('am-photo').innerHTML = info.photo
      ? '<img src="' + esc(img(info.photo)) + '" alt="' + esc(a.name) + ', photo presse">'
      : '<div class="am-ph" aria-hidden="true"><span class="am-ph-init">' + esc(initials(a.name)) + '</span><span class="am-ph-note">PHOTO PRESSE À VENIR</span></div>';
    var listen = $('am-listen');
    if (info.sans_ecoute) listen.innerHTML = '';
    else if (url(info.ecoute)) listen.innerHTML = '<a class="am-listen-btn t" href="' + esc(url(info.ecoute)) + '" target="_blank" rel="noopener">' + PLAY + 'Écouter sur les plateformes <span aria-hidden="true">↗</span></a>';
    else listen.innerHTML = '<span class="am-listen-btn t is-soon" aria-disabled="true">' + PLAY + 'Écouter sur les plateformes</span><span class="am-soon">Lien d’écoute bientôt disponible</span>';
    am.hidden = false;
    document.body.style.overflow = 'hidden';
    $('am-close').focus();
  }
  function closeArtist() { am.hidden = true; document.body.style.overflow = ''; if (amOpener) amOpener.focus(); }
  $('grille').addEventListener('click', function (e) {
    var b = e.target.closest('.lu-row'); if (b) return openArtist(b.getAttribute('data-day'), +b.getAttribute('data-i'), b);
    var c = e.target.closest('.ca-card');
    if (c) { var x = CA[+c.getAttribute('data-k')]; openArtist(x.day, x.i, c, CA.map(function (y) { return { day: y.day, i: y.i }; })); }
  });
  function amGo(d) {
    var nb = amListe.length, x = amListe[(amPos + d + nb) % nb];
    openArtist(x.day, x.i, amOpener, amListe);
    $(d < 0 ? 'am-prev' : 'am-next').focus();
  }
  $('am-prev').addEventListener('click', function () { amGo(-1); });
  $('am-next').addEventListener('click', function () { amGo(1); });
  $('am-close').addEventListener('click', closeArtist);
  am.addEventListener('click', function (e) { if (e.target === am) closeArtist(); });
  document.addEventListener('keydown', function (e) { if (!am.hidden && e.key === 'Escape') closeArtist(); });

  /* ---------- Billetterie ---------- */
  var STATUTS = { bientot: 'BIENTÔT', complet: 'COMPLET' };
  function billetterie(b) {
    var pass = b.pass || [], lienGen = b.lien || '#billetterie';
    function lien(p) { return url(p.lien) || url(lienGen) || '#billetterie'; }
    function ext(u) { return /^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''; }
    function prix(p) { return p.statut === 'complet' ? 'COMPLET' : (p.prix ? esc(p.prix) : (STATUTS[p.statut] || 'BIENTÔT')); }
    var vedettes = pass.filter(function (p) { return p.en_vedette; }), autres = pass.filter(function (p) { return !p.en_vedette; });
    var html = vedettes.map(function (p) {
      var c = col(p.couleur);
      return '<a class="pass' + (p.statut === 'complet' ? ' is-sold' : '') + '" href="' + esc(lien(p)) + '"' + ext(lien(p)) + ' style="text-decoration: none; color: #000; display: block; border: 4px solid #000; box-shadow: 0 0 0 7px ' + c + '; border-radius: 6px; background: ' + c + '; overflow: hidden;">' +
        '<div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 16px; padding: 14px 22px;"><span class="t plaque-u" style="font-size: clamp(36px, 4.4vw, 60px); font-weight: 900; font-style: italic; text-transform: uppercase;">' + esc(p.nom) + '</span><span class="t" style="font-size: clamp(30px, 3.4vw, 48px); font-weight: 900;">' + prix(p) + '</span></div>' +
        '<div class="bar" style="background: #000; color: ' + c + '; padding: 8px 22px; font-size: clamp(12px, 1.2vw, 15px);"><span>' + esc(p.bandeau) + '</span><span>★★★</span><span>' + esc(p.bandeau_droite) + '</span></div></a>';
    }).join('');
    if (autres.length) html += '<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 26px;">' + autres.map(function (p) {
      var c = col(p.couleur);
      return '<a class="pass' + (p.statut === 'complet' ? ' is-sold' : '') + '" href="' + esc(lien(p)) + '"' + ext(lien(p)) + ' style="text-decoration: none; color: #000; display: block; border: 4px solid #000; box-shadow: 0 0 0 7px ' + c + '; border-radius: 6px; background: ' + c + '; overflow: hidden;">' +
        '<div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 18px;"><span class="t plaque-u" style="font-size: clamp(32px, 3vw, 40px); font-weight: 900; font-style: italic; text-transform: uppercase;">' + esc(p.nom) + '</span><span class="t" style="font-size: clamp(26px, 2.4vw, 32px); font-weight: 900;">' + prix(p) + '</span></div>' +
        '<div style="background: #000; color: ' + c + '; padding: 6px 18px; font-size: 14px;">' + esc(p.bandeau) + '</div></a>';
    }).join('') + '</div>';
    var st = String(b.sticker || '').trim();
    $('pass-list').innerHTML = (st ? '<div class="t bi-sticker" role="note">' + esc(st) + '</div>' : '') + html;
    $('pass-list').classList.toggle('has-sticker', !!st);
  }

  /* ---------- Replay + visionneuse ---------- */
  var FORMATS = { normal: '', large: 'span-c2', haut: 'span-r2', grand: 'span-c2 span-r2' };
  var PHOTOS = [], grid = $('replay-grid');
  function replay(r) {
    PHOTOS = (r.photos || []).filter(function (p) { return p.image; });
    grid.innerHTML = PHOTOS.map(function (p, i) {
      return '<button type="button" class="tile zoomable ' + (FORMATS[p.format] || '') + '" data-i="' + i + '" aria-label="Agrandir la photo : ' + esc(p.description) + '" style="padding:0;cursor:zoom-in;display:block;width:100%;height:100%;">' +
        '<img src="' + esc(img(p.image)) + '" alt="' + esc(p.description) + '" class="ph" loading="lazy">' +
        (p.etiquette ? '<span class="t" style="position:absolute;left:12px;bottom:10px;background:' + col(p.couleur) + ';color:#000;padding:2px 12px;font-size:clamp(18px,2vw,26px);font-weight:900;font-style:italic;">' + esc(p.etiquette) + '</span>' : '') +
        '<span aria-hidden="true" class="zoom-ico" style="position:absolute;right:10px;top:10px;width:38px;height:38px;border-radius:50%;background:#000;display:flex;align-items:center;justify-content:center;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="M20 20l-4.8-4.8M10.5 7.5v6M7.5 10.5h6"></path></svg></span>' +
        '</button>';
    }).join('');
  }
  var lb = $('lightbox'), lbImg = $('lb-img'), lbAlt = $('lb-alt'), lbCount = $('lb-count'), cur = -1, opener = null;
  function show(i) {
    cur = (i + PHOTOS.length) % PHOTOS.length;
    lbImg.src = img(PHOTOS[cur].image); lbImg.alt = PHOTOS[cur].description || '';
    lbAlt.textContent = PHOTOS[cur].description || ''; lbCount.textContent = (cur + 1) + ' / ' + PHOTOS.length;
  }
  function open(i, btn) { opener = btn; show(i); lb.hidden = false; document.body.style.overflow = 'hidden'; $('lb-close').focus(); }
  function close() { lb.hidden = true; cur = -1; document.body.style.overflow = ''; if (opener) opener.focus(); }
  grid.addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) open(+b.getAttribute('data-i'), b); });
  $('lb-prev').addEventListener('click', function (e) { e.stopPropagation(); show(cur - 1); });
  $('lb-next').addEventListener('click', function (e) { e.stopPropagation(); show(cur + 1); });
  $('lb-close').addEventListener('click', function (e) { e.stopPropagation(); close(); });
  lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
  document.addEventListener('keydown', function (e) {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(cur - 1);
    else if (e.key === 'ArrowRight') show(cur + 1);
  });

  /* ---------- Briefing des speedos : cartes + popups ---------- */
  function picto(c) {
    var fill = col(c.couleur), t = esc(c.texte_pictogramme || '');
    switch (c.pictogramme) {
      case 'triangle': return '<svg viewBox="0 0 120 104" width="70" height="61" aria-hidden="true" style="position: absolute; right: 10px; bottom: -30px;"><polygon points="60,6 114,98 6,98" fill="' + fill + '" stroke="#000" stroke-width="7" stroke-linejoin="round"></polygon><text x="60" y="84" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-style="italic" font-size="44">' + t + '</text></svg>';
      case 'hexagone': return '<svg viewBox="0 0 120 104" width="70" height="61" aria-hidden="true" style="position: absolute; right: 10px; bottom: -30px;"><polygon points="32,4 88,4 116,52 88,100 32,100 4,52" fill="' + fill + '" stroke="#000" stroke-width="7" stroke-linejoin="round"></polygon><text x="60" y="68" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-size="46">' + t + '</text></svg>';
      case 'tente': return '<svg viewBox="0 0 104 104" width="62" height="62" aria-hidden="true" style="position: absolute; right: 12px; bottom: -30px;"><circle cx="52" cy="52" r="46" fill="' + fill + '" stroke="#000" stroke-width="7"></circle><path d="M24 72 L52 30 L80 72 Z" fill="none" stroke="#000" stroke-width="6" stroke-linejoin="round"></path><path d="M52 30 V72" stroke="#000" stroke-width="5"></path></svg>';
      case 'interdit': return '<svg viewBox="0 0 104 104" width="62" height="62" aria-hidden="true" style="position: absolute; right: 12px; bottom: -30px;"><circle cx="52" cy="52" r="46" fill="' + fill + '" stroke="#000" stroke-width="7"></circle><path d="M20 20 L84 84" stroke="#000" stroke-width="7"></path></svg>';
      default: return t ? '<svg viewBox="0 0 104 104" width="62" height="62" aria-hidden="true" style="position: absolute; right: 12px; bottom: -30px;"><circle cx="52" cy="52" r="46" fill="' + fill + '" stroke="#000" stroke-width="7"></circle><text x="52" y="66" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-size="40">' + t + '</text></svg>' : '';
    }
  }
  var CARTES = [];
  function infos(inf) {
    CARTES = inf.cartes || [];
    $('info-cards').innerHTML = CARTES.map(function (c, i) {
      return '<a href="#infos" class="info-card" data-i="' + i + '" aria-haspopup="dialog" style="text-decoration: none; color: #000; background: #fff; border: 4px solid #000; border-radius: 10px; overflow: hidden; display: flex; flex-direction: column;">' +
        '<div style="position: relative; height: 170px; border-bottom: 4px solid #000;">' + (c.photo ? '<img src="' + esc(img(c.photo)) + '" alt="" class="ph">' : '<div class="dots" style="position:absolute;inset:0;opacity:.3;"></div>') + picto(c) + '</div>' +
        '<div style="padding: 20px; display: flex; flex-direction: column; gap: 8px;"><span class="t" style="font-size: clamp(28px, 2.6vw, 34px); font-weight: 900; text-transform: uppercase; line-height: .95;">' + esc(c.titre) + '</span><span style="font-size: 15px; line-height: 1.5;">' + txt(c.resume) + '</span><span class="info-more t">En savoir plus →</span></div></a>';
    }).join('');
    icTrack.scrollLeft = 0;
    icUpdate();
  }
  /* Infos pratiques sur une seule ligne : défilement au doigt + flèches */
  var icTrack = $('info-cards');
  function icUpdate() {
    var fin = icTrack.scrollLeft + icTrack.clientWidth >= icTrack.scrollWidth - 2;
    $('ic-prev').disabled = icTrack.scrollLeft <= 6;
    $('ic-next').disabled = fin;
    document.querySelector('.ic-nav').hidden = icTrack.scrollWidth <= icTrack.clientWidth + 2;
  }
  var icTick = false;
  icTrack.addEventListener('scroll', function () { if (icTick) return; icTick = true; requestAnimationFrame(function () { icTick = false; icUpdate(); }); }, { passive: true });
  window.addEventListener('resize', icUpdate);
  function icScroll(dir) {
    var carte = icTrack.querySelector('.info-card'), pas = carte ? carte.getBoundingClientRect().width + 22 : icTrack.clientWidth * 0.9;
    icTrack.scrollBy({ left: dir * Math.max(pas, Math.floor(icTrack.clientWidth / pas) * pas), behavior: REDUIT ? 'auto' : 'smooth' });
  }
  $('ic-prev').addEventListener('click', function () { icScroll(-1); });
  $('ic-next').addEventListener('click', function () { icScroll(1); });
  /* Pictogrammes des objets interdits : choisis d'après les mots du libellé (le back-office n'a qu'à saisir le texte) */
  var PICTOS = [
    [/couteau|coupant/i, '<path d="M28 80 L68 40 L80 32 L74 46 L36 86 Z" fill="#000"></path><path d="M30 82 L20 92" stroke="#000" stroke-width="9" stroke-linecap="round"></path>'],
    [/animau|chien|chat/i, '<circle cx="38" cy="44" r="7" fill="#000"></circle><circle cx="50" cy="34" r="7" fill="#000"></circle><circle cx="62" cy="34" r="7" fill="#000"></circle><circle cx="74" cy="44" r="7" fill="#000"></circle><ellipse cx="56" cy="66" rx="16" ry="13" fill="#000"></ellipse>'],
    [/drogue|illicite/i, '<rect x="24" y="42" width="62" height="26" rx="4" fill="none" stroke="#000" stroke-width="4"></rect><text x="55" y="62" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="900" font-size="19">DRUGS</text>'],
    [/arme/i, '<path d="M26 42 H82 V54 H52 L46 76 H33 L39 54 H26 Z" fill="#000"></path><path d="M52 54 h8 v8 h-8" fill="none" stroke="#000" stroke-width="3"></path>'],
    [/projectile/i, '<path d="M42 30 H68 V80 H42 Z" fill="#000"></path><path d="M42 46 l10 6 l-10 6 l10 6" fill="none" stroke="#00FF97" stroke-width="4"></path>'],
    [/explosi|inflammable/i, '<path d="M34 42 H72 V84 H34 Z" fill="#000"></path><path d="M40 42 l6 -10 h12" fill="none" stroke="#000" stroke-width="5"></path><path d="M53 78 c-10 -6 -4 -16 0 -22 c3 8 10 10 5 18 z" fill="#00FF97"></path>'],
    [/pyrotechni|feu d.artifice|fus[ée]e/i, '<path d="M36 78 L66 48" stroke="#000" stroke-width="9" stroke-linecap="round"></path><path d="M62 40 L76 36 L72 50 Z" fill="#000"></path><path d="M78 28 l4 -6 M84 40 l7 -2 M70 26 l0 -7" stroke="#000" stroke-width="3" stroke-linecap="round"></path>'],
    [/boisson|nourriture/i, '<rect x="40" y="32" width="30" height="48" rx="5" fill="#000"></rect><path d="M40 44 H70" stroke="#00FF97" stroke-width="3"></path><path d="M48 32 v-4 h14 v4" fill="none" stroke="#000" stroke-width="3"></path>'],
    [/drone|laser|selfie/i, '<rect x="44" y="50" width="22" height="12" rx="3" fill="#000"></rect><path d="M44 52 L30 40 M66 52 L80 40 M44 60 L30 72 M66 60 L80 72" stroke="#000" stroke-width="4"></path><ellipse cx="30" cy="38" rx="10" ry="3" fill="#000"></ellipse><ellipse cx="80" cy="38" rx="10" ry="3" fill="#000"></ellipse><ellipse cx="30" cy="74" rx="10" ry="3" fill="#000"></ellipse><ellipse cx="80" cy="74" rx="10" ry="3" fill="#000"></ellipse>'],
    [/gaz|r[ée]chaud|barbecue/i, '<rect x="40" y="40" width="30" height="44" rx="10" fill="#000"></rect><path d="M49 40 v-8 h12 v8" fill="#000"></path><path d="M46 30 h18" stroke="#000" stroke-width="4"></path>'],
    [/sound|enceinte|son/i, '<rect x="36" y="28" width="38" height="56" rx="4" fill="#000"></rect><circle cx="55" cy="44" r="6" fill="#00FF97"></circle><circle cx="55" cy="66" r="11" fill="#00FF97"></circle><circle cx="55" cy="66" r="4" fill="#000"></circle>'],
    [/verre|bouteille/i, '<path d="M50 26 H60 V40 L67 50 V84 H43 V50 L50 40 Z" fill="#000"></path><path d="M47 58 H63" stroke="#00FF97" stroke-width="3"></path>']
  ];
  function interdit(t) {
    var p = PICTOS.filter(function (x) { return x[0].test(t); })[0];
    return '<svg viewBox="0 0 110 110" width="64" height="64" aria-hidden="true"><circle cx="55" cy="55" r="50" fill="#00FF97" stroke="#000" stroke-width="7"></circle>' +
      (p ? p[1] : '') + '<path d="M20 20 L90 90" stroke="#000" stroke-width="7"></path></svg>';
  }
  function corpsPopup(c) {
    var h = '';
    if (c.intro) h += '<p class="im-v" style="margin:0;">' + txt(c.intro) + '</p>';
    if (c.horaires && c.horaires.length) {
      h += '<table class="im-sched"><thead><tr><th>Jour</th><th>Ouverture</th><th>Premier départ</th><th>Fermeture</th></tr></thead><tbody>' +
        c.horaires.map(function (r) {
          return '<tr><td>' + esc(r.jour) + '</td><td data-l="Ouverture">' + esc(r.ouverture) + '</td><td data-l="Premier départ">' + esc(r.premier_depart) + '</td><td data-l="Fermeture">' + esc(r.fermeture) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    (c.lignes || []).forEach(function (r) { h += '<div class="im-row"><span class="im-k">' + esc(r.titre) + '</span><div class="im-v">' + txt(r.texte) + '</div></div>'; });
    if (c.interdits && c.interdits.length) h += '<div class="im-ban">' + c.interdits.map(function (t) { return '<div>' + interdit(t) + '<span>' + esc(t) + '</span></div>'; }).join('') + '</div>';
    if (c.bouton_texte && url(c.bouton_lien)) {
      var interne = c.bouton_lien.charAt(0) === '#';
      h += '<div class="im-actions"><a class="im-btn' + (interne ? ' im-go' : '') + '" href="' + esc(url(c.bouton_lien)) + '"' + (interne ? '' : ' target="_blank" rel="noopener"') + '>' + esc(c.bouton_texte) + '</a></div>';
    }
    return h;
  }
  var im = $('info-modal'), imOpener = null;
  function openInfo(i, opener) {
    var c = CARTES[i]; if (!c) return;
    imOpener = opener;
    im.style.setProperty('--am-color', col(c.couleur));
    $('im-title').textContent = c.titre;
    $('im-photo').innerHTML = c.photo ? '<img src="' + esc(img(c.photo)) + '" alt="">' : '';
    $('im-body').innerHTML = corpsPopup(c);
    im.hidden = false;
    document.body.style.overflow = 'hidden';
    $('im-close').focus();
  }
  function closeInfo(restore) { im.hidden = true; document.body.style.overflow = ''; if (restore !== false && imOpener) imOpener.focus(); }
  $('info-cards').addEventListener('click', function (e) {
    var c = e.target.closest('.info-card'); if (!c) return;
    e.preventDefault(); openInfo(+c.getAttribute('data-i'), c);
  });
  $('im-close').addEventListener('click', function () { closeInfo(); });
  im.addEventListener('click', function (e) {
    if (e.target === im) closeInfo();
    var go = e.target.closest('.im-go'); if (go) closeInfo(false); /* lien interne : on ferme et on laisse défiler */
  });
  document.addEventListener('keydown', function (e) { if (!im.hidden && e.key === 'Escape') closeInfo(); });

  /* ---------- Partenaires ---------- */
  function partenaires(p) {
    var logos = (p.logos || []).filter(function (l) { return l.logo || l.nom; });
    if (logos.length) {
      $('logos').innerHTML = logos.map(function (l) {
        var inner = l.logo ? '<img src="' + esc(img(l.logo)) + '" alt="' + esc(l.nom || 'Partenaire') + '">' : '<span>' + esc(l.nom) + '</span>';
        return url(l.lien) ? '<a class="logo-cell" href="' + esc(url(l.lien)) + '" target="_blank" rel="noopener">' + inner + '</a>' : '<div class="logo-cell">' + inner + '</div>';
      }).join('');
    }
    var mail = $('partner-mail');
    if (p.email) mail.href = 'mailto:' + p.email; else mail.href = '#partenaires';
  }

  /* Le menu mobile se referme après un clic sur une rubrique */
  document.querySelectorAll('.nav-drop a').forEach(function (a) {
    a.addEventListener('click', function () { var d = document.querySelector('.nav-burger'); if (d) d.open = false; });
  });

  /* ---------- Le projet (tour de piste) et nos valeurs (code de la route) ---------- */
  function panneau(v) {
    var c = col(v.couleur), t = esc(v.picto || ''), f = v.forme, s = '';
    if (f === 'triangle') s = '<polygon points="55,6 104,94 6,94" fill="' + c + '" stroke="#fff" stroke-width="7" stroke-linejoin="round"></polygon><text x="55" y="80" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-size="28">' + t + '</text>';
    else if (f === 'hexagone') s = '<polygon points="30,4 80,4 106,50 80,96 30,96 4,50" fill="' + c + '" stroke="#fff" stroke-width="7" stroke-linejoin="round"></polygon><text x="55" y="61" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-size="30">' + t + '</text>';
    else s = '<circle cx="55" cy="50" r="44" fill="' + c + '" stroke="#fff" stroke-width="7"></circle>' + (f === 'rond-barre' ? '<path d="M24 19 L86 81" stroke="#000" stroke-width="9"></path>' : '') + '<text x="55" y="61" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-size="30">' + t + '</text>';
    return '<svg viewBox="0 0 110 100" width="88" height="80" aria-hidden="true">' + s + '</svg>';
  }
  function apropos(a) {
    if (!a || !a.titre) { ['projet', 'valeurs'].forEach(function (id) { $(id).hidden = true; document.querySelectorAll('nav a[href="#' + id + '"]').forEach(function (l) { var li = l.closest('li'); if (li) li.hidden = true; }); }); return; }
    $('ap-intro').innerHTML = txt(a.intro);
    $('ap-etapes').innerHTML = (a.etapes || []).map(function (e, i) {
      return '<li class="ap-cp"><svg class="ap-flag" viewBox="0 0 72 62" aria-hidden="true"><polygon points="18,2 54,2 70,31 54,60 18,60 2,31" fill="' + col(e.couleur, '#F1FF00') + '" stroke="#000" stroke-width="5"></polygon>' +
        '<text x="36" y="40" text-anchor="middle" font-family="Barlow Condensed" font-weight="900" font-size="22">' + (i === 0 ? 'KM 0' : i) + '</text></svg>' +
        '<span class="t ap-yr">' + esc(e.annee) + '</span><span class="t ap-cpt">' + txt(e.titre) + '</span><p>' + txt(e.texte) + '</p></li>';
    }).join('');
    $('ap-chapitres').innerHTML = (a.chapitres || []).map(function (c) {
      return '<article class="ap-ch">' + (c.photo ? '<img src="' + esc(img(c.photo)) + '" alt="' + esc(c.description || '') + '" loading="lazy">' : '') +
        '<div class="ap-chb"><p class="ap-kick">' + esc(c.surtitre) + '</p><h3 class="t">' + esc(c.titre) + '</h3>' +
        String(c.texte || '').split(/\n+/).map(function (p) { return '<p>' + txt(p) + '</p>'; }).join('') + '</div></article>';
    }).join('');
    $('val-intro').innerHTML = txt(a.valeurs_intro);
    $('ap-valeurs').innerHTML = (a.valeurs || []).map(function (v) {
      return '<article class="ap-sign">' + panneau(v) + '<h3 class="t">' + esc(v.titre) + '</h3><p>' + txt(v.texte) + '</p></article>';
    }).join('');
    var lien = url(a.aide_bouton_lien);
    $('ap-aide').innerHTML = a.aide_titre ? '<strong class="t">' + esc(a.aide_titre) + '</strong><span>' + txt(a.aide_texte) + '</span>' +
      (a.aide_bouton_texte && lien ? '<a href="' + esc(lien) + '"' + (/^https?:/.test(lien) ? ' target="_blank" rel="noopener"' : '') + '>' + esc(a.aide_bouton_texte) + '</a>' : '') : '';
    $('ap-aide').hidden = !a.aide_titre;
    /* Bloc « Nous contacter » du projet */
    if (a.contact_titre) $('ct-titre').textContent = a.contact_titre;
    if (a.contact_texte) $('ct-texte').innerHTML = txt(a.contact_texte);
    if (a.contact_bouton) $('ct-bouton').textContent = a.contact_bouton;
    $('contact').hidden = a.contact_visible === false;
  }

  /* ---------- Zone média : photographes, vidéastes, presse ---------- */
  function presse(p) {
    if (p.surtitre) $('presse').querySelector('[data-c="presse.surtitre"]').textContent = p.surtitre;
    if (p.titre) $('presse').querySelector('[data-c="presse.titre"]').textContent = p.titre;
    if (p.texte) $('pr-texte').innerHTML = txt(p.texte);
    /* Le bouton ouvre le formulaire de contact, type « presse » présélectionné */
    $('pr-action').innerHTML = '<button type="button" class="t pr-btn" data-contact="presse">' + esc(p.bouton_texte || 'Demander une accréditation') + ' →</button>';
  }

  /* ---------- Formulaire de contact ----------
     Envoi à contact.php (serveur PHP, chez OVH). Si le serveur ne sait pas traiter le formulaire
     (version de démonstration sur GitHub Pages, panne), la messagerie s'ouvre avec le message prérempli. */
  var EMAIL_CONTACT = 'contact@speedfestival.fr';
  var cm = $('contact-modal'), cf = $('cf-form'), cfOpener = null;
  var TYPES = { contact: 'Contact', photo: 'Photo', video: 'Vidéo', presse: 'Presse' };
  function openContact(type, opener) {
    cfOpener = opener;
    var r = cf.querySelector('input[name="type"][value="' + (TYPES[type] ? type : 'contact') + '"]'); if (r) r.checked = true;
    $('cf-title').textContent = type === 'presse' || type === 'photo' || type === 'video' ? 'Demande d’accréditation' : 'Écris-nous';
    $('cf-status').textContent = ''; $('cf-status').className = 'cf-status';
    cm.hidden = false; document.body.style.overflow = 'hidden';
    $('cf-prenom').focus();
  }
  function closeContact() { cm.hidden = true; document.body.style.overflow = ''; if (cfOpener) cfOpener.focus(); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-contact]'); if (!b) return;
    e.preventDefault(); openContact(b.getAttribute('data-contact'), b);
  });
  $('cf-close').addEventListener('click', closeContact);
  cm.addEventListener('click', function (e) { if (e.target === cm) closeContact(); });
  document.addEventListener('keydown', function (e) { if (!cm.hidden && e.key === 'Escape') closeContact(); });
  function cfStatus(msg, type) { var s = $('cf-status'); s.textContent = msg; s.className = 'cf-status' + (type ? ' is-' + type : ''); }
  function cfMailto(d) {
    var corps = 'Type : ' + TYPES[d.type] + '\nPrénom : ' + d.prenom + '\nNom : ' + d.nom + '\nE-mail : ' + d.email + '\nTéléphone : ' + d.tel + '\n\n' + d.message;
    location.href = 'mailto:' + EMAIL_CONTACT + '?subject=' + encodeURIComponent('[Site Speed] ' + TYPES[d.type] + ' — ' + d.prenom + ' ' + d.nom) + '&body=' + encodeURIComponent(corps);
  }
  cf.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(cf), d = {};
    ['prenom', 'nom', 'email', 'tel', 'type', 'message', 'site_web'].forEach(function (k) { d[k] = String(f.get(k) || '').trim(); });
    var manque = [];
    if (!d.prenom) manque.push('prénom'); if (!d.nom) manque.push('nom');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) manque.push('e-mail valide');
    if (!/^[0-9 +().-]{6,25}$/.test(d.tel)) manque.push('téléphone');
    if (d.message.length < 5) manque.push('message');
    if (manque.length) { cfStatus('Il manque : ' + manque.join(', ') + '.', 'err'); return; }
    var btn = $('cf-submit'); btn.disabled = true; cfStatus('Envoi en cours…');
    fetch('contact.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }, function () { return { ok: false, j: null }; }); })
      .then(function (res) {
        if (res.ok && res.j && res.j.ok) { cf.reset(); cfStatus('Message envoyé ! On te répond au plus vite.', 'ok'); return; }
        if (res.j && res.j.erreur && !res.j.repli) { cfStatus(res.j.erreur, 'err'); return; }
        cfStatus('Ta messagerie s’ouvre avec le message prérempli : il ne reste qu’à l’envoyer à ' + EMAIL_CONTACT + '.', 'ok');
        cfMailto(d);
      })
      .catch(function () { cfStatus('Ta messagerie s’ouvre avec le message prérempli : il ne reste qu’à l’envoyer à ' + EMAIL_CONTACT + '.', 'ok'); cfMailto(d); })
      .finally(function () { btn.disabled = false; });
  });

  /* ---------- Lancement ---------- */
  charger().then(function (d) {
    remplirTextes(d);
    compteARebours(d.general.depart);
    ordonnerBlocs(d.accueil.blocs);
    grille(d.programmation);
    billetterie(d.billetterie);
    replay(d.replay);
    infos(d.infos);
    partenaires(d.partenaires);
    if (d.general.email_contact) EMAIL_CONTACT = d.general.email_contact;
    apropos(d.apropos);
    presse(d.presse);
    document.documentElement.classList.add('contenus-ok');
    if (APERCU) {
      var ban = document.createElement('div');
      ban.className = 'apercu-ban';
      ban.innerHTML = 'APERÇU · modifications non publiées <a href="admin/">Retour au back-office</a>';
      document.body.appendChild(ban);
    }
    try { var t = location.hash && document.querySelector(location.hash); if (t) t.scrollIntoView(); } catch (e) {}
  }).catch(function (err) {
    console.error('Speed : contenus non chargés', err);
    compteARebours();
  });
})();
