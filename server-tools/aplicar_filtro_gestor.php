<?php
/**
 * DASA — C&C · aplicar_filtro_gestor.php  (se corre UNA vez en el server, por línea de comandos)
 *
 *   php aplicar_filtro_gestor.php C:\ruta\a\htdocs            → muestra qué va a cambiar (no escribe)
 *   php aplicar_filtro_gestor.php C:\ruta\a\htdocs --aplicar  → hace backup y aplica
 *
 * Agrega a v2/api/buscar.php el filtro por gestor de "Buscar y analizar" (03/12/2026):
 * el navegador manda body.gestores = [IDs de operador de Neotel] y buscar.php se queda solo con
 * las llamadas de esos operadores (columna USUARIO). Son 3 inserciones; no pisa el resto del
 * archivo, así que sirve aunque la versión del server sea más nueva que la del zip.
 * Si algún punto de anclaje no aparece exactamente una vez, NO escribe nada y avisa.
 * Es idempotente: si el archivo ya tiene $gestoresReq, no hace nada.
 */
if (php_sapi_name() !== 'cli') { http_response_code(403); exit("Solo por línea de comandos.\n"); }

$dir = rtrim($argv[1] ?? '', '\\/');
$aplicar = in_array('--aplicar', $argv, true);
$ruta = "$dir/v2/api/buscar.php";
if ($dir === '' || !is_file($ruta)) exit("Uso: php aplicar_filtro_gestor.php <carpeta htdocs> [--aplicar]\n(no encontré v2/api/buscar.php en '$dir')\n");

$txt = file_get_contents($ruta);
if (strpos($txt, '$gestoresReq') !== false) exit("v2/api/buscar.php ya tiene el filtro por gestor: no hay nada que hacer.\n");

// Texto literal → regex que tolera diferencias de espacios/indentación.
function lit($s) { return '/' . preg_replace('/\\\\?\s+/', '\s+', preg_quote($s, '/')) . '/'; }

$reemplazos = [
    // 1) Leer y validar body.gestores (después de la validación del deudor)
    [lit("if (\$deudorReq !== '' && mb_strlen(\$deudorReq) < 3) respond(['error' => 'El nombre del deudor debe tener al menos 3 letras.'], 400);"),
     "\$0\n// Filtro por gestor (03/12/2026): IDs de operador de Neotel (columna USUARIO de las TK). Se aplica\n// al juntar las filas de cada tabla (así el tope de 5000 cuenta solo las del gestor) y otra vez antes de paginar.\n\$gestoresReq = [];\nif (!empty(\$body['gestores']) && is_array(\$body['gestores'])) {\n    foreach (\$body['gestores'] as \$g) { \$g = preg_replace('/\\D/', '', (string) \$g); if (\$g !== '' && strlen(\$g) <= 10) \$gestoresReq[\$g] = true; }\n}\nif (count(\$gestoresReq) > 200) respond(['error' => 'Demasiados gestores (máximo 200).'], 400);\n\$esDeGestor = function (\$r) use (\$gestoresReq) { return !\$gestoresReq || isset(\$gestoresReq[(string) (\$r['usuario'] ?? '')]); };"],
    // 2) Al juntar las filas de cada tabla TK
    [lit('foreach ($rowsTabla as $rw) $filasAll[] = $rw;'),
     'foreach ($rowsTabla as $rw) if ($esDeGestor($rw)) $filasAll[] = $rw;   // filtro por gestor (03/12/2026)'],
    // 3) Antes de ordenar y paginar (cubre las filas que se agregan en la sección 9)
    ['/(\/\/ ── 10\. Orden, tope, paginado[^\n]*\n)/u',
     "\$1if (\$gestoresReq) \$filasAll = array_values(array_filter(\$filasAll, \$esDeGestor));   // filtro por gestor (03/12/2026)\n"],
];

$nuevo = $txt; $errores = [];
foreach ($reemplazos as $i => $r) {
    $n = preg_match_all($r[0], $nuevo);
    if ($n !== 1) { $errores[] = "punto " . ($i + 1) . ": se esperaba 1 coincidencia y hay $n"; continue; }
    $nuevo = preg_replace($r[0], $r[1], $nuevo, 1);
}
if ($errores) exit("NO se cambió nada. v2/api/buscar.php no tiene lo esperado:\n  - " . implode("\n  - ", $errores) . "\nAvisale a quien armó la entrega.\n");

// Chequeo de sintaxis del resultado antes de escribir
$tmp = tempnam(sys_get_temp_dir(), 'buscar');
file_put_contents($tmp, $nuevo);
exec(escapeshellarg(PHP_BINARY) . ' -l ' . escapeshellarg($tmp) . ' 2>&1', $out, $rc);
@unlink($tmp);
if ($rc !== 0) exit("NO se cambió nada: el resultado tendría un error de sintaxis:\n" . implode("\n", $out) . "\n");

if (!$aplicar) {
    echo "OK: v2/api/buscar.php se puede parchear (3 inserciones). Corré de nuevo con --aplicar para escribir.\n";
    exit(0);
}
$bak = $ruta . '.bak-' . date('Ymd-His');
if (!copy($ruta, $bak)) exit("No pude hacer el backup ($bak): no se cambió nada.\n");
file_put_contents($ruta, $nuevo);
echo "Listo. Backup en $bak\n";
