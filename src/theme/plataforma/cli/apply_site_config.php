<?php
// Script de una sola ejecución (no forma parte del runtime del tema). Aplica:
//   1) el nombre visible del sitio => "NeuroIsbe" (antes "NeuroIsbe — Portal de Estudos").
//   2) $CFG->additionalhtmlfooter => footer legal (marca actualizada) + el <script> que
//      dibuja las "constelaciones" animadas en un <canvas>, SÓLO en la página de login
//      (guardado por la clase body.pagelayout-login) + el splash de carga con el logo
//      (cerebro), SÓLO en páginas sin sesión iniciada (guardado por body.notloggedin —
//      login, portada como invitado, etc.; nunca navegando ya logueado).
// Usa API pública de Moodle / config estándar, no toca core ni la BD a mano salvo el
// campo fullname del curso sitio (lo mismo que hace la pantalla "Front page settings").
//
// Uso: php theme/plataforma/cli/apply_site_config.php
define('CLI_SCRIPT', true);
require(__DIR__ . '/../../../config.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->libdir . '/clilib.php');
global $DB, $OUTPUT;

// 1) Nombre del sitio.
$DB->set_field('course', 'fullname', 'NeuroIsbe', ['id' => SITEID]);
rebuild_course_cache(SITEID, true);
cli_writeln('OK: fullname del sitio => "NeuroIsbe".');

// URL real del logo (theme/plataforma/pix/logo.png) resuelta vía la API de Moodle
// (con la revisión de tema correcta) — NO hardcodear la ruta, cambia con cada purge.
$logourl = $OUTPUT->image_url('logo', 'theme')->out(false);

// 2) Footer + constelaciones del login + splash de carga. Heredoc (interpola $logourl;
// el resto del bloque no usa "$" en ningún lado, es JS puro).
$footer = <<<HTML
<div class="plataforma-footer">
  <div>NeuroIsbe &middot; &copy; 2026</div>
  <div class="plataforma-footer-links">
    <a href="/admin/tool/policy/view.php?versionid=1">Aviso de Privacidade</a>
    <span>&middot;</span>
    <a href="/admin/tool/policy/view.php?versionid=2">Termos de Uso</a>
  </div>
</div>
<script>
(function(){
  var b = document.body;
  if (!b || b.className.indexOf('pagelayout-login') === -1) { return; }
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canvas = document.createElement('canvas');
  canvas.className = 'login-constellation';
  canvas.setAttribute('aria-hidden', 'true');
  b.insertBefore(canvas, b.firstChild);
  var ctx = canvas.getContext('2d');
  var w, h, dpr, pts, raf;
  function build(){
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = window.innerWidth * dpr;
    h = canvas.height = window.innerHeight * dpr;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    var n = Math.max(28, Math.min(90, Math.round(window.innerWidth * window.innerHeight / 17000)));
    pts = [];
    for (var i = 0; i < n; i++) {
      pts.push({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.16 * dpr, vy: (Math.random() - 0.5) * 0.16 * dpr,
        r: (Math.random() * 1.6 + 0.6) * dpr
      });
    }
  }
  function draw(){
    ctx.clearRect(0, 0, w, h);
    var max = 150 * dpr;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      for (var j = i + 1; j < pts.length; j++) {
        var q = pts[j], dx = p.x - q.x, dy = p.y - q.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < max) {
          ctx.globalAlpha = (1 - d / max) * 0.45;
          ctx.strokeStyle = '#8ECAE6';
          ctx.lineWidth = dpr;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
      }
    }
    for (var k = 0; k < pts.length; k++) {
      var s = pts[k];
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#CFE8F7';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function tick(){
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > w) { p.vx *= -1; }
      if (p.y < 0 || p.y > h) { p.vy *= -1; }
    }
    draw();
    raf = window.requestAnimationFrame(tick);
  }
  build();
  if (reduce) { draw(); } else { tick(); }
  var t;
  window.addEventListener('resize', function(){
    window.clearTimeout(t);
    t = window.setTimeout(function(){
      if (raf) { window.cancelAnimationFrame(raf); }
      build();
      if (reduce) { draw(); } else { tick(); }
    }, 200);
  });
})();
</script>
<script>
(function(){
  // Splash de carga universal (pedido 2026-11-04: verlo en CUALQUIER página,
  // no solo login/Unidade — "ver el tema de las cargas antes que el contenido
  // se vea sin cargar"). Antes eran 2 bloques casi idénticos, cada uno con su
  // propio guard de página (body.notloggedin / presencia de
  // #platform-course-banner-data); se unifican en uno solo sin guard, así
  // aparece siempre al entrar a cualquier página y se oculta igual en todas.
  var b = document.body;
  if (!b) { return; }
  var splash = document.createElement('div');
  splash.className = 'platform-splash';
  splash.setAttribute('aria-hidden', 'true');
  splash.innerHTML = '<div class="platform-splash-ring"><img alt=""></div>';
  // Reutiliza la MISMA URL del logo que ya cargó la página (navbar/login) en vez de
  // una URL con la revisión de tema hardcodeada al generar este footer: esa revisión
  // quedaba vieja tras cada purge y el navegador bajaba el logo DOS veces (mismo
  // archivo, dos URLs). Tomándola en runtime del DOM, comparte cache => una sola
  // descarga y nunca queda desincronizada. Fallback a la URL resuelta por si acaso.
  var pageLogo = document.querySelector('#logoimage, .navbar-brand img, img.logo');
  splash.querySelector('img').src = pageLogo ? (pageLogo.currentSrc || pageLogo.src) : '{$logourl}';
  b.insertBefore(splash, b.firstChild);
  var minVisibleMs = 400;
  var shownAt = Date.now();
  function hide(){
    var wait = Math.max(0, minVisibleMs - (Date.now() - shownAt));
    window.setTimeout(function(){
      splash.classList.add('is-hidden');
      window.setTimeout(function(){ splash.remove(); }, 400);
    }, wait);
  }
  if (document.readyState === 'complete') { hide(); }
  else { window.addEventListener('load', hide); }
})();
</script>
<script>
(function(){
  var b = document.body;
  // Solo la Página Principal, y solo la vista "interna" (con sesión real iniciada):
  // el visitante sin loguear (body.notloggedin) sigue viendo el hero público de siempre.
  if (!b || b.className.indexOf('pagelayout-frontpage') === -1) { return; }
  if (b.className.indexOf('notloggedin') !== -1) { return; }
  var data = document.getElementById('platform-greeting-data');
  var hero = document.querySelector('.hero');
  if (!data || !hero) { return; }
  var name = data.textContent.trim();

  // NO se reemplaza el hero por una pantalla nueva: se mantiene la MISMA portada
  // de siempre (mismo fondo, imagen, caja) y solo se cambia su contenido —
  // eyebrow/título/subtítulo/botón — para la vista logueada. "Como funciona" se
  // oculta (no le aporta nada a un usuario que ya está usando la plataforma) para
  // que la página entre completa en la pantalla sin scroll.
  var eyebrow = hero.querySelector('.hero-eyebrow');
  var title = hero.querySelector('.hero-title');
  var subtitle = hero.querySelector('.hero-subtitle');
  var btn = hero.querySelector('a.btn');
  if (eyebrow) {
    eyebrow.innerHTML = '';
    var icon = document.createElement('span');
    icon.style.cssText = 'display:inline-flex;vertical-align:-3px;margin-right:.4rem;';
    icon.innerHTML =
      '<svg viewBox="0 0 40 40" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<defs><linearGradient id="platform-stetho-grad-eyebrow" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#8ECAE6"/><stop offset="1" stop-color="#ffffff"/>' +
        '</linearGradient></defs>' +
        '<path d="M12 6V16C12 20 15 23 19 23C23 23 26 20 26 16V6" stroke="url(#platform-stetho-grad-eyebrow)" stroke-width="2.4" stroke-linecap="round"/>' +
        '<path d="M9 6C9 4.3 10.3 3 12 3C13.7 3 15 4.3 15 6" stroke="url(#platform-stetho-grad-eyebrow)" stroke-width="2.4" stroke-linecap="round"/>' +
        '<path d="M23 6C23 4.3 24.3 3 26 3C27.7 3 29 4.3 29 6" stroke="url(#platform-stetho-grad-eyebrow)" stroke-width="2.4" stroke-linecap="round"/>' +
        '<path d="M19 23V29" stroke="url(#platform-stetho-grad-eyebrow)" stroke-width="2.4" stroke-linecap="round"/>' +
        '<circle cx="19" cy="33" r="4.2" stroke="url(#platform-stetho-grad-eyebrow)" stroke-width="2.4"/>' +
        '<circle cx="30" cy="16" r="3" stroke="url(#platform-stetho-grad-eyebrow)" stroke-width="2.4"/>' +
      '</svg>';
    eyebrow.appendChild(icon);
    eyebrow.appendChild(document.createTextNode('Bem-vindo de volta'));
  }
  if (title) { title.textContent = 'Olá, ' + name + '!'; }
  if (subtitle) { subtitle.textContent = 'Continue de onde parou nos seus estudos.'; }
  if (btn) { btn.textContent = 'Ir para Meus cursos'; btn.setAttribute('href', '/my/courses.php'); }

  var features = document.querySelector('.features-section');
  if (features) { features.style.display = 'none'; }
})();
</script>
<script>
(function(){
  // "Selector de aulas": en Unidades con muchas aulas (hoy hasta 122 en una sola
  // sección) la lista apilada de tarjetas .aula-card se vuelve una pared de scroll
  // interminable. A partir de un umbral, se reemplaza por un selector lateral + un
  // único reproductor grande, sin tocar los datos: los mod_label originales siguen
  // intactos en el DOM, solo ocultos (display:none) — si este script no corre (JS
  // desactivado, error de red), el usuario ve la lista de siempre, nunca se rompe.
  // En modo edición (body.editing) también se arma el selector (si no, la
  // cuenta de admin/profesor —que suele navegar con el modo de edición
  // activado— nunca lo ve), pero sin ocultar la lista original de tarjetas:
  // queda visible debajo para poder seguir reordenando/gestionando
  // actividades con los controles normales de Moodle.
  var isEditing = document.body.classList.contains('editing');
  var THRESHOLD = 5;
  var cards = document.querySelectorAll('.aula-card');
  if (!cards.length) { return; }

  // Prepara la URL del reproductor para el asistente (javascript/asistente.js):
  // activa la API de YouTube por postMessage (enablejsapi) y, si se llegó desde
  // "Continuar de onde parou", agrega start=<segundos>. Sin esto el asistente no
  // puede leer el minuto en que quedó el video. Se mantiene todo lo demás igual.
  function playerSrc(src) {
    try {
      var u = new URL(src, location.href);
      u.searchParams.set('enablejsapi', '1');
      u.searchParams.set('origin', location.origin);
      var raw = new URLSearchParams(location.search).get('resume');
      if (raw) {
        var parts = raw.split(':');
        var vid = (src.match(/\/embed\/([^?&/]+)/) || [])[1];
        var secs = parseInt(parts[1], 10);
        if (vid && parts[0] === vid && !isNaN(secs)) {
          u.searchParams.set('start', String(secs));
        }
      }
      return u.toString();
    } catch (e) {
      return src;
    }
  }

  // Mapa cmid ("module-123") => { select, index, wrap } de cada aula que
  // terminó DENTRO de un picker (y por lo tanto con su tarjeta original
  // oculta). El índice de curso nativo de Moodle (el panel lateral que se
  // abre con el botón) sigue enlazando a esas tarjetas ocultas
  // (href="#module-123") — como el elemento está display:none, el navegador
  // no tiene a dónde saltar (alto/posición 0) y el click no hace nada
  // visible; al cerrar el panel parece que "rebotó" al principio de la
  // página. Reportado 2026-11-05. Con este mapa, un click en ese enlace
  // selecciona la aula correcta DENTRO del picker y lleva el scroll ahí,
  // sin tocar el comportamiento nativo del panel para el resto de los
  // enlaces (Avisos, Fórum, etc., que no pasan por acá).
  var registry = {};

  var lists = [];
  var groups = [];
  for (var i = 0; i < cards.length; i++) {
    var list = cards[i].closest('[data-for="cmlist"]');
    if (!list) { continue; }
    var gi = lists.indexOf(list);
    if (gi === -1) { lists.push(list); groups.push([]); gi = lists.length - 1; }
    groups[gi].push(cards[i]);
  }

  for (var g = 0; g < lists.length; g++) {
    buildPicker(lists[g], groups[g]);
  }

  function buildPicker(list, cardsInSection) {
    if (cardsInSection.length < THRESHOLD) { return; }
    var items = [];
    for (var i = 0; i < cardsInSection.length; i++) {
      var card = cardsInSection[i];
      var titleEl = card.querySelector('.card-title');
      var iframe = card.querySelector('.aula-video iframe');
      if (!titleEl || !iframe) { continue; }
      var audioEl = card.querySelector('.aula-audio');
      var moduleWrap = card.closest('[id^="module-"]');
      items.push({
        title: titleEl.textContent.replace(/\s+/g, ' ').trim(),
        src: iframe.getAttribute('src'),
        // El audio fusionado (lote 1, 16 aulas de mod02) se mueve tal cual al
        // seleccionarse, no se rearma: evita cualquier desajuste con el source real.
        audio: audioEl ? audioEl.cloneNode(true) : null,
        moduleId: moduleWrap ? moduleWrap.id : null
      });
    }
    if (items.length < THRESHOLD) { return; }

    var wrap = document.createElement('div');
    wrap.className = 'aula-picker';

    var player = document.createElement('div');
    player.className = 'aula-picker-player';
    var titleOut = document.createElement('h5');
    titleOut.className = 'aula-picker-title';
    var videoBox = document.createElement('div');
    videoBox.className = 'aula-video';
    var iframeOut = document.createElement('iframe');
    iframeOut.setAttribute('loading', 'lazy');
    iframeOut.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
    iframeOut.setAttribute('allowfullscreen', '');
    videoBox.appendChild(iframeOut);
    var audioOut = document.createElement('div');
    audioOut.className = 'aula-picker-audio';
    player.appendChild(titleOut);
    player.appendChild(videoBox);
    player.appendChild(audioOut);

    var sidebar = document.createElement('div');
    sidebar.className = 'aula-picker-sidebar';
    var heading = document.createElement('div');
    heading.className = 'aula-picker-sidebar-heading';
    heading.textContent = items.length + ' vídeos nesta unidade';
    var nav = document.createElement('ul');
    nav.className = 'aula-picker-nav';
    sidebar.appendChild(heading);
    sidebar.appendChild(nav);

    var buttons = [];
    items.forEach(function(item, i) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'aula-picker-item';
      btn.textContent = item.title;
      btn.title = item.title;
      btn.addEventListener('click', function(){ select(i); });
      li.appendChild(btn);
      nav.appendChild(li);
      buttons.push(btn);
    });

    function select(i) {
      var item = items[i];
      iframeOut.src = playerSrc(item.src);
      iframeOut.title = item.title;
      iframeOut.setAttribute('data-title', item.title);
      iframeOut.setAttribute('data-module-id', item.moduleId || '');
      titleOut.textContent = item.title;
      audioOut.innerHTML = '';
      if (item.audio) { audioOut.appendChild(item.audio); }
      // Avisa al asistente (javascript/asistente.js) qué aula quedó activa en
      // el reproductor único: así puede seguir el minuto del video aunque la
      // tarjeta original esté oculta y el iframe se reutilice para otra aula.
      try {
        document.dispatchEvent(new CustomEvent('platform:aula-selected', {
          detail: { iframe: iframeOut, title: item.title, moduleId: item.moduleId }
        }));
      } catch (e) {}
      for (var b = 0; b < buttons.length; b++) {
        if (b === i) {
          buttons[b].classList.add('is-active');
          buttons[b].setAttribute('aria-current', 'true');
        } else {
          buttons[b].classList.remove('is-active');
          buttons[b].removeAttribute('aria-current');
        }
      }
    }

    // Si se entra con la URL ya apuntando a una aula de este picker
    // (`#module-123` — pasa cuando el click en el índice de curso termina
    // en una recarga de página entera en vez de interceptarse en la misma
    // página, por ejemplo al venir de OTRA Unidade), arranca mostrando esa
    // aula en vez de siempre la primera.
    var initialIndex = 0;
    if (location.hash) {
      var hashId = location.hash.slice(1);
      for (var h = 0; h < items.length; h++) {
        if (items[h].moduleId === hashId) { initialIndex = h; break; }
      }
    }
    select(initialIndex);

    items.forEach(function(item, i) {
      if (item.moduleId) { registry[item.moduleId] = { select: select, index: i, wrap: wrap }; }
    });

    wrap.appendChild(sidebar);
    wrap.appendChild(player);
    if (isEditing) {
      wrap.classList.add('aula-picker-editing-preview');
    } else {
      list.style.display = 'none';
    }
    list.parentNode.insertBefore(wrap, list);
  }

  // En mobile (<768px, breakpoint real de Boost para el drawer-overlay,
  // ver _extra.scss) el índice de curso es un panel fixed que TAPA todo el
  // contenido — aunque la selección ya quede bien hecha debajo, el usuario
  // no ve nada hasta cerrarlo a mano. Reportado 2026-11-05: "selecciono
  // algo y no me deja ver lo que seleccioné". Se cierra el panel con su
  // mismo botón nativo (toggler; no se simula nada a mano, dispara el
  // mismo flujo de Moodle) apenas se elige una aula, igual que pasaría si el link
  // hubiese navegado de verdad. En desktop el panel queda fijo al costado
  // (no tapa nada) — ahí NO se toca, se deja abierto como siempre.
  function closeDrawerIfOverlay() {
    if (!window.matchMedia('(max-width: 767.98px)').matches) { return; }
    if (!document.body.classList.contains('drawer-open-index')) { return; }
    var toggler = document.querySelector(
      '[data-toggler="drawers"][data-action="toggle"][data-target="theme_boost-drawers-courseindex"]'
    );
    if (toggler) { toggler.click(); }
  }

  function goToEntry(entry) {
    entry.select(entry.index);
    closeDrawerIfOverlay();
    entry.wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Captura (no bubbling) para adelantarse al manejador propio del índice de
  // curso de Moodle, que intercepta el click y hace preventDefault antes de
  // que llegue acá en fase de bubbling — así el hash ni siquiera cambia hoy.
  document.addEventListener('click', function(e){
    var link = e.target.closest && e.target.closest('a.courseindex-link');
    if (!link) { return; }
    var match = (link.getAttribute('href') || '').match(/^#(module-\d+)$/);
    var entry = match && registry[match[1]];
    if (!entry) { return; } // enlace normal (Avisos, Fórum, aula sin picker...): sigue nativo
    e.preventDefault();
    goToEntry(entry);
  }, true);

  // Red de seguridad: si por lo que sea el click SÍ llegó a cambiar el hash
  // (preventDefault no se disparó a tiempo, o se navegó con el hash ya en
  // la URL), igual se refleja la selección correcta.
  window.addEventListener('hashchange', function(){
    var entry = registry[location.hash.slice(1)];
    if (entry) { goToEntry(entry); }
  });
})();
</script>
<script>
(function(){
  // Carpeta "NeuroCurso": agrupa los 4 cursos nuevos (neuroanat/tenvideo/
  // tenlives/ten2afase) en una sola tarjeta en "Seus módulos" (portada
  // logueada), nada más. Pedido explícito 2026-11-02: en "Meus cursos" el
  // desarrollador prefiere ver los 4 cursos sueltos, cada uno con su propia
  // carátula (antes agrupaba ahí también; se sacó esa parte a propósito,
  // ver abajo). No se toca el agrupamiento real en la base de datos (Moodle
  // sigue listando los 4 cursos recursivo por categoría); esto SOLO
  // reordena el DOM ya renderizado de "Seus módulos". La carpeta lleva a
  // course/index.php?categoryid=5, la página nativa de Moodle que ya lista
  // los cursos de una categoría — no se armó ninguna página nueva a medida.
  var CATEGORY_ID = 5;
  var COURSE_IDS = ['6', '7', '8', '9'];
  var FOLDER_URL = M.cfg.wwwroot + '/course/index.php?categoryid=' + CATEGORY_ID;

  function folderInnerHtml() {
    return '<div class="module-folder-icon">' +
        '<svg viewBox="0 0 48 48" width="34" height="34" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
          '<path d="M6 14a3 3 0 0 1 3-3h9l4 5h17a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V14Z" ' +
          'fill="rgba(255,255,255,.14)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>' +
        '</svg>' +
      '</div>' +
      '<div class="module-folder-title">NeuroCurso</div>' +
      '<div class="module-folder-count">' + COURSE_IDS.length + ' cursos</div>';
  }

  // --- "Seus módulos" (portada logueada): .frontpage-course-list-all > .coursebox[data-courseid] ---
  function applyFrontpage() {
    var container = document.querySelector('.frontpage-course-list-all');
    if (!container) { return; }
    var cards = COURSE_IDS
      .map(function(id){ return container.querySelector('.coursebox[data-courseid="' + id + '"]'); })
      .filter(Boolean);
    if (cards.length < 2) { return; }

    var folder = document.createElement('div');
    folder.className = 'coursebox clearfix module-folder-tile';
    folder.innerHTML = '<a href="' + FOLDER_URL + '" class="module-folder-link">' + folderInnerHtml() + '</a>';
    cards[0].parentNode.insertBefore(folder, cards[0]);
    cards.forEach(function(c){ c.remove(); });
  }

  applyFrontpage();
})();
</script>
<script>
(function(){
  // Banner del módulo + botón "Voltar a Meus cursos" al tope de cada página
  // de Unidade. Los datos (nombre del curso, URL de la carátula) los deja
  // standard_top_of_body_html() en classes/output/core_renderer.php — acá
  // solo se arma el HTML visible e inserta al tope de #region-main. La
  // imagen va como <img> normal (nunca background-image+cover): el pedido
  // fue ver la carátula COMPLETA, sin recortar nada.
  var data = document.getElementById('platform-course-banner-data');
  var regionMain = document.getElementById('region-main');
  if (!data || !regionMain) { return; }

  var fullname = data.getAttribute('data-fullname') || '';
  var image = data.getAttribute('data-image') || '';

  var banner = document.createElement('div');
  banner.className = 'course-page-banner' + (image ? '' : ' no-image');

  var back = document.createElement('a');
  back.className = 'course-page-banner-back';
  back.href = M.cfg.wwwroot + '/my/courses.php';
  back.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
    'xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2.4" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg> Voltar a Meus cursos';
  banner.appendChild(back);

  if (image) {
    var img = document.createElement('img');
    img.className = 'course-page-banner-img';
    img.src = image;
    img.alt = '';
    img.loading = 'eager';
    banner.appendChild(img);
  }

  var title = document.createElement('div');
  title.className = 'course-page-banner-title';
  title.textContent = fullname;
  banner.appendChild(title);

  regionMain.insertBefore(banner, regionMain.firstChild);
})();
</script>
HTML;

set_config('additionalhtmlfooter', $footer);
cli_writeln('OK: additionalhtmlfooter actualizado (footer legal, constelaciones del login, splash y saludo en el hero de la Página Principal para usuarios logueados).');
cli_writeln('Recordá purgar cachés: php admin/cli/purge_caches.php');
