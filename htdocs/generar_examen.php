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
 *   documentos: [{path: "cap2/<cartera>/<archivo>.pdf", titulo}, …]   (paths de upload.php; la IA los lee:
 *                PDF tal cual; Word, PowerPoint y Excel (.docx/.pptx/.xlsx) como texto extraído acá)
 *   existentes: ["pregunta ya cargada", …]        (para no repetirlas)
 * }
 * Devuelve {ok, preguntas: [{preg, opciones, correcta} | {preg, esperada}], modelo, leidos, noLeidos}.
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

if (!defined('ANTHROPIC_API_KEY') || ANTHROPIC_API_KEY === '') ge_fallar(503, 'No está configurada la clave de Anthropic.');

// ── Documentos del material (subidos con upload.php): la IA arma las preguntas con su contenido ──
// PDF: va tal cual (Claude lo lee, texto e imágenes). Word/PowerPoint/Excel nuevos: se extrae el texto
// acá con ZipArchive (la extensión zip ya la pide la v2). .doc/.ppt/.xls viejos no se pueden leer.
function ge_texto_office(string $full, string $ext): string {
    if (!class_exists('ZipArchive')) return '';
    $z = new ZipArchive();
    if ($z->open($full) !== true) return '';
    $partes = [];
    $limpiar = function (string $xml, string $finParrafo): string {
        $xml = str_replace($finParrafo, "\n", $xml);
        return trim(preg_replace("/[ \t]+/", ' ', html_entity_decode(strip_tags($xml), ENT_QUOTES | ENT_XML1, 'UTF-8')));
    };
    if ($ext === 'docx') {
        $x = $z->getFromName('word/document.xml');
        if ($x !== false) $partes[] = $limpiar($x, '</w:p>');
    } elseif ($ext === 'pptx') {
        $slides = [];
        for ($i = 0; $i < $z->numFiles; $i++) {
            $n = $z->getNameIndex($i);
            if (preg_match('#^ppt/slides/slide(\d+)\.xml$#', $n, $m)) $slides[(int) $m[1]] = $n;
        }
        ksort($slides);
        foreach ($slides as $num => $n) { $x = $z->getFromName($n); if ($x !== false) $partes[] = "[Diapositiva $num]\n" . $limpiar($x, '</a:p>'); }
    } elseif ($ext === 'xlsx') {
        $x = $z->getFromName('xl/sharedStrings.xml');
        if ($x !== false) $partes[] = $limpiar($x, '</si>');
    }
    $z->close();
    return mb_substr(trim(implode("\n\n", $partes)), 0, 120000);
}
$BASE = defined('CONTENIDO_UPLOAD_DIR') ? CONTENIDO_UPLOAD_DIR : (__DIR__ . '/uploads/capacitaciones');
$baseReal = realpath($BASE);
$listaDocs = is_array($in['documentos'] ?? null) ? $in['documentos'] : array_map(function ($p) { return ['path' => $p]; }, (array) ($in['pdfs'] ?? []));
$docs = []; $leidos = []; $noLeidos = []; $bytesPdf = 0; $charsTxt = 0;
foreach ($listaDocs as $d) {
    if (count($docs) >= 20) break;
    $rel = ltrim(str_replace('\\', '/', is_string($d['path'] ?? null) ? $d['path'] : ''), '/');
    $titulo = ge_texto($d['titulo'] ?? '', 200) ?: basename($rel);
    $ext = strtolower(pathinfo($rel, PATHINFO_EXTENSION));
    if ($rel === '' || strpos($rel, '..') !== false) continue;
    $full = $baseReal ? realpath($baseReal . '/' . $rel) : false;
    if (!$full || strpos($full, $baseReal . DIRECTORY_SEPARATOR) !== 0 || !is_file($full)) { $noLeidos[] = $titulo . ' (no está en el servidor)'; continue; }
    if ($ext === 'pdf') {
        $tam = filesize($full);
        if ($tam <= 0 || $bytesPdf + $tam > 24 * 1024 * 1024) { $noLeidos[] = $titulo . ' (supera el tamaño total que puede leer la IA)'; continue; }
        $bytesPdf += $tam;
        $docs[] = ['type' => 'document', 'title' => $titulo, 'source' => ['type' => 'base64', 'media_type' => 'application/pdf', 'data' => base64_encode((string) file_get_contents($full))]];
        $leidos[] = $titulo;
    } elseif (in_array($ext, ['docx', 'pptx', 'xlsx'], true)) {
        $txt = ge_texto_office($full, $ext);
        if ($txt === '') { $noLeidos[] = $titulo . ' (no se pudo sacar el texto)'; continue; }
        if ($charsTxt + mb_strlen($txt) > 300000) { $noLeidos[] = $titulo . ' (demasiado texto en total)'; continue; }
        $charsTxt += mb_strlen($txt);
        $docs[] = ['type' => 'document', 'title' => $titulo, 'source' => ['type' => 'text', 'media_type' => 'text/plain', 'data' => $txt]];
        $leidos[] = $titulo;
    } else {
        $noLeidos[] = $titulo . ' (formato ' . ($ext ?: '?') . ': la IA lee PDF, Word, PowerPoint y Excel nuevos)';
    }
}
if (!count($docs)) ge_fallar(400, 'La IA arma el examen con el material: subí al menos un documento (PDF, Word, PowerPoint o Excel).' . (count($noLeidos) ? ' No se pudo leer: ' . implode('; ', $noLeidos) . '.' : ''));

