<?php
// Personalizacion de idioma pt_br (mecanismo oficial de Moodle, NO toca core):
// se anula el saludo nativo "Olá, {nombre}! 👋" (lib/classes/user.php::welcome_message(),
// strings lang/en/moodle.php welcomeback/welcometosite) porque el desarrollador pidio
// sacarlo de la Pagina Principal y reemplazarlo por un saludo propio en Mis cursos.
// String vacio => Mustache trata la seccion {{#welcomemessage}} como falsy y no
// renderiza nada (ni siquiera un div vacio) — confirmado en lib/templates/welcome.mustache.
// Se instala en $CFG->dataroot/lang/pt_br_local/moodle.php (no dentro del docroot;
// esta copia en el repo es solo referencia versionada).
$string['welcomeback'] = '';
$string['welcometosite'] = '';

// "Cursos disponíveis" (get_string('availablecourses'), core moodle.php) confundía al
// usuario logueado: la Página Principal ya tiene un botón "Ir para Meus cursos" en el
// hero, y más abajo esta misma lista mostraba los mismos módulos bajo un título que
// suena a catálogo público. Renombrado para dejar claro que es acceso directo a los
// suyos, no algo distinto. Verificado (course/renderer.php) que esta clave se usa
// EXCLUSIVAMENTE en esa sección — no afecta ningún otro lugar del sitio.
$string['availablecourses'] = 'Seus módulos';
