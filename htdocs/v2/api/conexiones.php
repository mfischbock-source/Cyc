<?php
/**
 * DASA — C&C v2 · api/conexiones.php (14/12/2026) · ARCHIVO NUEVO
 * Configuración → Conexiones: estado de la conexión con Neotel y de lo que trae (audios, gestores,
 * tipificaciones, clientes), y la lista de gestores que aparecen en Neotel (para Usuarios → Gestores).
 *
 * Acciones (POST JSON, todas piden super):
 *   {accion:"estado"}            → {ok, config:{driver, host, puerto, base, rutaAudios},
 *                                    neotel:{ok, ms, error}, datos:{audios, gestores, tipificaciones, clientes}}
 *                                    cada dato = {ok, detalle, ms}
 *   {accion:"gestores", dias:30} → {ok, desde, gestores:[{id, ultimaFecha, marcadas, crms:[{crm, n, cliente, cartera}]}]}
 *
 * Solo lectura: TODO SQL contra Neotel pasa por consultar() (neotel_guard.php). No muestra ni
 * devuelve claves (la contraseña de la base vive en secrets.local.php).
 */

require_once __DIR__ . '/_lib.php';   // CORS, POST, respond(), cyc_requerir('usuario'), getDB(), mapas
cyc_requerir('super');

$accion = (string) ($body['accion'] ?? '');

function cx_ms(float $t0): int { return (int) round((microtime(true) - $t0) * 1000); }
function cx_rutaAudios(): string {
    return (string) (getenv('DASA_AUDIO_PATH_LOCAL') ?: (defined('NEOTEL_AUDIO_PATH') ? NEOTEL_AUDIO_PATH : ''));
}
// Tablas TK de los últimos $dias días (las que existen).
function cx_tablasRecientes(PDO $db, int $dias): array {
    $hasta = date('Y-m-d');
    $desde = date('Y-m-d', strtotime("-{$dias} days"));
    return tablasEnRango($db, $desde, $hasta);
}

