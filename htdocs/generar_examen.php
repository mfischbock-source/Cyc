<?php
/**
 * DASA — C&C  ·  Crear preguntas de examen con IA (09/12/2026)
 * ───────────────────────────────────────────────────────────────────────────
 * Lo usa la v2 en Capacitación → Material → editor de examen, "✨ Crear preguntas con IA"
 * (v2/js/capacitacion.jsx). ARCHIVO NUEVO: no reemplaza ni parchea a ningún otro.
 *
 * POST JSON {
 *   tipo: "multiple" | "desarrollo" | "audio",
 *   pedido: "texto corto del supervisor (tema, enfoque…)",
 *   dificultad: "facil" | "media" | "dificil",
 *   cantidad: 1-20,
 *   material: {nombre, descripcion, archivos: ["título", …]},
 *   pdfs: ["cap2/<cartera>/<archivo>.pdf", …]   (opcional: paths de upload.php; la IA los lee)
 *   existentes: ["pregunta ya cargada", …]        (para no repetirlas)
 * }
 * Devuelve {ok, preguntas: [{preg, opciones, correcta} | {preg, esperada}], modelo, pdfsLeidos}.
 * No guarda nada: el navegador muestra las preguntas y el supervisor decide cuáles sumar.
 *
 * Pide sesión de supervisor (cyc_requerir('super')). Clave ANTHROPIC_API_KEY de config.php.
 */

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
$origin  = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = [ALLOWED_ORIGIN, 'https://cyc.dasaargentina.com', 'http://localhost', 'http://127.0.0.1', 'http://192.168.0.245'];
header('Access-Control-Allow-Origin: ' . (in_array($origin, $allowed) ? $origin : ALLOWED_ORIGIN));
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Credentials: true');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405); echo json_encode(['error' => 'Metodo no permitido']); exit;
}

require_once __DIR__ . '/cyc_auth.php';   // sesión de Firebase (cookie cyc_sesion)
cyc_requerir('super');

function ge_fallar(int $code, string $msg): void {
    http_response_code($code);
    echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
function ge_texto($v, int $max): string {
    $s = is_string($v) ? $v : '';
    $s = str_replace("\0", '', $s);
    return mb_substr(trim($s), 0, $max);
}

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) ge_fallar(400, 'Faltan los datos.');
$tipo = $in['tipo'] ?? '';
if (!in_array($tipo, ['multiple', 'desarrollo', 'audio'], true)) ge_fallar(400, 'Tipo de examen inválido.');
$pedido     = ge_texto($in['pedido'] ?? '', 2000);
$dificultad = in_array($in['dificultad'] ?? '', ['facil', 'media', 'dificil'], true) ? $in['dificultad'] : 'media';
$cantidad   = max(1, min(20, (int) ($in['cantidad'] ?? 5)));
$mat        = is_array($in['material'] ?? null) ? $in['material'] : [];
$matNombre  = ge_texto($mat['nombre'] ?? '', 200);
$matDesc    = ge_texto($mat['descripcion'] ?? '', 1500);
$archivos   = [];
foreach ((array) ($mat['archivos'] ?? []) as $a) { $t = ge_texto($a, 200); if ($t !== '') $archivos[] = $t; if (count($archivos) >= 30) break; }
$existentes = [];
foreach ((array) ($in['existentes'] ?? []) as $p) { $t = ge_texto($p, 400); if ($t !== '') $existentes[] = $t; if (count($existentes) >= 60) break; }
if ($pedido === '' && $matNombre === '') ge_fallar(400, 'Escribí qué preguntas querés (tema, enfoque).');

if (!defined('ANTHROPIC_API_KEY') || ANTHROPIC_API_KEY === '') ge_fallar(503, 'No está configurada la clave de Anthropic.');

// ── PDFs del material (subidos con upload.php): la IA los lee para basar las preguntas ──
$BASE = defined('CONTENIDO_UPLOAD_DIR') ? CONTENIDO_UPLOAD_DIR : (__DIR__ . '/uploads/capacitaciones');
$baseReal = realpath($BASE);
$docs = []; $leidos = []; $bytes = 0;
foreach ((array) ($in['pdfs'] ?? []) as $rel) {
    if (count($docs) >= 3) break;
    $rel = ltrim(str_replace('\\', '/', is_string($rel) ? $rel : ''), '/');
    if ($rel === '' || strpos($rel, '..') !== false || strtolower(pathinfo($rel, PATHINFO_EXTENSION)) !== 'pdf') continue;
    $full = $baseReal ? realpath($baseReal . '/' . $rel) : false;
    if (!$full || strpos($full, $baseReal . DIRECTORY_SEPARATOR) !== 0 || !is_file($full)) continue;
    $tam = filesize($full);
    if ($tam <= 0 || $bytes + $tam > 20 * 1024 * 1024) continue;   // tope total para no pasarse del límite de la API
    $bytes += $tam;
    $docs[] = ['type' => 'document', 'source' => ['type' => 'base64', 'media_type' => 'application/pdf', 'data' => base64_encode((string) file_get_contents($full))]];
    $leidos[] = basename($rel);
}

