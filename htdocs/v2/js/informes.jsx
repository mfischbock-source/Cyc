// ═══════════════════════════════════════════════════════════════════════════════════════
// "Informe de auditoría a clientes" (10/12/2026). Reemplaza a "Listado de auditorías" en el menú.
//   · Configuración → Informe de auditoría a clientes: grilla de TIPOS de informe (se pueden
//     agregar): nombre, cliente (o todos) y el prompt con lo que tiene que tener el informe.
//     Firestore: configuracion/informes_auditoria = {tipos:[{id, nombre, cliente, prompt, actualizadoPor, actualizadoEn}]}.
//   · V2.ModalInforme (Buscar y analizar → tildadas → "Informe para el cliente…"): se elige el
//     tipo, el navegador arma el resumen (promedio, calificaciones, atributos, gestores) y manda
//     resumen + llamadas + prompt a ../informe_auditoria.php (Claude). El informe vuelve en Markdown
//     simple: se ve, se puede corregir y se descarga en Word (.doc) para mandar al cliente.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var DOC = "informes_auditoria";
  var URL_IA = "../informe_auditoria.php";
  var PROMPT_EJEMPLO = "Informe de calidad de gestión para el cliente.\n"
    + "1. Resumen ejecutivo (3 o 4 líneas): cantidad de llamadas auditadas, % de cumplimiento promedio y conclusión general.\n"
    + "2. Resultados: tabla con la distribución por calificación.\n"
    + "3. Cumplimiento por atributo: tabla con cada atributo y su % de cumplimiento; destacá los más bajos.\n"
    + "4. Hallazgos principales: fortalezas y oportunidades de mejora, con ejemplos concretos de las llamadas (sin datos del deudor).\n"
    + "5. Plan de acción: qué va a hacer DASA (capacitación, monitoreo, feedback a gestores).\n"
    + "Tono profesional y positivo, sin nombres de gestores.";

  function nuevoId() { return "inf" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function normalizarTipos(d) {
    return ((d && d.tipos) || []).filter(function (t) { return t && t.id; }).map(function (t) {
      return { id: t.id, nombre: t.nombre || "", cliente: t.cliente || "", prompt: t.prompt || "", actualizadoPor: t.actualizadoPor || "", actualizadoEn: t.actualizadoEn || "" };
    });
  }
  function refDoc() { return V2.db.collection(V2.config.col.listado || "configuracion").doc(DOC); }
  function useTipos() {
    var st = useState(null); var val = st[0], setVal = st[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    useEffect(function () {
      return refDoc().onSnapshot(function (d) { setVal(normalizarTipos(d && d.exists ? d.data() : null)); setErr(""); },
        function (e) { setVal([]); setErr("No se pudieron cargar los tipos de informe: " + ((e && e.message) || e)); });
    }, []);
    return { lista: val, error: err };
  }
  function guardarTipos(lista) {
    return refDoc().set({ tipos: lista, actualizadoPor: (V2.usuario && V2.usuario.email) || "", actualizadoEn: new Date().toISOString() }, { merge: true });
  }
  function useClientes() {
    var st = useState([]); var val = st[0], setVal = st[1];
    useEffect(function () {
      V2.api(V2.config.api.catalogo, { accion: "clientes" }).then(function (d) { setVal((d.clientes || []).map(function (c) { return c.cliente; })); }).catch(function () { setVal([]); });
    }, []);
    return val;
  }

  // ── Markdown simple → HTML (títulos, listas, negritas, tablas). Escapa todo primero. ─────────
  function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function enLinea(t) { return esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>"); }
  function celdas(l) { return l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); }); }
  V2.mdAHtml = function (md) {
    var ls = String(md || "").replace(/\r/g, "").split("\n"), out = [], i = 0, lista = null;
    var cerrarLista = function () { if (lista) { out.push("</" + lista + ">"); lista = null; } };
    while (i < ls.length) {
      var l = ls[i], m;
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < ls.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(ls[i + 1]) && ls[i + 1].indexOf("-") >= 0) {
        cerrarLista();
        var h = celdas(l), filas = []; i += 2;
        while (i < ls.length && /^\s*\|.*\|\s*$/.test(ls[i])) { filas.push(celdas(ls[i])); i++; }
        out.push("<table><thead><tr>" + h.map(function (c) { return "<th>" + enLinea(c) + "</th>"; }).join("") + "</tr></thead><tbody>"
          + filas.map(function (f) { return "<tr>" + f.map(function (c) { return "<td>" + enLinea(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>");
        continue;
      }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) { cerrarLista(); var n = Math.min(4, m[1].length); out.push("<h" + n + ">" + enLinea(m[2]) + "</h" + n + ">"); }
      else if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) { if (lista !== "ul") { cerrarLista(); out.push("<ul>"); lista = "ul"; } out.push("<li>" + enLinea(m[1]) + "</li>"); }
      else if ((m = /^\s*\d+[.\u0029]\s+(.*)$/.exec(l))) { if (lista !== "ol") { cerrarLista(); out.push("<ol>"); lista = "ol"; } out.push("<li>" + enLinea(m[1]) + "</li>"); }
      else if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) { cerrarLista(); out.push("<hr>"); }
      else if (!l.trim()) { cerrarLista(); }
      else { cerrarLista(); out.push("<p>" + enLinea(l) + "</p>"); }
      i++;
    }
    cerrarLista();
    return out.join("\n");
  };
  var CSS_INFORME = ".v2i-doc{font-size:13.5px;line-height:1.55;color:#1d2a1f}.v2i-doc h1{font-size:20px;margin:6px 0 10px}.v2i-doc h2{font-size:16px;margin:16px 0 6px}"
    + ".v2i-doc h3,.v2i-doc h4{font-size:14px;margin:12px 0 4px}.v2i-doc p{margin:6px 0}.v2i-doc ul,.v2i-doc ol{margin:6px 0 6px 22px;padding:0}"
    + ".v2i-doc table{border-collapse:collapse;margin:8px 0;font-size:12.5px}.v2i-doc th,.v2i-doc td{border:1px solid #cfd8cf;padding:4px 8px;text-align:left}.v2i-doc th{background:#eef3ee}";

  function nombreSeguro(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._ -]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 90) || "informe"; }
  function bajar(blob, nombre) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function descargarWord(md, titulo) {
    var html = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>"
      + "<head><meta charset='utf-8'><title>" + esc(titulo) + "</title><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4}"
      + "h1{font-size:18pt;color:#2f5d2c}h2{font-size:14pt;color:#2f5d2c}h3{font-size:12pt}table{border-collapse:collapse}th,td{border:1px solid #999;padding:4px 8px}th{background:#e8f0e6}</style></head><body>"
      + V2.mdAHtml(md) + "</body></html>";
    bajar(new Blob(["﻿", html], { type: "application/msword" }), nombreSeguro(titulo) + ".doc");
  }

  // ── Datos que van a la IA (sin datos del deudor) ───────────────────────────────────────
  function criteriosDe(r) {
    var an = (r && r.analisis) || {}, cr = Array.isArray(an.criterios) ? an.criterios : [];
    return cr.filter(function (c) { return c && c.aplica !== false; });
  }
  function nomCrit(c) { return c.nombre || c.criterio || c.tema || ""; }
  function armarDatos(items, mapaOps) {
    var llamadas = [], porCal = {}, attrs = {}, gest = {}, fechas = [], clientes = {}, suma = 0, nVal = 0, noAptas = 0;
    items.forEach(function (it) {
      var r = it.r, f = it.f, an = r.analisis || {}, valida = r.es_valida !== false, s = typeof r.score === "number" ? Math.round(r.score) : null;
      var gestor = V2.nombreOperador(mapaOps, r.usuario || f.usuario);
      var cal = valida ? (V2.calificarResultado(r) || {}).nombre || "" : "No apta";
      var fecha = String(f.inicio || r.fecha || "").slice(0, 10);
      if (fecha) fechas.push(fecha);
      var cli = r.cliente || f.cliente || ""; if (cli) clientes[cli] = 1;
      porCal[cal || "Sin calificación"] = (porCal[cal || "Sin calificación"] || 0) + 1;
      if (!valida) noAptas++;
      if (valida && s !== null) {
        suma += s; nVal++;
        var g = gest[gestor] || (gest[gestor] = { llamadas: 0, suma: 0 }); g.llamadas++; g.suma += s;
      }
      var cr = valida ? criteriosDe(r) : [];
      cr.forEach(function (c) {
        var k = nomCrit(c); if (!k) return;
        var a = attrs[k] || (attrs[k] = { evaluadas: 0, cumple: 0 });
        a.evaluadas++; if (Number(c.puntaje) >= 50) a.cumple++;
      });
      llamadas.push({
        fecha: V2.fmtFecha(fecha), gestor: gestor, tipif: r.tipif || f.tipif || "", duracion: V2.fmtDur ? V2.fmtDur(r.durSeg || f.durSeg) : "",
        calificacion: cal, cumplimiento: valida && s !== null ? s + "%" : "",
        cumplidos: cr.filter(function (c) { return Number(c.puntaje) >= 50; }).map(nomCrit).join(" · "),
        noCumplidos: cr.filter(function (c) { return Number(c.puntaje) < 50; }).map(function (c) { return nomCrit(c) + (c.comentario ? ": " + c.comentario : ""); }).join(" · "),
        justificacion: valida ? (an.analisis || "") : ("No apta: " + (an.motivo_invalida || an.motivo || "")),
        recomendacion: an.recomendacion || ""
      });
    });
    fechas.sort();
    var resumen = {
      llamadasAuditadas: items.length, llamadasValidas: nVal, noAptas: noAptas,
      cumplimientoPromedio: nVal ? Math.round(suma / nVal) + "%" : "—",
      porCalificacion: porCal,
      cumplimientoPorAtributo: Object.keys(attrs).map(function (k) { var a = attrs[k]; return { atributo: k, evaluadas: a.evaluadas, cumplimiento: Math.round(a.cumple / a.evaluadas * 100) + "%" }; }),
      porGestor: Object.keys(gest).map(function (k) { var g = gest[k]; return { gestor: k, llamadas: g.llamadas, cumplimientoPromedio: Math.round(g.suma / g.llamadas) + "%" }; })
    };
    return {
      cliente: Object.keys(clientes).join(", "),
      periodo: fechas.length ? (V2.fmtFecha(fechas[0]) + (fechas[fechas.length - 1] !== fechas[0] ? " al " + V2.fmtFecha(fechas[fechas.length - 1]) : "")) : "",
      resumen: resumen, llamadas: llamadas
    };
  }

  // ── Modal: Buscar y analizar → tildadas → "Informe para el cliente…" ───────────────────
  V2.ModalInforme = function (props) { // {items:[{r,f}], sinAnalisis, mapaOps, onCerrar}
    var tipos = useTipos();
    V2.useNiveles();
    var items = props.items || [];
    var datos = useMemo(function () { return armarDatos(items, props.mapaOps); }, [items]);
    var clientesSel = datos.cliente ? datos.cliente.split(", ") : [];
    var lista = (tipos.lista || []).slice().sort(function (a, b) {
      var ra = !a.cliente || clientesSel.indexOf(a.cliente) >= 0 ? 0 : 1, rb = !b.cliente || clientesSel.indexOf(b.cliente) >= 0 ? 0 : 1;
      return ra - rb || a.nombre.localeCompare(b.nombre);
    });
    var stSel = useState(""); var sel = stSel[0], setSel = stSel[1];
    var tipo = lista.filter(function (t) { return t.id === sel; })[0] || lista[0];
    var stC = useState(false); var corriendo = stC[0], setCorriendo = stC[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stMd = useState(""); var md = stMd[0], setMd = stMd[1];
    var stEd = useState(false); var editando = stEd[0], setEditando = stEd[1];
    var stAv = useState(""); var aviso = stAv[0], setAviso = stAv[1];

    var generar = function () {
      if (!tipo) return;
      setCorriendo(true); setErr(""); setAviso(""); setEditando(false);
      V2.api(URL_IA, { informe: { nombre: tipo.nombre, prompt: tipo.prompt }, cliente: datos.cliente, periodo: datos.periodo, resumen: datos.resumen, llamadas: datos.llamadas }, 200000)
        .then(function (d) { setMd(d.informe || ""); if (d.cortado) setAviso("El informe salió muy largo y quedó cortado al final: revisalo o pedí menos detalle en el prompt."); })
        .catch(function (e) { setErr((e && e.message) || "No se pudo generar el informe."); })
        .finally(function () { setCorriendo(false); });
    };
    var titulo = (tipo ? tipo.nombre : "Informe de auditoría") + (datos.cliente ? " - " + datos.cliente : "") + " - " + V2.hoy().split("-").reverse().join("-");
    var copiar = function () {
      try { navigator.clipboard.writeText(md).then(function () { setAviso("Texto copiado."); }, function () { setAviso("No se pudo copiar: seleccionalo a mano."); }); }
      catch (e) { setAviso("No se pudo copiar: seleccionalo a mano."); }
    };

    return <V2.Modal titulo="Informe para el cliente" onCerrar={corriendo ? function () {} : props.onCerrar} ancho={md ? 900 : 640}>
      <style>{CSS_INFORME}</style>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="v2-sub" style={{ lineHeight: 1.5 }}>
          <b>{items.length}</b> llamada{items.length === 1 ? "" : "s"} analizada{items.length === 1 ? "" : "s"}{datos.cliente ? " de " + datos.cliente : ""}{datos.periodo ? " · " + datos.periodo : ""}
          {" "}· cumplimiento promedio <b>{datos.resumen.cumplimientoPromedio}</b>.
          {props.sinAnalisis > 0 && <span> {props.sinAnalisis} tildada{props.sinAnalisis === 1 ? "" : "s"} sin analizar no se incluye{props.sinAnalisis === 1 ? "" : "n"}.</span>}
          {" "}A la IA van los resultados de los análisis, sin datos del deudor.
        </div>
        {tipos.error && <V2.Aviso tipo="error">{tipos.error}</V2.Aviso>}
        {tipos.lista === null ? <V2.Cargando texto="Cargando tipos de informe…" /> : !lista.length ?
          <V2.Aviso tipo="alerta">Todavía no hay tipos de informe.{" "}
            {V2.puede("metodos") ? <a style={{ cursor: "pointer", fontWeight: 700 }} onClick={function () { props.onCerrar(); V2.irA("informes"); }}>Crealos en Configuración → Informe de auditoría a clientes</a> : "Pedile a un administrador que los cree en Configuración."}
          </V2.Aviso> :
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 320px" }}>
              <label htmlFor="inf-tipo" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Tipo de informe</label>
              <select id="inf-tipo" value={tipo ? tipo.id : ""} disabled={corriendo} onChange={function (e) { setSel(e.target.value); }}
                style={Object.assign({}, V2.estiloInput, { width: "100%", fontSize: 14 })}>
                {lista.map(function (t) { return <option key={t.id} value={t.id}>{t.nombre || "(sin nombre)"}{t.cliente ? " · " + t.cliente : " · todos los clientes"}</option>; })}
              </select>
            </div>
            <V2.Boton disabled={corriendo || !items.length || !tipo || !String(tipo.prompt).trim()} onClick={generar}>{corriendo ? "Preparando el informe…" : (md ? "↻ Volver a generar" : "✨ Generar informe")}</V2.Boton>
          </div>}
        {tipo && tipo.cliente && clientesSel.length > 0 && clientesSel.indexOf(tipo.cliente) < 0 &&
          <V2.Aviso tipo="alerta">Este tipo de informe es de {tipo.cliente} y las llamadas tildadas son de {datos.cliente}.</V2.Aviso>}
        {tipo && !String(tipo.prompt).trim() && <V2.Aviso tipo="alerta">Este tipo de informe no tiene prompt: completalo en Configuración.</V2.Aviso>}
        {corriendo && <V2.Cargando texto={"La IA está redactando el informe con " + items.length + " llamada" + (items.length === 1 ? "" : "s") + "… puede tardar hasta un par de minutos."} />}
        {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
        {aviso && <V2.Aviso tipo="info" onCerrar={function () { setAviso(""); }}>{aviso}</V2.Aviso>}
        {md && !corriendo && <div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
            <V2.Boton onClick={function () { descargarWord(md, titulo); }}>⬇ Descargar Word (.doc)</V2.Boton>
            <V2.Boton tipo="secundario" onClick={function () { setEditando(!editando); }}>{editando ? "Ver cómo queda" : "✎ Corregir texto"}</V2.Boton>
            <V2.Boton tipo="secundario" onClick={copiar}>Copiar texto</V2.Boton>
            <span className="v2-sub" style={{ display: "inline" }}>Revisalo antes de mandarlo: lo redacta la IA.</span>
          </div>
          {editando
            ? <textarea value={md} onChange={function (e) { setMd(e.target.value); }} rows={22} aria-label="Texto del informe"
                style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12.5, lineHeight: 1.5 })} />
            : <div className="v2i-doc" style={{ border: "1px solid var(--linea)", borderRadius: 8, padding: "14px 18px", maxHeight: "55vh", overflowY: "auto", background: "#fff" }}
                dangerouslySetInnerHTML={{ __html: V2.mdAHtml(md) }} />}
        </div>}
      </div>
    </V2.Modal>;
  };

  // ── Configuración → Informe de auditoría a clientes ────────────────────────────────────
  function EditorTipo(props) { // {tipo|null, tipos, clientes, onVolver(msg)}
    var t = props.tipo;
    var stN = useState(t ? t.nombre : ""); var nombre = stN[0], setNombre = stN[1];
    var stC = useState(t ? t.cliente : ""); var cliente = stC[0], setCliente = stC[1];
    var stP = useState(t ? t.prompt : PROMPT_EJEMPLO); var prompt = stP[0], setPrompt = stP[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    var clientes = props.clientes.slice(); if (cliente && clientes.indexOf(cliente) < 0) clientes.push(cliente);

    var guardar = function () {
      var n = nombre.trim();
      if (n.length < 3) { setErr("Poné un nombre al informe (al menos 3 letras)."); return; }
      if (prompt.trim().length < 20) { setErr("Escribí el prompt: qué tiene que tener el informe (al menos 20 letras)."); return; }
      var nuevo = { id: t ? t.id : nuevoId(), nombre: n, cliente: cliente, prompt: prompt.trim(), actualizadoPor: (V2.usuario && V2.usuario.email) || "", actualizadoEn: new Date().toISOString() };
      var lista = props.tipos.filter(function (x) { return x.id !== nuevo.id; }).concat([nuevo]);
      setGuardando(true); setErr("");
      guardarTipos(lista).then(function () { props.onVolver({ tipo: "ok", texto: "Se guardó el informe “" + n + "”." }); })
        .catch(function (e) { setGuardando(false); setErr("No se pudo guardar: " + ((e && e.message) || e)); });
    };
    var etq = { display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 };
    return <div>
      <div style={{ marginBottom: 12 }}><V2.Boton tipo="secundario" onClick={function () { props.onVolver(null); }} disabled={guardando}>← Volver</V2.Boton></div>
      <V2.Tarjeta titulo={t ? "Informe · " + t.nombre : "Nuevo tipo de informe"}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ flex: "2 1 280px" }}>
            <label htmlFor="inf-nombre" style={etq}>Nombre del informe</label>
            <input id="inf-nombre" value={nombre} maxLength={100} placeholder="Ej: Informe mensual de calidad" onChange={function (e) { setNombre(e.target.value); setErr(""); }}
              style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" })} />
          </div>
          <div style={{ flex: "1 1 220px" }}>
            <label htmlFor="inf-cliente" style={etq}>Cliente</label>
            <select id="inf-cliente" value={cliente} onChange={function (e) { setCliente(e.target.value); }} style={Object.assign({}, V2.estiloInput, { width: "100%" })}>
              <option value="">Todos los clientes</option>
              {clientes.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
            </select>
          </div>
        </div>
        <label htmlFor="inf-prompt" style={etq}>Prompt del informe</label>
        <div className="v2-sub" style={{ marginBottom: 6, lineHeight: 1.5 }}>
          Qué tiene que tener el informe: secciones, tablas, foco y tono. La IA recibe además, ya calculados, la cantidad de llamadas, el % de cumplimiento promedio,
          la distribución por calificación, el cumplimiento de cada atributo y por gestor, y el análisis de cada llamada (sin datos del deudor).
          {!t && <span> Arranca con un ejemplo: adaptalo.</span>}
        </div>
        <textarea id="inf-prompt" value={prompt} rows={12} onChange={function (e) { setPrompt(e.target.value); setErr(""); }}
          style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", fontFamily: "inherit", lineHeight: 1.5, resize: "vertical" })} />
        {t && prompt !== PROMPT_EJEMPLO && <div style={{ marginTop: 4 }}><a className="v2-sub" style={{ cursor: "pointer", display: "inline" }} onClick={function () { setPrompt(PROMPT_EJEMPLO); }}>Usar el prompt de ejemplo</a></div>}
        {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <V2.Boton onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : (t ? "Guardar" : "Crear informe")}</V2.Boton>
          <V2.Boton tipo="secundario" onClick={function () { props.onVolver(null); }} disabled={guardando}>Cancelar</V2.Boton>
        </div>
      </V2.Tarjeta>
    </div>;
  }

  function PantallaInformes() {
    var tipos = useTipos();
    var clientes = useClientes();
    var stEd = useState(null); var editando = stEd[0], setEditando = stEd[1];   // null | {tipo|null}
    var stB = useState(""); var borrando = stB[0], setBorrando = stB[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];
    if (tipos.lista === null) return <V2.Cargando texto="Cargando tipos de informe…" />;
    if (editando) return <EditorTipo tipo={editando.tipo} tipos={tipos.lista} clientes={clientes} onVolver={function (m) { setEditando(null); setMsg(m); }} />;

    var eliminar = function (t) {
      guardarTipos(tipos.lista.filter(function (x) { return x.id !== t.id; }))
        .then(function () { setBorrando(""); setMsg({ tipo: "ok", texto: "Se eliminó el informe “" + t.nombre + "”." }); })
        .catch(function (e) { setBorrando(""); setMsg({ tipo: "error", texto: "No se pudo eliminar: " + ((e && e.message) || e) }); });
    };
    var lista = tipos.lista.slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
    return <div>
      <style>{".v2i-fila{cursor:pointer}.v2i-fila:hover td{background:#f3f6f1}.v2i-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
        + ".v2i-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
        + ".v2i-basurero:hover{color:#c0392b;background:#fbe9e7}"}</style>
      {tipos.error && <V2.Aviso tipo="error">{tipos.error}</V2.Aviso>}
      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <span className="v2-sub" style={{ maxWidth: 760, lineHeight: 1.5 }}><b className="v2-num">{lista.length}</b> tipo{lista.length === 1 ? "" : "s"} de informe · En <b>Buscar y analizar</b>, tildá llamadas analizadas
          y tocá <b>“Informe para el cliente”</b>: elegís uno de estos, la IA lo redacta con su prompt y lo descargás en Word para mandarlo. Tocá una fila para editarla.</span>
        {V2.puede("metodos") && <span style={{ marginLeft: "auto" }}><V2.Boton onClick={function () { setMsg(null); setEditando({ tipo: null }); }}>+ Nuevo informe</V2.Boton></span>}
      </div>
      <div className="v2-tabla-caja">
        <table className="v2-tabla">
          <thead><tr><th style={{ width: "28%" }}>Informe</th><th style={{ width: "18%" }}>Cliente</th><th>Prompt</th><th style={{ width: 48 }}></th></tr></thead>
          <tbody>
            {lista.map(function (t) {
              if (borrando === t.id) return <tr key={t.id}><td colSpan={4} style={{ padding: "6px 10px" }}>
                <V2.Aviso tipo="alerta">¿Eliminar el informe “{t.nombre}”?{" "}
                  <V2.Boton tipo="peligro" chico onClick={function () { eliminar(t); }}>Sí, eliminar</V2.Boton>{" "}
                  <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(""); }}>Cancelar</V2.Boton></V2.Aviso>
              </td></tr>;
              return <tr key={t.id} className="v2i-fila" tabIndex={0} role="button" aria-label={"Abrir " + t.nombre}
                onClick={function () { setMsg(null); setEditando({ tipo: t }); }}
                onKeyDown={function (e) { if (e.key === "Enter") { setMsg(null); setEditando({ tipo: t }); } }}>
                <td><b>{t.nombre}</b>{t.actualizadoEn && <span className="v2-sub">Actualizado {V2.fmtFecha(t.actualizadoEn)}</span>}</td>
                <td>{t.cliente || <span className="v2-sub">Todos los clientes</span>}</td>
                <td><span className="v2-sub" style={{ fontSize: 12.5, whiteSpace: "pre-line", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{t.prompt}</span></td>
                <td style={{ textAlign: "right" }}>{V2.puede("metodos") && <button type="button" className="v2i-basurero" title={"Eliminar " + t.nombre} aria-label={"Eliminar " + t.nombre}
                  onClick={function (e) { e.stopPropagation(); setBorrando(t.id); }} onKeyDown={function (e) { e.stopPropagation(); }}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                  </svg></button>}</td>
              </tr>;
            })}
            {!lista.length && <tr><td colSpan={4} style={{ padding: 18, textAlign: "center" }}>
              <span className="v2-sub" style={{ marginBottom: 8 }}>Todavía no hay tipos de informe.</span>
              {V2.puede("metodos") && <V2.Boton tipo="secundario" chico onClick={function () { setEditando({ tipo: null }); }}>Crear el primero (arranca con un prompt de ejemplo)</V2.Boton>}
            </td></tr>}
          </tbody>
        </table>
      </div>
    </div>;
  }

  V2.registrar({ id: "informes", titulo: "Informe de auditoría a clientes", grupo: "Configuración", icono: "📄", orden: 0.7, componente: PantallaInformes });
})();
