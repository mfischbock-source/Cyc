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
 * Devuelve {ok, informe: "texto en Markdown simple", analisis: {"N": "análisis de la llamada N"}, modelo}. No guarda nada.
 * Marcadores en el informe: [[audio:N]] y [[analisis:N]] (el navegador los cambia por botones a Google Drive).
 * Modelo: INFORME_MODELO de config.php o, si no está, claude-sonnet-4-5.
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
@set_time_limit(360);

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
$prompt  = ia_texto($in['informe']['prompt'] ?? '', 20000);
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

// 10/12/2026 (3ª versión): el prompt del tipo de informe es LA consigna. Va en el system prompt (lo que más
// pesa) y se repite al final del mensaje; las reglas de DASA solo agregan lo que el prompt no diga
// (audios con [[audio:N]], no inventar, sin datos del deudor) y no imponen ninguna estructura propia.
const IA_SEPARADOR = '<<<ANALISIS_POR_LLAMADA>>>';
$sistema = "Sos analista de calidad de DASA, un call center de cobranzas de Argentina. Vas a auditar llamadas y redactar un informe "
    . "para enviar al CLIENTE (la empresa que contrata la cobranza), en español rioplatense, profesional y claro.\n\n"
    . "LA CONSIGNA es el prompt del tipo de informe que está entre <consigna> y </consigna>. Es la instrucción principal y manda sobre todo lo demás:\n"
    . "- Analizá cada llamada (su transcripción) con los criterios, puntos y escala que pida la consigna.\n"
    . "- El informe tiene que tener EXACTAMENTE la estructura que pide la consigna: el título, las secciones, las tablas/grillas con sus columnas, "
    . "el análisis de cada audio, en el mismo orden y con los mismos nombres. Si pide una grilla con la calificación de cada gestor, una fila por gestor. "
    . "Si pide el análisis de cada audio, uno por cada llamada.\n"
    . "- NO agregues secciones, títulos, tablas, notas ni aclaraciones que la consigna no pida, y no saques ni resumas las que pide. "
    . "No uses una plantilla propia de informe.\n"
    . "- Si la consigna no indica una escala de calificación, usá 'escalaDeCalificacion' de los datos generales.\n\n"
    . "<consigna>\n" . $prompt . "\n</consigna>\n\n"
    . "REGLAS DE DASA (además de la consigna):\n"
    . "- AUDIOS: cada llamada tiene un número (Llamada N). Donde la consigna pida el audio, la grabación o un botón/link para escucharla o descargarla, "
    . "escribí exactamente el marcador [[audio:N]] (por ejemplo en una columna 'Audio' de una tabla, o junto al análisis de esa llamada). "
    . "Donde pida un botón/link para descargar o ver el análisis de esa llamada, escribí exactamente [[analisis:N]]. "
    . "La plataforma reemplaza cada marcador por un botón que lleva al archivo guardado en Google Drive. No escribas links, rutas ni nombres de archivo. "
    . "Cada marcador es un botón chico de descarga: si una celda agrupa varias llamadas (por ejemplo la fila de un gestor), poné ahí los marcadores de todas sus llamadas, separados por un espacio. "
    . "Si la consigna no pide audios ni análisis descargables, no pongas marcadores.\n"
    . "- LLAMADAS EN EL INFORME: no detalles las llamadas una por una (ni una tabla con una fila por llamada, ni una sección por llamada) salvo que la consigna pida explícitamente un detalle por llamada. "
    . "Si la consigna pide una grilla por gestor, una fila por gestor con los botones de todas sus llamadas. "
    . "Pedir 'el audio' o 'el análisis del audio' se cumple con los botones [[audio:N]] y [[analisis:N]]: el análisis completo va en el documento de cada llamada, no dentro del informe.\n"
    . "- ANÁLISIS DE CADA LLAMADA (además del informe): después del informe escribí una línea que diga exactamente " . IA_SEPARADOR . " y, a continuación, "
    . "el análisis completo de CADA llamada según la consigna (criterios evaluados con cumple/no cumple y por qué, calificación y observaciones), "
    . "cada uno empezando con una línea que diga exactamente [[llamada:N]]. Ese análisis se guarda como un documento aparte por llamada (es el que descarga el botón [[analisis:N]]); "
    . "no lo resumas ni lo repitas dentro del informe salvo que la consigna lo pida.\n"
    . "- Basate SOLO en las transcripciones y los datos que se te pasan: no inventes cifras, nombres, montos ni hechos. "
    . "Los conteos, promedios y porcentajes tienen que salir de contar las llamadas analizadas.\n"
    . "- Una llamada sin transcripción o que no es una conversación real (buzón, silencio, cortada) no se evalúa; mencionala solo donde la consigna lo permita.\n"
    . "- No incluyas datos personales de deudores (nombres, DNI, teléfonos, direcciones). Los nombres de los gestores sí.\n"
    . "- ENCABEZADO: el informe ya sale con un membrete de DASA (logo, cliente, período, cantidad de llamadas y fecha de emisión): no repitas esos datos en un encabezado; empezá con el título (#) que pida la consigna.\n"
    . "- Formato: Markdown simple, sin bloques de código: títulos con # y ##, listas con -, negritas con ** y tablas con |. "
    . "Devolvé solo el informe, sin comentarios antes ni después.";
