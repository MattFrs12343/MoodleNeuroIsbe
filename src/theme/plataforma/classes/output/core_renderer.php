<?php
namespace theme_plataforma\output;

defined('MOODLE_INTERNAL') || die();

/**
 * En Moodle 4.5.13 el logo configurado vía Site admin (core_admin/logo,
 * core_admin/logocompact) se sirve con una URL rota: moodle_url::make_pluginfile_url()
 * concatena la revisión del tema con el nombre de archivo sin separador
 * ("{rev}{filename}"), y core_admin_pluginfile() (admin/lib.php) no puede volver a
 * separarlos al parsear los argumentos — siempre devuelve 404. No es viable
 * arreglarlo sin tocar el core, así que el logo se sirve directo desde pix/
 * del propio tema (mismo mecanismo, ya probado sin problemas, que usa el
 * fallback nativo de favicon()).
 */
class core_renderer extends \theme_boost\output\core_renderer {

    public function get_logo_url($maxwidth = null, $maxheight = 200) {
        return $this->image_url('logo', 'theme');
    }

    public function get_compact_logo_url($maxwidth = 300, $maxheight = 300) {
        return $this->image_url('logo', 'theme');
    }

    /**
     * El saludo nativo de Moodle (\core\user::welcome_message(), "Olá, {nombre}! 👋")
     * se anuló por completo (lang override en $CFG->dataroot/lang/pt_br_local/moodle.php
     * — pedido del desarrollador: sacarlo de la Página Principal). En su lugar hay DOS
     * saludos propios: uno permanente en "Meus cursos", y uno a pantalla completa en la
     * Página Principal pero SOLO para usuarios logueados (la vista "interna" del perfil;
     * el visitante sin sesión sigue viendo el hero público con el botón "Entrar"). No se
     * renderiza el HTML final acá: este método "standard_top_of_body_html" es el único
     * punto de extensión oficial que corre en TODAS las páginas sin tocar plantillas de
     * core, así que solo deja el dato (nombre de pila del usuario) en un elemento oculto
     * — disponible en CUALQUIER página donde haya sesión real (no solo "Meus cursos"),
     * para que el script de additionalhtmlfooter (mismo patrón ya usado para
     * constelaciones/splash) decida en JS, según la página, dónde armar cada widget.
     */
    public function standard_top_of_body_html() {
        $html = parent::standard_top_of_body_html();

        if (isloggedin() && !isguestuser()) {
            global $USER;
            $html .= \html_writer::tag('span', format_string($USER->firstname), [
                'id' => 'platform-greeting-data',
                'hidden' => 'hidden',
            ]);
        }

        $html .= $this->course_banner_data_html();
        $html .= $this->assistant_show_data_html();

        return $html;
    }

    /**
     * El asistente "Dr. Alex" debe aparecer CADA VEZ que el usuario entra a la
     * plataforma (haya iniciado sesión de nuevo o no). Por eso NO se guarda
     * ninguna marca: el dato se emite en cada carga de la Página Principal para
     * usuarios autenticados (que es donde aterriza el login, porque
     * defaulthomepage = 0). El JS de javascript/asistente.js lo lee y abre el
     * overlay; si hay videos pendientes, abre directo la recomendación de
     * "continuar de onde parou".
     */
    private function assistant_show_data_html(): string {
        if (!isloggedin() || isguestuser()) {
            return '';
        }
        if ($this->page->pagelayout !== 'frontpage') {
            return '';
        }

        return \html_writer::tag('span', '', [
            'id' => 'platform-assistant-show',
            'hidden' => 'hidden',
        ]);
    }

    /**
     * Pedido del desarrollador 2026-11-02: al pasar los cursos a "una página
     * por Unidade" se perdió el contexto visual de "en qué módulo estoy" y
     * una forma obvia de volver a "Meus cursos". Mismo patrón que el saludo
     * de arriba: este método SOLO deja los datos (nombre del curso + URL de
     * la carátula) en un elemento oculto; additionalhtmlfooter arma el
     * banner real en JS e inserta un botón "Voltar a Meus cursos".
     * No se usa background-image+cover (recortaría la carátula): el pedido
     * fue explícito en ver la imagen COMPLETA, así que el JS la pone como
     * <img> normal (ancho 100%, alto automático, nada se recorta).
     */
    private function course_banner_data_html(): string {
        $course = $this->page->course;
        if (!$course || (int)$course->id === SITEID || $this->page->pagelayout !== 'course') {
            return '';
        }

        global $CFG;
        require_once($CFG->dirroot . '/course/lib.php');
        $imageurl = '';
        $imagefile = \course_get_courseimage($course);
        if ($imagefile) {
            $imageurl = \moodle_url::make_pluginfile_url(
                $imagefile->get_contextid(),
                $imagefile->get_component(),
                $imagefile->get_filearea(),
                null, // Ver CHANGELOG 2026-09-13: course/overviewfiles NO lleva itemid en la URL.
                $imagefile->get_filepath(),
                $imagefile->get_filename()
            )->out(false);
        }

        return \html_writer::tag('span', '', [
            'id' => 'platform-course-banner-data',
            'hidden' => 'hidden',
            'data-fullname' => format_string($course->fullname),
            'data-image' => $imageurl,
            // Lo usa el asistente (javascript/asistente.js) para asociar el
            // progreso de video al curso correcto y armar "Último curso".
            'data-courseid' => (string)$course->id,
        ]);
    }
}
