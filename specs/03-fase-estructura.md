# SDD-03 — Fase 3: Estructura de Contenido

> Prereq: Fases 1 y 2. ESD ref: `docs/03-modulos-cursos.md`.

---

### SDD-EST-01 — Crear categorías ✅ (2026-08-30)
- **Pasos ejecutados**: en vez de UI, script temporal con `core_course_category::create()`
  (API oficial de Moodle), borrado justo después de usarlo.
- **Verificación**
  - `SELECT id, name, parent FROM mdl_course_categories WHERE name IN ('Plataforma','Módulos');`
    → `Plataforma` (id 2, parent 0), `Módulos` (id 3, parent 2).
- **DoD**
  - [x] Categorías creadas.

---

### SDD-EST-02 — Plantilla de curso (formato Temas) ✅ (2026-08-30)
- **Entradas**: `FORMAT_CURSO=topics`, `NUM_SECCIONES_BASE=6`, `SEC_0`, `SEC_UNIDAD`.
- **Pasos ejecutados** (script temporal con la API de Moodle, `create_course()` de
  `course/lib.php` + `course_create_sections_if_missing()`):
  1. Curso `Módulo 00 — Modelo` (`mod00`) creado en categoría `Módulos`, `visible=0`
     (es plantilla, no debe aparecer en la portada).
  2. Formato `topics`, 6 secciones (0 a 5).
  3. Secciones renombradas: `Avisos e Introdução`, `Unidade 1`..`Unidade 5`.
  4. Método de inscripción `manual` confirmado activo (`ENROL_INSTANCE_ENABLED`).
  ⚠️ **Bug real encontrado y corregido, también en `src/local/importcontenido/cli/importar.php`**
  (que usa el mismo patrón para Fase 4): `core_course_category::create_course()` **no existe**
  en Moodle 4.5 — la función correcta es la global `create_course($data)` de `course/lib.php`.
  Además, el valor de retorno de `course_create_sections_if_missing()` en esta versión
  (basado en la nueva API `formatactions`) **no sirve para actualizar el nombre
  directamente**: hay que re-leer la sección con `$DB->get_record('course_sections', ...)`
  después de asegurarla, y recién ahí actualizar `name`. Ambos fixes aplicados en el
  plugin del repo (`get_or_create_course()` y `ensure_section()`).
- **Verificación**
  - `SELECT course.id, s.section, s.name FROM mdl_course course JOIN mdl_course_sections s ON s.course=course.id WHERE course.shortname='mod00';`
    → 6 filas con los nombres correctos.
- **DoD**
  - [x] Plantilla con 6 secciones nombradas.
  - [x] Enrolamiento por defecto OK (método manual activo).

---

### SDD-EST-03 — Crear cursos Módulo NN ✅ (2026-09-01)
- **Entradas reales**: el desarrollador entregó 2 links de Dropbox (compartidos por
  Flavio Sallem, confirmado que es correcto — maneja el contenido en nombre del Dr.), sin
  subcarpetas `Unidade N` (listas planas de archivos). Se leyó el contenido real de ambas
  carpetas con Chrome headless + CDP (extensión de Chrome no conectada, mismo método ya
  documentado en la skill `boost-theme-custom-global`) y se propuso un mapeo a
  Módulo/Unidade basado solo en los nombres de archivo ya existentes (sin inventar temas),
  confirmado por el desarrollador:
  - **`mod01` — Módulo 01 — Miopatias** (carpeta "CURSO MIOPATIAS", 7 videos): 1 sola
    Unidade (los nombres no marcan un quiebre temático entre ellos).
  - **`mod02` — Módulo 02 — Aprovados 2026** (carpeta "APROVADOS 2026", 16 videos): 3
    Unidades, agrupadas por el propio cambio de tema en el nombre de cada aula
    (Anatomia e Funções Corticais / Anatomia Medular e Síndromes Medulares / Anatomia dos
    Nervos Periféricos e Núcleos da Base).
