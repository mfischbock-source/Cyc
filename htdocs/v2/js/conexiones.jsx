// ═══════════════════════════════════════════════════════════════════════════════════════
// Configuración → Conexiones (14/12/2026). Administra las conexiones de la plataforma:
//   1. Neotel: estado de la base y de lo que trae (audios, gestores, tipificaciones, clientes),
//      vía ../api/conexiones.php {accion:"estado"} (solo lectura). Los datos de acceso (usuario y
//      contraseña) viven en el servidor (secrets.local.php): acá no se muestran ni se cambian.
//   2. Otras conexiones: se anotan para definirlas más adelante. Firestore configuracion/conexiones
//      = {otras:[{id, nombre, descripcion, creadoPor, creadoEn}]}.
// V2.gestoresNeotel(dias) también lo usa Usuarios → Gestores (los que vienen de Neotel).
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var URL_CX = "api/conexiones.php";
  var DOC = "conexiones";

  var _gestP = null;
  // Gestores con actividad en Neotel (una vez por sesión; "forzar" vuelve a pedirlos).
  V2.gestoresNeotel = function (forzar) {
    if (_gestP && !forzar) return _gestP;
    _gestP = V2.api(URL_CX, { accion: "gestores", dias: 30 }, 120000).catch(function (e) { _gestP = null; throw e; });
    return _gestP;
  };

  function refDoc() { return V2.db.collection("configuracion").doc(DOC); }
  function nuevoId() { return "cx" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var DATOS = [
    { k: "audios", nombre: "Audios", uso: "Grabaciones para escuchar, transcribir, analizar y descargar (Buscar y analizar, informes)." },
    { k: "gestores", nombre: "Gestores", uso: "Operadores con actividad en Neotel: aparecen en Usuarios → Gestores (los que no tienen cuenta, para darles acceso)." },
    { k: "tipificaciones", nombre: "Tipificaciones", uso: "Filtro de Buscar y “Categoría que aplica” de los Parámetros de análisis." },
    { k: "clientes", nombre: "Clientes", uso: "Carteras (CRM) con llamadas: se buscan en Neotel las que tienen su cliente en Configuración → Clientes." }
  ];
  var IR = { gestores: { id: "usuarios", txt: "Ver gestores", tab: "gestores" }, clientes: { id: "clientes", txt: "Ir a Clientes" } };

  function Estado(props) { // {ok: true|false|null, txtOk, txtMal}
    var c = props.ok === null ? { bg: "#eef1ee", fg: "#5b6b5c", t: "Sin probar" } : props.ok ? { bg: "#e3f1e0", fg: "#2f5d2c", t: props.txtOk || "Conectado" } : { bg: "#fbe9e7", fg: "#a3341f", t: props.txtMal || "Con problemas" };
    return <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, background: c.bg, color: c.fg, fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap" }}>
      <span style={{ width: 8, height: 8, borderRadius: 4, background: c.fg }} />{c.t}</span>;
  }

  function TarjetaNeotel() {
    var stE = useState(null); var est = stE[0], setEst = stE[1];
    var stC = useState(false); var cargando = stC[0], setCargando = stC[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var probar = function () {
      setCargando(true); setErr("");
      V2.api(URL_CX, { accion: "estado" }, 120000).then(function (d) { setEst(d); }, function (e) { setErr((e && e.message) || "No se pudo consultar el estado."); })
        .then(function () { setCargando(false); });
    };
    useEffect(function () { probar(); }, []);
    var cfg = (est && est.config) || {}, neo = est ? est.neotel : null;
    var fila = function (et, v) { return <div style={{ minWidth: 150 }}><div className="v2-sub" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".05em" }}>{et}</div><div style={{ fontWeight: 600, wordBreak: "break-all" }}>{v || "—"}</div></div>; };
    return <V2.Tarjeta titulo="1. Neotel">
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <Estado ok={cargando || !neo ? null : neo.ok} txtMal="Sin conexión" />
        <span className="v2-sub" style={{ display: "inline" }}>Central telefónica (SQL Server, solo lectura): de acá salen los audios, los gestores, las tipificaciones y las carteras de los clientes.
          {neo && neo.ok ? " Respondió en " + neo.ms + " ms." : ""}</span>
        <span style={{ marginLeft: "auto" }}><V2.Boton tipo="secundario" chico disabled={cargando} onClick={probar}>{cargando ? "Probando…" : "↻ Probar conexión"}</V2.Boton></span>
      </div>
      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
      {neo && !neo.ok && <V2.Aviso tipo="error">No se pudo conectar con Neotel: {neo.error || "sin detalle"}. Revisá la VPN o el servidor de Neotel.</V2.Aviso>}
      {est && <div style={{ display: "flex", gap: 18, flexWrap: "wrap", padding: "10px 12px", background: "#f6f9f5", border: "1px solid var(--linea)", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
        {fila("Servidor", cfg.host ? cfg.host + (cfg.puerto ? ":" + cfg.puerto : "") : "")}
        {fila("Base", cfg.base)}
        {fila("Driver", cfg.driver)}
        {fila("Carpeta de audios", cfg.rutaAudios)}
      </div>}
      {cargando && !est && <V2.Cargando texto="Probando la conexión con Neotel…" />}
      {est && <div className="v2-tabla-caja">
        <table className="v2-tabla v2-tarjetas">
          <thead><tr><th style={{ width: 130 }}>Dato</th><th>Para qué se usa</th><th style={{ width: 130 }}>Estado</th><th>Detalle</th><th style={{ width: 120 }}></th></tr></thead>
          <tbody>{DATOS.map(function (x) {
            var d = (est.datos || {})[x.k] || {}, ir = IR[x.k];
            return <tr key={x.k}>
              <td><b>{x.nombre}</b></td>
              <td data-label="Para qué se usa"><span className="v2-sub" style={{ fontSize: 12.5 }}>{x.uso}</span></td>
              <td data-label="Estado"><Estado ok={cargando ? null : !!d.ok} txtOk="Funciona" /></td>
              <td data-label="Detalle" style={{ fontSize: 13 }}>{d.detalle || "—"}{d.ms ? <span className="v2-sub" style={{ display: "inline" }}> · {d.ms} ms</span> : null}</td>
              <td style={{ textAlign: "right" }}>{ir && <V2.Boton tipo="link" chico onClick={function () { if (ir.tab) V2._tabUsuarios = ir.tab; V2.irA(ir.id); }}>{ir.txt} →</V2.Boton>}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      <div className="v2-sub" style={{ marginTop: 10, lineHeight: 1.5 }}>El usuario y la contraseña de la base de Neotel están guardados en el servidor y no se muestran acá. Para cambiarlos hay que editarlos en el servidor (secrets.local.php).</div>
    </V2.Tarjeta>;
  }

  function TarjetaOtras() {
    var stL = useState(null); var lista = stL[0], setLista = stL[1];
    var stN = useState(null); var nueva = stN[0], setNueva = stN[1];   // null | {nombre, descripcion}
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    var stB = useState(""); var borrando = stB[0], setBorrando = stB[1];
    useEffect(function () {
      return refDoc().onSnapshot(function (d) { setLista(((d && d.exists && d.data().otras) || []).filter(function (x) { return x && x.id; })); },
        function (e) { setLista([]); setErr("No se pudieron cargar las conexiones: " + ((e && e.message) || e)); });
    }, []);
    var guardarLista = function (l) { return refDoc().set({ otras: l, actualizadoPor: (V2.usuario && V2.usuario.email) || "", actualizadoEn: new Date().toISOString() }, { merge: true }); };
    var agregar = function () {
      var n = String(nueva.nombre || "").trim();
      if (n.length < 2) { setErr("Poné el nombre de la conexión."); return; }
      setErr("");
      guardarLista((lista || []).concat([{ id: nuevoId(), nombre: n, descripcion: String(nueva.descripcion || "").trim(), creadoPor: (V2.usuario && V2.usuario.email) || "", creadoEn: new Date().toISOString() }]))
        .then(function () { setNueva(null); }, function (e) { setErr("No se pudo guardar: " + ((e && e.message) || e)); });
    };
    var quitar = function (x) {
      guardarLista(lista.filter(function (y) { return y.id !== x.id; })).then(function () { setBorrando(""); }, function (e) { setBorrando(""); setErr("No se pudo eliminar: " + ((e && e.message) || e)); });
    };
    var input = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" });
    return <V2.Tarjeta titulo="2. Otras conexiones">
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <span className="v2-sub" style={{ display: "inline" }}>Conexiones con otros sistemas (CRM de los clientes, WhatsApp, mail, etc.). Anotalas acá; se configuran cuando se definan.</span>
        {!nueva && <span style={{ marginLeft: "auto" }}><V2.Boton chico onClick={function () { setErr(""); setNueva({ nombre: "", descripcion: "" }); }}>+ Agregar conexión</V2.Boton></span>}
      </div>
      {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
      {nueva && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", padding: 12, border: "1px solid var(--linea)", borderRadius: 8, marginBottom: 10 }}>
        <div style={{ flex: "1 1 200px" }}><label htmlFor="cx-nombre" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Nombre</label>
          <input id="cx-nombre" value={nueva.nombre} maxLength={80} placeholder="Ej: CRM de Banco Galicia" onChange={function (e) { setNueva(Object.assign({}, nueva, { nombre: e.target.value })); }} style={input} /></div>
        <div style={{ flex: "2 1 300px" }}><label htmlFor="cx-desc" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Para qué se usaría</label>
          <input id="cx-desc" value={nueva.descripcion} maxLength={300} placeholder="Ej: traer los pagos del cliente para cruzarlos con las promesas" onChange={function (e) { setNueva(Object.assign({}, nueva, { descripcion: e.target.value })); }} style={input} /></div>
        <V2.Boton onClick={agregar}>Guardar</V2.Boton>
        <V2.Boton tipo="secundario" onClick={function () { setNueva(null); setErr(""); }}>Cancelar</V2.Boton>
      </div>}
      {lista === null ? <V2.Cargando texto="Cargando…" /> : !lista.length ? <div className="v2-sub" style={{ padding: "6px 0" }}>Todavía no hay otras conexiones.</div> :
        <div className="v2-tabla-caja"><table className="v2-tabla">
          <thead><tr><th style={{ width: "28%" }}>Conexión</th><th>Para qué se usaría</th><th style={{ width: 150 }}>Estado</th><th style={{ width: 48 }}></th></tr></thead>
          <tbody>{lista.map(function (x) {
            if (borrando === x.id) return <tr key={x.id}><td colSpan={4} style={{ padding: "6px 10px" }}><V2.Aviso tipo="alerta">¿Eliminar la conexión “{x.nombre}”?{" "}
              <V2.Boton tipo="peligro" chico onClick={function () { quitar(x); }}>Sí, eliminar</V2.Boton>{" "}
              <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(""); }}>Cancelar</V2.Boton></V2.Aviso></td></tr>;
            return <tr key={x.id}>
              <td><b>{x.nombre}</b>{x.creadoEn && <span className="v2-sub">Anotada el {V2.fmtFecha(x.creadoEn)}</span>}</td>
              <td><span className="v2-sub" style={{ fontSize: 13 }}>{x.descripcion || "—"}</span></td>
              <td><Estado ok={null} /><span className="v2-sub" style={{ fontSize: 11.5 }}>A definir</span></td>
              <td style={{ textAlign: "right" }}><button type="button" title={"Eliminar " + x.nombre} aria-label={"Eliminar " + x.nombre} onClick={function () { setBorrando(x.id); }}
                style={{ border: 0, background: "none", color: "#7b8f7d", padding: 6, borderRadius: 6, cursor: "pointer" }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg></button></td>
            </tr>;
          })}</tbody>
        </table></div>}
    </V2.Tarjeta>;
  }

  function PantallaConexiones() {
    if (!V2.puede("metodos")) return <V2.Aviso tipo="error">Tu rol no tiene permiso para administrar las conexiones.</V2.Aviso>;
    return <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <TarjetaNeotel />
      <TarjetaOtras />
    </div>;
  }

  V2.registrar({ id: "conexiones", titulo: "Conexiones", grupo: "Configuración", icono: "🔌", orden: 1.4, componente: PantallaConexiones });
})();
