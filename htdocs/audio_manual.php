<?php
/**
 * DASA — C&C  ·  Audios cargados a mano en "Buscar y analizar" (v2, 08/12/2026)
 * ───────────────────────────────────────────────────────────────────────────
 * ARCHIVO NUEVO: no reemplaza ni parchea a ningún otro. audio.php y transcribir.php solo leen el
 * NAS; este guarda, sirve y transcribe los audios que un supervisor sube a mano (v2/js/buscar.jsx,
 * botón "Cargar audio manual"). Aparecen en la grilla solo en esa sesión del navegador.
 *
 * Al subir quedan en uploads/audios_manuales/temporal/. Cuando se transcriben (o sea, cuando se
 * analizan) pasan a uploads/audios_manuales/<AAAAMM>/ y se conservan. Los que quedan en temporal
 * más de 48 h (no se hizo nada con ellos) se borran solos en la próxima subida.
 *
 *   POST multipart  accion=subir, audio=<archivo>       → {ok, grabacion, bytes}           (super)
 *   POST JSON       {accion:"transcribir", file}         → {transcripcion, motor}          (super)
 *   GET             ?f=<grabacion>                       → el audio (con Range)             (usuario)
 *
 * Nombre: man_<AAAAMM>_<20 hex>.<ext>, guardado en uploads/audios_manuales/<AAAAMM>/. Esa carpeta
 * lleva un .htaccess "Require all denied" (lo crea este script): solo se escucha por acá, con sesión.
 * Formatos: wav, mp3, m4a, ogg, webm, opus. Whisper acepta hasta 25 MB por archivo.
 */

require_once __DIR__ . '/config.php';

$origin  = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = [ALLOWED_ORIGIN, 'https://cyc.dasaargentina.com', 'http://localhost', 'http://127.0.0.1', 'http://192.168.0.245'];
header('Access-Control-Allow-Origin: ' . (in_array($origin, $allowed) ? $origin : ALLOWED_ORIGIN));
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Range');
header('Access-Control-Allow-Credentials: true');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

require_once __DIR__ . '/cyc_auth.php';   // sesión de Firebase (cookie cyc_sesion)

