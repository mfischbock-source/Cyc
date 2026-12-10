<?php
/**
 * DASA — C&C  ·  Informe de auditoría para el cliente (10/12/2026)
 * ───────────────────────────────────────────────────────────────────────────
 * Lo usa la v2 en Buscar y analizar → tildadas → "Informe para el cliente…" (v2/js/informes.jsx).
 * Los tipos de informe (nombre + prompt) se configuran en Configuración → Informe de auditoría a
 * clientes (Firestore configuracion/informes_auditoria). ARCHIVO NUEVO: no parchea a ningún otro.
 *
 * POST JSON {
 *   informe:  {nombre, prompt},            (el prompt del tipo de informe elegido)
 *   cliente:  "Banco Galicia" | "Banco Galicia, Edenor",
 *   periodo:  "01/12/2026 al 09/12/2026",
 *   resumen:  {...}                         (números calculados en el navegador: cantidad, promedio,
 *                                            por calificación, por atributo, por gestor)
 *   llamadas: [{fecha, cliente, cartera, gestor, tipif, duracion, transcripcion,
 *               analisisPrevio: {parametro, calificacion, cumplimiento, noCumplidos, justificacion}}, …]
 *             (hasta 60; transcripción hasta 8.000 caracteres; sin DNI ni teléfono)
 * }
 * 10/12/2026 (2ª versión): la IA ANALIZA cada llamada (su transcripción) según el prompt del tipo de
 * informe y redacta el informe; las que ya tenían análisis en la plataforma lo mandan como apoyo.
 * Devuelve {ok, informe: "texto en Markdown simple", modelo}. No guarda nada.
 * Pide sesión (cyc_requerir('usuario'), igual que analizar.php). Clave ANTHROPIC_API_KEY de config.php.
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
cyc_requerir('usuario');
@set_time_limit(330);

function ia_fallar(int $code, string $msg): void {
    http_response_code($code);
    echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
function ia_texto($v, int $max): string {
    $t = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/u', ' ', (string) $v));
    return function_exists('mb_substr') ? mb_substr($t, 0, $max) : substr($t, 0, $max);
}

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) ia_fallar(400, 'Pedido inválido.');
if (!defined('ANTHROPIC_API_KEY') || !ANTHROPIC_API_KEY) ia_fallar(500, 'Falta la clave de la IA en el servidor.');

$nombre  = ia_texto($in['informe']['nombre'] ?? '', 120);
$prompt  = ia_texto($in['informe']['prompt'] ?? '', 6000);
$cliente = ia_texto($in['cliente'] ?? '', 300);
$periodo = ia_texto($in['periodo'] ?? '', 120);
if ($prompt === '') ia_fallar(400, 'El informe elegido no tiene prompt: completalo en Configuración → Informe de auditoría a clientes.');
$llamadas = array_slice(is_array($in['llamadas'] ?? null) ? $in['llamadas'] : [], 0, 60);
if (!count($llamadas)) ia_fallar(400, 'No hay llamadas para el informe.');

// Datos generales (cuántas se tildaron, cuántas tienen transcripción y, de las ya analizadas, sus números).
$resumen = json_encode(is_array($in['resumen'] ?? null) ? $in['resumen'] : [], JSON_UNESCAPED_UNICODE);
if (strlen($resumen) > 20000) $resumen = substr($resumen, 0, 20000);

$CAMPOS = ['idLlamada' => 30, 'fecha' => 20, 'cliente' => 80, 'cartera' => 80, 'gestor' => 80, 'tipif' => 80, 'duracion' => 20];
$PREVIO = ['parametro' => 120, 'calificacion' => 40, 'cumplimiento' => 10, 'noCumplidos' => 1200, 'justificacion' => 1200];
$lineas = [];
foreach ($llamadas as $i => $l) {
    if (!is_array($l)) continue;
    $p = [];
    foreach ($CAMPOS as $k => $max) { $v = ia_texto($l[$k] ?? '', $max); if ($v !== '') $p[] = $k . ': ' . $v; }
    $bloque = "### Llamada " . ($i + 1) . "\n" . implode(' | ', $p);
    if (is_array($l['analisisPrevio'] ?? null)) {
        $q = [];
        foreach ($PREVIO as $k => $max) { $v = ia_texto($l['analisisPrevio'][$k] ?? '', $max); if ($v !== '') $q[] = $k . ': ' . $v; }
        if ($q) $bloque .= "\nAnálisis previo en la plataforma: " . implode(' | ', $q);
    }
    $tx = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/u', ' ', (string) ($l['transcripcion'] ?? '')));
    $tx = function_exists('mb_substr') ? mb_substr($tx, 0, 8000) : substr($tx, 0, 8000);
    $bloque .= $tx !== '' ? "\nTranscripción:\n" . $tx : "\n(Sin transcripción)";
    $lineas[] = $bloque;
}

$sistema = "Sos analista de calidad de DASA, un call center de cobranzas de Argentina. Auditás llamadas y redactás informes de auditoría "
    . "para enviar al CLIENTE (la empresa que contrata la cobranza). Escribí en español rioplatense, profesional y claro. "
    . "PASO 1: analizá cada llamada a partir de su transcripción, con los criterios y el foco que piden las indicaciones del tipo de informe. "
    . "Si una llamada trae un análisis previo de la plataforma, usalo como apoyo, pero el criterio que manda es el del tipo de informe. "
    . "PASO 2: redactá el informe EXACTAMENTE como lo piden las indicaciones: incluí TODAS las secciones, títulos, tablas, columnas y elementos que pidan, "
    . "en el orden pedido y con los nombres que usen (por ejemplo, si piden una grilla con la calificación de cada gestor, armala con una fila por gestor). "
    . "Si piden calificar, usá la escala de calificación que indiquen; si no indican una, usá 'escalaDeCalificacion' de los datos generales. "
    . "AUDIOS: cada llamada tiene un número (Llamada N). Donde las indicaciones pidan el audio, la grabación, un botón o un link para escucharla, "
    . "escribí exactamente el marcador [[audio:N]] (por ejemplo en una columna 'Audio' de una tabla, o debajo del análisis de esa llamada): "
    . "la plataforma lo reemplaza por un reproductor. No escribas links, rutas ni nombres de archivo. Si no piden audios, no pongas marcadores. "
    . "REGLAS: basate SOLO en las transcripciones y los datos que se te pasan; no inventes cifras, nombres, montos ni hechos. "
    . "Los conteos y porcentajes que des tienen que salir de contar las llamadas que analizaste (decí sobre cuántas llamadas se calcula cada uno). "
    . "Si una llamada no tiene transcripción o no es una conversación real (buzón, silencio, cortada), contala aparte y no la evalúes. "
    . "No incluyas datos personales de deudores (nombres, DNI, teléfonos, direcciones). "
    . "Formato de salida: Markdown simple, sin bloques de código: títulos con # y ##, listas con -, negritas con ** y tablas con | cuando ayuden. "
    . "Devolvé solo el informe, sin comentarios antes ni después.";
$texto = "Tipo de informe: " . ($nombre !== '' ? $nombre : 'Informe de auditoría') . "\n"
    . "Indicaciones del tipo de informe:\n" . $prompt . "\n\n"
    . "Cliente: " . ($cliente !== '' ? $cliente : '(varios)') . "\n"
    . ($periodo !== '' ? "Período de las llamadas: $periodo\n" : '')
    . "Fecha del informe: " . date('d/m/Y') . "\n\n"
    . "Datos generales (JSON):\n" . $resumen . "\n\n"
    . "Llamadas a auditar (" . count($lineas) . "):\n\n" . implode("\n\n", $lineas) . "\n\n"
    . "Analizá cada llamada según las indicaciones del tipo de informe y redactá el informe.";
$payload = [
    'model'      => defined('ANALISIS_MODELO') ? ANALISIS_MODELO : 'claude-haiku-4-5',
    'max_tokens' => 16000,
    'system'     => $sistema,
    'messages'   => [['role' => 'user', 'content' => $texto]],
];
$ch = curl_init('https://api.anthropic.com/v1/messages');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST           => true,
    CURLOPT_HTTPHEADER     => ['content-type: application/json', 'x-api-key: ' . ANTHROPIC_API_KEY, 'anthropic-version: 2023-06-01'],
    CURLOPT_POSTFIELDS     => json_encode($payload, JSON_UNESCAPED_UNICODE),
    CURLOPT_TIMEOUT        => 300,
    CURLOPT_SSL_VERIFYPEER => true,
]);
$resp = curl_exec($ch); $http = curl_getinfo($ch, CURLINFO_HTTP_CODE); $cerr = curl_error($ch);
if ($cerr) ia_fallar(503, 'Error de conexión con la IA: ' . $cerr);
$data = json_decode((string) $resp, true);
if ($http < 200 || $http >= 300 || isset($data['error'])) ia_fallar($http ?: 500, 'IA: ' . ($data['error']['message'] ?? ('HTTP ' . $http)));
$out = '';
foreach (($data['content'] ?? []) as $b) { if (($b['type'] ?? '') === 'text') $out .= $b['text']; }
$out = trim(preg_replace('/^```(?:markdown|md)?\s*|\s*```$/i', '', trim($out)));
if ($out === '') ia_fallar(502, 'La IA no devolvió el informe. Probá de nuevo.');

echo json_encode(['ok' => true, 'informe' => $out, 'modelo' => $payload['model'], 'cortado' => ($data['stop_reason'] ?? '') === 'max_tokens'], JSON_UNESCAPED_UNICODE);
