// PANTALLA "Buscar y analizar" — dueño: workstream C. Contrato: PLAN-V2.md secciones 3 y 4.
// Diseño: maqueta aprobada "A + B · Combinada" (vistaD) — clases de estilos.css + V2.C para lo inline.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
(function () {
  var LS_METODO = "dasa_v2_buscar_metodo";
  var LS_PROMPT_MEDIDA = "dasa_v2_buscar_prompt_medida";
  // Opciones especiales del selector de método (no son docs de metodos_analisis).
  var MODO_CLIENTE = "__cliente";   // parámetro predeterminado del cliente de cada llamada (o el id de un parámetro puntual)
  var MODO_MEDIDA = "__medida";     // prompt escrito en el momento
  var POR_PAGINA = 100;
  var NOTA_LABEL = { 1: "Deficiente", 2: "Regular", 3: "Bueno" };

  // ── Helpers puros (probados contra la lógica del frontend viejo) ───────────────────────
  // Campo único "Deudor": separa lo escrito en nombre (palabras con letras) y números (DNI, teléfono,
  // ID de llamada; el servidor los reconoce por el largo). Ej.: "garcia maria 20123456".
  function separarDeudor(texto) {
    var palabras = [], nums = [];
    String(texto || "").split(/[\s,;]+/).forEach(function (t) {
      if (!t) return;
      if (/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(t)) palabras.push(t); else nums.push(t);
    });
    return { nombre: palabras.join(" ").trim(), numeros: parseNumerosMasivo(nums.join(" ")), numerosInvalidos: nums.filter(function (t) { var d = t.replace(/\D/g, ""); return d && (d.length < 4 || d.length > 13); }) };
  }
  function tipoNumero(d) { var L = d.length; return L === 9 ? "ID de llamada" : (L >= 10 ? "teléfono" : (L >= 7 ? "DNI" : "operador / contacto")); }

  function parseNumerosMasivo(texto) {
    var tokens = String(texto || "").split(/[\s,;]+/);
    var out = [], vistos = {};
    tokens.forEach(function (t) {
      var d = String(t == null ? "" : t).replace(/\D/g, "");
      if (d.length >= 4 && d.length <= 13 && !vistos[d]) { vistos[d] = 1; out.push(d); }
    });
    return out.slice(0, 300);
  }
  function diffDias(desde, hasta) {
    var a = new Date(desde + "T12:00:00"), b = new Date(hasta + "T12:00:00");
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }
  function fmtFechaHora(inicio) {
    var s = String(inicio || "");
    if (s.length < 16) return s || "—";
    return s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) + " " + s.slice(11, 16);
  }
  function esReciente24h(inicio) {
    var t = new Date(String(inicio || "").replace(" ", "T")).getTime();
    if (isNaN(t)) return false;
    return (Date.now() - t) < 24 * 3600 * 1000;
  }
  // Score = Σ peso·nota/3 ÷ Σ peso de los que aplican (escala 1-3) · promedio ponderado de puntajes 0-100 (escala 100).
  function calcularScore(an) {
    var cr = Array.isArray(an && an.criterios) ? an.criterios : [];
    var escala13 = an && an.escala === "1-3";
    var sp = 0, sw = 0;
    cr.forEach(function (c) {
      if (!c || c.aplica === false || typeof c.peso !== "number") return;
      if (escala13 && typeof c.nota === "number") { sp += c.peso * c.nota / 3; sw += c.peso; }
      else if (!escala13 && typeof c.puntaje === "number") { sp += c.peso * c.puntaje / 100; sw += c.peso; }
    });
    if (!sw) return null;
    return Math.round(sp / sw * 10000) / 100;
  }
  function normNombreArchivo(nombre) { return /\.(xlsx|xls)$/i.test(String(nombre || "").toLowerCase()); }
  function leerArchivoNumeros(file, cb) {
    if (!file) return;
    var esExcel = normNombreArchivo(file.name);
    var terminar = function (nums) {
      if (!nums.length) { cb(null, "⚠️ No se encontraron números válidos (4 a 13 dígitos) en el archivo."); return; }
      var extra = nums.length > 300 ? " · se usan los primeros 300" : "";
      cb(nums.slice(0, 300).join("\n"), "✓ " + nums.length + " número" + (nums.length === 1 ? "" : "s") + " cargado" + (nums.length === 1 ? "" : "s") + " desde " + (file.name || "archivo") + extra + ".");
    };
    var reader = new FileReader();
    reader.onerror = function () { cb(null, "⚠️ No se pudo leer el archivo."); };
    if (esExcel) {
      if (!window.XLSX) { cb(null, "⚠️ No se pudo cargar el lector de Excel (revisá la conexión)."); return; }
      reader.onload = function (ev) {
        try {
          var wb = window.XLSX.read(new Uint8Array(ev.target.result), { type: "array" });
          var tokens = [];
          wb.SheetNames.forEach(function (sn) {
            var arr = window.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: "", blankrows: false });
            arr.forEach(function (fila) { (fila || []).forEach(function (celda) { tokens.push(celda); }); });
          });
          terminar(parseNumerosMasivo(tokens.join(" ")));
        } catch (e) { cb(null, "⚠️ No se pudo leer el Excel: " + ((e && e.message) || e)); }
      };
      reader.readAsArrayBuffer(file);
    } else {
      reader.onload = function (ev) { terminar(parseNumerosMasivo(String(ev.target.result || ""))); };
      reader.readAsText(file);
    }
  }
  function filtrosIniciales() {
    return { desde: V2.primeroDeMes(), hasta: V2.hoy(), clientes: [], crms: [], tipifs: [], gestores: [], deudor: "" };
  }
  // Carteras disponibles para el panel: si hay clientes tildados, solo las suyas; si no, todas (con su cliente dueño).
  function carterasDisponibles(catalogo, clientesSel) {
    var fuente = clientesSel.length ? catalogo.filter(function (c) { return clientesSel.indexOf(c.cliente) >= 0; }) : catalogo;
    var out = [];
    fuente.forEach(function (c) { (c.carteras || []).forEach(function (ct) { out.push({ crm: ct.crm, nombre: ct.nombre, cliente: c.cliente }); }); });
    return out;
  }
  // Bracket visual (maqueta): ok >=80 · av (aviso) >=70 · mal <70 · na = no evaluable.
  // Calificación según la escala de Configuración → Calificación del audio (V2.calificar en nucleo.jsx).
  function claseScore(r) {
    if (!r || r.es_valida === false || typeof r.score !== "number") return "v2-score v2-score-na";
    return "v2-score";
  }
  // Aceptan un % o un resultado de analisis_v2 (con resultado, usa la escala de su parámetro).
  function nivelDe(x) { return (x && typeof x === "object") ? V2.calificarResultado(x) : V2.calificar(x); }
  function estiloNivel(score) {
    var n = nivelDe(score);
    return n ? { background: n.color + "14", color: n.color, borderColor: n.color + "55" } : {};
  }
  function colorScore(s) { var n = nivelDe(s); return n ? n.color : V2.C.muted; }
  function nombreNivel(s) { var n = nivelDe(s); return n ? n.nombre : "Sin calificación"; }
  // ¿Los criterios vienen como cumple / no cumple (100 / 0)? (parámetros con tabla de temas)
  function esBinario(an) {
    var cr = Array.isArray(an && an.criterios) ? an.criterios : [];
    return cr.length > 0 && cr.every(function (c) { return !c || c.aplica === false || c.puntaje === 0 || c.puntaje === 100; });
  }

  // ═══════════════════════════ Sub-componentes de filtros ═══════════════════════════════

  function ListaConTilde(props) { // {items:[{key,label,count}], seleccion:[key], onChange, vacio}
    var items = props.items || [], sel = props.seleccion || [];
    var toggle = function (k) { var n = sel.indexOf(k) >= 0 ? sel.filter(function (x) { return x !== k; }) : sel.concat([k]); props.onChange(n); };
    if (!items.length) return <div className="v2-sub">{props.vacio || "Sin opciones."}</div>;
    return <div className="v2-facetas-lista" style={props.maxH ? { maxHeight: props.maxH, overflowY: "auto" } : {}}>
      {items.map(function (it) {
        var on = sel.indexOf(it.key) >= 0;
        return <label key={it.key} style={on ? { background: V2.C.pale, borderRadius: 6 } : {}}>
          <span><input type="checkbox" checked={on} onChange={function () { toggle(it.key); }} style={{ marginRight: 6, accentColor: V2.C.green }} />{it.label}</span>
          {typeof it.count === "number" && <span>{it.count}</span>}
        </label>;
      })}
    </div>;
  }

  // Desplegable con tildes (varios a la vez). Se cierra con click afuera o Escape.
  function DesplegableMulti(props) { // {id, items:[{key,label,count}], seleccion:[key], onChange, todos, vacio}
    var stA = useState(false); var abierto = stA[0], setAbierto = stA[1];
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stPos = useState(null); var pos = stPos[0], setPos = stPos[1];   // props.flotante: posición fija del panel
    var cajaRef = useRef(null);
    useEffect(function () {
      if (!abierto) return;
      var fuera = function (e) { if (cajaRef.current && !cajaRef.current.contains(e.target)) setAbierto(false); };
      var esc = function (e) { if (e.key === "Escape") setAbierto(false); };
      // Flotante: si se scrollea la página (no la lista), se cierra para no quedar desfasado.
      var scroll = function (e) { if (props.flotante && !(cajaRef.current && cajaRef.current.contains(e.target))) setAbierto(false); };
      document.addEventListener("mousedown", fuera); document.addEventListener("keydown", esc); window.addEventListener("scroll", scroll, true);
      return function () { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", scroll, true); };
    }, [abierto]);
    var sel = props.seleccion || [], items = props.items || [];
    var etiquetaDe = function (k) { var it = items.filter(function (x) { return x.key === k; })[0]; return it ? it.label : k; };
    var texto = props.cargando ? "Cargando…"
      : !items.length ? (props.vacio || "Sin opciones")
      : !sel.length ? (props.todos || "Todos")
      : sel.length === 1 ? etiquetaDe(sel[0])
      : (sel.length + " seleccionados");
    var qn = q.trim().toLowerCase();
    var visibles = qn ? items.filter(function (it) { return String(it.label).toLowerCase().indexOf(qn) >= 0; }) : items;
    return <div ref={cajaRef} style={{ position: "relative", marginTop: 6 }}>
      <button type="button" id={props.id} aria-haspopup="listbox" aria-expanded={abierto} disabled={!items.length || props.cargando}
        onClick={function () {
          if (!abierto && props.flotante && cajaRef.current) {
            var rc = cajaRef.current.getBoundingClientRect(), ancho = Math.max(rc.width, 260);
            var izq = Math.min(rc.left, window.innerWidth - ancho - 8);
            setPos({ left: Math.max(8, izq), top: rc.bottom + 4, width: ancho, maxH: Math.max(160, window.innerHeight - rc.bottom - 24) });
          }
          setAbierto(!abierto);
        }}
        style={Object.assign({}, V2.estiloInput, { width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, cursor: items.length ? "pointer" : "default", textAlign: "left", font: "inherit", fontSize: 13 })}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: sel.length ? 600 : 400 }}>{texto}</span>
        <span aria-hidden="true" style={{ fontSize: 10, color: V2.C.muted }}>{abierto ? "▲" : "▼"}</span>
      </button>
      {abierto && <div role="listbox" aria-multiselectable="true"
        style={{ position: props.flotante && pos ? "fixed" : "absolute", zIndex: 60,
          left: props.flotante && pos ? pos.left : 0, right: props.flotante && pos ? "auto" : 0, width: props.flotante && pos ? pos.width : "auto",
          top: props.flotante && pos ? pos.top : "calc(100% + 4px)", maxHeight: props.flotante && pos ? pos.maxH : "none", overflowY: props.flotante && pos ? "auto" : "visible", background: V2.C.white, border: "1px solid " + V2.C.border, borderRadius: 8, boxShadow: "0 6px 18px rgba(0,0,0,.12)", padding: 8 }}>
        {props.buscador && <input autoFocus aria-label={props.buscador} placeholder={props.buscador} value={q} onChange={function (e) { setQ(e.target.value); }}
          style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", marginBottom: 6 })} />}
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, marginBottom: 6 }}>
          <a style={{ cursor: "pointer" }} onClick={function () { var n = sel.slice(); visibles.forEach(function (it) { if (n.indexOf(it.key) < 0) n.push(it.key); }); props.onChange(n); }}>{qn ? "Marcar los que coinciden" : "Marcar todos"}</a>
          <a style={{ cursor: "pointer" }} onClick={function () { props.onChange([]); }}>Ninguno</a>
        </div>
        <ListaConTilde maxH={280} items={visibles} seleccion={sel} onChange={props.onChange} vacio="Nada coincide con la búsqueda." />
      </div>}
    </div>;
  }

  function PanelFiltros(props) {
    var f = props.filtros, setF = props.setFiltros;
    var clientesItems = (props.catalogo || []).map(function (c) { return { key: c.cliente, label: c.cliente, count: props.conteosClientes ? props.conteosClientes[c.cliente] : undefined }; });
    var tipifItems = (props.tipifsCat || []).map(function (o) { return { key: o.tipif, label: o.tipif, count: o.cantidad }; });
    // Gestores (operadores de Neotel con nombre en "usuarios"). Con clientes elegidos, primero los de esos clientes.
    var ops = props.mapaOps || {};
    var gestorItems = Object.keys(ops).map(function (id) { return { key: id, label: ops[id].nombre + " (" + id + ")", cli: ops[id].cliente || "" }; })
      .sort(function (a, b) {
        var pa = f.clientes.length && f.clientes.indexOf(a.cli) >= 0 ? 0 : 1, pb = f.clientes.length && f.clientes.indexOf(b.cli) >= 0 ? 0 : 1;
        return pa - pb || a.label.localeCompare(b.label, "es");
      });
    var stMasivoAbierto = useState(false); var masivoAbierto = stMasivoAbierto[0], setMasivoAbierto = stMasivoAbierto[1];
    var fileRef = useRef(null);
    var errDias = diffDias(f.desde, f.hasta) > 45 ? ("El rango no puede superar 45 días (hoy: " + diffDias(f.desde, f.hasta) + ").") : "";
    var sep = separarDeudor(f.deudor);
    var errDeudor = sep.nombre && sep.nombre.replace(/\s/g, "").length < 3 ? "El nombre del deudor necesita al menos 3 letras."
      : (sep.numerosInvalidos.length ? ("“" + sep.numerosInvalidos[0] + "” no es un DNI (7-8 dígitos), teléfono (10-13) ni ID de llamada (9).") : "");
    var resumenDeudor = [];
    if (sep.nombre) resumenDeudor.push("nombre “" + sep.nombre + "”");
    sep.numeros.forEach(function (d) { resumenDeudor.push(tipoNumero(d) + " " + d); });

    // Filtros en una franja horizontal arriba de la grilla (04/12/2026; antes era un panel lateral).
    return <section className="v2-facetas v2-facetas-h" aria-label="Filtros">
      <div>
        <h3>Período</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>
          <V2.Campo etiqueta="Desde"><input type="date" value={f.desde} max={f.hasta} onChange={function (e) { setF(Object.assign({}, f, { desde: e.target.value })); }} /></V2.Campo>
          <V2.Campo etiqueta="Hasta"><input type="date" value={f.hasta} min={f.desde} onChange={function (e) { setF(Object.assign({}, f, { hasta: e.target.value })); }} /></V2.Campo>
        </div>
        {errDias && <V2.Aviso tipo="error">{errDias}</V2.Aviso>}
      </div>

      <div>
        <h3><label htmlFor="buscar-clientes">Cliente</label></h3>
        <DesplegableMulti id="buscar-clientes" items={clientesItems} seleccion={f.clientes} todos="Todos los clientes" vacio="Cargando clientes…"
          onChange={function (n) { setF(Object.assign({}, f, { clientes: n })); }} />
      </div>

      <div>
        <h3><label htmlFor="buscar-tipifs">Tipificación</label></h3>
        <DesplegableMulti id="buscar-tipifs" items={tipifItems} seleccion={f.tipifs} todos="Todas las tipificaciones" vacio="Sin tipificaciones para el filtro elegido"
          cargando={props.cargandoTipifs} buscador="Buscar tipificación…" onChange={function (n) { setF(Object.assign({}, f, { tipifs: n })); }} />
      </div>

      <div>
        <h3><label htmlFor="buscar-gestores">Gestor</label></h3>
        <DesplegableMulti id="buscar-gestores" items={gestorItems} seleccion={f.gestores} todos="Todos los gestores" vacio="Cargando gestores…"
          buscador="Buscar por nombre o ID…" onChange={function (n) { setF(Object.assign({}, f, { gestores: n })); }} />
      </div>

      <div>
        <h3><label htmlFor="buscar-deudor">Deudor</label></h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
          <input id="buscar-deudor" placeholder="Nombre, DNI, teléfono o ID de llamada" value={f.deudor}
            onChange={function (e) { setF(Object.assign({}, f, { deudor: e.target.value })); }}
            onKeyDown={function (e) { if (e.key === "Enter" && !errDias && !errDeudor && !props.buscando) props.onBuscar(); }}
            style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" })} />
          {!errDeudor && resumenDeudor.length > 0 && <span className="v2-sub">Se busca por: {resumenDeudor.join(" · ")}</span>}
          {!resumenDeudor.length && <span className="v2-sub">Uno o varios, separados por espacio o coma. Ej.: “garcia maria” o “20123456 1144556677”.</span>}
          {errDeudor && <V2.Aviso tipo="error">{errDeudor}</V2.Aviso>}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.txt,.csv" style={{ display: "none" }}
            onChange={function (e) { var f2 = e.target.files && e.target.files[0]; if (f2) props.onCargarArchivo(f2); if (fileRef.current) fileRef.current.value = ""; }} />
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <V2.Boton tipo="secundario" onClick={function () { if (fileRef.current) fileRef.current.click(); }}>Cargar Excel o TXT</V2.Boton>
            <span onClick={function () { setMasivoAbierto(!masivoAbierto); }} className="v2-sub" style={{ cursor: "pointer" }}>{masivoAbierto ? "Ocultar lista" : "✎ Pegar números"}</span>
          </div>
          {masivoAbierto && <textarea value={props.numerosTexto} onChange={function (e) { props.setNumerosTexto(e.target.value); }} placeholder="Un número por línea…"
            style={Object.assign({}, V2.estiloInput, { width: "100%", height: 70, fontFamily: "var(--mono)", fontSize: 11 })} />}
          {parseNumerosMasivo(props.numerosTexto).length > 0 && <span className="v2-sub">{parseNumerosMasivo(props.numerosTexto).length} número(s) listos</span>}
          {props.msgCarga && <span className="v2-sub">{props.msgCarga}</span>}
        </div>
      </div>

      <div className="v2-facetas-acciones">
        {props.onCargarManual && <V2.Boton tipo="secundario" onClick={props.onCargarManual} title="Subir audios que no están en Neotel para verlos en la grilla y analizarlos">⬆ Cargar audio manual</V2.Boton>}
        <V2.Boton tipo="secundario" onClick={props.onLimpiar}>Limpiar</V2.Boton>
        <V2.Boton onClick={props.onBuscar} disabled={!!errDias || !!errDeudor || props.buscando} style={{ minWidth: 160 }}>{props.buscando ? "Buscando…" : "Buscar"}</V2.Boton>
      </div>
    </section>;
  }

  function ChipsFiltros(props) { // {filtros, numerosTexto, carterasIndex, onQuitar, onLimpiar}
    var f = props.filtros, chips = [];
    chips.push({ k: "fechas", label: "Fechas", val: (f.desde || "?") + " → " + (f.hasta || "?"), fijo: true });
    f.clientes.forEach(function (c) { chips.push({ k: "cliente:" + c, label: "Cliente", val: c }); });
    f.crms.forEach(function (id) { var ct = props.carterasIndex[id]; chips.push({ k: "crm:" + id, label: "Cartera", val: ct ? ct.nombre : id }); });
    f.tipifs.forEach(function (t) { chips.push({ k: "tipif:" + t, label: "Tipificación", val: t }); });
    (f.gestores || []).forEach(function (g) { chips.push({ k: "gestor:" + g, label: "Gestor", val: V2.nombreOperador(props.mapaOps, g) }); });
    if (String(f.deudor || "").trim()) chips.push({ k: "deudor", label: "Deudor", val: f.deudor.trim() });
    var nums = parseNumerosMasivo(props.numerosTexto);
    if (nums.length) chips.push({ k: "numeros", label: "Masivo", val: nums.length + " número(s)" });
    return <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", margin: "2px 0 10px" }}>
      <span className="v2-sub">Filtros activos:</span>
      {chips.map(function (c) {
        return <V2.Chip key={c.k} onClick={c.fijo ? null : function () { props.onQuitar(c.k); }}><b>{c.label}</b> {c.val}{!c.fijo ? " ✕" : ""}</V2.Chip>;
      })}
      {chips.length > 1 && <V2.Boton tipo="secundario" chico onClick={props.onLimpiar}>Limpiar</V2.Boton>}
    </div>;
  }

  // Resultados guardados de una llamada (analisis_v2), del más nuevo al más viejo.
  function resultadosDe(resultadosMap, grabacion) {
    var out = [];
    Object.keys(resultadosMap).forEach(function (id) { var r = resultadosMap[id]; if (r && r.grabacion === grabacion) out.push(r); });
    out.sort(function (a, b) { return String(b.analizadoEn || "").localeCompare(String(a.analizadoEn || "")); });
    return out;
  }

  function IndicadoresBusqueda(props) { // {total, filas, resultadosMap}
    var ultimos = [];
    (props.filas || []).forEach(function (f) {
      if (f.sinGrabacion) return;
      var lista = resultadosDe(props.resultadosMap, f.grabacion);
      if (lista.length) ultimos.push(lista[0]);
    });
    var conScore = ultimos.filter(function (r) { return r.es_valida !== false && typeof r.score === "number"; });
    var prom = conScore.length ? Math.round(conScore.reduce(function (s, r) { return s + r.score; }, 0) / conScore.length) : null;
    var bajos = {}; V2.escalas.forEach(function (e) { bajos[V2.ordenarNiveles(e.niveles)[0].nombre] = 1; });
    var nombresBajos = Object.keys(bajos);
    var bajo = { nombre: nombresBajos.length === 1 ? nombresBajos[0] : "nivel más bajo" };
    var riesgo = conScore.filter(function (r) {
      var esc = V2.escalaDeParametro(V2.parametroDeResultado(r)), n = V2.calificarResultado(r);
      return n && n.nombre === V2.ordenarNiveles(esc.niveles)[0].nombre;
    }).length;
    var item = function (val, label, title) {
      return <div className="v2-kpi" title={title}><b>{val === null ? "—" : val}</b><span>{label}</span></div>;
    };
    return <div className="v2-kpis">
      {item(props.total, "llamadas encontradas")}
      {item(ultimos.length, "analizadas", "Analizadas en esta página desde que abriste la pantalla")}
      {item(prom === null ? null : (prom + "%"), "cumplimiento promedio", "Promedio del último análisis de cada llamada, en esta página")}
      {item(riesgo, "calificadas “" + bajo.nombre + "”", "De las analizadas en esta página")}
    </div>;
  }

  // ═══════════════════════════ Grilla ═══════════════════════════════════════════════════

  function BotonPlay(props) { // {activo, onClick}
    return <button type="button" onClick={props.onClick} title="Escuchar"
      style={{ width: 26, height: 26, borderRadius: "50%", border: "1px solid " + V2.C.border, background: V2.C.white, cursor: "pointer", display: "inline-grid", placeItems: "center", color: V2.C.green, padding: 0 }}>
      {props.activo ? "▼" : "▶"}
    </button>;
  }

  function MiniPlayer(props) { // {fila}
    var st = useState(""); var err = st[0], setErr = st[1];
    var reciente = esReciente24h(props.fila.inicio);
    return <div style={{ background: V2.C.bg, borderRadius: 8, padding: "8px 10px", margin: "4px 0" }}>
      {reciente && <V2.Aviso tipo="alerta">🕐 Llamada de las últimas 24 h: puede que todavía no se haya copiado al NAS.</V2.Aviso>}
      <audio controls preload="metadata" style={{ width: "100%" }} src={V2.urlAudio(props.fila.grabacion)}
        onError={function () {
          if (props.onFalta) props.onFalta();
          var local = location.hostname === "127.0.0.1" || location.hostname === "localhost";
          setErr(local
            ? "No se pudo cargar el audio. En local la Mac no ve el NAS: arrancá el server con dev-router.php (pide el audio a producción) y con la VPN conectada."
            : "No se pudo cargar el audio (puede no estar en el NAS todavía).");
        }} />
      {!err && <div style={{ marginTop: 6 }}><BotonDescargarAudio grabacion={props.fila.grabacion} fila={props.fila} /></div>}
      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
    </div>;
  }

  function ChipResultado(props) { // {resultado, onClick}
    var r = props.resultado;
    var tit = (r.metodoTitulo || "") + (r.analizadoEn ? (" · " + V2.fmtFecha(r.analizadoEn)) : "");
    if (r.es_valida === false) {
      var motivo = (r.analisis && (r.analisis.motivo_invalida || r.analisis.motivo)) || "sin motivo";
      return <button type="button" className={claseScore(r)} title={tit + " · " + motivo} onClick={props.onClick}>No apta</button>;
    }
    var s = typeof r.score === "number" ? r.score : null;
    if (s === null) return <button type="button" className={claseScore(r)} title={tit} onClick={props.onClick}>Sin score</button>;
    return <button type="button" className={claseScore(r)} style={estiloNivel(r)} title={tit + " · " + Math.round(s) + "% de cumplimiento"} onClick={props.onClick}>{nombreNivel(r)} · {Math.round(s)}%</button>;
  }

  var estiloBotonAnalizar = { font: "inherit", fontSize: 12, fontWeight: 600, color: V2.C.green, background: "none", border: "1px dashed " + V2.C.paleB, borderRadius: 6, padding: "3px 9px", cursor: "pointer" };

  function CeldaAnalisis(props) { // {fila, resultados, procesando, errorFila, onAnalizar, onReintentar, onAbrirModal}
    var f = props.fila;
    if (f.sinGrabacion) return <span className="v2-sub">—</span>;
    if (props.procesando) return <span style={{ fontSize: 11, color: V2.C.info }}>{props.procesando}</span>;
    if (props.audioFaltante) return <span style={{ fontSize: 11, color: V2.C.danger }} title="El servidor no encontró la grabación (ni suelta ni en los ZIP del NAS). Las llamadas del día se copian al NAS de noche.">🔇 Sin audio en el NAS <a onClick={props.onAudioRevisar} style={{ cursor: "pointer" }}>Revisar de nuevo</a></span>;
    if (props.errorFila) return <span style={{ fontSize: 11, color: V2.C.danger }}>{props.errorFila} <a onClick={props.onReintentar} style={{ cursor: "pointer" }}>Reintentar</a></span>;
    var lista = props.resultados || [];
    var puede = V2.puede("analizar");
    if (lista.length) {
      var r = lista[0];
      return <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <ChipResultado resultado={r} onClick={function () { props.onAbrirModal(r, f, lista); }} />
        {lista.length > 1 && <a className="v2-sub" style={{ cursor: "pointer", margin: 0 }} title="Ver todos los análisis de esta llamada" onClick={function () { props.onAbrirModal(r, f, lista); }}>+{lista.length - 1}</a>}
        {puede && <a style={{ cursor: "pointer", fontSize: 11 }} title="Hacer otro análisis de esta llamada" onClick={props.onAnalizar}>Analizar</a>}
      </span>;
    }
    if (!puede) return <span className="v2-sub" title="Tu rol no puede disparar análisis">—</span>;
    return <button type="button" onClick={props.onAnalizar} style={estiloBotonAnalizar}>Analizar</button>;
  }

  function FilaResultado(props) {
    var f = props.fila, sel = props.seleccionada, exp = props.expandida;
    var claseFila = (sel ? "v2-fila-sel " : "") + (f.sinGrabacion ? "v2-fila-sin" : "");
    return <React.Fragment>
      <tr className={claseFila.trim() || undefined}>
        <td>{!f.sinGrabacion && <input type="checkbox" checked={!!sel} disabled={!!props.audioFaltante} onChange={props.onToggleSel} style={{ accentColor: V2.C.green }} />}</td>
        <td>{f.sinGrabacion ? <span className="v2-sub" title="No hay grabación para esta llamada">sin grabación</span>
          : <BotonPlay activo={exp} onClick={props.onTogglePlay} />}</td>
        <td>{f.cliente || "—"}{f.cartera ? <span className="v2-sub">{f.cartera}</span> : null}</td>
        <td data-label="Fecha" className="v2-num">{fmtFechaHora(f.inicio)}{f.manual
          ? <span className="v2-sub" title={"Cargado a mano" + (f.nombreArchivo ? (": " + f.nombreArchivo) : "") + (f.subidoPor ? (" · por " + f.subidoPor) : "") + (f.observacion ? (" · " + f.observacion) : "")}><V2.Chip color={V2.C.info || V2.C.green}>Manual</V2.Chip></span>
          : <span className="v2-sub v2-num">ID {f.idLlamada || "—"}</span>}</td>
        <td data-label="Duración" className="v2-num">{V2.fmtDur(f.durSeg)}</td>
        <td data-label="Tipificación">{f.tipif ? <span className="v2-tip">{f.tipif}</span> : <span className="v2-sub">—</span>}</td>
        <td data-label="Deudor" title={"DNI " + (f.dni || "—") + (f.cuentaLabel ? (" · " + f.cuentaLabel) : "")}>
          {f.titular || ("DNI " + (f.dni || "—"))}
          {(f.cuentaLabel || f.cuenta) ? <span className="v2-sub">{f.cuentaLabel || f.cuenta}</span> : null}
        </td>
        <td data-label="Gestor">{V2.nombreOperador(props.mapaOps, f.usuario)}</td>
        <td data-label="Análisis">
          <CeldaAnalisis fila={f} resultados={props.resultados}
            procesando={props.procesando} errorFila={props.errorFila} audioFaltante={props.audioFaltante} onAudioRevisar={props.onAudioRevisar}
            onAnalizar={props.onAnalizarUna} onReintentar={props.onReintentarUna} onAbrirModal={props.onAbrirModal} />
        </td>
      </tr>
      {exp && !f.sinGrabacion && <tr className="v2-fila-player"><td colSpan={9} style={{ padding: "0 8px 8px" }}><MiniPlayer fila={f} onFalta={props.onAudioFaltante} /></td></tr>}
    </React.Fragment>;
  }

  // Columnas ordenables: clave → valor de una fila para comparar.
  var COLUMNAS = [
    { k: "cliente", t: "Cliente" }, { k: "inicio", t: "Fecha y hora" }, { k: "durSeg", t: "Duración" },
    { k: "tipif", t: "Tipificación" }, { k: "deudor", t: "Deudor" }, { k: "gestor", t: "Gestor" }, { k: "analisis", t: "Análisis" }
  ];
  function valorOrden(f, col, ctx) {
    if (col === "cliente") return String(f.cliente || "").toLowerCase();
    if (col === "inicio") return String(f.inicio || "");
    if (col === "durSeg") return +f.durSeg || 0;
    if (col === "tipif") return String(f.tipif || "").toLowerCase();
    if (col === "deudor") return String(f.titular || f.dni || "").toLowerCase();
    if (col === "gestor") return V2.nombreOperador(ctx.mapaOps, f.usuario).toLowerCase();
    if (col === "analisis") { var l = resultadosDe(ctx.resultadosMap, f.grabacion); var r = l[0]; return r && r.es_valida !== false && typeof r.score === "number" ? r.score : null; }
    return "";
  }
  // Orden estable; los vacíos (sin análisis, sin tipificación…) siempre al final.
  function ordenarFilas(filas, orden, ctx) {
    if (!orden || !orden.col) return filas;
    var signo = orden.dir === "asc" ? 1 : -1;
    return filas.map(function (f, i) { return { f: f, i: i, v: valorOrden(f, orden.col, ctx) }; }).sort(function (a, b) {
      var va = a.v, vb = b.v, vaVacio = va === null || va === "", vbVacio = vb === null || vb === "";
      if (vaVacio !== vbVacio) return vaVacio ? 1 : -1;
      if (!vaVacio && va !== vb) return (va < vb ? -1 : 1) * signo;
      return a.i - b.i;
    }).map(function (x) { return x.f; });
  }

  function EncabezadoOrden(props) { // {col, titulo, orden, onOrden}
    var activa = props.orden && props.orden.col === props.col;
    var flecha = activa ? (props.orden.dir === "asc" ? "▲" : "▼") : "↕";
    var sig = activa && props.orden.dir === "asc" ? "desc" : (activa ? "asc" : (props.col === "inicio" || props.col === "durSeg" || props.col === "analisis" ? "desc" : "asc"));
    return <th aria-sort={activa ? (props.orden.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={function () { props.onOrden({ col: props.col, dir: sig }); }}
        title={"Ordenar por " + props.titulo.toLowerCase() + (sig === "asc" ? " (ascendente)" : " (descendente)")}
        style={{ font: "inherit", color: "inherit", letterSpacing: "inherit", textTransform: "inherit", background: "none", border: 0, padding: 0, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
        {props.titulo}<span aria-hidden="true" style={{ fontSize: 9, opacity: activa ? 1 : 0.45 }}>{flecha}</span>
      </button>
    </th>;
  }

  function TablaResultados(props) {
    var filas = props.filas || [];
    var seleccionables = filas.filter(function (f) { return !f.sinGrabacion && !props.audioFaltante[f.grabacion]; });
    var todasMarcadas = seleccionables.length > 0 && seleccionables.every(function (f) { return !!props.seleccion[f.grabacion]; });
    return <div className="v2-tabla-caja">
      <table className="v2-tabla v2-tarjetas v2-tabla-res">
        <thead><tr>
          <th><input type="checkbox" aria-label="Tildar todas las de esta página" checked={todasMarcadas} onChange={function () { props.onToggleTodasPagina(seleccionables, !todasMarcadas); }} style={{ accentColor: V2.C.green }} /></th>
          <th></th>
          {COLUMNAS.map(function (c) { return <EncabezadoOrden key={c.k} col={c.k} titulo={c.t} orden={props.orden} onOrden={props.onOrden} />; })}
        </tr></thead>
        <tbody>
          {filas.map(function (f) {
            return <FilaResultado key={f.grabacion || f.idLlamada} fila={f} mapaOps={props.mapaOps}
              seleccionada={props.seleccion[f.grabacion]} onToggleSel={function () { props.onToggleSel(f); }}
              expandida={props.filaExpandida === f.grabacion} onTogglePlay={function () { props.onTogglePlay(f.grabacion); }}
              resultados={f.sinGrabacion ? [] : resultadosDe(props.resultadosMap, f.grabacion)}
              procesando={props.procesandoFila[f.grabacion]} errorFila={props.erroresFila[f.grabacion]}
              audioFaltante={props.audioFaltante[f.grabacion]} onAudioFaltante={function () { props.onAudioFaltante(f.grabacion); }} onAudioRevisar={function () { props.onAudioRevisar(f.grabacion); }}
              onAnalizarUna={function () { props.onAnalizarUna(f); }} onReintentarUna={function () { props.onReintentarUna(f); }}
              onAbrirModal={props.onAbrirModal} />;
          })}
          {!filas.length && <tr><td colSpan={9} className="v2-sub" style={{ padding: 20, textAlign: "center" }}>Sin resultados. Ajustá los filtros y volvé a buscar.</td></tr>}
        </tbody>
      </table>
    </div>;
  }

  function BarraAcciones(props) {
    var n = props.seleccionCount;
    if (!n && !props.colaActiva) return null;
    return <div className="v2-acciones" role="region" aria-label="Acciones sobre las tildadas">
      <span className="v2-cuenta">{n} tildada{n === 1 ? "" : "s"}</span>
      {V2.puede("analizar") && n > 0 && <V2.Boton disabled={props.colaActiva} onClick={props.onPedirAnalizar}>Analizar {n}…</V2.Boton>}
      {n > 0 && V2.puede("descargar") && V2.ModalListado && <V2.Boton tipo="secundario" onClick={props.onListado} title="Carpeta en Google Drive con las grabaciones + Google Sheet con el listado (o un .zip)">Listado de auditoría ({props.analizadasSel})…</V2.Boton>}
      {n > 0 && V2.puede("descargar") && <V2.Boton tipo="secundario" onClick={props.onDescargar} title="Baja a Descargas el audio de cada tildada y, si está analizada, su análisis (.txt)">Descargar audios y análisis ({n})</V2.Boton>}
      {n > 0 && <V2.Boton tipo="secundario" onClick={props.onDestildar}>Destildar</V2.Boton>}
      {props.colaActiva && <span style={{ marginLeft: "auto", fontSize: 12, color: "rgba(255,255,255,.75)" }}>
        {"Analizando " + props.progreso.hechas + "/" + props.progreso.total + "… "}
        <a onClick={props.onCancelarCola} style={{ cursor: "pointer", color: "#fff", textDecoration: "underline" }}>Cancelar</a>
      </span>}
    </div>;
  }

  // ── Elegir el parámetro de análisis (una llamada o varias tildadas) ────────────────────
  // eleccion: MODO_CLIENTE (predeterminado de cada cliente) | id de un parámetro | MODO_MEDIDA.
  function ModalElegirAnalisis(props) { // {filas, parametros, eleccion, setEleccion, promptMedida, setPromptMedida, resolver, onConfirmar, onCerrar}
    var filas = props.filas || [];
    var n = filas.length;
    var lista = props.parametros || [];
    var porCliente = {};
    filas.forEach(function (f) { var c = f.cliente || "Sin cliente"; porCliente[c] = (porCliente[c] || 0) + 1; });
    var clientes = Object.keys(porCliente).sort();
    var analizables = filas.filter(function (f) { var m = props.resolver(f, props.eleccion); return m && m.id; }).length;
    var estMin = Math.max(1, Math.round(analizables * 30 / 60));
    var dasa = lista.filter(function (p) { return p.tipo === "dasa"; });
    var deCliente = lista.filter(function (p) { return p.tipo === "cliente"; });
    var clientesConParam = []; deCliente.forEach(function (p) { if (clientesConParam.indexOf(p.cliente) < 0) clientesConParam.push(p.cliente); });
    var elegido = lista.filter(function (p) { return p.id === props.eleccion; })[0];
    var predeterminadoTexto = n === 1 ? ("Predeterminado de " + (filas[0].cliente || "su cliente")) : "Predeterminado de cada cliente";
    var desc = function (p) { var t = p.temas ? V2.temasValidos(p.temas) : []; return t.length ? (t.length + " atributos: " + t.map(function (x) { return x.tema; }).join(" · ")) : "Solo texto (sin tabla de temas)"; };

    return <V2.Modal titulo={n === 1 ? "Analizar llamada" : ("Analizar " + n + " llamadas")} onCerrar={props.onCerrar} ancho={640}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <label htmlFor="buscar-parametro" style={{ fontWeight: 700, fontSize: 13 }}>Parámetro de análisis</label>
        <select id="buscar-parametro" value={props.eleccion} onChange={function (e) { props.setEleccion(e.target.value); }} style={Object.assign({}, V2.estiloInput, { fontSize: 14, padding: "8px 10px" })}>
          <option value={MODO_CLIENTE}>{predeterminadoTexto}</option>
          {dasa.length > 0 && <optgroup label="Definidos por DASA">
            {dasa.map(function (p) { return <option key={p.id} value={p.id}>{p.nombre}</option>; })}
          </optgroup>}
          {clientesConParam.map(function (c) {
            return <optgroup key={c} label={"De " + c}>
              {deCliente.filter(function (p) { return p.cliente === c; }).map(function (p) { return <option key={p.id} value={p.id}>{p.nombre}{p.predeterminado ? " (predeterminado)" : ""}</option>; })}
            </optgroup>;
          })}
          <option value={MODO_MEDIDA}>A medida: escribir qué revisar ahora</option>
        </select>

        {props.eleccion === MODO_CLIENTE && <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13, background: V2.C.bg, borderRadius: 8, padding: "8px 10px" }}>
          {clientes.map(function (c) {
            var p = V2.parametroPredeterminado(lista, c);
            return <div key={c} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span>{c}{n > 1 ? <span className="v2-sub" style={{ display: "inline" }}> ({porCliente[c]})</span> : null}</span>
              {p ? <span title={desc(p)}><V2.Chip color={V2.C.ok}>{p.nombre}</V2.Chip></span> : <V2.Chip color={V2.C.warn}>Sin parámetro: elegí otro o no se analiza</V2.Chip>}
            </div>;
          })}
          {clientes.some(function (c) { return !V2.parametroPredeterminado(lista, c); }) && V2.puede("metodos") && <div className="v2-sub" style={{ marginTop: 2 }}>
            Podés crearlo en <a style={{ cursor: "pointer" }} onClick={function () { props.onCerrar(); V2.irA("parametros"); }}>Configuración → Parámetros de Análisis</a>.
          </div>}
        </div>}
        {elegido && <div className="v2-sub" style={{ background: V2.C.bg, borderRadius: 8, padding: "8px 10px", lineHeight: 1.5 }}>
          <b>{V2.etiquetaParametro(elegido)}</b> · {desc(elegido)}. Se usa para {n === 1 ? "esta llamada" : ("las " + n + " llamadas")}, sin importar el cliente.
        </div>}
        {props.eleccion === MODO_MEDIDA && <div>
          <textarea id="buscar-prompt-medida" aria-label="Qué revisar en el análisis a medida" value={props.promptMedida} onChange={function (e) { props.setPromptMedida(e.target.value); }} rows={6} autoFocus
            placeholder={"Ejemplo: Revisá si el gestor ofreció el plan de 6 cuotas sin interés y si confirmó el mail del titular."}
            style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", fontFamily: "inherit", lineHeight: 1.5, resize: "vertical" })} />
          <div className="v2-sub">La IA lo separa en atributos, marca cumple / no cumple y se califica igual. El texto queda guardado en este navegador.</div>
        </div>}

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid " + V2.C.border, paddingTop: 12, marginTop: 2 }}>
          <V2.Boton disabled={!analizables} onClick={props.onConfirmar}>Analizar y calificar {analizables === 1 ? "1 llamada" : (analizables + " llamadas")}</V2.Boton>
          <V2.Boton tipo="secundario" onClick={props.onCerrar}>Cancelar</V2.Boton>
          <span className="v2-sub" style={{ marginLeft: "auto" }}>{analizables < n ? ((n - analizables) + " sin parámetro no se analizan · ") : ""}≈ {estMin} min · si ya se hizo el mismo análisis, no se repite</span>
        </div>
      </div>
    </V2.Modal>;
  }

  // ═══════════════════════════ Modal de score ═══════════════════════════════════════════

  function TablaCriterios(props) { // {analisis}
    var an = props.analisis || {};
    var cr = Array.isArray(an.criterios) ? an.criterios : [];
    var escala13 = an.escala === "1-3";
    var binario = esBinario(an);
    if (!cr.length) return <div className="v2-sub">Este análisis no tiene detalle por criterio.</div>;
    var pill = function (par, txt) { return <span className="v2-num" style={{ background: par.bg, color: par.fg, padding: "1px 7px", borderRadius: 5, whiteSpace: "nowrap" }}>{txt}</span>; };
    var colorNota = function (n) { return n === 3 ? { bg: V2.C.okBg, fg: V2.C.ok } : n === 2 ? { bg: V2.C.warnBg, fg: V2.C.warn } : { bg: V2.C.dangerBg, fg: V2.C.danger }; };
    var colorPuntaje = function (p) { return p >= 80 ? { bg: V2.C.okBg, fg: V2.C.ok } : p >= 70 ? { bg: V2.C.warnBg, fg: V2.C.warn } : { bg: V2.C.dangerBg, fg: V2.C.danger }; };
    return <div className="v2-tabla-caja"><table className="v2-tabla v2-tarjetas">
      <thead><tr><th>{binario ? "Atributo" : "Criterio"}</th><th>{binario ? "% pond." : "Peso"}</th><th>{binario ? "Resultado" : "Nota"}</th><th>Comentario / evidencia</th></tr></thead>
      <tbody>
        {cr.map(function (c, i) {
          if (c && c.aplica === false) return <tr key={i}>
            <td style={{ fontWeight: 600 }}>{c.nombre || c.criterio || ("Criterio " + (i + 1))}</td>
            <td data-label="Peso" className="v2-num">{c.peso}</td>
            <td data-label="Nota" colSpan={2}><span className="v2-sub">N/A — {c.comentario || c.evidencia || "no aplica"}</span></td>
          </tr>;
          var celdaNota = "—";
          if (escala13 && typeof c.nota === "number") celdaNota = pill(colorNota(c.nota), c.nota + "/3 " + (NOTA_LABEL[c.nota] || ""));
          else if (!escala13 && typeof c.puntaje === "number" && binario) celdaNota = pill(c.puntaje === 100 ? { bg: V2.C.okBg, fg: V2.C.ok } : { bg: V2.C.dangerBg, fg: V2.C.danger }, c.puntaje === 100 ? "✓ Cumple" : "✗ No cumple");
          else if (!escala13 && typeof c.puntaje === "number") celdaNota = pill(colorPuntaje(c.puntaje), c.puntaje);
          return <tr key={i}>
            <td style={{ fontWeight: 600 }}>{c.nombre || c.criterio || ("Criterio " + (i + 1))}</td>
            <td data-label="Peso" className="v2-num">{typeof c.peso === "number" ? c.peso : "—"}</td>
            <td data-label="Nota">{celdaNota}</td>
            <td data-label="Detalle">{c.comentario || c.evidencia || "—"}</td>
          </tr>;
        })}
      </tbody>
    </table></div>;
  }

  // Llamada "no apta" (es_valida false, no reintentar): modal simple, no hay score que explicar.
  function ModalNoApta(props) { // {resultado, onCerrar}
    var r = props.resultado;
    var motivo = (r.analisis && (r.analisis.motivo_invalida || r.analisis.motivo)) || "sin motivo informado";
    return <V2.Modal titulo="Llamada no apta para evaluar" onCerrar={props.onCerrar} ancho={460}>
      <div style={{ background: "#f7faf5", border: "1px solid " + V2.C.border, borderRadius: 10, padding: 12, fontSize: 13, lineHeight: 1.6 }}>
        <b>Motivo:</b> {motivo}. La IA no puntúa llamadas sin conversación real con el titular, para no bajar el score del gestor.
      </div>
      {r.grabacion && <div style={{ marginTop: 12 }}><BotonDescargarAudio grabacion={r.grabacion} resultado={r} fila={props.fila} mapaOps={props.mapaOps} /></div>}
    </V2.Modal>;
  }

  // ── Descarga individual: zip con el audio + detalle.txt que justifica la calificación ──
  function textoDetalle(r, f, mapaOps) {
    var an = r.analisis || {}, s = typeof r.score === "number" ? r.score : null;
    var L = [], linea = function (t) { L.push(t === undefined ? "" : t); };
    var cr = Array.isArray(an.criterios) ? an.criterios : [], bin = esBinario(an);
    linea("DASA · Calidad de audios · Detalle de la calificación");
    linea("======================================================");
    if (r.es_valida === false) linea("Calificación: NO APTA (" + ((an.motivo_invalida || an.motivo) || "sin motivo") + ")");
    else linea("Calificación: " + nombreNivel(r) + (s !== null ? (" (" + Math.round(s) + "% de cumplimiento de los atributos)") : ""));
    linea("Análisis: " + (r.metodoTitulo || "—") + " · " + V2.fmtFecha(r.analizadoEn) + (r.analizadoPor ? (" · por " + r.analizadoPor) : ""));
    linea();
    linea("LLAMADA");
    linea("  Cliente: " + (r.cliente || f.cliente || "—") + ((r.cartera || f.cartera) ? (" · " + (r.cartera || f.cartera)) : ""));
    linea("  Fecha y hora: " + (fmtFechaHora(f.inicio) !== "—" ? fmtFechaHora(f.inicio) : (r.fecha || "—")));
    linea("  ID de llamada: " + (r.idLlamada || f.idLlamada || "—"));
    linea("  Gestor: " + V2.nombreOperador(mapaOps, r.usuario || f.usuario));
    linea("  Deudor: " + (r.titular || f.titular || "—") + " · DNI " + (r.dni || f.dni || "—"));
    if (f.telefono) linea("  Teléfono: " + f.telefono);
    linea("  Duración: " + V2.fmtDur(r.durSeg || f.durSeg));
    linea("  Tipificación: " + (r.tipif || f.tipif || "—"));
    linea("  Grabación: " + (r.grabacion || f.grabacion || "—"));
    linea();
    if (an.analisis) { linea("POR QUÉ ESTA CALIFICACIÓN"); linea("  " + an.analisis); linea(); }
    if (cr.length) {
      linea(bin ? "ATRIBUTOS REVISADOS" : "CRITERIOS");
      cr.forEach(function (c) {
        if (!c) return;
        var nom = c.nombre || c.criterio || "—";
        var res = c.aplica === false ? "N/A" : bin ? (c.puntaje === 100 ? "✓ Cumple" : "✗ No cumple") : (typeof c.puntaje === "number" ? (c.puntaje + "/100") : (typeof c.nota === "number" ? (c.nota + "/3") : "—"));
        linea("  " + res + " · " + nom + (typeof c.peso === "number" ? (" (peso " + c.peso + ")") : ""));
        if (c.comentario || c.evidencia) linea("      " + (c.comentario || c.evidencia));
      });
      linea();
    }
    if (an.recomendacion) { linea("RECOMENDACIÓN"); linea("  " + an.recomendacion); linea(); }
    return L.join("\r\n");
  }
  function nombreSeguro(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "x"; }
  // ── Descargas individuales: el archivo de audio va directo a la carpeta Descargas del navegador ──
  function guardarArchivo(blob, nombre) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }
  // Nombre legible: fecha_cliente_ID[_calificación].wav
  function nombreAudio(grab, f, r, blob) {
    var ext = (/\.(wav|mp3|gsm|ogg)$/i.exec(String(grab)) || [])[1] || (blob && blob.type.indexOf("mpeg") >= 0 ? "mp3" : "wav");
    var nivel = r ? (r.es_valida === false ? "no_apta" : (typeof r.score === "number" ? nombreNivel(r) : "")) : "";
    var partes = [String(f.inicio || (r && r.fecha) || "").slice(0, 10), (r && r.cliente) || f.cliente, (r && r.idLlamada) || f.idLlamada, nivel].filter(Boolean);
    return (partes.length ? partes.map(nombreSeguro).join("_") : nombreSeguro(String(grab).split(/[\\/]/).pop())) + "." + ext.toLowerCase();
  }
  function descargarAudio(grab, f, r) {
    if (!grab) return Promise.reject(new Error("Esta llamada no tiene grabación."));
    return fetch(V2.urlAudio(grab), { credentials: "same-origin" }).then(function (resp) {
      var ct = resp.headers.get("content-type") || "";
      if (!resp.ok || ct.indexOf("json") >= 0 || ct.indexOf("html") >= 0) throw new Error("No se pudo traer el audio del servidor (puede no estar en el NAS todavía).");
      return resp.blob();
    }).then(function (audio) { guardarArchivo(audio, nombreAudio(grab, f || {}, r, audio)); });
  }
  // El .txt del análisis lleva el mismo nombre que el audio (para que queden juntos en Descargas).
  function descargarDetalle(r, f, mapaOps) {
    var base = nombreAudio(r.grabacion || f.grabacion, f || {}, r, null).replace(/\.[a-z0-9]+$/i, "");
    guardarArchivo(new Blob(["\ufeff" + textoDetalle(r, f, mapaOps)], { type: "text/plain;charset=utf-8" }), base + "_analisis.txt");
  }
  // Botón "Descargar audio" (+ link al detalle de la calificación si hay resultado).
  function BotonDescargarAudio(props) { // {grabacion, fila, resultado?, mapaOps, chico}
    var st = useState(""); var estado = st[0], setEstado = st[1];
    if (!V2.puede("descargar") || !props.grabacion) return null;
    var conAnalisis = !!props.resultado;
    var ir = function () {
      setEstado("…");
      descargarAudio(props.grabacion, props.fila || {}, props.resultado)
        .then(function () { if (conAnalisis) descargarDetalle(props.resultado, props.fila || {}, props.mapaOps); })
        .then(function () { setEstado("ok"); }, function (e) { setEstado((e && e.message) || "No se pudo descargar."); });
    };
    return <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <V2.Boton tipo="secundario" chico disabled={estado === "…"} onClick={ir}
        title={conAnalisis ? "Baja a Descargas el audio y un .txt con el análisis (mismo nombre)" : "Baja el archivo de audio a la carpeta Descargas"}>
        {estado === "…" ? "Descargando…" : (conAnalisis ? "⬇ Descargar audio y análisis" : "⬇ Descargar audio")}</V2.Boton>
      {estado === "ok" && <span className="v2-sub" style={{ display: "inline" }}>Listo: {conAnalisis ? "quedaron" : "quedó"} en Descargas.</span>}
      {estado && estado !== "…" && estado !== "ok" && <span style={{ fontSize: 12, color: V2.C.danger }}>{estado}</span>}
    </span>;
  }

  function ModalScore(props) { // {resultado, fila, onCerrar, lista?, onElegir?, mapaOps}
    V2.useNiveles();
    var r = props.resultado, f = props.fila || {};
    if (r.es_valida === false) return <ModalNoApta resultado={r} fila={f} mapaOps={props.mapaOps} onCerrar={props.onCerrar} />;
    var an = r.analisis || {};
    var s = typeof r.score === "number" ? r.score : null;
    var formula = an.escala === "1-3" ? "Score = Σ peso × nota/3 ÷ Σ peso de los que aplican"
      : esBinario(an) ? "Cumplimiento = Σ ponderación de los atributos cumplidos ÷ Σ ponderación de todos"
      : "Score = promedio ponderado de puntajes (0-100) de los criterios que aplican";
    var fechaAn = r.analizadoEn ? String(r.analizadoEn).slice(0, 10).split("-").reverse().join("/") : "—";
    var dato = function (etiqueta, valor) { return <div><span className="v2-sub" style={{ textTransform: "uppercase", letterSpacing: ".06em" }}>{etiqueta}</span>{valor}</div>; };
    return <V2.Modal titulo="Cómo se llegó a esta calificación" onCerrar={props.onCerrar} ancho={820}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <span className="v2-num" style={{ fontSize: 30, fontWeight: 500, color: colorScore(r) }}>{s !== null ? (Math.round(s) + "%") : "—"}</span>
        <div>
          <div style={{ fontWeight: 700, color: colorScore(r) }}>{s !== null ? nombreNivel(r) : "Sin calificación"}<span className="v2-sub" style={{ display: "inline", fontWeight: 400 }}>{s !== null ? (esBinario(an) ? " · cumplimiento de los atributos" : " · puntaje") : ""}</span></div>
          <span className="v2-sub">{r.metodoTitulo || "—"} · analizado el {fechaAn}{r.analizadoPor ? (" por " + r.analizadoPor) : ""}</span>
        </div>
        {props.lista && props.lista.length > 1 && props.onElegir && <label style={{ marginLeft: "auto", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
          <span className="v2-sub" style={{ display: "inline" }}>{props.lista.length} análisis de esta llamada:</span>
          <select value={props.lista.indexOf(r)} onChange={function (e) { props.onElegir(props.lista[+e.target.value]); }} style={V2.estiloInput}>
            {props.lista.map(function (x, i) {
              return <option key={i} value={i}>{(x.metodoTitulo || "—") + " · " + V2.fmtFecha(x.analizadoEn) + (typeof x.score === "number" && x.es_valida !== false ? (" · " + Math.round(x.score)) : " · no apta")}</option>;
            })}
          </select>
        </label>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: "8px 16px", fontSize: 12.5 }}>
        {dato("Deudor", r.titular || f.titular || ("DNI " + (r.dni || f.dni || "—")))}
        {dato("Gestor", V2.nombreOperador(props.mapaOps, r.usuario || f.usuario))}
        {dato("Cliente", (r.cliente || f.cliente || "—") + (r.cartera || f.cartera ? (" · " + (r.cartera || f.cartera)) : ""))}
        {dato("Fecha", fmtFechaHora(f.inicio) !== "—" ? fmtFechaHora(f.inicio) : (r.fecha || "—"))}
        {dato("Duración", V2.fmtDur(r.durSeg || f.durSeg))}
        {dato("Tipificación", r.tipif || f.tipif || "—")}
        {dato("DNI", r.dni || f.dni || "—")}
        {dato("ID de llamada", r.idLlamada || f.idLlamada || "—")}
        {dato("Teléfono", f.telefono || "—")}
      </div>

      {an.analisis && <div style={{ background: "#f7faf5", border: "1px solid " + V2.C.border, borderRadius: 10, padding: 12, fontSize: 13, lineHeight: 1.6 }}>
        <b>Por qué esta calificación.</b> {an.analisis}
      </div>}

      <TablaCriterios analisis={an} />
      <div className="v2-num" style={{ color: V2.C.muted }}>{formula}</div>

      {an.recomendacion && <div style={{ background: V2.C.infoBg, border: "1px solid #c7dbf1", borderRadius: 10, padding: 12, fontSize: 13, lineHeight: 1.6 }}>
        <b>Recomendación.</b> {an.recomendacion}
      </div>}

      {r.grabacion && <div><BotonDescargarAudio grabacion={r.grabacion} resultado={r} fila={f} mapaOps={props.mapaOps} /></div>}
      {r.grabacion && <div style={{ background: V2.C.dark, borderRadius: 8, padding: "9px 12px" }}>
        <div style={{ fontSize: 10, color: "rgba(255,255,255,.55)", marginBottom: 6 }}>Audio de la llamada</div>
        <audio controls preload="none" src={V2.urlAudio(r.grabacion)} style={{ width: "100%" }} />
      </div>}
      {r.promptUsado && <details>
        <summary style={{ cursor: "pointer", fontWeight: 700, color: V2.C.info, fontSize: 13 }}>Ver prompt usado ({r.modo === "medida" ? "a medida" : "parámetro de análisis"})</summary>
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, background: V2.C.bg, borderRadius: 8, padding: "10px 12px", whiteSpace: "pre-wrap", maxHeight: 220, overflowY: "auto" }}>{r.promptUsado}</div>
      </details>}
      {r.transcripcion && <details>
        <summary style={{ cursor: "pointer", fontWeight: 700, color: V2.C.info, fontSize: 13 }}>Ver transcripción</summary>
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, background: V2.C.bg, borderRadius: 8, padding: "10px 12px", whiteSpace: "pre-wrap", maxHeight: 260, overflowY: "auto" }}>{r.transcripcion}</div>
      </details>}
    </V2.Modal>;
  }

  // ═══════════════════════════ Componente principal ═══════════════════════════════════════

  // ── Cargar audio manual (08/12/2026) ────────────────────────────────────────────────────
  // Sube uno o varios audios a ../audio_manual.php y guarda sus datos en Firestore
  // (audios_manuales/{grabacion}); al buscar aparecen en la grilla junto con los de Neotel.
  var EXT_MANUAL = ["wav", "mp3", "m4a", "ogg", "webm", "opus"];
  function duracionArchivo(file) {   // segundos, o null (no usa <audio>: la CSP no deja reproducir blobs)
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || file.size > 80 * 1024 * 1024) return Promise.resolve(null);
    return file.arrayBuffer().then(function (buf) {
      var ac = new AC();
      return new Promise(function (ok) { ac.decodeAudioData(buf, function (b) { ok(b.duration); ac.close(); }, function () { ok(null); ac.close(); }); });
    }).catch(function () { return null; });
  }
  function subirAudioManual(file) {
    var fd = new FormData(); fd.append("accion", "subir"); fd.append("audio", file, file.name);
    return fetch(V2.config.api.audioManual, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
      return r.json().catch(function () { return { error: r.status === 413 ? "El archivo es más grande de lo que acepta el servidor." : ("Respuesta inválida del servidor (HTTP " + r.status + ").") }; }).then(function (j) {
        if (!r.ok || j.error || !j.grabacion) throw new Error(j.error || ("Error " + r.status));
        return j;
      });
    });
  }
  function ahoraHHMM() { var d = new Date(); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }

  function ModalAudioManual(props) { // {catalogo, mapaOps, tipifs, onCerrar, onListo(fecha)}
    var stA = useState([]); var archivos = stA[0], setArchivos = stA[1];      // [{file, dur, estado, error, grabacion}]
    var stD = useState({ cliente: "", crm: "", fecha: V2.hoy(), hora: ahoraHHMM(), usuario: "", tipif: "", titular: "", dni: "", observacion: "" });
    var d = stD[0], setD = stD[1];
    var stS = useState(false); var subiendo = stS[0], setSubiendo = stS[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    var stH = useState(false); var hecho = stH[0], setHecho = stH[1];
    var fileRef = useRef(null);
    var set = function (k, v) { setD(function (x) { var n = Object.assign({}, x); n[k] = v; if (k === "cliente") n.crm = ""; return n; }); };
    var cli = (props.catalogo || []).filter(function (c) { return c.cliente === d.cliente; })[0];
    var carteras = cli ? (cli.carteras || []) : [];
    var ops = Object.keys(props.mapaOps || {}).map(function (id) { return { id: id, nombre: props.mapaOps[id].nombre || id }; })
      .sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
    var agregar = function (lista) {
      var nuevos = [], malos = [];
      Array.prototype.forEach.call(lista || [], function (f) {
        var ext = String(f.name.split(".").pop() || "").toLowerCase();
        if (EXT_MANUAL.indexOf(ext) < 0) malos.push(f.name); else nuevos.push({ file: f, dur: null, estado: "listo", error: "" });
      });
      setErr(malos.length ? ("No se agregaron (formato no admitido): " + malos.join(", ") + ". Se aceptan " + EXT_MANUAL.join(", ") + ".") : "");
      setArchivos(function (a) { return a.concat(nuevos); });
      nuevos.forEach(function (n) { duracionArchivo(n.file).then(function (s) { setArchivos(function (a) { return a.map(function (x) { return x === n ? Object.assign(n, { dur: s }) : x; }); }); }); });
    };
    var pendientes = archivos.filter(function (a) { return a.estado !== "ok"; });
    var subir = function () {
      setErr("");
      if (!pendientes.length) { setErr("Elegí al menos un audio."); return; }
      if (!d.cliente) { setErr("Elegí el cliente: el análisis usa los parámetros de ese cliente."); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) { setErr("Poné la fecha de la llamada."); return; }
      setSubiendo(true);
      var cart = carteras.filter(function (c) { return c.crm === d.crm; })[0];
      var uno = function (k) {
        if (k >= pendientes.length) { setSubiendo(false); setHecho(true); return; }
        var a = pendientes[k];
        var marcar = function (patch) { setArchivos(function (l) { return l.map(function (x) { return x === a ? Object.assign(a, patch) : x; }); }); };
        marcar({ estado: "subiendo", error: "" });
        subirAudioManual(a.file).then(function (j) {
          var doc = { grabacion: j.grabacion, manual: true, nombreArchivo: a.file.name, bytes: j.bytes || a.file.size, durSeg: a.dur ? Math.round(a.dur) : null,
            cliente: d.cliente, crm: d.crm || "", cartera: cart ? cart.nombre : "", fecha: d.fecha, inicio: d.fecha + " " + (d.hora || "00:00") + ":00",
            usuario: d.usuario || "", tipif: d.tipif.trim(), titular: d.titular.trim(), dni: d.dni.replace(/\D/g, ""), observacion: d.observacion.trim(),
            subidoPor: (V2.usuario && (V2.usuario.email || V2.usuario.nombre)) || "", subidoEn: new Date().toISOString() };
          return V2.db.collection(V2.config.col.audiosManuales).doc(j.grabacion).set(doc).then(function () { marcar({ estado: "ok", grabacion: j.grabacion }); })
            .catch(function (e) { throw new Error("El audio se subió, pero no se pudieron guardar sus datos en la base (" + ((e && e.message) || e) + ")."); });
        }).catch(function (e) { marcar({ estado: "error", error: (e && e.message) || String(e) }); })
          .then(function () { uno(k + 1); });
      };
      uno(0);
    };
    var okN = archivos.filter(function (a) { return a.estado === "ok"; }).length;
    var errN = archivos.filter(function (a) { return a.estado === "error"; }).length;
    var campo = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" });
    var MB = function (b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace(".", ",") + " MB"; };
    return <V2.Modal titulo="Cargar audio manual" onCerrar={function () { if (!subiendo) props.onCerrar(); }} ancho={760}>
      <div className="v2-sub" style={{ marginBottom: 10 }}>Subí grabaciones que no están en Neotel (por ejemplo, de otro sistema o de un celular). Quedan en el servidor y, al buscar con un período que incluya su fecha, aparecen en la grilla marcadas como <b>Manual</b> para escucharlas y analizarlas como cualquier otra. Se aceptan {EXT_MANUAL.join(", ")} (hasta 25 MB para poder transcribirlas).</div>

      <input ref={fileRef} type="file" multiple accept={EXT_MANUAL.map(function (e) { return "." + e; }).join(",") + ",audio/*"} style={{ display: "none" }}
        onChange={function (e) { agregar(e.target.files); if (fileRef.current) fileRef.current.value = ""; }} />
      <div onDragOver={function (e) { e.preventDefault(); }} onDrop={function (e) { e.preventDefault(); if (!subiendo) agregar(e.dataTransfer.files); }}
        style={{ border: "1.5px dashed " + V2.C.border, borderRadius: 12, padding: 14, textAlign: "center", background: V2.C.bg, marginBottom: 12 }}>
        <V2.Boton tipo="secundario" disabled={subiendo} onClick={function () { if (fileRef.current) fileRef.current.click(); }}>Elegir audios…</V2.Boton>
        <span className="v2-sub" style={{ display: "inline", marginLeft: 8 }}>o arrastralos acá</span>
        {archivos.length > 0 && <div style={{ marginTop: 10, textAlign: "left" }}>
          {archivos.map(function (a, i) {
            return <div key={i} style={{ display: "flex", gap: 10, alignItems: "center", padding: "6px 8px", borderRadius: 8, background: V2.C.white, marginBottom: 4, fontSize: 13 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }} title={a.file.name}>🎧 {a.file.name}</span>
              <span className="v2-sub v2-num" style={{ display: "inline" }}>{MB(a.file.size)}{a.dur ? (" · " + V2.fmtDur(Math.round(a.dur))) : ""}</span>
              {a.file.size > 25 * 1048576 && a.estado !== "ok" && <V2.Chip color={V2.C.warn || V2.C.danger}>más de 25 MB: no se va a poder transcribir</V2.Chip>}
              {a.estado === "subiendo" && <span className="v2-sub" style={{ display: "inline" }}>⏳ subiendo…</span>}
              {a.estado === "ok" && <V2.Chip color={V2.C.green}>✓ Cargado</V2.Chip>}
              {a.estado === "error" && <span style={{ color: V2.C.danger, fontSize: 12.5 }}>✗ {a.error}</span>}
              {a.estado !== "ok" && a.estado !== "subiendo" && !subiendo && <V2.Boton tipo="link" chico title="Quitar" onClick={function () { setArchivos(archivos.filter(function (x) { return x !== a; })); }}>✕</V2.Boton>}
            </div>;
          })}
        </div>}
      </div>

      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Datos de la llamada <span className="v2-sub" style={{ display: "inline", fontWeight: 400 }}>(valen para todos los audios de esta carga)</span></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginBottom: 12 }}>
        <V2.Campo etiqueta="Cliente *"><select value={d.cliente} disabled={subiendo} onChange={function (e) { set("cliente", e.target.value); }} style={campo}>
          <option value="">Elegí el cliente…</option>
          {(props.catalogo || []).map(function (c) { return <option key={c.cliente} value={c.cliente}>{c.cliente}</option>; })}
        </select></V2.Campo>
        <V2.Campo etiqueta="Cartera"><select value={d.crm} disabled={subiendo || !carteras.length} onChange={function (e) { set("crm", e.target.value); }} style={campo}>
          <option value="">{carteras.length ? "Sin especificar" : "—"}</option>
          {carteras.map(function (c) { return <option key={c.crm} value={c.crm}>{c.nombre}</option>; })}
        </select></V2.Campo>
        <V2.Campo etiqueta="Fecha de la llamada *"><input type="date" value={d.fecha} max={V2.hoy()} disabled={subiendo} onChange={function (e) { set("fecha", e.target.value); }} style={campo} /></V2.Campo>
        <V2.Campo etiqueta="Hora"><input type="time" value={d.hora} disabled={subiendo} onChange={function (e) { set("hora", e.target.value); }} style={campo} /></V2.Campo>
        <V2.Campo etiqueta="Gestor"><select value={d.usuario} disabled={subiendo} onChange={function (e) { set("usuario", e.target.value); }} style={campo}>
          <option value="">Sin especificar</option>
          {ops.map(function (o) { return <option key={o.id} value={o.id}>{o.nombre} ({o.id})</option>; })}
        </select></V2.Campo>
        <V2.Campo etiqueta="Tipificación"><input list="manual-tipifs" value={d.tipif} disabled={subiendo} placeholder="Ej.: PROMESA DE PAGO" onChange={function (e) { set("tipif", e.target.value); }} style={campo} />
          <datalist id="manual-tipifs">{(props.tipifs || []).map(function (t) { return <option key={t.tipif} value={t.tipif} />; })}</datalist></V2.Campo>
        <V2.Campo etiqueta="Deudor (nombre)"><input value={d.titular} disabled={subiendo} onChange={function (e) { set("titular", e.target.value); }} style={campo} /></V2.Campo>
        <V2.Campo etiqueta="DNI del deudor"><input value={d.dni} inputMode="numeric" disabled={subiendo} onChange={function (e) { set("dni", e.target.value); }} style={campo} /></V2.Campo>
      </div>
      <V2.Campo etiqueta="Observación (opcional)"><input value={d.observacion} disabled={subiendo} placeholder="Ej.: grabación de celular del supervisor" onChange={function (e) { set("observacion", e.target.value); }} style={campo} /></V2.Campo>
      <div className="v2-sub" style={{ margin: "6px 0 10px" }}>La tipificación decide qué atributos del parámetro del cliente se evalúan (igual que en las llamadas de Neotel).</div>

      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
      {hecho && !subiendo && <V2.Aviso tipo={errN ? "alerta" : "ok"}>{okN} audio(s) cargado(s){errN ? (" · " + errN + " con error (podés reintentar)") : ""}. Tocá “Ver en la grilla” para buscarlos.</V2.Aviso>}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <V2.Boton tipo="secundario" disabled={subiendo} onClick={props.onCerrar}>{okN ? "Cerrar" : "Cancelar"}</V2.Boton>
        {okN > 0 && !subiendo && <V2.Boton tipo="secundario" onClick={function () { props.onListo(d.fecha); }}>Ver en la grilla</V2.Boton>}
        <V2.Boton disabled={subiendo || !pendientes.length} onClick={subir}>{subiendo ? "Subiendo…" : (errN && hecho ? "Reintentar" : ("Cargar " + (pendientes.length || "") + " audio" + (pendientes.length === 1 ? "" : "s")))}</V2.Boton>
      </div>
    </V2.Modal>;
  }

  // Filtra los audios cargados a mano con los mismos filtros de la búsqueda (se hace acá: son pocos).
  function filtrarManuales(lista, body) {
    var nombre = V2.normTipif(body.deudor || ""), nums = body.numeros || [];
    var tipifs = (body.tipifs || []).map(V2.normTipif);
    return lista.filter(function (f) {
      if ((body.clientes || []).length && body.clientes.indexOf(f.cliente) < 0) return false;
      if ((body.crms || []).length && body.crms.indexOf(f.crm) < 0) return false;
      if (tipifs.length && tipifs.indexOf(V2.normTipif(f.tipif)) < 0) return false;
      if ((body.gestores || []).length && body.gestores.map(String).indexOf(String(f.usuario)) < 0) return false;
      if (nombre && V2.normTipif(f.titular).indexOf(nombre) < 0) return false;
      if (nums.length && nums.indexOf(String(f.dni || "")) < 0) return false;
      return true;
    }).sort(function (a, b) { return String(b.inicio).localeCompare(String(a.inicio)); });
  }
  function buscarManuales(body) {
    return V2.db.collection(V2.config.col.audiosManuales).where("fecha", ">=", body.desde).where("fecha", "<=", body.hasta).get()
      .then(function (sn) { return filtrarManuales(sn.docs.map(function (x) { return Object.assign({}, x.data(), { manual: true, grabacion: x.id }); }), body); });
  }

  function PantallaBuscar() {
    var mapaOps = V2.useOperadores();
    V2.useNiveles();   // re-pinta las calificaciones si cambian en Configuración

    // Pedido de otra pantalla (Control interno → "Buscar sus llamadas"): {numeros, desde, hasta, etiqueta}.
    var pedidoRef = useRef(V2.tomarPedido("buscar"));
    var pedido = pedidoRef.current;
    var stF = useState(function () { return pedido ? Object.assign(filtrosIniciales(), { desde: pedido.desde || V2.primeroDeMes(), hasta: pedido.hasta || V2.hoy() }) : filtrosIniciales(); });
    var filtros = stF[0], setFiltros = stF[1];
    var stNum = useState(pedido && pedido.numeros ? pedido.numeros.join("\n") : ""); var numerosTexto = stNum[0], setNumerosTexto = stNum[1];
    var stMsgCarga = useState(""); var msgCarga = stMsgCarga[0], setMsgCarga = stMsgCarga[1];

    var stCat = useState([]); var catalogoClientes = stCat[0], setCatalogoClientes = stCat[1];
    var stTip = useState([]); var tipifsCat = stTip[0], setTipifsCat = stTip[1];
    var stCargTip = useState(false); var cargandoTipifs = stCargTip[0], setCargandoTipifs = stCargTip[1];

    var stBusc = useState(null); var resultado = stBusc[0], setResultado = stBusc[1];
    var stBuscando = useState(false); var buscando = stBuscando[0], setBuscando = stBuscando[1];
    var stErrBusq = useState(""); var errBusq = stErrBusq[0], setErrBusq = stErrBusq[1];

    var stSel = useState({}); var seleccion = stSel[0], setSeleccion = stSel[1];
    var stExp = useState(""); var filaExpandida = stExp[0], setFilaExpandida = stExp[1];

    // Tipo de análisis que se elige al tocar "Analizar": por cliente o a medida (se recuerda el último).
    var par = V2.useParametros();
    var stModo = useState(function () { var v = ""; try { v = localStorage.getItem(LS_METODO) || ""; } catch (e) {} return v || MODO_CLIENTE; });
    var modoAnalisis = stModo[0], setModoRaw = stModo[1];
    var setModoAnalisis = function (m) { setModoRaw(m); try { localStorage.setItem(LS_METODO, m); } catch (e) {} };
    var stElegir = useState(null); var elegir = stElegir[0], setElegir = stElegir[1];   // filas para las que se está eligiendo el tipo de análisis
    var stOrden = useState({ col: "inicio", dir: "desc" }); var orden = stOrden[0], setOrden = stOrden[1];
    var stPM = useState(function () { try { return localStorage.getItem(LS_PROMPT_MEDIDA) || ""; } catch (e) { return ""; } });
    var promptMedida = stPM[0], setPromptMedidaRaw = stPM[1];
    var setPromptMedida = function (t) { setPromptMedidaRaw(t); try { localStorage.setItem(LS_PROMPT_MEDIDA, t); } catch (e) {} };

    var stResMap = useState({}); var resultadosMap = stResMap[0], setResultadosMap = stResMap[1];
    var resultadosRef = useRef({}); resultadosRef.current = resultadosMap;   // la cola corre con closures viejas
    var stProcFila = useState({}); var procesandoFila = stProcFila[0], setProcesandoFila = stProcFila[1];
    var stErrFila = useState({}); var erroresFila = stErrFila[0], setErroresFila = stErrFila[1];
    var stAudioF = useState({}); var audioFaltante = stAudioF[0], setAudioFaltante = stAudioF[1];
    var faltanteRef = useRef({});   // espejo síncrono de audioFaltante (la cola corre con closures viejas)
    var stProgreso = useState(null); var progreso = stProgreso[0], setProgreso = stProgreso[1];
    var stAvisoGeneral = useState(""); var avisoGeneral = stAvisoGeneral[0], setAvisoGeneral = stAvisoGeneral[1];
    var pausaRef = useRef(false);
    var enCursoRef = useRef({});   // grabaciones en proceso (lock contra análisis duplicados)

    var stModal = useState(null); var modal = stModal[0], setModal = stModal[1];
    var stManual = useState(false); var cargaManual = stManual[0], setCargaManual = stManual[1];
    var stDescargando = useState(null); var descargando = stDescargando[0], setDescargando = stDescargando[1];

    useEffect(function () {
      V2.api(V2.config.api.catalogo, { accion: "clientes" }).then(function (d) { setCatalogoClientes(d.clientes || []); })
        .catch(function (e) { setErrBusq("No se pudo cargar el catálogo de clientes: " + ((e && e.message) || e)); });
    }, []);


    // Tipificaciones del catálogo, según cliente(s)/cartera(s)/fechas elegidos.
    useEffect(function () {
      if (diffDias(filtros.desde, filtros.hasta) > 45 || !filtros.desde || !filtros.hasta) return;
      var crms = filtros.crms.length ? filtros.crms
        : carterasDisponibles(catalogoClientes, filtros.clientes).map(function (c) { return c.crm; });
      setCargandoTipifs(true);
      var vivo = true;
      var to = setTimeout(function () {
        V2.api(V2.config.api.catalogo, { accion: "tipificaciones", crms: crms, desde: filtros.desde, hasta: filtros.hasta })
          .then(function (d) { if (vivo) setTipifsCat(d.tipificaciones || []); })
          .catch(function () { if (vivo) setTipifsCat([]); })
          .finally(function () { if (vivo) setCargandoTipifs(false); });
      }, 350);
      return function () { vivo = false; clearTimeout(to); };
    }, [filtros.clientes, filtros.crms, filtros.desde, filtros.hasta, catalogoClientes]);

    // Si buscar.php trajo conteos de tipificaciones sobre el resultado actual, priorizarlos para mostrar (más precisos).
    var tipifsParaMostrar = (resultado && resultado.conteos && resultado.conteos.tipifs)
      ? tipifsCat.map(function (o) { var c = resultado.conteos.tipifs[o.tipif]; return typeof c === "number" ? Object.assign({}, o, { cantidad: c }) : o; })
      : tipifsCat;
    var conteosClientes = (resultado && resultado.conteos && resultado.conteos.clientes) || null;
    var carterasIndex = {}; carterasDisponibles(catalogoClientes, []).forEach(function (c) { carterasIndex[c.crm] = c; });

    var armarBody = function (pagina, fOverride) {
      var fl = fOverride || filtros;   // OJO: no redeclarar "filtros" acá (var se iza y quedaría undefined)
      var sepD = separarDeudor(fl.deudor);
      var numerosFinal = parseNumerosMasivo((numerosTexto || "") + " " + sepD.numeros.join(" "));
      return {
        clientes: fl.clientes, crms: fl.crms,
        desde: fl.desde, hasta: fl.hasta,
        tipifs: fl.tipifs.length ? fl.tipifs : undefined,
        gestores: (fl.gestores || []).length ? fl.gestores : undefined,
        deudor: sepD.nombre || undefined,
        numeros: numerosFinal.length ? numerosFinal : undefined,
        pagina: pagina || 1, porPagina: POR_PAGINA
      };
    };

    // Buscar NO trae ni muestra análisis: el resultado aparece recién cuando se analiza la llamada
    // (con "Analizar" en la fila o tildando varias). Si ese mismo análisis ya existía, se reusa sin pagar.
    // Los audios cargados a mano (audios_manuales) van arriba de la página 1, con los mismos filtros.
    var ejecutarBusqueda = function (pagina, fOverride) {
      setErrBusq(""); setBuscando(true);
      var body = armarBody(pagina, fOverride);
      var pMan = (body.pagina || 1) === 1 ? buscarManuales(body).catch(function (e) { return { error: (e && e.message) || String(e) }; }) : Promise.resolve([]);
      var pNeo = V2.api(V2.config.api.buscar, body, 60000).then(function (d) { return { d: d }; }, function (e) { return { error: (e && e.message) || "Error buscando." }; });
      Promise.all([pNeo, pMan]).then(function (rr) {
        var neo = rr[0], man = rr[1];
        var manFilas = Array.isArray(man) ? man : [];
        var errs = [];
        if (neo.error) errs.push(neo.error);
        if (!Array.isArray(man)) errs.push("No se pudieron leer los audios cargados a mano: " + man.error);
        var d = neo.d || { filas: [], total: 0, pagina: 1, porPagina: POR_PAGINA, hayMas: false, ms: 0 };
        if (manFilas.length) d = Object.assign({}, d, { filas: manFilas.concat(d.filas || []), total: (d.total || 0) + manFilas.length, manuales: manFilas.length });
        setResultado(neo.d || manFilas.length ? d : null);
        setBuscando(false);
        if (errs.length) setErrBusq(errs.join(" · ") + (neo.error && manFilas.length ? " (se muestran solo los audios cargados a mano)" : ""));
      });
    };

    var onBuscar = function () { ejecutarBusqueda(1); };
    // Si vino un pedido de otra pantalla, buscar apenas se monta (los filtros ya están cargados).
    useEffect(function () { if (pedidoRef.current) ejecutarBusqueda(1); }, []);
    var onLimpiar = function () { setFiltros(filtrosIniciales()); setNumerosTexto(""); setMsgCarga(""); setResultado(null); setErrBusq(""); };
    var onQuitarChip = function (k) {
      if (k.indexOf("cliente:") === 0) { var c = k.slice(8); setFiltros(Object.assign({}, filtros, { clientes: filtros.clientes.filter(function (x) { return x !== c; }) })); }
      else if (k.indexOf("crm:") === 0) { var id = parseInt(k.slice(4), 10); setFiltros(Object.assign({}, filtros, { crms: filtros.crms.filter(function (x) { return x !== id; }) })); }
      else if (k.indexOf("gestor:") === 0) { var gid = k.slice(7); setFiltros(Object.assign({}, filtros, { gestores: (filtros.gestores || []).filter(function (x) { return x !== gid; }) })); }
      else if (k.indexOf("tipif:") === 0) { var t = k.slice(6); setFiltros(Object.assign({}, filtros, { tipifs: filtros.tipifs.filter(function (x) { return x !== t; }) })); }
      else if (k === "deudor") setFiltros(Object.assign({}, filtros, { deudor: "" }));
      else if (k === "numeros") { setNumerosTexto(""); setMsgCarga(""); }
    };
    var onCargarArchivo = function (file) { leerArchivoNumeros(file, function (texto, msg) { if (texto !== null) setNumerosTexto(texto); setMsgCarga(msg); }); };

    var onToggleSel = function (f) { setSeleccion(function (prev) { var n = Object.assign({}, prev); if (n[f.grabacion]) delete n[f.grabacion]; else n[f.grabacion] = true; return n; }); };
    var onToggleTodasPagina = function (seleccionables, marcar) {
      setSeleccion(function (prev) { var n = Object.assign({}, prev); seleccionables.forEach(function (f) { if (marcar) n[f.grabacion] = true; else delete n[f.grabacion]; }); return n; });
    };
    var seleccionCount = Object.keys(seleccion).length;
    var onDestildar = function () { setSeleccion({}); };
    var onTogglePlay = function (grab) { setFilaExpandida(function (prev) { return prev === grab ? "" : grab; }); };

    // Audio que el servidor no encuentra: la fila deja de poder analizarse (y se destilda) hasta "Revisar de nuevo".
    var marcarAudioFaltante = function (grab) {
      faltanteRef.current[grab] = true;
      setAudioFaltante(function (p) { var n = Object.assign({}, p); n[grab] = true; return n; });
      setSeleccion(function (p) { if (!p[grab]) return p; var n = Object.assign({}, p); delete n[grab]; return n; });
    };
    var revisarAudio = function (grab) {
      delete faltanteRef.current[grab];
      setAudioFaltante(function (p) { var n = Object.assign({}, p); delete n[grab]; return n; });
    };

    // Qué prompt corresponde a cada llamada según el tipo de análisis elegido. Devuelve
    // {id, titulo, prompt, cliente, modo} o {falta, ayuda} si no se puede analizar.
    var resolverMetodo = function (fila, modo) {
      var p = null;
      if (modo === MODO_CLIENTE) {
        p = V2.parametroPredeterminado(par.lista, fila.cliente);
        if (!p) return { falta: "Sin parámetro para " + (fila.cliente || "este cliente"), ayuda: "Crealo en Configuración → Parámetros de Análisis o elegí otro." };
      } else if (modo !== MODO_MEDIDA) {
        p = par.lista.filter(function (x) { return x.id === modo; })[0];
        if (!p || !String(p.prompt || "").trim()) return { falta: "El parámetro elegido ya no existe" };
      }
      if (p) {
        // Atributos con "categoría que aplica": solo van los de la tipificación de esta llamada.
        var pl = V2.promptParaLlamada(p, fila.tipif);
        if (!pl.prompt) return { falta: "Ningún atributo de “" + p.nombre + "” aplica a " + (fila.tipif || "esta tipificación"), ayuda: "Revisá la columna “Categoría que aplica” del parámetro." };
        return { id: "param-" + p.id, titulo: p.nombre, prompt: pl.prompt, cliente: fila.cliente, modo: "parametro", parametroId: p.id };
      }
      if (modo === MODO_MEDIDA) {
        if (!promptMedida.trim()) return { falta: "Falta el prompt a medida" };
        var pm = promptMedida.trim() + "\n\nSepará lo pedido en atributos concretos y devolvé un criterio por atributo (peso 1 salvo que se indique otro), con puntaje 100 si el gestor lo cumple y 0 si no lo cumple. En 'comentario' justificá citando lo que se dijo en la llamada.";
        return { id: "medida-" + V2.hashTexto(promptMedida.trim()), titulo: "A medida", prompt: pm, cliente: fila.cliente, modo: "medida" };
      }
      return { falta: "Elegí el tipo de análisis" };
    };

    // El contrato manda {error, codigo} con HTTP 4xx/5xx — V2.api ya lo convierte en excepción con .codigo.
    // Por eso el chequeo de crédito agotado va en el catch() de analizarFilaSegura, no sobre una respuesta "ok".
    var obtenerTranscripcion = function (fila) {
      return V2.db.collection(V2.config.col.analisisViejos).doc(fila.grabacion).get().then(function (doc) {
        if (doc.exists && doc.data().transcripcion) return { transcripcion: doc.data().transcripcion, motor: doc.data().motorTranscripcion || "reuso" };
        return V2.db.collection(V2.config.col.resultados).where("grabacion", "==", fila.grabacion).limit(1).get().then(function (sn) {
          var conTexto = sn.docs.filter(function (d) { return d.data().transcripcion; })[0];
          if (conTexto) return { transcripcion: conTexto.data().transcripcion, motor: conTexto.data().motorTranscripcion || "reuso" };
          var pedido = V2.esAudioManual(fila.grabacion)
            ? V2.api(V2.config.api.audioManual, { accion: "transcribir", file: fila.grabacion }, 300000)
            : V2.api(V2.config.api.transcribir, { file: fila.grabacion, motor: "openai" }, 240000);
          return pedido.then(function (dt) {
            if (dt.codigo === "openai_sin_credito") setAvisoGeneral("⚠ OpenAI sin crédito: esta llamada se transcribió con el modelo gratis del servidor (más lento y de menor calidad). Recargá el crédito de OpenAI.");
            if (dt.calidad && dt.calidad.valida === false) { var err = new Error(dt.calidad.motivo || "motivo desconocido"); err.defectuosa = true; throw err; }
            return { transcripcion: dt.transcripcion, motor: dt.motor || "openai" };
          });
        });
      });
    };

    var analizarConTranscripcion = function (fila, metodo, transcripcion) {
      return V2.api(V2.config.api.analizar, { transcripcion: transcripcion, prompt: metodo.prompt, cliente: metodo.cliente || fila.cliente }, 180000).then(function (da) {
        if (da.analisis && da.analisis.reintentar === true) { var err = new Error(da.analisis.motivo_invalida || "motivo desconocido"); err.defectuosa = true; throw err; }
        return da.analisis;
      });
    };

    var guardarResultado = function (fila, metodo, transcripcion, motorTranscripcion, analisisObj) {
      var score = calcularScore(analisisObj);
      var doc = {
        grabacion: fila.grabacion, idLlamada: fila.idLlamada || "", metodoId: metodo.id, metodoTitulo: metodo.titulo || "",
        cliente: fila.cliente || "", cartera: fila.cartera || "", fecha: fila.fecha || String(fila.inicio || "").slice(0, 10),
        usuario: fila.usuario || "", dni: fila.dni || "", titular: fila.titular || "", tipif: fila.tipif || "", durSeg: fila.durSeg || 0,
        transcripcion: transcripcion, motorTranscripcion: motorTranscripcion || "",
        analisis: analisisObj, score: score, scoreExacto: score, escala: analisisObj.escala || "",
        etiqueta: (typeof score === "number") ? nombreNivel({ score: score, parametroId: metodo.parametroId }) : "", es_valida: analisisObj.es_valida !== false,
        calificacion: (typeof score === "number" && analisisObj.es_valida !== false) ? nombreNivel({ score: score, parametroId: metodo.parametroId }) : "", cumplimiento: score,
        analizadoPor: (V2.usuario && (V2.usuario.nombre || V2.usuario.email)) || "", analizadoEn: new Date().toISOString()
      };
      if (metodo.modo) { doc.modo = metodo.modo; doc.promptUsado = metodo.prompt; }
      if (metodo.parametroId) doc.parametroId = metodo.parametroId;
      var id = V2.idResultado(fila.grabacion, metodo.id);
      return V2.db.collection(V2.config.col.resultados).doc(id).set(doc).then(function () {
        setResultadosMap(function (prev) { var n = Object.assign({}, prev); n[id] = doc; return n; });
      });
    };

    var analizarFilaSegura = function (fila, metodo) {
      // Lock por grabación: un doble click o una fila que ya está en la cola no dispara otra
      // transcripción/análisis (son llamadas pagas). Ref síncrono: el estado de React llega un tick tarde.
      if (enCursoRef.current[fila.grabacion] || faltanteRef.current[fila.grabacion]) return Promise.resolve();
      enCursoRef.current[fila.grabacion] = true;
      setErroresFila(function (p) { var n = Object.assign({}, p); delete n[fila.grabacion]; return n; });
      setProcesandoFila(function (p) { var n = Object.assign({}, p); n[fila.grabacion] = "🎙 Transcribiendo…"; return n; });
      var idRes = V2.idResultado(fila.grabacion, metodo.id);
      // Mismo análisis ya hecho antes (mismo parámetro y mismo prompt): se muestra ese, sin volver a pagar.
      return V2.db.collection(V2.config.col.resultados).doc(idRes).get().catch(function () { return null; }).then(function (prev) {
        var d = prev && prev.exists ? prev.data() : null;
        if (d && d.promptUsado === metodo.prompt) {
          setResultadosMap(function (p) { var n = Object.assign({}, p); n[idRes] = d; return n; });
          return;
        }
        return obtenerTranscripcion(fila).then(function (t) {
          setProcesandoFila(function (p) { var n = Object.assign({}, p); n[fila.grabacion] = "🤖 Analizando…"; return n; });
          return analizarConTranscripcion(fila, metodo, t.transcripcion).then(function (analisisObj) {
            return guardarResultado(fila, metodo, t.transcripcion, t.motor, analisisObj);
          });
        });
      }).catch(function (e) {
        if (e && (e.codigo === "openai_sin_credito" || e.codigo === "anthropic_sin_credito" || e.codigo === "sin_motor")) {
          setAvisoGeneral("⏸ " + (e.codigo === "anthropic_sin_credito" ? "Anthropic sin crédito" : (e.codigo === "sin_motor" ? "No hay motor de transcripción disponible (OpenAI sin crédito y el modelo gratis no respondió)" : "OpenAI sin crédito")) + ": " + e.message + ". Se pausó el análisis.");
          pausaRef.current = true;
          setErroresFila(function (p) { var n = Object.assign({}, p); n[fila.grabacion] = "⏸ Pausado por falta de crédito."; return n; });
          return;
        }
        if (e && e.codigo === "audio_no_encontrado") { marcarAudioFaltante(fila.grabacion); return; }
        var msg = e && e.defectuosa ? ("⚠ Transcripción defectuosa (" + e.message + ")") : ("⚠️ " + ((e && e.message) || "error"));
        setErroresFila(function (p) { var n = Object.assign({}, p); n[fila.grabacion] = msg; return n; });
      }).finally(function () {
        delete enCursoRef.current[fila.grabacion];
        setProcesandoFila(function (p) { var n = Object.assign({}, p); delete n[fila.grabacion]; return n; });
      });
    };

    var ejecutarCola = function (filas, resolver) {
      if (!resolver || !filas.length) return;
      pausaRef.current = false;
      var pendientes = filas.slice(), total = pendientes.length, hechas = 0;
      setProgreso({ hechas: 0, total: total });
      var worker = function () {
        var siguiente = function () {
          if (pausaRef.current) return Promise.resolve();
          var f = pendientes.shift();
          if (!f) return Promise.resolve();
          var metodo = resolver(f);
          if (!metodo || !metodo.id) {
            setErroresFila(function (p) { var n = Object.assign({}, p); n[f.grabacion] = "⚠ " + ((metodo && metodo.falta) || "Sin tipo de análisis"); return n; });
            hechas++; setProgreso({ hechas: hechas, total: total }); return siguiente();
          }
          // Mismo análisis ya hecho con el mismo prompt: no se vuelve a pagar.
          var previo = resultadosRef.current[V2.idResultado(f.grabacion, metodo.id)];
          if (previo && previo.promptUsado === metodo.prompt) { hechas++; setProgreso({ hechas: hechas, total: total }); return siguiente(); }
          return analizarFilaSegura(f, metodo).then(function () { hechas++; setProgreso({ hechas: hechas, total: total }); return siguiente(); });
        };
        return siguiente();
      };
      return Promise.all([worker(), worker()]).then(function () { setProgreso(null); });
    };

    // "Analizar" (una fila o las tildadas) abre la ventana para elegir el tipo de análisis.
    var onAnalizarUna = function (fila) { if (!faltanteRef.current[fila.grabacion]) setElegir([fila]); };
    var onReintentarUna = function (fila) { setElegir([fila]); };
    var onPedirAnalizar = function () {
      var filasSel = (resultado && resultado.filas || []).filter(function (f) { return seleccion[f.grabacion] && !f.sinGrabacion && !faltanteRef.current[f.grabacion]; });
      if (filasSel.length) setElegir(filasSel);
    };
    // Elección vigente: si el parámetro recordado ya no existe, vuelve al predeterminado de cada cliente.
    var eleccionEfectiva = (modoAnalisis === MODO_CLIENTE || modoAnalisis === MODO_MEDIDA || par.lista.some(function (x) { return x.id === modoAnalisis; })) ? modoAnalisis : MODO_CLIENTE;
    var onConfirmarElegir = function () {
      var filasA = elegir || [], modo = eleccionEfectiva;
      setElegir(null);
      ejecutarCola(filasA, function (f) { return resolverMetodo(f, modo); });
    };
    var onCancelarCola = function () { pausaRef.current = true; };
    // Listado de auditoría: las tildadas con su último análisis.
    var stListado = useState(null); var listado = stListado[0], setListado = stListado[1];
    var itemsListado = function () {
      var items = [], sin = 0;
      (resultado && resultado.filas || []).forEach(function (f) {
        if (!seleccion[f.grabacion] || f.sinGrabacion) return;
        var r = resultadosDe(resultadosMap, f.grabacion)[0];
        if (r) items.push({ r: r, f: f }); else sin++;
      });
      return { items: items, sinAnalisis: sin };
    };
    var onListado = function () { setListado(itemsListado()); };
    var onTildarAnalizadas = function () {
      setSeleccion(function (prev) {
        var n = Object.assign({}, prev);
        (resultado && resultado.filas || []).forEach(function (f) { if (!f.sinGrabacion && resultadosDe(resultadosMap, f.grabacion).length) n[f.grabacion] = true; });
        return n;
      });
    };
    var onAbrirModal = function (r, f, lista) { setModal({ resultado: r, fila: f, lista: lista || null }); };

    // Descarga masiva (04/12/2026): por cada tildada, el audio y (si está analizada) su análisis .txt,
    // directo a Descargas, de a uno (el navegador puede pedir una vez permiso para varias descargas).
    var onDescargar = function () {
      var filasD = (resultado && resultado.filas || []).filter(function (f) { return seleccion[f.grabacion] && !f.sinGrabacion; });
      var omitidas = seleccionCount - filasD.length;
      if (!filasD.length) { setDescargando({ parte: 0, total: 0, errores: ["Ninguna de las tildadas tiene grabación disponible."] }); return; }
      var conAn = filasD.filter(function (f) { return resultadosDe(resultadosMap, f.grabacion).length; }).length;
      setDescargando({ parte: 0, total: filasD.length, conAnalisis: conAn, errores: omitidas > 0 ? [omitidas + " llamada(s) sin grabación: no se incluyen."] : [] });
      var esperar = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      var paso = function (i) {
        if (i >= filasD.length) return;
        var f = filasD[i], r = resultadosDe(resultadosMap, f.grabacion)[0];
        descargarAudio(f.grabacion, f, r)
          .then(function () { if (r) return esperar(250).then(function () { descargarDetalle(r, f, mapaOps); }); })
          .catch(function (e) {
            setDescargando(function (p) { return Object.assign({}, p, { errores: (p ? p.errores : []).concat(["ID " + (f.idLlamada || "—") + ": " + ((e && e.message) || e)]) }); });
          })
          .then(function () { setDescargando(function (p) { return Object.assign({}, p, { parte: i + 1 }); }); return esperar(400); })
          .then(function () { paso(i + 1); });
      };
      paso(0);
    };

    var filas = (resultado && resultado.filas) || [];
    var desdeN = resultado ? ((resultado.pagina - 1) * resultado.porPagina + (filas.length ? 1 : 0)) : 0;
    var hastaN = resultado ? ((resultado.pagina - 1) * resultado.porPagina + filas.length) : 0;

    return <div>
      <div>
        <PanelFiltros filtros={filtros} setFiltros={setFiltros} catalogo={catalogoClientes} conteosClientes={conteosClientes} mapaOps={mapaOps}
          tipifsCat={tipifsParaMostrar} cargandoTipifs={cargandoTipifs}
          numerosTexto={numerosTexto} setNumerosTexto={setNumerosTexto} onCargarArchivo={onCargarArchivo} msgCarga={msgCarga}
          onBuscar={onBuscar} onLimpiar={onLimpiar} buscando={buscando}
          onCargarManual={V2.puede("analizar") ? function () { setCargaManual(true); } : null} />

        <div style={{ minWidth: 0 }}>
          {pedido && pedido.etiqueta && <V2.Aviso tipo="info">Llamadas de <b>{pedido.etiqueta}</b> buscadas directo en Neotel: están todas, las haya analizado o no el cron. Tocá “Analizar” en las que quieras.</V2.Aviso>}
          {errBusq && <V2.Aviso tipo="error" onCerrar={function () { setErrBusq(""); }}>{errBusq}</V2.Aviso>}
          {avisoGeneral && <V2.Aviso tipo="alerta" onCerrar={function () { setAvisoGeneral(""); pausaRef.current = false; }}>{avisoGeneral}</V2.Aviso>}

          <ChipsFiltros filtros={filtros} numerosTexto={numerosTexto} carterasIndex={carterasIndex} mapaOps={mapaOps} onQuitar={onQuitarChip} onLimpiar={onLimpiar} />

          {resultado && <IndicadoresBusqueda total={resultado.total} filas={filas} resultadosMap={resultadosMap} />}

          <BarraAcciones seleccionCount={seleccionCount} onPedirAnalizar={onPedirAnalizar} onListado={onListado} analizadasSel={itemsListado().items.length}
            colaActiva={!!progreso} progreso={progreso || { hechas: 0, total: 0 }} onCancelarCola={onCancelarCola}
            onDescargar={onDescargar} onDestildar={onDestildar} />

          {descargando && <V2.Tarjeta titulo="Descarga de audios y análisis" style={{ marginBottom: 10 }}>
            <div className="v2-sub">{descargando.total
              ? ((descargando.parte < descargando.total ? ("Descargando " + (descargando.parte + 1) + " de " + descargando.total + "…") : (descargando.total + " audio(s) descargados")) + (descargando.conAnalisis ? (" · " + descargando.conAnalisis + " con su análisis (.txt)") : " · ninguna tildada está analizada todavía"))
              : "Nada para descargar."}</div>
            {descargando.total > 0 && descargando.parte < descargando.total && <div className="v2-sub" style={{ marginTop: 4 }}>Si el navegador pregunta si permitís descargar varios archivos, tocá “Permitir”.</div>}
            {(descargando.errores || []).map(function (e, i) { return <V2.Aviso key={i} tipo="error">{e}</V2.Aviso>; })}
            {descargando.total > 0 && descargando.parte >= descargando.total && <V2.Aviso tipo="ok">Listo: quedaron en la carpeta Descargas.</V2.Aviso>}
            {(!descargando.total || descargando.parte >= descargando.total) && <V2.Boton tipo="link" onClick={function () { setDescargando(null); }}>Cerrar</V2.Boton>}
          </V2.Tarjeta>}

          {buscando && <V2.Cargando texto="Buscando llamadas…" />}

          {resultado && !buscando && <div>
            {(resultado.avisos || []).map(function (a, i) { return <V2.Aviso key={i} tipo="alerta">{a}</V2.Aviso>; })}
            {resultado.topeAlcanzado && <V2.Aviso tipo="alerta">Se alcanzó el tope de 5000 resultados: refiná los filtros para ver el resto.</V2.Aviso>}
            {resultado.explicaciones && Object.keys(resultado.explicaciones).length > 0 && <V2.Aviso tipo="info">
              Sin resultados para: {Object.keys(resultado.explicaciones).map(function (n) { return n + " (" + resultado.explicaciones[n] + ")"; }).join(" · ")}
            </V2.Aviso>}

            <div className="v2-sub" style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "0 2px 6px" }}>
              <a style={{ cursor: "pointer" }} onClick={onTildarAnalizadas}>Tildar las analizadas de esta página</a>
              <span>Ordená tocando el título de una columna (por ejemplo, Análisis).</span>
            </div>
            <TablaResultados filas={ordenarFilas(filas, orden, { mapaOps: mapaOps, resultadosMap: resultadosMap })} orden={orden} onOrden={setOrden}
              mapaOps={mapaOps} seleccion={seleccion} onToggleSel={onToggleSel} onToggleTodasPagina={onToggleTodasPagina}
              filaExpandida={filaExpandida} onTogglePlay={onTogglePlay} resultadosMap={resultadosMap}
              procesandoFila={procesandoFila} erroresFila={erroresFila} audioFaltante={audioFaltante} onAudioFaltante={marcarAudioFaltante} onAudioRevisar={revisarAudio} onAnalizarUna={onAnalizarUna} onReintentarUna={onReintentarUna} onAbrirModal={onAbrirModal} />

            <div className="v2-sub" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 2px", flexWrap: "wrap" }}>
              <span>Mostrando {desdeN}–{hastaN} de {resultado.total} · búsqueda en {resultado.ms} ms{resultado.total > filas.length ? " · tocá el título de una columna para ordenar esta página" : " · tocá el título de una columna para ordenar"}</span>
              <span>
                <V2.Boton tipo="secundario" chico disabled={resultado.pagina <= 1} onClick={function () { ejecutarBusqueda(resultado.pagina - 1); }}>Anterior</V2.Boton>{" "}
                <V2.Boton tipo="secundario" chico disabled={!resultado.hayMas} onClick={function () { ejecutarBusqueda(resultado.pagina + 1); }}>Siguiente</V2.Boton>
              </span>
            </div>
          </div>}


        </div>
      </div>

      {cargaManual && <ModalAudioManual catalogo={catalogoClientes} mapaOps={mapaOps} tipifs={tipifsCat} onCerrar={function () { setCargaManual(false); }}
        onListo={function (fecha) {
          // Busca con un período que incluya la fecha de lo cargado (sin tocar los demás filtros).
          var nf = Object.assign({}, filtros, { desde: fecha < filtros.desde ? fecha : filtros.desde, hasta: fecha > filtros.hasta ? fecha : filtros.hasta });
          setFiltros(nf); setCargaManual(false); ejecutarBusqueda(1, nf);
        }} />}
      {modal && <ModalScore resultado={modal.resultado} fila={modal.fila} lista={modal.lista} onElegir={function (r) { setModal(Object.assign({}, modal, { resultado: r })); }} mapaOps={mapaOps} onCerrar={function () { setModal(null); }} />}
      {listado && V2.ModalListado && <V2.ModalListado items={listado.items} sinAnalisis={listado.sinAnalisis} mapaOps={mapaOps} onCerrar={function () { setListado(null); }} />}
      {elegir && <ModalElegirAnalisis filas={elegir} parametros={par.lista} resolver={resolverMetodo}
        eleccion={eleccionEfectiva}
        setEleccion={setModoAnalisis}
        promptMedida={promptMedida} setPromptMedida={setPromptMedida} onConfirmar={onConfirmarElegir} onCerrar={function () { setElegir(null); }} />}
    </div>;
  }

  V2.ModalScore = ModalScore;
  V2.DesplegableMulti = DesplegableMulti;   // lo usa Parámetros de Análisis (columna "Categoría que aplica")   // lo reusa Control interno (control.jsx)
  V2.registrar({ id: "buscar", titulo: "Buscar y analizar", grupo: "Calidad de audios", icono: "🔎", orden: 1, componente: PantallaBuscar });
})();