- **Pasos ejecutados**: script temporal (mismo patrón que SDD-EST-02: `create_course()` +
  `course_create_sections_if_missing()`, borrado del servidor tras usarlo) vía SSH
  (`ssh matiasf6@sh006.hostgator.net`, PowerShell — el Bash tool de este entorno no
  resuelve el hostname del hosting, usar PowerShell para cualquier SSH/SCP de ahora en
  más). Ambos cursos creados con `visible=1` (a diferencia de `mod00`, que es plantilla
  oculta) y `summary` en pt-BR describiendo el contenido real de cada módulo (derivado de
  los nombres de las aulas, no inventado).
- **Verificación** (script `$DB->get_records_select`, no solo el eco del script de creación)
  - `mdl_course`: id=3 `mod01` "Módulo 01 — Miopatias" visible=1; id=4 `mod02`
    "Módulo 02 — Aprovados 2026" visible=1.
  - `mdl_course_sections`: mod01 → sección 0 "Avisos e Introdução", sección 1
    "Unidade 1 — Miopatias". mod02 → sección 0 "Avisos e Introdução", secciones 1–3 con
    los 3 nombres de unidad reales.
- **DoD**
  - [x] Uno por módulo, con summary. (Imagen de curso: pendiente, opcional, sin imágenes
    entregadas para portadas de curso — no bloqueante).

---

### SDD-EST-04 — Convención de nombres (adopción por fase 4) ✅ (2026-09-13)
- **Regla** (documentada para el script de importación):
  - Curso: `modNN`
  - Sección 0: `Avisos e Introdução` · Secciones: `Unidade N — <Subtema>`
  - Recurso video: `Vídeo da aula N [+ texto]` · audio: `Áudio da aula N`
  - Documento: `<Tipo> — <descripción>` (ej. `PDF — Apuntes Unidade 1`)
- **Verificación**
  - Ya aplicada en la plantilla `mod00` (SDD-EST-02: secciones `Unidade 1`..`5`).
  - Aplicada en la carga real completa (`specs/plantillas/lista_lote2_completo.csv`, 193
    filas): 176 recursos usan `Vídeo da aula N — <Tema>` (títulos originales ALL CAPS del
    Excel del Dr. convertidos a Título pt-BR, preservando siglas médicas — AVC, TCE, EEG,
    HIV, SNP, etc. — mediante lista curada); los 11 sin número de aula (Discussão Prova de
    Título / Simulados) usan una variante libre coherente (`Discussão Prova de Título 2025
    — Parte N`, `Simulado 2026 — N`).
- **DoD**
  - [x] Convención fijada.
  - [x] Usada en carga real — 193/193 recursos, ver `specs/04-fase-carga.md` SDD-CAR-02/03.

### SDD-EST-05 — Ampliación de `mod02` a 23 Unidades ✅ (2026-09-13)
- **Motivo**: el inventario real de `NEUROANATOMIA` (Excel del Dr.) resultó ser 186 videos,
  no 16 — el temario completo de preparación "Aprovados 2026" (anatomia, cefaleia,
  epilepsia, sono, demências, AVC, transtornos do movimento, doenças inflamatórias,
  neuroinfectologia, neurooncologia, TCE/neuroUTI, neuropediatria, neuro-oftalmologia,
  neurotoxicologia, SNP, revisão de miopatias, discussões de prova e simulados).
- **Decisión** (confirmada por el desarrollador, sin inventar cursos nuevos): se mantiene
  UN SOLO curso `mod02` — "Módulo 02 — Aprovados 2026" — y se agregan Unidades 4 a 23 en
  orden clínico/cronológico según el número de aula original, continuando las Unidades 1-3
  ya existentes (Anatomia). Detalle completo del mapeo Unidade↔rango de aulas en
  `docs/CHANGELOG.md` (entrada 2026-09-13).
- **Verificación**: SQL sobre `mdl_course_sections`/`mdl_course_modules` — 23 Unidades con
  su nombre correcto y conteo de recursos esperado por Unidade (ver Historial en
  `docs/CHANGELOG.md`).
- **DoD**
  - [x] 23 Unidades creadas y verificadas.