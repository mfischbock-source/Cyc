<?php
/**
 * DASA — C&C v2 · api/clientes.php (10/12/2026)
 * Configuración → Clientes: lista los clientes (los de la base fija de _lib.php + los agregados)
 * y deja agregar clientes nuevos, o carteras nuevas a uno existente. Lo agregado se guarda en
 * datos/clientes.json y _lib.php lo suma al mapa: impacta en el catálogo (Material, Gestores,
 * Parámetros, filtros de Buscar) y, si la cartera tiene CRM, en la búsqueda de Neotel.
 *
 * Acciones (POST JSON):
 *   {accion:"listar"}                                   → {ok, clientes:[{cliente, origen, carteras:[{crm, nombre, origen}]}], ocupados:[crm]}
 *   {accion:"guardar", cliente, carteras:[{crm,nombre}]} → super. Crea o reemplaza lo AGREGADO de ese cliente.
 *   {accion:"borrar", cliente}                          → super. Saca lo agregado (la base fija no se toca).
 * No toca Neotel: el CRM es un número de base ECRM_xxxx que el supervisor elige.
 */

require_once __DIR__ . '/_lib.php';   // CORS, POST, respond(), cyc_requerir('usuario'), mapas

$accion = (string) ($body['accion'] ?? '');

function cl_texto($v, int $max): string {
    $t = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string) $v));
    return function_exists('mb_substr') ? mb_substr($t, 0, $max) : substr($t, 0, $max);
}
function cl_escribir(array $lista): void {
    $f = archivoClientesExtra();
    $dir = dirname($f);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true)) respond(['error' => 'No se pudo crear la carpeta de datos de clientes.'], 500);
    if (!is_file($dir . '/.htaccess')) @file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");
    $json = json_encode(['clientes' => array_values($lista)], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    $tmp = $f . '.tmp';
    if (@file_put_contents($tmp, $json, LOCK_EX) === false || !@rename($tmp, $f)) respond(['error' => 'No se pudo guardar la lista de clientes (¿la carpeta v2/api/datos es escribible?).'], 500);
}

switch ($accion) {

    case 'listar': {
        $base = mapaClientesBase();
        $extra = [];
        foreach (clientesExtra() as $x) { $extra[trim((string) ($x['cliente'] ?? ''))] = $x; }
        $out = []; $ocupados = [];
        foreach (mapaClientesCompleto() as $cli => $carteras) {
            $deBase = $base[$cli] ?? null;
            $cs = [];
            foreach ($carteras as $c) {
                $esBase = false;
                foreach ((array) $deBase as $b) { if ((int) $b['crm'] === (int) ($c['crm'] ?? -1) && $b['nombre'] === $c['nombre']) { $esBase = true; break; } }
                $cs[] = ['crm' => $c['crm'] ?? null, 'nombre' => $c['nombre'], 'origen' => $esBase ? 'base' : 'agregado'];
                if (!empty($c['crm'])) $ocupados[] = (int) $c['crm'];
            }
            $x = $extra[$cli] ?? null;
            $out[] = ['cliente' => $cli, 'origen' => $deBase !== null ? 'base' : 'agregado', 'carteras' => $cs,
                'actualizadoEn' => $x['actualizadoEn'] ?? '', 'actualizadoPor' => $x['actualizadoPor'] ?? ''];
        }
        respond(['ok' => true, 'clientes' => $out, 'ocupados' => array_values(array_unique($ocupados))]);
    }

    case 'guardar': {
        $yo = cyc_requerir('super');
        $cli = cl_texto($body['cliente'] ?? '', 60);
        if (mb_strlen($cli) < 2) respond(['error' => 'Escribí el nombre del cliente (al menos 2 letras).'], 400);
        $base = mapaClientesBase();
        $extra = clientesExtra();
        // CRM ya usados por OTROS clientes (base + agregados), para no repetir una cartera de Neotel.
        $usados = [];
        foreach (mapaClientesCompleto() as $otro => $cs) {
            if ($otro === $cli) continue;
            foreach ($cs as $c) if (!empty($c['crm'])) $usados[(int) $c['crm']] = $otro;
        }
        $baseCrms = []; $baseNombres = [];
        foreach ((array) ($base[$cli] ?? []) as $b) { $baseCrms[] = (int) $b['crm']; $baseNombres[] = mb_strtolower($b['nombre']); }
        $carteras = []; $vistos = [];
        foreach (array_slice((array) ($body['carteras'] ?? []), 0, 50) as $c) {
            $nom = cl_texto($c['nombre'] ?? '', 60);
            $crmTxt = trim((string) ($c['crm'] ?? ''));
            $crm = null;
            if ($crmTxt !== '') {
                if (!preg_match('/^\d{1,4}$/', $crmTxt) || (int) $crmTxt < 1) respond(['error' => 'El CRM de "' . ($nom ?: $crmTxt) . '" tiene que ser un número de 1 a 9999 (el de la base ECRM_xxxx).'], 400);
                $crm = (int) $crmTxt;
                if (isset($usados[$crm])) respond(['error' => 'El CRM ' . $crm . ' ya es de ' . $usados[$crm] . '.'], 400);
            }
            if ($nom === '' && $crm === null) continue;
            if ($nom === '') $nom = 'CRM ' . $crm;
            if (in_array($crm, $baseCrms, true) || in_array(mb_strtolower($nom), $baseNombres, true)) continue;   // ya está en la base fija
            $k = $crm !== null ? 'c' . $crm : 'n' . mb_strtolower($nom);
            if (isset($vistos[$k])) respond(['error' => 'La cartera "' . $nom . '" está repetida.'], 400);
            $vistos[$k] = true;
            $carteras[] = ['crm' => $crm, 'nombre' => $nom];
        }
        if (!isset($base[$cli]) && !$carteras) respond(['error' => 'Cargá al menos una cartera del cliente (con su CRM si ya está en Neotel).'], 400);
        $nueva = []; $ok = false;
        foreach ($extra as $x) {
            if (trim((string) ($x['cliente'] ?? '')) === $cli) {
                if ($carteras) { $nueva[] = ['cliente' => $cli, 'carteras' => $carteras, 'actualizadoPor' => $yo['email'], 'actualizadoEn' => date('c')]; }
                $ok = true;
            } else $nueva[] = $x;
        }
        if (!$ok && $carteras) $nueva[] = ['cliente' => $cli, 'carteras' => $carteras, 'actualizadoPor' => $yo['email'], 'actualizadoEn' => date('c')];
        cl_escribir($nueva);
        respond(['ok' => true]);
    }

    case 'borrar': {
        cyc_requerir('super');
        $cli = cl_texto($body['cliente'] ?? '', 60);
        $extra = clientesExtra();
        $nueva = array_values(array_filter($extra, function ($x) use ($cli) { return trim((string) ($x['cliente'] ?? '')) !== $cli; }));
        if (count($nueva) === count($extra)) respond(['error' => 'Ese cliente no tiene nada agregado para borrar (los de la lista fija no se borran desde acá).'], 400);
        cl_escribir($nueva);
        respond(['ok' => true]);
    }

    default:
        respond(['error' => 'Acción desconocida: ' . $accion], 400);
}
