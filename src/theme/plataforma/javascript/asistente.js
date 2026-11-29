/**
 * Asistente "Dr. Alex" + registro de progreso de video.
 *
 * Pedido del desarrollador (2026-11-07):
 *   · Al entrar, el Dr. Alex da la bienvenida con el fondo difuminado.
 *   · Un toque en "Continuar" muestra qué videos quedaron a medias y ofrece
 *     retomarlos exactamente donde el usuario los dejó.
 *   · Si el usuario sale de un video sin terminarlo, la plataforma lo detecta
 *     y le ofrece continuar (barra dentro de la página, no modal).
 *
 * Decisiones confirmadas:
 *   · El progreso se guarda en el navegador (localStorage), no en la BD.
 *   · La bienvenida aparece una vez por sesión, en la Página Principal.
 *   · Accesos directos: continuar video, Meus cursos y último curso.
 *   · Se puede omitir con "Pular por agora" en cada ingreso (no es permanente).
 *   · Textos visibles en pt-BR (regla del proyecto).
 *
 * Sin tocar el core de Moodle. Se carga vía $THEME->javascripts_footer.
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'neuroisbe.videoProgress.v1';
    var MAX_ITEMS = 40;
    var MIN_POSITION = 10;       // segundos mínimos para considerar que empezó
    var COMPLETE_RATIO = 0.95;   // 95% del video => concluido
    var SAVE_EVERY_MS = 5000;    // guardado periódico mientras reproduce

    var body = document.body;
    if (!body) {
        return;
    }

    // Limpieza de la marca vieja (cookie de navegador) que hacía que el
    // asistente apareciera una sola vez; ahora la marca es de sesión Moodle.
    try {
        document.cookie = 'neuroisbe_assistant_seen=; Max-Age=0; path=/; SameSite=Lax';
    } catch (e) {
        // Cookies bloqueadas: no importa, ya no se usa esa marca.
    }

    var isLoggedIn = body.className.indexOf('notloggedin') === -1;
    var greeting = document.getElementById('platform-greeting-data');
    var userName = greeting ? (greeting.textContent || '').replace(/\s+/g, ' ').trim() : '';
    var wwwroot = (window.M && window.M.cfg && window.M.cfg.wwwroot) ? window.M.cfg.wwwroot : location.origin;
    var imageBase = wwwroot + '/theme/plataforma/pix/asistente-dr-alex';
    var imageVersion = '?v=20261107';

    // -----------------------------------------------------------------------
    // Utilidades
    // -----------------------------------------------------------------------

    function pad(n) {
        return n < 10 ? '0' + n : '' + n;
    }

    function fmtTime(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        var h = Math.floor(sec / 3600);
        var m = Math.floor((sec % 3600) / 60);
        var s = sec % 60;
        if (h > 0) {
            return h + ':' + pad(m) + ':' + pad(s);
        }
        return m + ':' + pad(s);
    }

    function videoIdFromSrc(src) {
        var m = (src || '').match(/\/embed\/([^?&/]+)/);
        return m ? m[1] : '';
    }

    // -----------------------------------------------------------------------
    // Almacenamiento persistente
    // -----------------------------------------------------------------------
    // El progreso debe sobrevivir logout/login y funcionar en cualquier
    // navegador/dispositivo ("cambiar de plataforma"). Capas:
    //   1) Servidor (user preference theme_plataforma_video_progress) — fuente
    //      de verdad entre dispositivos; requiere sesión Moodle.
    //   2) IndexedDB — caché local que Moodle NO limpia (core/first.js sí
    //      limpia localStorage al cambiar el estado de login).
    //   3) Caché en memoria + espejo localStorage efímero.
    // En cada carga se hace merge (por videoId, gana el updatedAt más reciente).
    // -----------------------------------------------------------------------

    var IDB_NAME = 'neuroisbe_assistant_db';
    var IDB_STORE = 'kv';
    var SERVER_PREF = 'theme_plataforma_video_progress';
    var storeCache = { videos: {} };
    var storeReadyResolve;
    var storeReady = new Promise(function (resolve) { storeReadyResolve = resolve; });
    var idbDb = null;
    var serverSyncTimer = null;
    var serverSavePending = false;
    // Fallback: nunca bloquear la UI si IDB/servidor tardan o fallan.
    window.setTimeout(function () { storeReadyResolve(); }, 3500);

    function normalizeStore(data) {
        if (!data || typeof data !== 'object') {
            data = {};
        }
        if (!data.videos || typeof data.videos !== 'object') {
            data.videos = {};
        }
        return data;
    }

    function cloneStore(data) {
        try {
            return JSON.parse(JSON.stringify(normalizeStore(data)));
        } catch (e) {
            return { videos: {} };
        }
    }

    function readStoreLS() {
        try {
            var raw = window.localStorage.getItem(STORAGE_KEY);
            return normalizeStore(raw ? JSON.parse(raw) : null);
        } catch (e) {
            return { videos: {} };
        }
    }

    function writeStoreLS(data) {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeStore(data)));
        } catch (e) {
            // localStorage bloqueado: no romper la página.
        }
    }

    function openIDB() {
        return new Promise(function (resolve) {
            if (!window.indexedDB) {
                resolve(null);
                return;
            }
            try {
                var req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = function (ev) {
                    var db = ev.target.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) {
                        db.createObjectStore(IDB_STORE);
                    }
                };
                req.onsuccess = function (ev) { resolve(ev.target.result); };
                req.onerror = function () { resolve(null); };
                req.onblocked = function () { resolve(null); };
            } catch (e) {
                resolve(null);
            }
        });
    }

    function idbGet(db) {
        return new Promise(function (resolve) {
            try {
                var tx = db.transaction(IDB_STORE, 'readonly');
                var req = tx.objectStore(IDB_STORE).get(STORAGE_KEY);
                req.onsuccess = function () { resolve({ ok: true, value: req.result || null }); };
                req.onerror = function () { resolve({ ok: false, value: null }); };
            } catch (e) {
                resolve({ ok: false, value: null });
            }
        });
    }

    function idbPut(db, data) {
        return new Promise(function (resolve) {
            try {
                var tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).put(cloneStore(data), STORAGE_KEY);
                tx.oncomplete = function () { resolve(true); };
                tx.onerror = function () { resolve(false); };
                tx.onabort = function () { resolve(false); };
            } catch (e) {
                resolve(false);
            }
        });
    }

    function serverUrl() {
        var sesskey = (window.M && M.cfg && M.cfg.sesskey) ? M.cfg.sesskey : '';
        var base = (window.M && M.cfg && M.cfg.wwwroot) ? M.cfg.wwwroot : wwwroot;
        if (!sesskey || !base) {
            return '';
        }
        return base + '/theme/plataforma/ajax/progress.php?sesskey=' + encodeURIComponent(sesskey);
    }

    function withTimeout(promise, ms) {
        return new Promise(function (resolve) {
            var done = false;
            var t = window.setTimeout(function () {
                if (!done) { done = true; resolve(null); }
            }, ms);
            Promise.resolve(promise).then(function (v) {
                if (!done) { done = true; window.clearTimeout(t); resolve(v); }
            }).catch(function () {
                if (!done) { done = true; window.clearTimeout(t); resolve(null); }
            });
        });
    }

    function serverGet() {
        var url = serverUrl();
        if (!url || !window.fetch) {
            return Promise.resolve(null);
        }
        return withTimeout(fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
            if (!r || !r.ok) { return null; }
            return r.json();
        }).then(function (json) {
            return (json && json.ok && json.store) ? normalizeStore(json.store) : null;
        }), 4000).catch(function () { return null; });
    }

    function serverPush(data) {
        var url = serverUrl();
        if (!url) {
            return Promise.resolve(null);
        }
        var body = JSON.stringify(normalizeStore(data));
        if (window.fetch) {
            return withTimeout(fetch(url, {
                method: 'POST',
                credentials: 'same-origin',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: body
            }).then(function (r) {
                if (!r || !r.ok) { return null; }
                return r.json();
            }).then(function (json) {
                return (json && json.ok && json.store) ? normalizeStore(json.store) : null;
            }), 5000).catch(function () { return null; });
        }
        return Promise.resolve(null);
    }

    function serverPushBeacon() {
        // Flush best-effort al salir (pagehide/beforeunload). sendBeacon no
        // permite headers custom, pero el endpoint lee sesskey por querystring.
        try {
            var url = serverUrl();
            if (!url || !navigator.sendBeacon || !serverSavePending) {
                return;
            }
            var blob = new Blob([JSON.stringify(normalizeStore(storeCache))], { type: 'application/json' });
            if (navigator.sendBeacon(url, blob)) {
                serverSavePending = false;
            }
        } catch (e) {
            // Best-effort.
        }
    }

    function scheduleServerSave() {
        if (!serverUrl()) {
            return;
        }
        serverSavePending = true;
        if (serverSyncTimer) {
            window.clearTimeout(serverSyncTimer);
        }
        serverSyncTimer = window.setTimeout(function () {
            serverSyncTimer = null;
            var snapshot = cloneStore(storeCache);
            serverPush(snapshot).then(function (serverStore) {
                serverSavePending = false;
                if (!serverStore) {
                    return;
                }
                // El servidor puede traer datos de otro dispositivo: merge y
                // persiste localmente si cambió algo.
                var merged = mergeStores(storeCache, serverStore);
                pruneStore(merged);
                storeCache = merged;
                writeStoreLS(storeCache);
                if (idbDb) { idbPut(idbDb, storeCache); }
            });
        }, 8000);
    }

    function mergeStores(primary, secondary) {
        // Une dos stores por videoId conservando el updatedAt más reciente.
        // Soporta "tombstones" ({deleted:true, updatedAt}) para que una
        // eliminación (×) se propague entre dispositivos y no resucite al
        // sincronizar con el servidor.
        var out = { videos: {}, lastCourse: null };
        var a = normalizeStore(primary);
        var b = normalizeStore(secondary);
        var ids = {};
        Object.keys(a.videos).forEach(function (k) { ids[k] = true; });
        Object.keys(b.videos).forEach(function (k) { ids[k] = true; });
        Object.keys(ids).forEach(function (k) {
            var va = a.videos[k];
            var vb = b.videos[k];
            if (va && vb) {
                out.videos[k] = ((va.updatedAt || 0) >= (vb.updatedAt || 0)) ? va : vb;
            } else {
                out.videos[k] = va || vb;
            }
        });
        var la = a.lastCourse, lb = b.lastCourse;
        out.lastCourse = (la && lb) ? (((la.updatedAt || 0) >= (lb.updatedAt || 0)) ? la : lb) : (la || lb || undefined);
        return out;
    }

    (function initStore() {
        openIDB().then(function (db) {
            idbDb = db;
            var fromLs = readStoreLS();
            var readPromise = db ? idbGet(db) : Promise.resolve({ ok: false, value: null });
            return readPromise.then(function (idbResult) {
                var idbOk = !!(idbResult && idbResult.ok);
                var persisted = (idbResult && idbResult.ok) ? idbResult.value : null;
                // Si la lectura de IDB falló, NO se pisa IDB: podría haber datos
                // que no pudimos leer. El servidor sigue siendo consultado.
                var localBase = idbOk ? mergeStores(persisted, fromLs) : mergeStores(null, fromLs);
                localBase = mergeStores(localBase, storeCache);
                pruneStore(localBase);
                storeCache = localBase;

                // Sincroniza con el servidor (cross-device). Timeout corto para no
                // bloquear la UI; si falla, queda el caché local.
                return withTimeout(serverGet(), 3500).then(function (serverStore) {
                    var merged = storeCache;
                    if (serverStore) {
                        merged = mergeStores(storeCache, serverStore);
                        pruneStore(merged);
                        storeCache = merged;
                        // Si el dispositivo local tenía algo que el servidor no,
                        // empuja el merge para que otros dispositivos lo vean.
                        if (JSON.stringify(merged) !== JSON.stringify(normalizeStore(serverStore))) {
                            serverPush(merged);
                        }
                    }
                    if (db && (idbOk || serverStore)) {
                        idbPut(db, storeCache);
                    }
                    writeStoreLS(storeCache);
                });
            });
        }).catch(function () {
            try { storeCache = readStoreLS(); } catch (e) {}
        }).then(function () {
            storeReadyResolve();
        });
    })();

    function readStore() {
        return normalizeStore(storeCache);
    }

    function pruneStore(data) {
        var ids = Object.keys(data.videos);
        if (ids.length <= MAX_ITEMS) {
            return;
        }
        ids.sort(function (a, b) {
            return (data.videos[a].updatedAt || 0) - (data.videos[b].updatedAt || 0);
        });
        while (ids.length > MAX_ITEMS) {
            delete data.videos[ids.shift()];
        }
    }

    function removeVideoProgress(videoId) {
        if (!videoId) {
            return;
        }
        var data = readStore();
        // Tombstone (no `delete` a secas): así el merge con el servidor no
        // resucita el video eliminado desde otro dispositivo/caché.
        data.videos[videoId] = { videoId: videoId, deleted: true, updatedAt: Date.now() };
        writeStore(data);
    }

    function writeStore(data) {
        try {
            pruneStore(data);
            storeCache = normalizeStore(data);
            // Espejo LS (rápido, mismo origen) + persistencia real en IDB.
            writeStoreLS(storeCache);
            if (idbDb) {
                idbPut(idbDb, storeCache);
            }
            scheduleServerSave();
        } catch (e) {
            // No romper la página ante errores de almacenamiento.
        }
    }

    function resumeTarget() {
        try {
            var raw = new URLSearchParams(location.search).get('resume');
            if (!raw) {
                return null;
            }
            var parts = raw.split(':');
            var secs = parseInt(parts[1], 10);
            if (!parts[0] || isNaN(secs)) {
                return null;
            }
            return { videoId: parts[0], seconds: Math.max(0, secs) };
        } catch (e) {
            return null;
        }
    }

    function playerUrl(src, videoId) {
        try {
            var u = new URL(src, location.href);
            u.searchParams.set('enablejsapi', '1');
            u.searchParams.set('origin', location.origin);
            var target = resumeTarget();
            if (target && target.videoId === videoId) {
                u.searchParams.set('start', String(target.seconds));
            }
            return u.toString();
        } catch (e) {
            return src;
        }
    }

    function basePageUrl() {
        try {
            var u = new URL(location.href);
            u.hash = '';
            u.searchParams.delete('resume');
            return u.toString();
        } catch (e) {
            return location.origin + location.pathname;
        }
    }

    function courseInfo() {
        var banner = document.getElementById('platform-course-banner-data');
        if (banner) {
            return {
                id: banner.getAttribute('data-courseid') || '',
                name: banner.getAttribute('data-fullname') || ''
            };
        }
        var m = body.className.match(/\bcourse-(\d+)\b/);
        return { id: m ? m[1] : '', name: '' };
    }

    function iframeMeta(iframe) {
        var picker = iframe.closest ? iframe.closest('.aula-picker-player') : null;
        if (picker) {
            var pickerTitle = picker.querySelector('.aula-picker-title');
            return {
                title: (iframe.getAttribute('data-title') || (pickerTitle ? pickerTitle.textContent : '') || '')
                    .replace(/\s+/g, ' ').trim(),
                cmid: iframe.getAttribute('data-module-id') || ''
            };
        }
        var card = iframe.closest ? iframe.closest('.aula-card') : null;
        if (card) {
            var cardTitle = card.querySelector('.card-title');
            var wrap = card.closest('[id^="module-"]');
            return {
                title: (cardTitle ? cardTitle.textContent : '').replace(/\s+/g, ' ').trim(),
                cmid: wrap ? wrap.id : ''
            };
        }
        return {
            title: (iframe.getAttribute('title') || '').replace(/\s+/g, ' ').trim(),
            cmid: ''
        };
    }

    function progressPct(item) {
        if (!item.duration || item.duration <= 0) {
            return 0;
        }
        return Math.max(0, Math.min(100, Math.round((item.position / item.duration) * 100)));
    }

    function resumeUrl(item) {
        try {
            var u = new URL(item.url || location.href);
            u.searchParams.set('resume', item.videoId + ':' + Math.max(0, Math.floor(item.position)));
            if (item.cmid) {
                u.hash = item.cmid;
            }
            return u.toString();
        } catch (e) {
            return item.url || location.href;
        }
    }

    function pendingItems() {
        var data = readStore();
        var out = [];
        var ids = Object.keys(data.videos);
        for (var i = 0; i < ids.length; i++) {
            var item = data.videos[ids[i]];
            if (!item || item.deleted || item.completed) {
                continue;
            }
            if (!item.position || item.position < MIN_POSITION) {
                continue;
            }
            if (item.duration > 0 && item.position / item.duration >= COMPLETE_RATIO) {
                continue;
            }
            out.push(item);
        }
        out.sort(function (a, b) {
            return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
        return out;
    }

    // -----------------------------------------------------------------------
    // Registro de progreso de video
    // -----------------------------------------------------------------------

    var tracked = [];
    var resumeCleared = false;

    function findEntry(iframe) {
        for (var i = 0; i < tracked.length; i++) {
            if (tracked[i].iframe === iframe) {
                return tracked[i];
            }
        }
        return null;
    }

    function findEntryBySource(source) {
        for (var i = 0; i < tracked.length; i++) {
            if (tracked[i].iframe.contentWindow === source) {
                return tracked[i];
            }
        }
        return null;
    }

    function findEntryById(id) {
        for (var i = 0; i < tracked.length; i++) {
            if (tracked[i].id === id) {
                return tracked[i];
            }
        }
        return null;
    }

    function findEntryByVideoId(videoId) {
        for (var i = 0; i < tracked.length; i++) {
            if (tracked[i].videoId === videoId) {
                return tracked[i];
            }
        }
        return null;
    }

    function ensurePlayerParams(iframe) {
        var src = iframe.getAttribute('src') || '';
        var vid = videoIdFromSrc(src);
        if (!vid) {
            return;
        }
        var target = resumeTarget();
        var needsParams = src.indexOf('enablejsapi=') === -1 || src.indexOf('origin=') === -1;
        var needsStart = target && target.videoId === vid && src.indexOf('start=') === -1;
        if (needsParams || needsStart) {
            iframe.setAttribute('src', playerUrl(src, vid));
        }
    }

    function sendListening(entry) {
        try {
            if (!entry.iframe.contentWindow) {
                return;
            }
            entry.iframe.contentWindow.postMessage(JSON.stringify({
                event: 'listening',
                id: entry.id,
                channel: 'widget'
            }), '*');
        } catch (e) {
            // El iframe todavía no está listo: se reintenta por timeout/load.
        }
    }

    function subscribe(entry) {
        if (!entry.id) {
            entry.id = 'platform-player-' + Math.random().toString(36).slice(2);
        }
        sendListening(entry);
        window.setTimeout(function () { sendListening(entry); }, 700);
        window.setTimeout(function () { sendListening(entry); }, 1800);
        window.setTimeout(function () { sendListening(entry); }, 4000);
        if (!entry.hasLoadListener) {
            entry.hasLoadListener = true;
            entry.iframe.addEventListener('load', function () {
                sendListening(entry);
                window.setTimeout(function () { sendListening(entry); }, 900);
            });
        }
    }

    function track(iframe) {
        if (!iframe || iframe.tagName !== 'IFRAME') {
            return;
        }
        var src = iframe.getAttribute('src') || '';
        var vid = videoIdFromSrc(src);
        if (!vid) {
            return;
        }
        ensurePlayerParams(iframe);
        src = iframe.getAttribute('src') || '';
        vid = videoIdFromSrc(src) || vid;

        var existing = findEntry(iframe);
        if (existing) {
            // El selector de aulas reutiliza UN solo iframe para todas las
            // aulas de la unidad: al cambiar de video hay que descartar el
            // tiempo/duración del anterior, o el guardado periódico asociaría
            // el minuto viejo al video nuevo antes de que llegue su primer
            // infoDelivery.
            if (existing.videoId !== vid) {
                existing.videoId = vid;
                existing.currentTime = 0;
                existing.duration = 0;
                existing.playerState = -1;
                existing.lastSave = 0;
                existing.id = '';
            }
            subscribe(existing);
            return;
        }

        var entry = {
            iframe: iframe,
            id: '',
            videoId: vid,
            currentTime: 0,
            duration: 0,
            playerState: -1,
            lastSave: 0,
            hasLoadListener: false
        };
        tracked.push(entry);
        subscribe(entry);
    }

    function scanIframes() {
        var iframes = document.querySelectorAll('.aula-video iframe');
        for (var i = 0; i < iframes.length; i++) {
            track(iframes[i]);
        }
    }

    function watchIframes() {
        if (!window.MutationObserver) {
            return;
        }
        var observer = new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                if (m.type === 'attributes' && m.attributeName === 'src') {
                    track(m.target);
                    continue;
                }
                if (m.type === 'childList' && m.addedNodes) {
                    for (var j = 0; j < m.addedNodes.length; j++) {
                        var node = m.addedNodes[j];
                        if (node.nodeType !== 1) {
                            continue;
                        }
                        if (node.matches && node.matches('.aula-video iframe')) {
                            track(node);
                        } else if (node.querySelectorAll) {
                            var inner = node.querySelectorAll('.aula-video iframe');
                            for (var k = 0; k < inner.length; k++) {
                                track(inner[k]);
                            }
                        }
                    }
                }
            }
        });
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['src']
        });
    }

    function saveEntry(entry, ended) {
        if (!entry || !entry.videoId) {
            return;
        }
        var position = entry.currentTime || 0;
        var duration = entry.duration || 0;
        if (!ended && position < MIN_POSITION) {
            return;
        }

        var meta = iframeMeta(entry.iframe);
        var course = courseInfo();
        var completed = !!ended ||
            (duration > 0 && (position >= duration - 5 || position / duration >= COMPLETE_RATIO));

        var data = readStore();
        var prev = data.videos[entry.videoId] || {};
        data.videos[entry.videoId] = {
            videoId: entry.videoId,
            title: meta.title || prev.title || '',
            cmid: meta.cmid || prev.cmid || '',
            courseId: course.id || prev.courseId || '',
            courseName: course.name || prev.courseName || '',
            url: basePageUrl(),
            position: Math.max(0, Math.floor(position)),
            duration: Math.max(0, Math.floor(duration)),
            completed: completed,
            updatedAt: Date.now()
        };
        writeStore(data);
        entry.lastSave = Date.now();
    }

    function saveAll() {
        for (var i = 0; i < tracked.length; i++) {
            saveEntry(tracked[i], false);
        }
        serverPushBeacon();
    }

    function clearResumeParam() {
        if (resumeCleared || !resumeTarget()) {
            return;
        }
        resumeCleared = true;
        try {
            var u = new URL(location.href);
            u.searchParams.delete('resume');
            history.replaceState(null, '', u.pathname + u.search + u.hash);
        } catch (e) {
            // Navegador viejo: se deja la URL como está, no es crítico.
        }
    }

    function sendCommand(entry, func, args) {
        try {
            entry.iframe.contentWindow.postMessage(JSON.stringify({
                event: 'command',
                func: func,
                args: args || [],
                id: entry.id,
                channel: 'widget'
            }), '*');
        } catch (e) {
            // Si falla, el enlace de respaldo navega a la URL de retomar.
        }
    }

    window.addEventListener('message', function (event) {
        var data = event.data;
        if (!data) {
            return;
        }
        if (typeof data === 'string') {
            try {
                data = JSON.parse(data);
            } catch (e) {
                return;
            }
        }
        if (!data || data.event !== 'infoDelivery' || !data.info) {
            return;
        }

        var entry = findEntryBySource(event.source) || findEntryById(data.id);
        if (!entry) {
            return;
        }

        var info = data.info;
        if (typeof info.currentTime === 'number') {
            entry.currentTime = info.currentTime;
        }
        if (typeof info.duration === 'number' && info.duration > 0) {
            entry.duration = info.duration;
        }
        if (typeof info.playerState === 'number') {
            entry.playerState = info.playerState;
            if (info.playerState === 0) {
                saveEntry(entry, true);
            } else if (info.playerState === 2) {
                saveEntry(entry, false);
            }
        }
        // YouTube manda playerState SOLO cuando cambia; los infoDelivery
        // periódicos traen currentTime sin playerState. Por eso el guardado
        // cada 5s debe mirar el estado ya guardado en `entry`, no
        // `info.playerState` (si no, solo se guardaba al pausar o terminar).
        if (entry.playerState === 1 && Date.now() - entry.lastSave > SAVE_EVERY_MS) {
            saveEntry(entry, false);
        }

        if (entry.playerState === 1) {
            clearResumeParam();
        }
    }, false);

    function initTracking() {
        scanIframes();
        watchIframes();
        document.addEventListener('platform:aula-selected', function (event) {
            var iframe = event.detail && event.detail.iframe;
            if (!iframe) {
                return;
            }
            track(iframe);
            var entry = findEntry(iframe);
            if (entry) {
                entry.videoId = videoIdFromSrc(iframe.getAttribute('src') || '') || entry.videoId;
                subscribe(entry);
            }
        });
        window.addEventListener('pagehide', saveAll);
        window.addEventListener('beforeunload', saveAll);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') {
                saveAll();
            }
        });
    }

    // -----------------------------------------------------------------------
    // Último curso
    // -----------------------------------------------------------------------

    function rememberLastCourse() {
        var course = courseInfo();
        if (!course.id && !course.name) {
            return;
        }
        if (course.id === '1') {
            return; // curso sitio, no es un curso real
        }
        var data = readStore();
        data.lastCourse = {
            id: course.id,
            name: course.name || (data.lastCourse ? data.lastCourse.name : ''),
            url: course.id ? (wwwroot + '/course/view.php?id=' + course.id) : basePageUrl(),
            updatedAt: Date.now()
        };
        writeStore(data);
    }

    // -----------------------------------------------------------------------
    // Asistente (bienvenida + retomar)
    // -----------------------------------------------------------------------

    var overlay = null;
    var lastFocus = null;
    var previewMode = false;
    var previewData = [
        {
            videoId: 'demo-aula-3',
            title: 'Aula 03 — Medula Espinal',
            courseName: 'Neuroanatomia e Diagnóstico Topográfico',
            position: 754,
            duration: 2700,
            completed: false,
            updatedAt: Date.now(),
            cmid: 'module-1',
            url: location.href
        },
        {
            videoId: 'demo-aula-7',
            title: 'Aula 07 — Nervos Cranianos',
            courseName: 'Neuroanatomia e Diagnóstico Topográfico',
            position: 312,
            duration: 1980,
            completed: false,
            updatedAt: Date.now() - 1000,
            cmid: 'module-2',
            url: location.href
        }
    ];

    function buildPendingItem(item) {
        var li = document.createElement('li');
        li.className = 'platform-assistant-item';

        var a = document.createElement('a');
        a.className = 'platform-assistant-item-link';
        a.href = resumeUrl(item);

        var bodyEl = document.createElement('span');
        bodyEl.className = 'platform-assistant-item-body';

        var title = document.createElement('span');
        title.className = 'platform-assistant-item-title';
        title.textContent = item.title || 'Vídeo da aula';

        var meta = document.createElement('span');
        meta.className = 'platform-assistant-item-meta';
        var courseName = item.courseName || 'Seus estudos';
        meta.textContent = courseName + ' · Parou em ' + fmtTime(item.position) +
            (item.duration ? ' de ' + fmtTime(item.duration) : '');

        var bar = document.createElement('span');
        bar.className = 'platform-assistant-item-progress';
        var fill = document.createElement('span');
        fill.style.width = progressPct(item) + '%';
        bar.appendChild(fill);

        bodyEl.appendChild(title);
        bodyEl.appendChild(meta);
        bodyEl.appendChild(bar);

        var cta = document.createElement('span');
        cta.className = 'platform-assistant-item-cta';
        cta.textContent = 'Continuar';

        a.appendChild(bodyEl);
        a.appendChild(cta);
        li.appendChild(a);

        // "x" por video: quita este pendiente (local + cuenta Moodle) para que
        // el Dr. no vuelva a sugerirlo al ingresar de nuevo.
        var removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'platform-assistant-item-remove';
        removeBtn.setAttribute('aria-label', 'Remover esta recomendação');
        removeBtn.title = 'Remover';
        removeBtn.innerHTML = '&times;';
        removeBtn.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            removeVideoProgress(item.videoId);
            renderResume();
            showResumeBar();
        });
        li.appendChild(removeBtn);

        return li;
    }

    function renderResume() {
        var items = previewMode ? previewData : pendingItems();
        var list = overlay.querySelector('[data-assistant-list]');
        var empty = overlay.querySelector('[data-assistant-empty]');
        var text = overlay.querySelector('[data-assistant-resume-text]');
        list.innerHTML = '';

        if (!items.length) {
            empty.hidden = false;
            text.hidden = true;
        } else {
            empty.hidden = true;
            text.hidden = false;
            var top = items.slice(0, 3);
            for (var i = 0; i < top.length; i++) {
                list.appendChild(buildPendingItem(top[i]));
            }
        }

        var data = readStore();
        var last = overlay.querySelector('[data-assistant-last]');
        if (last) {
            if (data.lastCourse && data.lastCourse.url) {
                last.hidden = false;
                last.href = data.lastCourse.url;
                last.textContent = data.lastCourse.name ?
                    ('Último curso: ' + data.lastCourse.name) : 'Último curso';
            } else {
                last.hidden = true;
            }
        }
    }

    function focusablesInCard() {
        var card = overlay.querySelector('.platform-assistant-card');
        var all = card.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
        var out = [];
        for (var i = 0; i < all.length; i++) {
            if (all[i].offsetParent !== null) {
                out.push(all[i]);
            }
        }
        return out;
    }

    function onKeyDown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeAssistant();
            return;
        }
        if (event.key !== 'Tab') {
            return;
        }
        var focusables = focusablesInCard();
        if (!focusables.length) {
            return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function showStep(step) {
        var steps = overlay.querySelectorAll('[data-assistant-step]');
        for (var i = 0; i < steps.length; i++) {
            steps[i].hidden = steps[i].getAttribute('data-assistant-step') !== step;
        }
        if (step === 'resume') {
            renderResume();
        }
        var selector = '[data-assistant-step="' + step + '"] ';
        var focusTarget = overlay.querySelector(selector + '.btn') ||
            overlay.querySelector(selector + '.platform-assistant-item-link') ||
            overlay.querySelector(selector + '.platform-assistant-shortcut') ||
            overlay.querySelector('.platform-assistant-close');
        if (focusTarget) {
            window.setTimeout(function () { focusTarget.focus(); }, 60);
        }
    }

    function closeAssistant() {
        if (!overlay || overlay.hidden) {
            return;
        }
        overlay.hidden = true;
        document.documentElement.classList.remove('platform-assistant-open');
        body.classList.remove('platform-assistant-open');
        document.removeEventListener('keydown', onKeyDown, true);
        if (lastFocus && lastFocus.focus) {
            lastFocus.focus();
        }
    }

    function openAssistant(step) {
        ensureOverlay();
        if (overlay.hidden) {
            lastFocus = document.activeElement;
            overlay.hidden = false;
            document.documentElement.classList.add('platform-assistant-open');
            body.classList.add('platform-assistant-open');
            document.addEventListener('keydown', onKeyDown, true);
        }
        showStep(step || 'welcome');
    }

    function ensureOverlay() {
        if (overlay) {
            return overlay;
        }

        overlay = document.createElement('div');
        overlay.className = 'platform-assistant';
        overlay.id = 'platform-assistant';
        overlay.hidden = true;
        overlay.innerHTML = '' +
            '<div class="platform-assistant-backdrop" data-assistant-close="1"></div>' +
            '<div class="platform-assistant-stage">' +
                '<picture class="platform-assistant-doctor" aria-hidden="true">' +
                    '<source type="image/webp" srcset="' + imageBase + '.webp' + imageVersion + '">' +
                    '<img src="' + imageBase + '.png' + imageVersion + '" alt="">' +
                '</picture>' +
                '<div class="platform-assistant-card" role="dialog" aria-modal="true" aria-label="Assistente Dr. Alex">' +
                    '<button type="button" class="platform-assistant-close" data-assistant-close="1" aria-label="Fechar assistente">&times;</button>' +
                    '<div class="platform-assistant-step" data-assistant-step="welcome">' +
                        '<p class="platform-assistant-eyebrow">Seu assistente de estudos</p>' +
                        '<h2 class="platform-assistant-title">Olá<span class="platform-assistant-name"></span>! Eu sou o Dr. Alex.</h2>' +
                        '<p class="platform-assistant-text">Que bom ter você de volta. Vou te ajudar a continuar de onde você parou e a encontrar seus cursos rapidinho.</p>' +
                        '<button type="button" class="btn btn-primary platform-assistant-primary" data-assistant-next="1">Continuar</button>' +
                        '<button type="button" class="platform-assistant-skip" data-assistant-close="1">Pular por agora</button>' +
                    '</div>' +
                    '<div class="platform-assistant-step" data-assistant-step="resume" hidden>' +
                        '<p class="platform-assistant-eyebrow">Vamos retomar</p>' +
                        '<h2 class="platform-assistant-title">Continue de onde você parou</h2>' +
                        '<p class="platform-assistant-text" data-assistant-resume-text>Você estava assistindo:</p>' +
                        '<ul class="platform-assistant-list" data-assistant-list></ul>' +
                        '<p class="platform-assistant-empty" data-assistant-empty hidden>Você ainda não começou nenhum vídeo. Por onde quer começar?</p>' +
                        '<div class="platform-assistant-shortcuts">' +
                            '<a class="platform-assistant-shortcut" href="' + wwwroot + '/my/courses.php">Meus cursos</a>' +
                            '<a class="platform-assistant-shortcut" data-assistant-last hidden></a>' +
                        '</div>' +
                        '<button type="button" class="platform-assistant-skip" data-assistant-close="1">Fechar</button>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.body.appendChild(overlay);

        var nameEl = overlay.querySelector('.platform-assistant-name');
        if (nameEl) {
            nameEl.textContent = userName ? ', ' + userName : '';
        }

        overlay.addEventListener('click', function (event) {
            var close = event.target.closest ? event.target.closest('[data-assistant-close]') : null;
            if (close) {
                closeAssistant();
                return;
            }
            var next = event.target.closest ? event.target.closest('[data-assistant-next]') : null;
            if (next) {
                showStep('resume');
            }
        });

        return overlay;
    }

    // -----------------------------------------------------------------------
    // Barra "continuar de onde parou" (dentro del flujo de la página)
    // -----------------------------------------------------------------------

    function buildAvatar() {
        var wrap = document.createElement('span');
        wrap.className = 'platform-resume-bar-avatar';
        var picture = document.createElement('picture');
        var source = document.createElement('source');
        source.type = 'image/webp';
        source.srcset = imageBase + '.webp' + imageVersion;
        var img = document.createElement('img');
        img.src = imageBase + '.png' + imageVersion;
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        picture.appendChild(source);
        picture.appendChild(img);
        wrap.appendChild(picture);
        return wrap;
    }

    function showResumeBar() {
        var className = body.className;
        var isCourse = className.indexOf('pagelayout-course') !== -1;
        var allowed = className.indexOf('pagelayout-frontpage') !== -1 ||
            isCourse ||
            className.indexOf('pagelayout-mycourses') !== -1;
        if (!allowed) {
            return;
        }
        // En una página de curso sin reproductor de video (p. ej. la vista
        // general con el listado de secciones), no tiene sentido recomendar
        // "continuar" un video aquí: evita mostrar la barra en módulos/vistas
        // donde no hay videos.
        if (isCourse && !document.querySelector('.aula-video, .aula-picker')) {
            return;
        }

        var items = previewMode ? previewData : pendingItems();
        if (!items.length) {
            return;
        }

        var course = courseInfo();
        // En la Página Principal el body trae course-1 (curso sitio): no es un
        // curso real, así que no hay que filtrar por él — se muestra el video
        // pendiente más reciente de cualquier curso.
        if (course.id === '1') {
            course = { id: '', name: '' };
        }
        var filtered = items;
        if (!previewMode) {
            if (course.id) {
                filtered = items.filter(function (item) {
                    return String(item.courseId) === String(course.id);
                });
            } else if (course.name) {
                filtered = items.filter(function (item) {
                    return item.courseName === course.name;
                });
            }
            if ((course.id || course.name) && !filtered.length) {
                return;
            }
        }

        var item = filtered[0];
        if (overlay && !overlay.hidden) {
            return;
        }

        var existing = document.querySelector('.platform-resume-bar');
        if (existing) {
            existing.parentNode.removeChild(existing);
        }

        var bar = document.createElement('div');
        bar.className = 'platform-resume-bar';
        bar.setAttribute('role', 'status');

        bar.appendChild(buildAvatar());

        var text = document.createElement('span');
        text.className = 'platform-resume-bar-text';

        var title = document.createElement('span');
        title.className = 'platform-resume-bar-title';
        title.textContent = 'Continuar de onde parou';

        var meta = document.createElement('span');
        meta.className = 'platform-resume-bar-meta';

        // En móvil el nombre del curso se oculta por CSS (deja solo aula +
        // minuto, que es lo que importa para retomar y entra sin cortarse).
        var metaCourse = document.createElement('span');
        metaCourse.className = 'platform-resume-bar-course';
        metaCourse.textContent = (item.courseName || 'Seus estudos') + ' · ';

        var metaVideo = document.createElement('span');
        metaVideo.className = 'platform-resume-bar-video';
        metaVideo.textContent = (item.title || 'Vídeo da aula') + ' · ';

        var metaTime = document.createElement('span');
        metaTime.className = 'platform-resume-bar-time';
        metaTime.textContent = fmtTime(item.position) +
            (item.duration ? ' de ' + fmtTime(item.duration) : '');

        meta.appendChild(metaCourse);
        meta.appendChild(metaVideo);
        meta.appendChild(metaTime);

        text.appendChild(title);
        text.appendChild(meta);
        bar.appendChild(text);

        var cta = document.createElement('a');
        cta.className = 'platform-resume-bar-cta';
        cta.href = resumeUrl(item);
        cta.textContent = 'Continuar';
        cta.addEventListener('click', function (event) {
            var entry = findEntryByVideoId(item.videoId);
            if (entry && entry.id) {
                event.preventDefault();
                entry.iframe.scrollIntoView({ behavior: 'smooth', block: 'center' });
                sendCommand(entry, 'seekTo', [item.position, true]);
                sendCommand(entry, 'playVideo', []);
                bar.parentNode.removeChild(bar);
            }
            // Si no está en esta página, el href navega a la URL de retomar.
        });
        bar.appendChild(cta);

        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'platform-resume-bar-close';
        close.setAttribute('aria-label', 'Fechar aviso');
        close.innerHTML = '&times;';
        close.addEventListener('click', function () {
            // "x" = no quiero ver esta recomendación: elimina el progreso de
            // este video (local + cuenta Moodle) para que no vuelva a aparecer.
            removeVideoProgress(item.videoId);
            if (bar.parentNode) {
                bar.parentNode.removeChild(bar);
            }
        });
        bar.appendChild(close);

        var main = document.getElementById('region-main');
        var hero = document.querySelector('.hero');
        var banner = document.querySelector('.course-page-banner');
        if (className.indexOf('pagelayout-frontpage') !== -1 && hero && hero.parentNode) {
            hero.parentNode.insertBefore(bar, hero.nextSibling);
        } else if (main && banner && banner.parentNode === main) {
            // En páginas de curso el banner ya está al tope de #region-main
            // (lo inserta el script de additionalhtmlfooter): la barra va
            // justo debajo para no taparlo.
            main.insertBefore(bar, banner.nextSibling);
        } else if (main) {
            main.insertBefore(bar, main.firstChild);
        }
    }

    // -----------------------------------------------------------------------
    // Init
    // -----------------------------------------------------------------------

    function afterLoad(fn) {
        if (document.readyState === 'complete') {
            window.setTimeout(fn, 600);
        } else {
            window.addEventListener('load', function () {
                window.setTimeout(fn, 600);
            });
        }
    }

    /**
     * Solo para verificación visual (consola / Chrome headless). No se usa en
     * el flujo real; permite previsualizar el asistente incluso sin sesión.
     */
    window.platformAssistantPreview = function (step) {
        previewMode = true;
        if (step === 'bar') {
            closeAssistant();
            showResumeBar();
            return;
        }
        ensureOverlay();
        openAssistant(step === 'resume' ? 'resume' : 'welcome');
    };

    if (!isLoggedIn || !greeting) {
        return;
    }

    initTracking();

    afterLoad(function () {
        // Espera a que el progreso se haya cargado de IndexedDB (Moodle limpia
        // localStorage al cambiar el estado de login, así que IDB es la fuente
        // de verdad para sobrevivir a logout/login). Si IDB tarda, el timeout
        // de storeReady evita bloquear la UI.
        storeReady.then(function () {
            rememberLastCourse();
            var isFrontpage = body.classList.contains('pagelayout-frontpage');
            // El renderer (classes/output/core_renderer.php) emite este span en
            // CADA carga de la Página Principal para usuarios autenticados. Así el
            // Dr. Alex vuelve a aparecer cada vez que el usuario entra a la
            // plataforma, haya iniciado sesión de nuevo o no. Si hay videos a
            // medias, abre directo la recomendación "continuar de onde parou".
            var showAssistant = document.getElementById('platform-assistant-show');
            if (isFrontpage && showAssistant) {
                openAssistant(pendingItems().length ? 'resume' : 'welcome');
            } else {
                showResumeBar();
            }
        });
    });
})();
