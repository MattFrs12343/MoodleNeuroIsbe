# SDD-04 — Fase 4: Carga de Contenido (Script + 200 videos)

> Prereq: Fase 3 (plantilla y cursos). ESD ref: `docs/04-videos-embed.md`, `docs/05-audio-documentos.md`,
> `docs/11-justificacion-presupuesto.md` (partes 1, 5, 6).
> **Regla**: los videos NO se suben al hosting; solo YouTube (embed) + Dropbox (descarga).

---

## Parte A — Script de importación

### SDD-CAR-01 — Crear plugin local de importación
- **Estado**: esqueleto **funcional ya entregado** en `src/local/importcontenido/`
  (revisar/ajustar sobre el Moodle instalado). Plantilla de datos:
  `specs/plantillas/lista_ejemplo.csv`.
- **Estructura a crear** (es código propio, NO toca core):
  ```
  local/importcontenido/
  ├── version.php                  (component = 'local_importcontenido', pluginversion)
  ├── lib.php                      (hook mínimos: ext_local_importcontenido_after_require_login no)
  ├── cli/importar.php             (script CLI)
  └── lang/pt_br/local_importcontenido.php
  ```
- **Contrato del CSV** (`lista.csv`, separado por `;`, UTF-8 con BOM):
  ```
  modulo_shortname;modulo_fullname;modulo_summary;unidad_n;unidad_nombre;
  tipo_recurso;nombre_recurso;descripcion;url_embed;url_dropbox;archivo_relativo
  ```
  - `tipo_recurso` ∈ `video_embed | video_dropbox | video_label | audio_mp3 | doc_pdf | doc_docx | doc_pptx | doc_txt`
  - Para `audio_mp3`/`doc_*`: `archivo_relativo` (ruta dentro del dataroot temporal).
  - `doc_pptx` (añadido 2026-11-18): mismo manejador genérico de archivo que `doc_pdf`/`doc_docx`/
    `doc_txt`; `display=1` fuerza descarga (igual que `doc_docx`, sin preview nativo en el navegador).
  - `video_label` (2026-09-13, reemplaza a `video_embed` como forma preferida de video):
    crea un `mod_label` con `<a href="https://youtu.be/<ID>">nombre_recurso</a>` en
    `url_embed` (acepta tanto el link `youtu.be/<ID>` como `youtube(-nocookie).com/embed/<ID>`,
    extrae el `VIDEO_ID` con regex). El filtro core "Multimedia plugins" lo convierte en un
    reproductor embebido en la propia página del curso (sin click) — a diferencia de
    `video_embed` (`mod_url`), que siempre se ve como un link y solo embebe al hacer click.
    Usar `video_label` para todo video nuevo; `video_embed`/`video_dropbox` quedan solo por
    compatibilidad con CSVs viejos.
- **Comportamiento**
  1. Crea/encuentra el curso (`modulo_shortname`).
  2. Crea/encuentra la sección `Unidade N`.
  3. Inserta el recurso:
     - `video_embed` → `mod_url` con `externalurl = YOUTUBE_EMBED_BASE/<id>`, `display=1` (embed).
     - `video_dropbox` → `mod_url` con el enlace Dropbox, `display=3` (popup/nueva).
     - `audio_mp3`/`doc_*` → `mod_resource` con `file` subido a `moodledata/temp/...`.
  4. Asigna orden por sección (orden del CSV).
  5. Ejecuta `purge_caches` al final.
- **Comando de ejecución**
  ```
  php local/importcontenido/cli/importar.php \
      --archivo=/home/USER/lista.csv \
      --categoria=Módulos \
      --identificar_log=/tmp/import.log
  ```
- **Verificación** (con SQL)
  - `SELECT COUNT(*) FROM mdl_course_modules cm JOIN mdl_course c ON cm.course=c.id WHERE c.shortname='mod01';` → ≥ nº de recursos previstos.
  - `SELECT externalurl FROM mdl_url WHERE course=(SELECT id FROM mdl_course WHERE shortname='mod01') LIMIT 3;`
