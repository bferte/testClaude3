/* ==========================================================================
   Lanceur Hey Atol : robot animé en bas à droite de L'Atolien

   Usage :
     <link rel="stylesheet" href="hey-atol.css">
     <script src="hey-atol.js"></script>
     <script>
       const heyAtol = HeyAtol.mount({
         robotSrc: '/assets/hey-atol.png',
         onOpen: () => monChatbot.ouvrir()   // brancher ici le chatbot existant
       });
       // À la fermeture du chatbot : heyAtol.restore();
     </script>

   États (attribut data-state sur .ha) :
     intro     robot masqué, juste avant l'entrée
     animation robot 136 px, salut du bras, réduction automatique après 7 s
     mini      robot 128 px + badge « Nouveau »
     away      lanceur masqué pendant que le chat est ouvert

   Événements émis sur window : « heyatol:open » et « heyatol:statechange »
   (detail.state).
   ========================================================================== */
(function (global) {
  'use strict';

  // Contour de l'avant-bras levé, en coordonnées normalisées (0 à 1) sur
  // l'image du robot (calé sur le visuel 384 × 384). Sert à découper le bras
  // à la volée quand on ne fournit pas les deux calques séparés.
  var ARM_PATH = [[262,214],[266,206],[276,203],[286,208],[290,200],[291,186],[296,180],[304,181],[308,188],[310,194],[312,184],[316,178],[324,178],[328,186],[329,194],[331,190],[336,186],[342,188],[344,196],[346,203],[352,199],[359,201],[362,208],[360,218],[358,232],[358,248],[360,262],[361,285],[359,310],[352,330],[338,344],[318,348],[296,344],[282,334],[270,322],[266,300],[267,275],[268,250],[270,235],[265,225]]
    .map(function (p) { return [p[0] / 384, p[1] / 384]; });

  var DEFAULTS = {
    robotSrc: 'hey-atol.png',  // visuel complet du robot (PNG/WebP transparent)
    bodySrc: null,             // optionnel : calque « corps sans bras »
    armSrc: null,              // optionnel : calque « avant-bras seul », même cadre
    articulated: true,         // false = le robot entier s'incline au lieu du bras
    autoReduceMs: 7000,        // délai avant l'état réduit
    label: 'Activer Hey Atol',
    badgeText: 'Nouveau',
    badgeUntilFirstOpen: true, // masque le badge après la 1re ouverture (localStorage)
    introOncePerSession: false,// true = animation d'entrée une seule fois par session
    hideOnOpen: true,          // masque le lanceur pendant que le chat est ouvert
    onOpen: null,              // callback appelé au clic sur le robot ou la pilule
    container: null            // élément parent (document.body par défaut)
  };

  var KEY_SEEN = 'heyatol:opened';
  var KEY_INTRO = 'heyatol:intro-played';

  function store(kind, key, value) {
    try {
      var s = kind === 'session' ? global.sessionStorage : global.localStorage;
      if (value === undefined) return s.getItem(key);
      s.setItem(key, value);
    } catch (e) { return null; }
  }

  var ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  var ICON_STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.3 6.2L20.5 10.5l-6.2 2.3L12 19l-2.3-6.2L3.5 10.5l6.2-2.3z"/></svg>';

  function mount(options) {
    var o = {};
    for (var k in DEFAULTS) o[k] = (options && options[k] !== undefined) ? options[k] : DEFAULTS[k];
    var reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var twoLayers = !!(o.bodySrc && o.armSrc);

    /* ---------- DOM ---------- */
    var root = document.createElement('div');
    root.className = 'ha' + (o.articulated ? '' : ' ha-flat');
    root.setAttribute('data-state', 'intro');
    root.innerHTML =
      '<button type="button" class="ha-robot" aria-label="Ouvrir Hey Atol, assistant IA">' +
        '<span class="ha-halo" aria-hidden="true"></span>' +
        '<span class="ha-float"><span class="ha-enter"><span class="ha-sway">' +
          (twoLayers
            ? '<img class="ha-body" alt="" aria-hidden="true"><img class="ha-arm" alt="" aria-hidden="true">'
            : '<canvas class="ha-body" aria-hidden="true"></canvas><canvas class="ha-arm" aria-hidden="true"></canvas>') +
          '<img class="ha-whole" alt="" aria-hidden="true">' +
        '</span></span></span>' +
      '</button>' +
      '<button type="button" class="ha-launcher">' +
        '<span class="ha-mic">' + ICON_MIC + '</span>' +
        '<span class="ha-label"></span>' +
        '<span class="ha-badge">' + ICON_STAR + '<span class="ha-badge-text"></span></span>' +
        '<span class="ha-status" title="En ligne"></span>' +
      '</button>';
    root.querySelector('.ha-label').textContent = o.label;
    root.querySelector('.ha-badge-text').textContent = o.badgeText;
    if (o.badgeUntilFirstOpen && store('local', KEY_SEEN)) root.classList.add('ha-no-badge');
    (o.container || document.body).appendChild(root);

    var robotBtn = root.querySelector('.ha-robot');
    var launcher = root.querySelector('.ha-launcher');
    root.querySelector('.ha-whole').src = o.robotSrc;

    /* ---------- Calques du robot ---------- */
    if (twoLayers) {
      root.querySelector('.ha-body').src = o.bodySrc;
      root.querySelector('.ha-arm').src = o.armSrc;
    } else if (o.articulated) {
      splitArm(o.robotSrc, root.querySelector('canvas.ha-body'), root.querySelector('canvas.ha-arm'), function () {
        root.classList.add('ha-flat'); // découpe impossible : repli sur l'inclinaison du robot entier
      });
    }

    /* ---------- Minuteries ---------- */
    var timers = [];
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function clearLater() { timers.forEach(clearTimeout); timers = []; }

    // Réduction automatique, suspendue quand l'onglet est masqué.
    var reduceTimer = null, remaining = 0, startedAt = 0;
    function startReduce() { stopReduce(); remaining = o.autoReduceMs; resumeReduce(); }
    function stopReduce() { clearTimeout(reduceTimer); reduceTimer = null; remaining = 0; }
    function resumeReduce() {
      if (remaining <= 0 || reduceTimer || document.hidden) return;
      startedAt = Date.now();
      reduceTimer = setTimeout(function () { reduceTimer = null; remaining = 0; setState('mini'); }, remaining);
    }
    function pauseReduce() {
      if (!reduceTimer) return;
      clearTimeout(reduceTimer); reduceTimer = null;
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    }
    function onVisibility() { document.hidden ? pauseReduce() : resumeReduce(); }
    document.addEventListener('visibilitychange', onVisibility);

    /* ---------- États ---------- */
    function setState(s) {
      root.setAttribute('data-state', s);
      if (s === 'animation') startReduce(); else stopReduce();
      global.dispatchEvent(new CustomEvent('heyatol:statechange', { detail: { state: s } }));
    }
    function restartClass(cls, ms) {
      root.classList.remove(cls); void root.offsetWidth; root.classList.add(cls);
      later(function () { root.classList.remove(cls); }, ms);
    }
    function wave() { if (!reduceMotion) restartClass('ha-waving', 4200); }
    function nudge() { if (!reduceMotion && !root.classList.contains('ha-waving')) restartClass('ha-nudge', 1150); }

    function playIntro() {
      clearLater();
      root.classList.remove('ha-intro', 'ha-waving', 'ha-nudge');
      setState('intro');
      void root.offsetWidth;
      root.classList.add('ha-intro');
      later(wave, reduceMotion ? 0 : 650);
      later(function () { setState('animation'); }, reduceMotion ? 150 : 1000);
      later(function () { root.classList.remove('ha-intro'); }, 5600);
      store('session', KEY_INTRO, '1');
    }

    function open(source) {
      clearLater();
      root.classList.remove('ha-intro');
      if (o.badgeUntilFirstOpen) { store('local', KEY_SEEN, '1'); root.classList.add('ha-no-badge'); }
      if (o.hideOnOpen) setState('away'); else setState('mini');
      global.dispatchEvent(new CustomEvent('heyatol:open', { detail: { source: source } }));
      if (typeof o.onOpen === 'function') o.onOpen(source);
    }

    function restore() {
      setState('mini');
      if (!reduceMotion) { root.classList.add('ha-intro'); later(function () { root.classList.remove('ha-intro'); }, 1000); }
    }

    /* ---------- Interactions ---------- */
    var hoverT = 0;
    robotBtn.addEventListener('mouseenter', function () {
      if (root.getAttribute('data-state') === 'away') return;
      clearTimeout(hoverT); hoverT = setTimeout(nudge, 120);
    });
    robotBtn.addEventListener('mouseleave', function () { clearTimeout(hoverT); });
    robotBtn.addEventListener('click', function () { open('robot'); });
    launcher.addEventListener('click', function () { open('pilule'); });
    function onKey(e) {
      if (e.key === 'Escape' && root.getAttribute('data-state') === 'animation') setState('mini');
    }
    document.addEventListener('keydown', onKey);

    /* ---------- Démarrage ---------- */
    if (o.introOncePerSession && store('session', KEY_INTRO)) setState('mini');
    else playIntro();

    return {
      element: root,
      replay: playIntro,             // rejoue l'entrée + le salut
      wave: wave,                    // salut seul
      mini: function () { clearLater(); root.classList.remove('ha-intro', 'ha-waving'); setState('mini'); },
      open: function () { open('api'); },
      restore: restore,              // à appeler quand le chatbot se ferme
      setArticulated: function (on) { root.classList.toggle('ha-flat', !on); },
      destroy: function () {
        clearLater(); stopReduce();
        document.removeEventListener('visibilitychange', onVisibility);
        document.removeEventListener('keydown', onKey);
        root.remove();
      }
    };
  }

  // Découpe le bras levé dans un visuel unique : le corps sans le bras d'un
  // côté, le bras seul de l'autre (débord de 2 px pour masquer la couture).
  function splitArm(src, bodyCanvas, armCanvas, onFail) {
    var img = new Image();
    img.onload = function () {
      try {
        var w = Math.min(img.naturalWidth, 768);
        var h = Math.round(w * img.naturalHeight / img.naturalWidth);
        var path = new Path2D();
        ARM_PATH.forEach(function (p, i) { i ? path.lineTo(p[0] * w, p[1] * h) : path.moveTo(p[0] * w, p[1] * h); });
        path.closePath();
        [bodyCanvas, armCanvas].forEach(function (c) { c.width = w; c.height = h; });

        var b = bodyCanvas.getContext('2d');
        b.drawImage(img, 0, 0, w, h);
        b.globalCompositeOperation = 'destination-out';
        b.fill(path);

        var mask = document.createElement('canvas'); mask.width = w; mask.height = h;
        var m = mask.getContext('2d');
        m.fill(path); m.lineWidth = Math.max(2, w / 160); m.lineJoin = 'round'; m.stroke(path);
        var a = armCanvas.getContext('2d');
        a.drawImage(img, 0, 0, w, h);
        a.globalCompositeOperation = 'destination-in';
        a.drawImage(mask, 0, 0);
      } catch (e) { onFail(); }
    };
    img.onerror = onFail;
    img.src = src;
  }

  global.HeyAtol = { mount: mount };
})(window);