$texto = "Tipo de informe: " . ($nombre !== '' ? $nombre : 'Informe de auditoría') . "\n"
    . "Cliente: " . ($cliente !== '' ? $cliente : '(varios)') . "\n"
    . ($periodo !== '' ? "Período de las llamadas: $periodo\n" : '')
    . "Fecha del informe: " . date('d/m/Y') . "\n\n"
    . "Datos generales (JSON):\n" . $resumen . "\n\n"
    . "Llamadas a auditar (" . count($lineas) . "):\n\n" . implode("\n\n", $lineas) . "\n\n"
    . "Ahora redactá el informe siguiendo AL PIE DE LA LETRA la consigna (el prompt del tipo de informe), que repito:\n"
    . "<consigna>\n" . $prompt . "\n</consigna>";
// Modelo: INFORME_MODELO si está en config.php; si no, Sonnet (Haiku seguía mal las consignas largas
// y armaba su propia estructura). Es UNA llamada por informe, no por audio.
$modeloInforme = defined('INFORME_MODELO') && INFORME_MODELO ? INFORME_MODELO : 'claude-sonnet-4-5';
$payload = [
    'model'      => $modeloInforme,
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
    CURLOPT_TIMEOUT        => 330,
    CURLOPT_SSL_VERIFYPEER => true,
]);
$resp = curl_exec($ch); $http = curl_getinfo($ch, CURLINFO_HTTP_CODE); $cerr = curl_error($ch);
if ($cerr) ia_fallar(503, 'Error de conexión con la IA: ' . $cerr);
$data = json_decode((string) $resp, true);
if ($http < 200 || $http >= 300 || isset($data['error'])) ia_fallar($http ?: 500, 'IA: ' . ($data['error']['message'] ?? ('HTTP ' . $http)));
$out = '';
foreach (($data['content'] ?? []) as $b) { if (($b['type'] ?? '') === 'text') $out .= $b['text']; }
// El análisis de cada llamada viene después de IA_SEPARADOR, cada uno detrás de [[llamada:N]].
$analisis = [];
$pos = strpos($out, IA_SEPARADOR);
if ($pos !== false) {
    $resto = substr($out, $pos + strlen(IA_SEPARADOR));
    $out   = substr($out, 0, $pos);
    $partes = preg_split('/^\s*\[\[\s*llamada\s*:\s*(\d+)\s*\]\]\s*$/mi', $resto, -1, PREG_SPLIT_DELIM_CAPTURE);
    for ($k = 1; $k + 1 < count($partes); $k += 2) {
        $txt = trim(preg_replace('/^```(?:markdown|md)?\s*|\s*```$/i', '', trim($partes[$k + 1])));
        if ($txt !== '') $analisis[(string) (int) $partes[$k]] = $txt;
    }
}
$out = trim(preg_replace('/^```(?:markdown|md)?\s*|\s*```$/i', '', trim($out)));
if ($out === '') ia_fallar(502, 'La IA no devolvió el informe. Probá de nuevo.');

echo json_encode(['ok' => true, 'informe' => $out, 'analisis' => (object) $analisis, 'modelo' => $payload['model'], 'cortado' => ($data['stop_reason'] ?? '') === 'max_tokens'], JSON_UNESCAPED_UNICODE);
