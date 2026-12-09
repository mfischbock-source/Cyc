// ═══════════════════════════════════════════════════════════════════════════════════════
// PANTALLA "Auditorías guardadas" (Calidad de audios). 09/12/2026.
// Grilla de los análisis guardados con "Guardar análisis" en Buscar y analizar (tildadas o
// desde el popup del análisis). Colección V2.config.col.auditorias ("auditorias_guardadas"),
// id = <grabacion>__<metodoId>, {resultado, fila, gestorNombre, guardadoPor, guardadoEn}
// (lo escribe V2.guardarAuditorias en nucleo.jsx). Se leen las últimas 1000.
// Tocando una fila se abre el mismo popup del análisis (V2.ModalScore): escuchar y descargar.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var MAX = 1000;
  function fmtFechaHora(iso) {
    var s = String(iso || "");
    if (s.length < 10) return "—";
    return V2.fmtFecha(s) + (s.length >= 16 ? (" " + s.slice(11, 16)) : "");
  }
  function sinAcentos(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function nombreParametro(r) {
    if (!r) return "—";
    if (r.modo === "medida") return "A medida";
    return r.metodoTitulo || "—";
  }

  function PantallaAuditorias() {
    V2.useNiveles();
    var mapaOps = V2.useOperadores();
    var st = useState({ cargando: true, lista: [], error: "" }); var est = st[0], setEst = st[1];
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stC = useState(""); var fCli = stC[0], setFCli = stC[1];
    var stB = useState(null); var borrando = stB[0], setBorrando = stB[1];
    var stM = useState(null); var abierto = stM[0], setAbierto = stM[1];
    var stMsg = useState(null); var msg = stMsg[0], setMsg = stMsg[1];

    useEffect(function () {
      if (!V2.db) { setEst({ cargando: false, lista: [], error: "Sin conexión a la base." }); return; }
      var unsub = V2.db.collection(V2.config.col.auditorias).orderBy("guardadoEn", "desc").limit(MAX).onSnapshot(function (sn) {
        var l = []; sn.forEach(function (d) { var x = d.data() || {}; x.id = d.id; l.push(x); });
        setEst({ cargando: false, lista: l, error: "" });
      }, function (e) {
        setEst({ cargando: false, lista: [], error: "No se pudieron leer las auditorías guardadas: " + ((e && e.message) || e) + ". Revisá que las reglas de Firestore permitan la colección auditorias_guardadas." });
      });
      return function () { unsub(); };
    }, []);

    var lista = est.lista;
    var clientes = {}; lista.forEach(function (a) { var c = (a.fila && a.fila.cliente) || ""; if (c) clientes[c] = 1; });
    var nq = sinAcentos(q.trim());
    var visibles = lista.filter(function (a) {
      var f = a.fila || {}, r = a.resultado || {};
      if (fCli && f.cliente !== fCli) return false;
      if (!nq) return true;
      var txt = [f.cliente, f.cartera, f.tipif, f.titular, f.dni, f.idLlamada, f.nombreArchivo, a.gestorNombre, a.guardadoPor, nombreParametro(r)].join(" ");
      return sinAcentos(txt).indexOf(nq) >= 0;
    });

    var eliminar = function (a) {
      V2.db.collection(V2.config.col.auditorias).doc(a.id).delete()
        .then(function () { setBorrando(null); setMsg({ tipo: "ok", texto: "Auditoría eliminada." }); })
        .catch(function (e) { setMsg({ tipo: "error", texto: "No se pudo eliminar: " + ((e && e.message) || e) }); });
    };

    if (est.cargando) return <V2.Cargando texto="Cargando auditorías guardadas…" />;
    return <div>
      <style>{".v2a-fila{cursor:pointer}.v2a-fila:hover td{background:#f3f6f1}.v2a-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
        + ".v2a-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
        + ".v2a-basurero:hover{color:#c0392b;background:#fbe9e7}.v2a-basurero:focus-visible{outline:2px solid #c0392b}"}</style>
      {est.error && <V2.Aviso tipo="error">{est.error}</V2.Aviso>}
      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <V2.Boton tipo="secundario" chico onClick={function () { V2.irA("buscar"); }}>← Volver a Buscar y analizar</V2.Boton>
        <span className="v2-sub"><b className="v2-num">{visibles.length}</b>{visibles.length !== lista.length ? (" de " + lista.length) : ""} auditoría{lista.length === 1 ? "" : "s"} guardada{lista.length === 1 ? "" : "s"}{lista.length >= MAX ? " (se muestran las últimas " + MAX + ")" : ""} · Tocá una fila para ver el análisis</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input type="search" aria-label="Buscar en auditorías guardadas" placeholder="Buscar deudor, DNI, gestor, parámetro…" value={q} onChange={function (e) { setQ(e.target.value); }} style={Object.assign({}, V2.estiloInput, { minWidth: 240 })} />
          <select aria-label="Filtrar por cliente" value={fCli} onChange={function (e) { setFCli(e.target.value); }} style={V2.estiloInput}>
            <option value="">Todos los clientes</option>
            {Object.keys(clientes).sort().map(function (c) { return <option key={c} value={c}>{c}</option>; })}
          </select>
        </span>
      </div>

      {!lista.length && !est.error ? <div className="v2-tarjeta" style={{ textAlign: "center", padding: "36px 20px" }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Todavía no hay auditorías guardadas</div>
          <div className="v2-sub">En Buscar y analizar, tildá llamadas analizadas y tocá “Guardar análisis”, o usá el botón “Guardar análisis” en la ventana de un análisis.</div>
        </div>
        : <div className="v2-tabla-caja">
          <table className="v2-tabla v2-tarjetas">
            <thead><tr><th>Guardado</th><th>Cliente</th><th>Llamada</th><th>Tipificación</th><th>Deudor</th><th>Gestor</th><th>Parámetro</th><th>Calificación</th><th><span style={{ display: "none" }}>Eliminar</span></th></tr></thead>
            <tbody>
              {visibles.map(function (a) {
                var f = a.fila || {}, r = a.resultado || {};
                var valida = r.es_valida !== false;
                var n = valida ? V2.calificarResultado(r) : null;
                var abrir = function () { setAbierto(a); };
                return <React.Fragment key={a.id}>
                  <tr className="v2a-fila" tabIndex={0} role="button" aria-label="Ver el análisis"
                    onClick={abrir} onKeyDown={function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); } }}>
                    <td data-label="Guardado">{fmtFechaHora(a.guardadoEn)}<span className="v2-sub">{a.guardadoPor || "—"}</span></td>
                    <td data-label="Cliente">{f.manual ? <span>🎧 {f.nombreArchivo || "Audio manual"}</span> : (f.cliente || "—")}{f.cartera && <span className="v2-sub">{f.cartera}</span>}</td>
                    <td data-label="Llamada">{f.inicio ? fmtFechaHora(f.inicio) : "—"}<span className="v2-sub">{f.manual ? <V2.Chip>Manual</V2.Chip> : ("ID " + (f.idLlamada || "—"))}</span></td>
                    <td data-label="Tipificación">{f.tipif || "—"}</td>
                    <td data-label="Deudor">{f.titular || "—"}{f.dni && <span className="v2-sub">DNI {f.dni}</span>}</td>
                    <td data-label="Gestor">{a.gestorNombre || (f.usuario ? V2.nombreOperador(mapaOps, f.usuario) : "—")}</td>
                    <td data-label="Parámetro">{nombreParametro(r)}</td>
                    <td data-label="Calificación">{!valida ? <V2.Chip color={V2.C.warn}>No apta</V2.Chip>
                      : <span>{n ? <V2.Chip color={n.color}>{n.nombre}</V2.Chip> : null} <b className="v2-num">{typeof r.score === "number" ? (r.score + "%") : "—"}</b></span>}</td>
                    <td style={{ width: 48, textAlign: "right" }}>
                      {V2.puede("analizar") && <button type="button" className="v2a-basurero" title="Eliminar de auditorías guardadas" aria-label="Eliminar de auditorías guardadas"
                        onClick={function (e) { e.stopPropagation(); setBorrando(a.id); }} onKeyDown={function (e) { e.stopPropagation(); }}>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                        </svg>
                      </button>}
                    </td>
                  </tr>
                  {borrando === a.id && <tr><td colSpan={9} style={{ padding: "0 10px 10px" }}>
                    <V2.Aviso tipo="alerta">
                      ¿Sacar esta auditoría de la lista? El análisis en sí no se borra (se puede volver a guardar desde Buscar y analizar).{" "}
                      <V2.Boton tipo="peligro" chico onClick={function () { eliminar(a); }}>Sí, eliminar</V2.Boton>{" "}
                      <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(null); }}>Cancelar</V2.Boton>
                    </V2.Aviso>
                  </td></tr>}
                </React.Fragment>;
              })}
              {!visibles.length && lista.length > 0 && <tr><td colSpan={9} className="v2-sub" style={{ padding: 20, textAlign: "center" }}>No hay auditorías con ese filtro.</td></tr>}
            </tbody>
          </table>
        </div>}

      {abierto && V2.ModalScore && <V2.ModalScore resultado={abierto.resultado || {}} fila={abierto.fila || {}} mapaOps={mapaOps} onCerrar={function () { setAbierto(null); }} />}
    </div>;
  }

  V2.registrar({ id: "auditorias", titulo: "Auditorías guardadas", grupo: "Calidad de audios", icono: "📁", orden: 1.5, componente: PantallaAuditorias });
})();
