---
name: importar-contenido
description: Contrato del plugin local_importcontenido y su script CLI (formato del CSV, tipos de recurso, --dryrun, verificación SQL). Usar al ejecutar o modificar src/local/importcontenido.
---

# Contrato de `local_importcontenido`

> Fuente: `src/local/importcontenido/`. Referencia: `specs/04-fase-carga.md` (SDD-CAR-01).

## Formato del CSV (`lista.csv`)
Separador `;`, UTF-8 con BOM. Cabecera obligatoria:
```
modulo_shortname;modulo_fullname;modulo_summary;unidad_n;unidad_nombre;
tipo_recurso;nombre_recurso;descripcion;url_embed;url_dropbox;archivo_relativo
```
Plantilla de ejemplo (las 6 filas tipo): `specs/plantillas/lista_ejemplo.csv`.

`tipo_recurso` ∈ `video_embed | video_dropbox | video_label | audio_mp3 | doc_pdf | doc_docx | doc_pptx | doc_txt`.
Para `audio_mp3`/`doc_*` es obligatorio `archivo_relativo` (ruta existente en disco).

`doc_pptx` (añadido 2026-11-18, lote `neuropatia`): mismo `add_file_resource()` genérico que
`doc_pdf`/`doc_docx`/`doc_txt`, sin lógica propia aparte del `display` (ver tabla abajo). Para
**fusionar un audio dentro de la misma tarjeta de un `video_label` ya existente** (en vez de
crearlo como recurso aparte) no hay soporte de CSV — es una operación manual puntual, ver
`docs/CHANGELOG.md` 2026-09-13 (mod02) y 2026-11-18 (neuropatia) para el patrón exacto
(`file_storage` directo a `mod_label`/`intro`, sin pasar por este script).

**`video_embed`/`video_dropbox` están DEPRECADOS desde 2026-09-13** (ver
`specs/00-variables-fijas.md` §5 y `docs/CHANGELOG.md` 2026-09-13): el Dr. encontró feo el
formato de enlace simple (clic para ver en página aparte) y ya no se usa Dropbox para
descarga. El estándar real vigente para video es **`video_label`**: crea un `mod_label`
con una tarjeta (`<div class="card aula-card">` + `<h5>` con el nombre + `<div class="aula-video">`
con un `<iframe loading="lazy">` a `youtube-nocookie.com/embed/<ID>`) — título visible y
reproductor embebido directo en la página del curso, sin clic extra, sin cargar video.js.
Si un CSV nuevo trae `video_embed`, **no asumir que está bien así**: confirmar con quien lo
pidió si corresponde convertirlo a `video_label` para que coincida con el resto del contenido
ya cargado (pasó una vez, ver entrada 2026-11-02 del CHANGELOG).

## Convención `display` del `mod_url` / `mod_resource`
- `video_embed` (deprecado) → `mod_url`, `display=1` (embebido en la página, requiere clic).
- `video_dropbox` (deprecado) → `mod_url`, `display=3` (nueva ventana/popup).
- `video_label` (estándar actual) → `mod_label`, ver tarjeta arriba; no usa `display`.
- `doc_docx`/`doc_pptx` → `mod_resource`, `display=1` fuerza descarga; el resto (`pdf`, `txt`) usa
  el valor por defecto (previsualización/en línea).

## Uso del script
```
php local/importcontenido/cli/importar.php --archivo=lista.csv --categoria=Módulos [--dryrun]
```
- **`--dryrun` NO es completamente inocuo**: valida filas y solo omite la creación de
  *recursos* (`add_resource()`), pero `get_or_create_course()` y `ensure_section()` SÍ se
  ejecutan igual y SÍ crean curso/secciones reales en la base de datos aunque se pase
  `--dryrun`. Si el CSV define un `modulo_shortname` que no existe todavía, correr con
  `--dryrun` ya deja ese curso creado (vacío) en producción. Para probar sin ningún efecto
  real, usar un `modulo_shortname` descartable (canario) y borrarlo después con
  `delete_course()`, no confiar en que `--dryrun` es reversible por sí solo.
- El script es idempotente por curso: detecta `modulo_shortname` existente y no lo duplica;
  los recursos SÍ se vuelven a crear si se re-ejecuta (evitar re-importar filas ya cargadas).
- Requiere `course/lib.php` y `course/modlib.php` (este último provee `create_module()`).
- `get_category_id()` busca la categoría por `--categoria` (nombre) **sin filtrar por
  parent** — la categoría real "Módulos" vive anidada bajo "Plataforma" (`parent=2`), no en
  la raíz; si hay nombres duplicados (ya los hay: dos categorías "Módulos", una con los
  cursos reales y otra con solo `mod00`) elige la de mayor `coursecount`. Antes de este fix
  (2026-11-02) la función filtraba por `parent=0`, nunca coincidía con la real, y crear un
  curso nuevo (shortname que no existe) habría generado una tercera categoría "Módulos"
  huérfana en la raíz — no se había notado porque todos los lotes anteriores reusaban
  cursos ya existentes y nunca llegaban a ejecutar esa rama.

## Verificación SQL post-import
```sql
SELECT COUNT(*) FROM mdl_course_modules cm JOIN mdl_course c ON cm.course=c.id
  WHERE c.shortname='mod01';
SELECT externalurl FROM mdl_url WHERE course=(SELECT id FROM mdl_course WHERE shortname='mod01') LIMIT 3;
SELECT COUNT(*) FROM mdl_files WHERE component='mod_resource';
```

## Estado conocido / pendiente
- `lib.php` expone `local_importcontenido_render_modulos_grid()` para pintar la grilla de
  tarjetas, pero **no está conectada a ningún filtro/bloque/página todavía**. La decisión
  de v1 en `docs/06-portada-tema.md` §6 es usar **bloques nativos + HTML/CSS** en la
  portada; si se decide usar esta función en su lugar, falta implementar el mecanismo de
  invocación (p. ej. un filtro de texto) — no asumir que ya funciona en producción.
- No modificar el contrato del CSV sin actualizar esta skill y `specs/04-fase-carga.md` a la vez.