const AM_EXT  = ['wav' => 'audio/wav', 'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'ogg' => 'audio/ogg', 'webm' => 'audio/webm', 'opus' => 'audio/ogg'];
const AM_MAX  = 100 * 1024 * 1024;   // 100 MB por archivo (además rigen upload_max_filesize / post_max_size de php.ini)
const AM_WHISPER_MAX = 25 * 1024 * 1024;

function am_fallar(int $code, string $msg): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
function am_base(): string { return __DIR__ . '/uploads/audios_manuales'; }
// Valida el nombre y devuelve la ruta (o null). Es la ÚNICA puerta del nombre al disco.
function am_ruta(string $g): ?string {
    if (!preg_match('/^man_(\d{6})_[a-f0-9]{20}\.(wav|mp3|m4a|ogg|webm|opus)$/', $g, $m)) return null;
    $fija = am_base() . '/' . $m[1] . '/' . $g;
    $temp = am_base() . '/temporal/' . $g;
    return (!is_file($fija) && is_file($temp)) ? $temp : $fija;
}
function am_es_temporal(string $ruta): bool { return basename(dirname($ruta)) === 'temporal'; }
// Borra los audios subidos hace más de 48 h que nadie analizó.
function am_limpiar_temporal(): void {
    foreach (glob(am_base() . '/temporal/man_*') ?: [] as $f) {
        if (is_file($f) && filemtime($f) < time() - 48 * 3600) @unlink($f);
    }
}

// ── GET: escuchar / descargar ───────────────────────────────────────────────
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    cyc_requerir('usuario');
    $g = (string) ($_GET['f'] ?? '');
    $ruta = am_ruta($g);
    if (!$ruta || !is_file($ruta)) am_fallar(404, 'Audio no encontrado.');
    $ext = strtolower(pathinfo($ruta, PATHINFO_EXTENSION));
    $tam = filesize($ruta);
    $ini = 0; $fin = $tam - 1;
    header('Content-Type: ' . AM_EXT[$ext]);
    header('Accept-Ranges: bytes');
    header('Cache-Control: private, max-age=3600');
    header('Content-Disposition: inline; filename="' . $g . '"');
    if (isset($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $r)) {
        if ($r[1] === '' && $r[2] !== '') { $ini = max(0, $tam - (int) $r[2]); }
        else { $ini = (int) $r[1]; if ($r[2] !== '') $fin = min($fin, (int) $r[2]); }
        if ($ini > $fin || $ini >= $tam) { http_response_code(416); header("Content-Range: bytes */$tam"); exit; }
        http_response_code(206);
        header("Content-Range: bytes $ini-$fin/$tam");
    }
    header('Content-Length: ' . ($fin - $ini + 1));
    $fh = fopen($ruta, 'rb');
    fseek($fh, $ini);
    $resta = $fin - $ini + 1;
    while ($resta > 0 && !feof($fh)) { $buf = fread($fh, min(65536, $resta)); echo $buf; $resta -= strlen($buf); flush(); }
    fclose($fh);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') am_fallar(405, 'Metodo no permitido');
header('Content-Type: application/json; charset=utf-8');
$quien = cyc_requerir('super');   // subir y transcribir: los que analizan (supervisor, admin, propietario)

$body = [];
if (stripos((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== false) {
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
}
$accion = (string) ($_POST['accion'] ?? ($body['accion'] ?? ''));

// ── Subir ───────────────────────────────────────────────────────────────────
if ($accion === 'subir') {
    $f = $_FILES['audio'] ?? null;
    if (!$f) am_fallar(400, 'No llegó el archivo. Si es grande, puede que supere upload_max_filesize / post_max_size del servidor.');
    $err = $f['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) am_fallar(413, 'El archivo supera el tamaño máximo que acepta el servidor (php.ini: upload_max_filesize).');
    if ($err !== UPLOAD_ERR_OK) am_fallar(400, 'No se pudo recibir el archivo (código ' . $err . ').');
    if ($f['size'] < 1000) am_fallar(400, 'El archivo está vacío.');
    if ($f['size'] > AM_MAX) am_fallar(413, 'El archivo es demasiado grande (máximo 100 MB).');
    $ext = strtolower(pathinfo((string) ($f['name'] ?? ''), PATHINFO_EXTENSION));
    if (!isset(AM_EXT[$ext])) am_fallar(400, 'Formato no admitido (.' . $ext . '). Se aceptan: ' . implode(', ', array_keys(AM_EXT)) . '.');
    // El contenido tiene que ser audio de verdad (no alcanza con la extensión).
    $mime = function_exists('mime_content_type') ? strtolower((string) mime_content_type($f['tmp_name'])) : '';
    if ($mime !== '' && !preg_match('#^(audio/|video/webm|video/mp4|video/ogg|application/ogg|application/octet-stream)#', $mime)) {
        am_fallar(400, 'El archivo no parece un audio (' . $mime . ').');
    }
    $mes = date('Ym');
    $dir = am_base() . '/temporal';
    if (!is_dir($dir) && !@mkdir($dir, 0775, true)) am_fallar(500, 'No se pudo crear la carpeta de audios (permisos de escritura en uploads?).');
    am_limpiar_temporal();
    $ht = am_base() . '/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "# Solo se escuchan por audio_manual.php (con sesión)\nRequire all denied\nOptions -Indexes\n");
    $g = 'man_' . $mes . '_' . bin2hex(random_bytes(10)) . '.' . $ext;
    if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $g)) am_fallar(500, 'No se pudo guardar el archivo.');
    @chmod($dir . '/' . $g, 0644);
    echo json_encode(['ok' => true, 'grabacion' => $g, 'bytes' => (int) $f['size']], JSON_UNESCAPED_UNICODE);
    exit;
}

// ── Transcribir (Whisper, igual que transcribir.php) ────────────────────────
if ($accion === 'transcribir') {
    $g = (string) ($body['file'] ?? '');
    $ruta = am_ruta($g);
    if (!$ruta || !is_file($ruta)) am_fallar(404, 'Audio no encontrado.');
    if (!defined('OPENAI_API_KEY') || OPENAI_API_KEY === '') am_fallar(503, 'No está configurada la clave de OpenAI para transcribir.');
    if (filesize($ruta) > AM_WHISPER_MAX) am_fallar(413, 'El audio pesa más de 25 MB y Whisper no lo acepta. Convertilo a mp3 (o cortalo) y volvé a subirlo.');
    // Se analiza: el audio se conserva (sale de temporal a la carpeta del mes).
    if (am_es_temporal($ruta)) {
        $dest = am_base() . '/' . substr($g, 4, 6);
        if ((is_dir($dest) || @mkdir($dest, 0775, true)) && @rename($ruta, $dest . '/' . $g)) $ruta = $dest . '/' . $g;
    }
    $ext = strtolower(pathinfo($ruta, PATHINFO_EXTENSION));
    $ch = curl_init('https://api.openai.com/v1/audio/transcriptions');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST           => true,
        CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . OPENAI_API_KEY],
        CURLOPT_POSTFIELDS     => [
            'file'            => new CURLFile($ruta, AM_EXT[$ext], $g),
            'model'           => 'whisper-1',
            'language'        => 'es',
            'response_format' => 'json',
            'prompt'          => 'Llamada de cobranzas del estudio DASA en representación de un banco (Santander, Galicia). Se habla de mora, deuda de tarjeta de crédito, quita, plan de pagos, cuotas, honorarios, CBU, compromiso de pago y validación de identidad con DNI.',
        ],
        CURLOPT_TIMEOUT        => 280,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);
    $resp = curl_exec($ch); $http = curl_getinfo($ch, CURLINFO_HTTP_CODE); $cerr = curl_error($ch);
    $j = $resp ? json_decode($resp, true) : null;
    if ($cerr || $http < 200 || $http >= 300 || isset($j['error'])) {
        $motivo = $cerr ?: ($j['error']['message'] ?? ('HTTP ' . $http));
        $sinCredito = stripos($motivo, 'quota') !== false || stripos($motivo, 'billing') !== false;
        http_response_code(502);
        echo json_encode(['error' => 'No se pudo transcribir (OpenAI: ' . $motivo . ').', 'codigo' => $sinCredito ? 'openai_sin_credito' : 'openai_error'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $texto = trim((string) ($j['text'] ?? ''));
    $salida = ['transcripcion' => $texto, 'motor' => 'openai'];
    if (mb_strlen($texto) < 15) $salida['calidad'] = ['valida' => false, 'motivo' => 'casi no hay voz en el audio (transcripción vacía o muy corta)'];
    echo json_encode($salida, JSON_UNESCAPED_UNICODE);
    exit;
}

am_fallar(400, 'Acción inválida.');
