<?php
// Guarda/lee el progreso de video del asistente en la cuenta de Moodle.
// Así el "continuar de onde parou" funciona en cualquier navegador/dispositivo.
// NO modifica core: endpoint propio del tema, protegido por login + sesskey.

define('AJAX_SCRIPT', true);
require_once(__DIR__ . '/../../../config.php');

require_login(null, false);
require_sesskey();

if (isguestuser()) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'guest']);
    exit;
}

$prefname = 'theme_plataforma_video_progress';
$maxbytes = 65536; // margen bajo el límite práctico de user_preferences.value

function theme_plataforma_normalize_store($data) {
    if (!is_array($data)) {
        $decoded = json_decode(is_string($data) ? $data : '', true);
        $data = is_array($decoded) ? $decoded : [];
    }
    if (!isset($data['videos']) || !is_array($data['videos'])) {
        $data['videos'] = [];
    }
    return $data;
}

function theme_plataforma_merge_stores($primary, $secondary) {
    $a = theme_plataforma_normalize_store($primary);
    $b = theme_plataforma_normalize_store($secondary);
    $out = ['videos' => []];
    $ids = array_unique(array_merge(array_keys($a['videos']), array_keys($b['videos'])));
    foreach ($ids as $id) {
        $va = isset($a['videos'][$id]) && is_array($a['videos'][$id]) ? $a['videos'][$id] : null;
        $vb = isset($b['videos'][$id]) && is_array($b['videos'][$id]) ? $b['videos'][$id] : null;
        if ($va && $vb) {
            $ta = isset($va['updatedAt']) ? (int)$va['updatedAt'] : 0;
            $tb = isset($vb['updatedAt']) ? (int)$vb['updatedAt'] : 0;
            $out['videos'][$id] = ($ta >= $tb) ? $va : $vb;
        } else {
            $out['videos'][$id] = $va ? $va : $vb;
        }
    }
    $la = isset($a['lastCourse']) && is_array($a['lastCourse']) ? $a['lastCourse'] : null;
    $lb = isset($b['lastCourse']) && is_array($b['lastCourse']) ? $b['lastCourse'] : null;
    if ($la && $lb) {
        $out['lastCourse'] = ((int)($la['updatedAt'] ?? 0) >= (int)($lb['updatedAt'] ?? 0)) ? $la : $lb;
    } else if ($la || $lb) {
        $out['lastCourse'] = $la ? $la : $lb;
    }
    return $out;
}

header('Content-Type: application/json; charset=utf-8');

$current = get_user_preferences($prefname, '', $USER);

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > $maxbytes) {
        http_response_code(413);
        echo json_encode(['ok' => false, 'error' => 'payload']);
        exit;
    }
    $incoming = json_decode($raw, true);
    if (!is_array($incoming)) {
        // Fallback: form-encoded `data=...`
        $incoming = json_decode(optional_param('data', '', PARAM_RAW), true);
    }
    if (!is_array($incoming)) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'json']);
        exit;
    }
    $merged = theme_plataforma_merge_stores($incoming, $current);
    set_user_preference($prefname, json_encode($merged, JSON_UNESCAPED_UNICODE), $USER);
    echo json_encode(['ok' => true, 'store' => $merged], JSON_UNESCAPED_UNICODE);
    exit;
}

// GET: devuelve lo guardado en la cuenta.
echo json_encode([
    'ok' => true,
    'store' => theme_plataforma_normalize_store($current),
], JSON_UNESCAPED_UNICODE);