// ── Pedido a Claude ─────────────────────────────────────────────────────────
$DIF = ['facil' => 'fácil (conceptos básicos, respuestas directas)', 'media' => 'media (aplicar lo aprendido a situaciones comunes)', 'dificil' => 'difícil (casos complejos, matices, objeciones del deudor)'];
if ($tipo === 'multiple') {
    $item = [
        'type' => 'object',
        'properties' => [
            'preg'     => ['type' => 'string'],
            'opciones' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Entre 3 y 5 opciones (ideal 4), una sola correcta'],
            'correcta' => ['type' => 'integer', 'description' => 'Índice (desde 0) de la opción correcta'],
            'fuente'   => ['type' => 'string', 'description' => 'Documento y parte del material de donde sale la pregunta y su respuesta (ej.: "Manual de cobranzas, sección Validación de identidad")'],
        ],
        'required' => ['preg', 'opciones', 'correcta', 'fuente'], 'additionalProperties' => false,
    ];
    $formato = 'multiple choice: cada pregunta con 4 opciones (una sola correcta, las incorrectas verosímiles; variá la posición de la correcta).';
} else {
    $item = [
        'type' => 'object',
        'properties' => [
            'preg'     => ['type' => 'string'],
            'esperada' => ['type' => 'string', 'description' => 'Respuesta esperada o puntos que tiene que mencionar, para que la IA corrija'],
            'fuente'   => ['type' => 'string', 'description' => 'Documento y parte del material de donde sale la pregunta y su respuesta (ej.: "Manual de cobranzas, sección Validación de identidad")'],
        ],
        'required' => ['preg', 'esperada', 'fuente'], 'additionalProperties' => false,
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
    . "REGLA PRINCIPAL: el examen se basa EXCLUSIVAMENTE en los documentos del material que se adjuntan. "
    . "Cada pregunta, cada opción correcta y cada respuesta esperada tienen que salir de lo que dicen esos documentos y poder verificarse en ellos. "
    . "No uses conocimientos generales de cobranzas, leyes, buenas prácticas ni nada que no esté escrito en el material, aunque sea correcto. "
    . "Las opciones incorrectas tienen que ser claramente incorrectas según el material. "
    . "El pedido del supervisor y la descripción de a quién va dirigido solo orientan el enfoque, el estilo y los ejemplos: nunca agregan contenido. "
    . "Si el pedido menciona un tema que no está en el material, ignorá esa parte. "
    . "En 'fuente' indicá de qué documento y de qué parte sale cada pregunta. "
    . "Repartí las preguntas entre los distintos documentos y temas. No inventes datos (montos, productos, políticas, plazos) que no estén en el material. "
    . "Si el material no alcanza para la cantidad pedida, devolvé menos preguntas antes que inventar.";
$texto = "Material: " . ($matNombre !== '' ? $matNombre : '(sin nombre)') . "\n"
    . ($matDesc !== '' ? "Descripción: $matDesc\n" : '')
    . (count($archivos) ? "Archivos del material: " . implode(' · ', $archivos) . "\n" : '')
    . "\nTipo de examen: $formato\n"
    . "Dificultad: " . $DIF[$dificultad] . "\n"
    . "Cantidad: $cantidad preguntas\n"
    . ($pedido !== '' ? "Pedido del supervisor: $pedido\n" : '')
    . (count($existentes) ? "\nYa están en el examen (no las repitas ni las reformules):\n- " . implode("\n- ", $existentes) . "\n" : '')
    . "\nArmá las $cantidad preguntas usando solo lo que dicen los documentos adjuntos.";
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
        $preguntas[] = ['preg' => $preg, 'opciones' => $ops, 'correcta' => $c, 'fuente' => ge_texto($p['fuente'] ?? '', 300)];
    } else {
        $preguntas[] = ['preg' => $preg, 'esperada' => ge_texto($p['esperada'] ?? '', 2000), 'fuente' => ge_texto($p['fuente'] ?? '', 300)];
    }
    if (count($preguntas) >= $cantidad) break;
}
if (!count($preguntas)) ge_fallar(502, 'La IA no devolvió preguntas válidas. Probá de nuevo o cambiá el pedido.');

echo json_encode(['ok' => true, 'preguntas' => $preguntas, 'modelo' => $payload['model'], 'leidos' => $leidos, 'noLeidos' => $noLeidos], JSON_UNESCAPED_UNICODE);