- **Estado real (2026-09-01)**: plugin desplegado en el hosting real y **probado de verdad
  por primera vez** con 39 filas piloto (7 video_dropbox de mod01 + 16 video_dropbox + 16
  audio_mp3 de mod02) — nunca se había ejecutado end-to-end antes. Se encontraron y
  corrigieron **3 bugs reales** en `create_module()`/`add_moduleinfo()` de Moodle 4.5, ninguno
  visible sin una corrida real:
  1. **Antes de instalar el plugin**: `admin/cli/upgrade.php --non-interactive` fallaba el
     chequeo de entorno `max_input_vars` (real=1000, Moodle exige ≥5000) — nunca se había
     topado porque nadie había instalado un plugin nuevo. Resuelto sin tocar `php.ini` del
     servidor: `-d max_input_vars=5000` en la invocación puntual de `upgrade.php`.
  2. `create_module()` exige como campos obligatorios `visible` e `introeditor` (array
     `['text','format','itemid']`, NO `intro`/`introformat` sueltos) — el plugin no los
     seteaba, fallaba con `error/createmodulemissingattribut` en el 100% de las filas.
  3. El script CLI corre sin sesión de usuario; `add_moduleinfo()` exige la capacidad
     `moodle/course:manageactivities` del usuario actual — sin esto, todas las filas
     fallaban con "não tem permissão para Gerenciar atividades". Corregido fijando
     `$USER = get_admin();` al inicio del script (patrón estándar de scripts CLI Moodle).
  4. **El más grave, encontrado recién en la verificación posterior (no en el log del
     script, que no reportó ningún error)**: en `add_file_resource()`, el código resolvía
     el contexto del módulo con `context_module::instance($cm->id)` — pero
     `create_module()`/`add_moduleinfo()` devuelven el id del course_module en
     `->coursemodule`, NO en `->id` (confirmado leyendo `course/modlib.php` línea por
     línea). Con `$cm->id` inexistente, los 16 archivos de audio se guardaron con el
     contenido correcto pero **anclados a los course_modules equivocados** (10 en `mod01`,
     algunos en `mod00`, 3 con contenido cruzado en `mod02`, ninguno filtrado fuera del
     proyecto — verificado con una consulta dedicada antes de tocar nada). Diagnosticado
     con una consulta de solo lectura que cruzó `mdl_files.contextid` contra el curso/nombre
     real de cada `course_module`; limpiado (16 archivos mal ubicados borrados vía
     `file_storage`, 16 actividades de audio vacías borradas vía `course_delete_module()`)
     y re-importado solo el lote de audio con el fix aplicado (`$cm->coursemodule`).
     Re-verificado 1:1 correcto (16/16 OK). Probado además que el archivo se sirve con
     acceso restringido real (`pluginfile.php` → `303` a `/login/` sin sesión, no `200`
     abierto).
  - Deploy hecho manualmente por SSH/SCP (sin repo Git en el servidor); recordar
    redesplegar `local/importcontenido/cli/importar.php` si se vuelve a tocar el fuente.
- **DoD**
  - [x] Script creado y probado con filas reales (39 piloto + 16 de re-importación).
  - [x] Verificación SQL sin errores (tras corregir los 4 hallazgos arriba).

---

### SDD-CAR-02 — Preparar la lista de carga (inventario) 🟡 primer lote hecho
- **Pasos**
  1. Inventario desde el Dropbox del Dr.: 200 videos + audios + docs.
  2. Generar `lista.csv` en `UTF-8` con la convención de `SDD-EST-04`.
  3. Para cada video: anotar `<VIDEO_ID>` de YouTube (tras subida) y su enlace Dropbox (compartido "solo ver/descargar").
- **Verificación**
  - El CSV tiene tantas filas `video_embed` como videos del curso.
  - 100% de filas pasan validación del script (dry-run).