// ── Pedido a Claude ─────────────────────────────────────────────────────────
$DIF = ['facil' => 'fácil (conceptos básicos, respuestas directas)', 'media' => 'media (aplicar lo aprendido a situaciones comunes)', 'dificil' => 'difícil (casos complejos, matices, objeciones del deudor)'];
if ($tipo === 'multiple') {
    $item = [
        'type' => 'object',
        'properties' => [
            'preg'     => ['type' => 'string'],
            'opciones' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Entre 3 y 5 opciones (ideal 4), una sola correcta'],
            'correcta' => ['type' => 'integer', 'description' => 'Índice (desde 0) de la opción correcta'],
        ],
        'required' => ['preg', 'opciones', 'correcta'], 'additionalProperties' => false,
    ];
    $formato = 'multiple choice: cada pregunta con 4 opciones (una sola correcta, las incorrectas verosímiles; variá la posición de la correcta).';
} else {
    $item = [
        'type' => 'object',
        'properties' => [
            'preg'     => ['type' => 'string'],
            'esperada' => ['type' => 'string', 'description' => 'Respuesta esperada o puntos que tiene que mencionar, para que la IA corrija'],
        ],
        'required' => ['preg', 'esperada'], 'additionalProperties' => false,
    ];
    $formato = $tipo === 'audio'
        ? 'respuesta oral: el gestor graba su respuesta. Preguntas que se contesten hablando (por ejemplo, "¿qué le dirías al deudor si…?"), con la respuesta esperada o los puntos que tiene que mencionar.'
        : 'a desarrollar: el gestor escribe su respuesta. Incluí la respuesta esperada o los puntos que tiene que mencionar.';
}
$schema = [
    'type' => 'object',
    'properties' => ['preguntas' => ['type' => 'array', 'items' => $item, 'description' => "Exactamente $cantidad preguntas"]],
    'required' => ['preguntas'], 'additionalProperties' => false,
];
$sistema = "Sos un capacitador de DASA, un call center de cobranzas de Argentina. Armás exámenes para gestores de cobranza "
    . "a partir del material de capacitación. Escribí en español rioplatense, claro y concreto. "
    . "Las preguntas tienen que poder responderse con el material (si hay PDF, basate en su contenido; si no, en buenas prácticas de cobranza telefónica "
    . "en Argentina: trato respetuoso, validación de identidad, información clara de la deuda, propuestas de pago, sin amenazas). "
    . "No inventes datos puntuales (montos, nombres de productos, políticas) que no estén en el material.";
$texto = "Material: " . ($matNombre !== '' ? $matNombre : '(sin nombre)') . "\n"
    . ($matDesc !== '' ? "Descripción: $matDesc\n" : '')
    . (count($archivos) ? "Archivos del material: " . implode(' · ', $archivos) . "\n" : '')
    . "\nTipo de examen: $formato\n"
    . "Dificultad: " . $DIF[$dificultad] . "\n"
    . "Cantidad: $cantidad preguntas\n"
    . ($pedido !== '' ? "Pedido del supervisor: $pedido\n" : '')
    . (count($existentes) ? "\nYa están en el examen (no las repitas ni las reformules):\n- " . implode("\n- ", $existentes) . "\n" : '')
    . "\nArmá las $cantidad preguntas.";
$payload = [
    'model'         => defined('ANALISIS_MODELO') ? ANALISIS_MODELO : 'claude-haiku-4-5',
    'max_tokens'    => 8000,
    'system'        => $sistema,
    'messages'      => [['role' => 'user', 'content' => array_merge($docs, [['type' => 'text', 'text' => $texto]])]],
    'output_config' => ['format' => ['type' => 'json_schema', 'schema' => $schema]],
];
$ch = curl_init('https://api.anthropic.com/v1/messages');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST           => true,
    CURLOPT_HTTPHEADER     => ['content-type: application/json', 'x-api-key: ' . ANTHROPIC_API_KEY, 'anthropic-version: 2023-06-01'],
    CURLOPT_POSTFIELDS     => json_encode($payload, JSON_UNESCAPED_UNICODE),
    CURLOPT_TIMEOUT        => 150,
    CURLOPT_SSL_VERIFYPEER => true,
]);
$resp = curl_exec($ch); $http = curl_getinfo($ch, CURLINFO_HTTP_CODE); $cerr = curl_error($ch);
if ($cerr) ge_fallar(503, 'Error de conexión con la IA: ' . $cerr);
$data = json_decode((string) $resp, true);
if ($http < 200 || $http >= 300 || isset($data['error'])) ge_fallar($http ?: 500, 'IA: ' . ($data['error']['message'] ?? ('HTTP ' . $http)));
$out = '';
foreach (($data['content'] ?? []) as $b) { if (($b['type'] ?? '') === 'text') { $out = $b['text']; break; } }
$j = json_decode($out, true);
if (!is_array($j) || !is_array($j['preguntas'] ?? null)) ge_fallar(502, 'La IA devolvió algo que no se pudo leer. Probá de nuevo.');

// ── Validación (lo que no cumple el formato se descarta) ────────────────────
$preguntas = [];
foreach ($j['preguntas'] as $p) {
    $preg = ge_texto($p['preg'] ?? '', 600);
    if ($preg === '') continue;
    if ($tipo === 'multiple') {
        $ops = [];
        foreach ((array) ($p['opciones'] ?? []) as $o) { $t = ge_texto($o, 300); if ($t !== '') $ops[] = $t; }
        $ops = array_slice($ops, 0, 6);
        $c = (int) ($p['correcta'] ?? -1);
        if (count($ops) < 2 || $c < 0 || $c >= count($ops)) continue;
        $preguntas[] = ['preg' => $preg, 'opciones' => $ops, 'correcta' => $c];
    } else {
        $preguntas[] = ['preg' => $preg, 'esperada' => ge_texto($p['esperada'] ?? '', 2000)];
    }
    if (count($preguntas) >= $cantidad) break;
}
if (!count($preguntas)) ge_fallar(502, 'La IA no devolvió preguntas válidas. Probá de nuevo o cambiá el pedido.');

echo json_encode(['ok' => true, 'preguntas' => $preguntas, 'modelo' => $payload['model'], 'pdfsLeidos' => $leidos], JSON_UNESCAPED_UNICODE);
