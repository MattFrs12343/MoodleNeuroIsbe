# Fase 5 — Tema y Portada

> Spec: `specs/05-fase-tema.md` · ESD: `docs/06-portada-tema.md`
> Ejecutada 3/4 al 2026-08-31, con identidad visual completa (NeuroIsbe).

**Progreso:** 🟡 75% (3/4) · **Estado:** T5.3 bloqueada por Fase 3/4 (sin cursos reales)

## ▶ Próxima tarea
Solo queda T5.3 (portada con tarjetas), que espera a que exista al menos un módulo real
(SDD-EST-03). Pendiente transversal: confirmación **visual** (Playwright) cuando la
extensión de Chrome esté disponible — todo lo demás se verificó por `curl`/CSS.

---

## T5.1 · Copiar y activar tema hijo (SDD-TEM-01)
Estado: ✅ — ver detalle en `specs/05-fase-tema.md`

## T5.2 · Estilos SCSS (SDD-TEM-02)
Estado: ✅ — identidad visual completa NeuroIsbe (paleta, tipografía Space
Grotesk/IBM Plex, hero con imagen real, firma "sinapse"). Ver el hallazgo crítico sobre
errores SCSS silenciosos en `specs/05-fase-tema.md` y en la skill `boost-theme-custom-global`.

## T5.3 · Portada con tarjetas (SDD-TEM-03)
Estado: ⏸️ BLOQUEADA — sin cambios, espera módulos reales (Fase 3/4)

## T5.4 · Logo, favicon, footer (SDD-TEM-04)
Estado: ✅
- [x] Logo/favicon reales (con 2 bugs de Moodle 4.5.13 resueltos, ver spec)
- [x] Footer con enlaces a Aviso de Privacidade/Termos de Uso
- [ ] **Banner de cookies**: sigue pendiente (Moodle 4.5 no trae uno nativo) — única
      sub-tarea que queda abierta en T5.4

## T5.5 · Asistente "Dr. Alex" + progreso de video (2026-11-07)
Estado: ✅ desplegado y verificado visualmente (Chrome headless + CDP, 1440 y 390 px)
- Overlay de bienvenida a pantalla completa con fondo difuminado y doctor sangrando
  contra el borde; un segundo paso lista los videos pendientes y retoma en el segundo
  exacto (`?resume=<videoId>:<seg>`).
- Progreso sincronizado con la **cuenta de Moodle** (preferencia de usuario, sin
  esquema nuevo) + caché IndexedDB/local; leído de YouTube por `postMessage`.
  Funciona tras logout/login y entre navegadores/dispositivos.
- Barra "Continuar de onde parou" dentro de la página cuando hay un video a medias.
- La **×** (barra y cada ítem del overlay) elimina ese pendiente (tombstone local+servidor,
  sin "resucitar" al sincronizar) para que no vuelva a aparecer al ingresar.
- Archivos: `javascript/asistente.js`, `ajax/progress.php`, `scss/_extra.scss`,
  `pix/asistente-dr-alex.*`, `config.php`, `classes/output/core_renderer.php`,
  `cli/apply_site_config.php`.
- Vista móvil ajustada/pulida (2026-11-07): doctor con `object-fit: cover` y `dvh`;
  card con safe-area y espacio para el botón cerrar; ítems de retomada en overlay con
  `flex-wrap` (sin apretar en 360–390 px); barra en grid sin texto truncado y tap targets
  cómodos. Verificado por CDP (390×844, 360×780) sin overflow.
- Guardado periódico corregido (2026-11-07): YouTube manda `playerState` solo cuando
  cambia, así que el guardado cada 5 s ahora se evalúa con `entry.playerState` en cada
  `infoDelivery` (antes solo guardaba al pausar/terminar). Verificado en harness:
  `localStorage` guarda `position` y `duration` reales.
- Reaparición en cada ingreso (2026-11-07): se quitó la marca de sesión; el renderer
  emite `#platform-assistant-show` en cada carga de la portada y el overlay abre directo
  el paso "Continue de onde você parou" cuando hay videos pendientes (o la bienvenida si
  no hay). Verificado en harness con progreso real guardado.
- Persistencia tras logout/login y **entre dispositivos/navegadores** (2026-11-07):
  Moodle 4.5 limpia `localStorage` al cambiar el estado de login (`core/first.js`).
  El progreso se guarda en **cuenta de Moodle** (preferencia
  `theme_plataforma_video_progress` vía `ajax/progress.php`, merge por
  `videoId`/`updatedAt`) + caché **IndexedDB** local + espejo LS efímero. Así
  sobrevive logout/login y "cambiar de plataforma". Verificado en producción:
  logout+relogin conserva el minuto; con IDB/LS borrados (simulación de otro
  dispositivo) se recupera del servidor y el overlay abre en `resume`.
- Pendiente de confirmación con sesión real del Dr.: el flujo de tracking en un curso
  con videos (el layout/overlay ya se validó con datos mock vía
  `window.platformAssistantPreview('welcome'|'resume'|'bar')`).