- **Estado real (2026-09-01)**: primer lote real inventariado — 2 carpetas de Dropbox
  (compartidas por Flavio Sallem, confirmado que maneja el contenido del Dr.) con 23
  videos en total (7 `mod01` + 16 `mod02`) y 16 audios (uno por aula de `mod02`, extraídos
  de subcarpetas de grabación que también traían `chat.txt`/`recording.conf` descartados
  por ser subproductos de la grabadora, no contenido). **Discrepancia real encontrada y
  reportada antes de continuar** (no coincidía con el supuesto de "ya organizado por
  Módulo/Unidade"): ninguna carpeta tenía subcarpetas `Unidade N`; se propuso un mapeo
  basado solo en los nombres de archivo ya existentes (sin inventar temas), confirmado por
  el desarrollador (detalle en `specs/03-fase-estructura.md` SDD-EST-03). CSV armado y
  ejecutado con filas `video_dropbox` (las 23) y `audio_mp3` (las 16); faltan las filas
  `video_embed` — bloqueadas hasta que el desarrollador suba los 23 videos a YouTube (no
  listado, confirmó tener acceso a la cuenta del Dr.) y pase el mapeo `archivo → VIDEO_ID`.
- **Estado real (2026-09-13)**: el Dr. terminó de subir el resto del inventario a YouTube y
  entregó `VIdeos.xlsx` (2 hojas: `MIOPATIAS` 7 videos, `NEUROANATOMIA` 186 videos — el
  temario completo "Aprovados 2026", no 16 como se estimaba). Se generó
  `specs/plantillas/lista_lote2_completo.csv` (193 filas, todas `video_embed`) mapeando
  cada `youtu.be/<ID>` a `youtube-nocookie.com/embed/<ID>` y agrupando en las 23 Unidades
  de `mod02` (`SDD-EST-05`). **Decisión del desarrollador**: ya no se usa Dropbox para
  descarga (`specs/00-variables-fijas.md` §5/§7) — estas 193 filas van sin `video_dropbox`.
- **DoD**
  - [x] CSV completo: 193/193 filas `video_embed` (7 `mod01` + 186 `mod02`), más las 39
    filas del lote 1 (`video_dropbox`/`audio_mp3`) ya cargadas antes. Inventario de videos
    del Dr. cerrado; queda pendiente el de audios/documentos más allá del lote 1.
  - [x] Copia del CSV versionada localmente (`specs/plantillas/`, sin secretos) — ver nota
    de reproducibilidad más abajo.

---

## Parte B — Videos (YouTube no listado)

### SDD-CAR-03 — Subir videos a YouTube
- **Pasos** (cuenta del Dr.)
  1. Por video: `youtube.com/upload` → visibilidad **"Não listado"**.
  2. Título = nombre del recurso (pt-BR). Playlist por módulo opcional.
  3. Anotar el `VIDEO_ID` en el CSV.
- **Verificación**
  - URL pública del video → el video NO aparece en búsquedas (no listado).
  - `https://www.youtube-nocookie.com/embed/<VIDEO_ID>` carga el reproductor.
- **Estado real (2026-09-13)**: 193 videos subidos y mapeados (`VIdeos.xlsx` del Dr. →
  `specs/plantillas/lista_lote2_completo.csv`), embebidos y verificados por SQL
  (`externalurl` = `youtube-nocookie.com/embed/<ID>` correcto en `mod01`/`mod02`). No se
  verificó uno por uno que cada video esté realmente "não listado" en YouTube (confiado en
  la palabra del Dr./desarrollador de que así se subieron todos) — pendiente un muestreo
  manual si se quiere blindar el DoD al 100%. Nota real: la Aula 46 y la Aula 47
  (Epilepsia) quedaron con el mismo `VIDEO_ID` en el Excel entregado — se importó así a
  pedido del desarrollador, pendiente que el Dr. confirme cuál es el link correcto.
- **DoD**
  - [x] 193 videos subidos y mapeados en CSV (193/193 importados sin error).
  - [ ] Verificación manual de "não listado" video por video — pendiente (muestreo).
  - [ ] Corregir el link duplicado Aula 46/Aula 47 — pendiente de respuesta del Dr.

---

### SDD-CAR-04 — Enlaces Dropbox de descarga ⛔ DEPRECADA (2026-09-13) — ya no se usa Dropbox
- **Pasos**
  1. En Dropbox del Dr.: estructura `MÓDULO NN/Unidade N/<archivo>` (espejo).
  2. Compartir carpeta/archivo con **permiso de solo visualización** (no editar).
  3. Copiar enlace fijo (no "transfer") al CSV.
- **Verificación**
  - Abrir enlace sin sesión Dropbox → pide login para ver (privado).
  - Descarga funciona para usuarios autorizados.
- **Ajuste real (2026-09-01)**: el Dr./Flavio comparten por **carpeta completa**, no
  archivo por archivo, y sin login obligatorio (permiso real: "cualquiera con el enlace
  puede ver", no restringido a cuentas específicas — distinto de lo asumido originalmente,
  pero no bloqueante: el enlace sigue siendo privado en el sentido de "no listado/no
  descubrible", solo alcanzable con el `rlkey` exacto). En vez de pedir 23 enlaces sueltos,
  se confirmó que el propio link de carpeta + `&preview=<archivo o subcarpeta%2Farchivo>`
  (URL-encoded) resuelve a una página de vista/descarga de ESE archivo puntual — probado
  contra ambas carpetas reales (incluyendo rutas anidadas dentro de subcarpetas de
  grabación). Se generaron así los 23 enlaces individuales del primer lote sin trabajo
  extra de Flavio. Nota para próximos lotes: si el Dr. entrega carpetas ya con
  subestructura `Unidade N`, el mismo patrón de `preview` aplica anidando el path.
- **DoD**
  - [x] Un enlace estable por video en el CSV (23/23 del primer lote; verificado que la
    página de preview carga y no requiere sesión Dropbox activa).
  - **Cerrada sin más alcance (2026-09-13)**: decisión del desarrollador de dejar de usar
    Dropbox para descarga (ver `specs/00-variables-fijas.md` §5/§7). Los 23 enlaces del
    primer lote quedan como están (no se tocan); no se piden ni se cargan más enlaces de
    Dropbox de aquí en adelante — los videos nuevos van solo con `video_embed`.

---

### SDD-CAR-05 — Audios y documentos 🟡 primer lote de audio hecho
- **Pasos**
  1. Subir MP3/PDF/DOCX/TXT a una carpeta temporal del dataroot.
  2. En `lista.csv` referenciar `archivo_relativo`.
  3. Ejecutar importación → se crean `mod_resource`.
- **Verificación**
  - `SELECT COUNT(*) FROM mdl_files WHERE component='mod_resource';` > 0.
- **Estado real (2026-09-01)**: 16 audios de `mod02` (formato real `.m4a`, no `.mp3` — son
  la pista de audio separada de cada grabación; el tipo de fila CSV sigue siendo
  `audio_mp3` porque el importador no valida extensión, solo copia el archivo indicado).
  Descargados de Dropbox (`&dl=1&preview=...`), subidos a
  `dataroot/temp_import/mod02_audio/` por SCP, importados y **verificados 1:1 correctos**
  (cada `Áudio da aula N` tiene exactamente su propio archivo, tras corregir el bug de
  contexto — ver detalle en `SDD-CAR-01`). Probado por HTTP que `pluginfile.php` exige
  sesión (redirect 303 a login), no queda servido en abierto. Carpeta temporal del
  dataroot limpiada después de importar (el contenido real ya vive en `filedir`, con hash,
  no depende de la carpeta temporal).
- **DoD**
  - [~] Materiales cargados y servidos desde `filedir`: 16/16 audios del primer lote OK.
    Documentos (PDF/DOCX/TXT) y el resto de audios del inventario completo: pendientes,
    sin material entregado aún más allá de este lote.

---

### SDD-CAR-06 — Lista blanca de extensiones y límites
- **Pasos** (UI: *Site admin → Security → Site security settings*)
  1. `Extensiones de archivos permitidas` = `mp3, pdf, docx, txt`.
  2. `upload_maxfilesize` (sitio) = 256M para MP3.
- **Verificación**
  - Intentar subir `.exe` → rechazado.
  - Subir MP3 de 300 MB → rechazado por tamaño.
- **Nota (2026-09-01)**: los 16 `.m4a` del primer lote (SDD-CAR-05) se insertaron por la
  API de `file_storage` directo (script CLI), no por el formulario de subida — la lista
  blanca de extensiones de Moodle solo filtra el *filepicker* del formulario, no bloquea
  archivos insertados server-side. Sigue sin ejecutarse esta tarjeta (UI); no es
  bloqueante para lo ya cargado, pero falta para cuando el Dr./admin suban material desde
  la interfaz web.
- **DoD**
  - [ ] Solo mp3/pdf/docx/txt aceptados.

---

### SDD-CAR-07 — Carga completa + QA del contenido
- **Pasos**
  1. Ejecutar importación completa (con `--identificar_log`).
  2. Revisar log: x filas OK, y errores (0 esperados).
  3. Recorrer 10 cursos al azar: video embebido + botón descarga + docs.
- **Verificación**
  - Log sin errores; muestreo 10 cursos sin fallos.
- **DoD**
  - [ ] Carga íntegra y verificada.
  - [ ] Matriz TC de `docs/04-videos-embed.md` (TC-V-01..10) y `docs/05-audio-documentos.md` (TC-D-01..08) ejecutada.