switch ($accion) {

    case 'estado': {
        $driver = getenv('NEOTEL_DB_DRIVER') ?: (defined('NEOTEL_DB_DRIVER') ? NEOTEL_DB_DRIVER : 'auto');
        $config = [
            'driver'     => $driver,
            'host'       => defined('NEOTEL_DB_HOST') ? (string) NEOTEL_DB_HOST : '',
            'puerto'     => defined('NEOTEL_DB_PORT') ? (string) NEOTEL_DB_PORT : '',
            'base'       => defined('NEOTEL_DB_NAME') ? (string) NEOTEL_DB_NAME : '',
            'rutaAudios' => cx_rutaAudios(),
        ];
        $datos = [];

        // Audios: la carpeta del NAS (no pasa por la base).
        $t0 = microtime(true);
        $ruta = $config['rutaAudios'];
        $okAud = $ruta !== '' && @is_dir($ruta);
        $datos['audios'] = ['ok' => $okAud, 'ms' => cx_ms($t0),
            'detalle' => $ruta === '' ? 'No hay ruta de audios configurada (NEOTEL_AUDIO_PATH en config.php).'
                : ($okAud ? 'La carpeta de grabaciones responde.' : 'El servidor no llega a la carpeta de grabaciones.')];

        // Base de Neotel.
        $t0 = microtime(true);
        try {
            $db = getDB();
            consultar($db, 'SELECT 1 AS ok');
            $neotel = ['ok' => true, 'ms' => cx_ms($t0), 'error' => ''];
        } catch (Throwable $e) {
            $neotel = ['ok' => false, 'ms' => cx_ms($t0), 'error' => $e->getMessage()];
            $sin = ['ok' => false, 'ms' => 0, 'detalle' => 'Sin conexión con la base de Neotel.'];
            $datos['gestores'] = $sin; $datos['tipificaciones'] = $sin; $datos['clientes'] = $sin;
            respond(['ok' => true, 'config' => $config, 'neotel' => $neotel, 'datos' => $datos]);
        }

        // Gestores: operadores con actividad en los últimos 30 días.
        $t0 = microtime(true);
        try {
            $r = consultar($db, "SELECT COUNT(DISTINCT USUARIO) AS n FROM [TEL_LOGS].[dbo].[_PRODUCTIVIDAD_DIARIA_USUARIO] WHERE FECHA >= ?", [date('Y-m-d', strtotime('-30 days'))]);
            $n = (int) ($r[0]['n'] ?? 0);
            $datos['gestores'] = ['ok' => $n > 0, 'ms' => cx_ms($t0), 'detalle' => $n . ' gestor' . ($n === 1 ? '' : 'es') . ' con actividad en los últimos 30 días.'];
        } catch (Throwable $e) { $datos['gestores'] = ['ok' => false, 'ms' => cx_ms($t0), 'detalle' => 'No se pudo leer: ' . $e->getMessage()]; }

        // Tipificaciones: las de cada cartera con CRM.
        $t0 = microtime(true);
        $total = 0; $fallan = [];
        foreach (carterasConocidas() as $crm) {
            try {
                $r = consultar($db, "SELECT COUNT(DISTINCT DESCRIPCION) AS n FROM [" . nombreEcrm($crm) . "].[dbo].[SUBCATEGORIAS] WHERE DESCRIPCION IS NOT NULL");
                $total += (int) ($r[0]['n'] ?? 0);
            } catch (Throwable $e) { $fallan[] = $crm; }
        }
        $datos['tipificaciones'] = ['ok' => $total > 0, 'ms' => cx_ms($t0),
            'detalle' => $total . ' tipificaciones en ' . (count(carterasConocidas()) - count($fallan)) . ' cartera(s)'
                . ($fallan ? '. No se pudo leer el CRM ' . implode(', ', $fallan) . '.' : '.')];

        // Clientes: CRM con llamadas en los últimos 3 días, y cuáles no tienen cliente cargado.
        $t0 = microtime(true);
        try {
            $activos = [];
            foreach (cx_tablasRecientes($db, 3) as $tk) {
                foreach (consultar($db, "SELECT DISTINCT CRM FROM [TEL_LOGS].[dbo].[$tk] WHERE CRM > 0") as $x) $activos[(int) $x['CRM']] = true;
            }
            $conocidos = array_flip(carterasConocidas());
            $sinCliente = array_values(array_filter(array_keys($activos), function ($c) use ($conocidos) { return !isset($conocidos[$c]); }));
            sort($sinCliente);
            $datos['clientes'] = ['ok' => count($activos) > 0, 'ms' => cx_ms($t0), 'sinCliente' => $sinCliente,
                'detalle' => count($activos) . ' cartera(s) con llamadas en los últimos 3 días'
                    . ($sinCliente ? '; sin cliente cargado: CRM ' . implode(', ', $sinCliente) . '.' : ', todas con su cliente cargado.')];
        } catch (Throwable $e) { $datos['clientes'] = ['ok' => false, 'ms' => cx_ms($t0), 'detalle' => 'No se pudo leer: ' . $e->getMessage()]; }

        respond(['ok' => true, 'config' => $config, 'neotel' => $neotel, 'datos' => $datos]);
    }

    case 'gestores': {
        $dias = clampInt($body['dias'] ?? 30, 1, 90, 30);
        $desde = date('Y-m-d', strtotime("-{$dias} days"));
        try { $db = getDB(); } catch (Throwable $e) { respond(['error' => 'Sin conexión con Neotel: ' . $e->getMessage()], 503); }
        try {
            $rows = consultar($db, "SELECT USUARIO AS id, CONVERT(varchar(10), MAX(FECHA), 120) AS ultimaFecha, SUM(AGENT) AS marcadas
                FROM [TEL_LOGS].[dbo].[_PRODUCTIVIDAD_DIARIA_USUARIO] WHERE FECHA >= ? AND USUARIO IS NOT NULL GROUP BY USUARIO", [$desde]);
        } catch (Throwable $e) { respond(['error' => 'No se pudo leer la lista de gestores de Neotel: ' . $e->getMessage()], 500); }
        $out = [];
        foreach ($rows as $r) {
            $id = trim((string) $r['id']);
            if ($id === '') continue;
            $out[$id] = ['id' => $id, 'ultimaFecha' => (string) $r['ultimaFecha'], 'marcadas' => (int) $r['marcadas'], 'crms' => []];
        }
        // Cartera de cada uno: sus llamadas por CRM en los últimos 5 días (para sugerir el cliente).
        try {
            foreach (cx_tablasRecientes($db, 5) as $tk) {
                foreach (consultar($db, "SELECT USUARIO AS id, CRM AS crm, COUNT(*) AS n FROM [TEL_LOGS].[dbo].[$tk] WHERE CRM > 0 AND USUARIO IS NOT NULL GROUP BY USUARIO, CRM") as $x) {
                    $id = trim((string) $x['id']); $crm = (int) $x['crm'];
                    if (!isset($out[$id])) continue;
                    $out[$id]['crms'][$crm] = ($out[$id]['crms'][$crm] ?? 0) + (int) $x['n'];
                }
            }
        } catch (Throwable $e) { /* sin cartera sugerida: la lista sale igual */ }
        foreach ($out as &$g) {
            arsort($g['crms']);
            $lst = [];
            foreach ($g['crms'] as $crm => $n) { $cn = crmNombre((int) $crm); $lst[] = ['crm' => (int) $crm, 'n' => $n, 'cliente' => $cn['cliente'], 'cartera' => $cn['cartera']]; }
            $g['crms'] = $lst;
        }
        unset($g);
        respond(['ok' => true, 'desde' => $desde, 'gestores' => array_values($out)]);
    }

    default:
        respond(['error' => 'Acción desconocida: ' . $accion], 400);
}
