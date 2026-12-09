// ═══════════════════════════════════════════════════════════════════════════════════════
// PANTALLA "Calificación del audio" (Configuración). 27/11/2026 · escalas por parámetro 07/12/2026.
// Grilla de ESCALAS de calificación. Cada escala tiene sus niveles (según el % de cumplimiento de
// los atributos) y se asigna a uno o varios Parámetros de Análisis: al analizar con un parámetro, la
// llamada se califica con la escala que lo tiene. Una escala es la predeterminada (para parámetros
// sin escala asignada, "A medida" y análisis viejos). Por defecto: Malo 0-59 · Bueno 60-80 · Muy bueno 81-100.
// Firestore: configuracion/calificacion = {escalas:[{id, nombre, niveles:[{nombre, desde, color}],
// parametros:[ids], predeterminada}], niveles (copia de la predeterminada), actualizadoPor, actualizadoEn}.
// Modelo y lectura: V2.normalizarEscalas / V2.useNiveles / V2.calificarResultado (nucleo.jsx).
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var NOMBRES_COLOR = { rojo: "Rojo", amarillo: "Amarillo", verde: "Verde", azul: "Azul", gris: "Gris" };

  function usuarioActual() {
    if (V2.usuario && V2.usuario.nombre) return V2.usuario.nombre;
    if (V2.auth && V2.auth.currentUser && V2.auth.currentUser.email) return V2.auth.currentUser.email;
    return "—";
  }
  function copiaNiveles(n) { return (n || []).map(function (x) { return { nombre: x.nombre || "", desde: +x.desde || 0, color: x.color || "gris" }; }); }
  function copiaEscala(e) { return { id: e.id, nombre: e.nombre, niveles: copiaNiveles(V2.ordenarNiveles(e.niveles)), parametros: (e.parametros || []).slice(), predeterminada: !!e.predeterminada }; }

  function validarNiveles(niveles) {
    if (!niveles.length) return "Tiene que haber al menos un nivel.";
    for (var i = 0; i < niveles.length; i++) {
      var n = niveles[i];
      if (!String(n.nombre || "").trim()) return "El nivel " + (i + 1) + " no tiene nombre.";
      if (!(n.desde >= 0 && n.desde <= 100)) return "“" + n.nombre + "”: el “desde” tiene que estar entre 0 y 100.";
      if (i > 0 && n.desde <= niveles[i - 1].desde) return "Los niveles tienen que ir de menor a mayor: “" + n.nombre + "” empieza en " + n.desde + "% y el anterior en " + niveles[i - 1].desde + "%.";
    }
    if (niveles[0].desde !== 0) return "El primer nivel tiene que empezar en 0%, para que toda llamada tenga calificación.";
    return "";
  }

  // Barra 0-100 con los tramos de una escala.
  function BarraNiveles(props) { // {niveles, alto}
    var nv = V2.ordenarNiveles(props.niveles);
    return <div style={{ display: "flex", height: props.alto || 22, borderRadius: 6, overflow: "hidden", border: "1px solid " + V2.C.border, minWidth: 160 }}>
      {nv.map(function (n, i) {
        var sig = nv[i + 1], ancho = (sig ? sig.desde : 101) - n.desde;
        return <div key={i} title={n.nombre + " · " + n.desde + "–" + (sig ? sig.desde - 1 : 100) + "%"} style={{ flex: ancho + " 0 0", background: V2.COLORES_NIVEL[n.color] || V2.C.muted, color: "#fff", fontSize: 10.5, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", whiteSpace: "nowrap", padding: "0 4px" }}>{n.nombre}</div>;
      })}
    </div>;
  }

  // Guarda todas las escalas (un solo doc). `niveles` = copia de la predeterminada (compatibilidad).
  function guardarEscalas(escalas) {
    var pred = escalas.filter(function (e) { return e.predeterminada; })[0] || escalas[0];
    return V2.db.collection("configuracion").doc("calificacion").set({
      escalas: escalas.map(function (e) { return { id: e.id, nombre: e.nombre.trim(), niveles: copiaNiveles(e.niveles).map(function (n) { return Object.assign(n, { nombre: n.nombre.trim() }); }), parametros: e.parametros, predeterminada: e === pred }; }),
      niveles: copiaNiveles(pred.niveles), actualizadoPor: usuarioActual(), actualizadoEn: new Date().toISOString()
    });
  }

  // ── Editor de una escala ───────────────────────────────────────────────────────────────
  function EditorEscala(props) { // {escala|null, escalas, parametros, onVolver}
    var base = props.escala ? copiaEscala(props.escala) : { id: "esc" + Date.now().toString(36), nombre: "", niveles: copiaNiveles(V2.NIVELES_DEFECTO), parametros: [], predeterminada: false };
    var stE = useState(base); var esc = stE[0], setEsc = stE[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];
    var stP = useState(75); var prueba = stP[0], setPrueba = stP[1];
    var msgRef = useRef(null);
    useEffect(function () { if (msg && msgRef.current && msgRef.current.scrollIntoView) msgRef.current.scrollIntoView({ block: "center", behavior: "smooth" }); }, [msg]);

    var niveles = esc.niveles;
    var error = validarNiveles(niveles);
    var set = function (patch) { setMsg(null); setEsc(Object.assign({}, esc, patch)); };
    var cambiar = function (i, patch) { set({ niveles: niveles.map(function (n, k) { return k === i ? Object.assign({}, n, patch) : n; }) }); };
    var quitar = function (i) { set({ niveles: niveles.filter(function (n, k) { return k !== i; }) }); };
    var agregar = function () {
      var ult = niveles[niveles.length - 1];
      var desde = ult ? Math.min(100, ult.desde + Math.max(1, Math.round((100 - ult.desde) / 2))) : 0;
      set({ niveles: niveles.concat([{ nombre: "", desde: desde, color: "azul" }]) });
    };
    // Parámetros: dónde está asignado hoy cada uno (para avisar que se mueve a esta escala).
    var otras = props.escalas.filter(function (e) { return e.id !== esc.id; });
    var escalaActual = function (pid) { var e = otras.filter(function (x) { return x.parametros.indexOf(pid) >= 0; })[0]; return e ? e.nombre : ""; };
    var itemsPar = props.parametros.map(function (p) { var en = escalaActual(p.id); return { key: p.id, label: V2.etiquetaParametro(p) + (en ? (" · hoy en “" + en + "”") : "") }; });
    var movidos = esc.parametros.filter(function (pid) { return escalaActual(pid); });

    var guardar = function () {
      if (!esc.nombre.trim()) { setMsg({ tipo: "error", texto: "Poné un nombre a la calificación." }); return; }
      if (error) { setMsg({ tipo: "error", texto: error }); return; }
      if (props.escalas.some(function (e) { return e.id !== esc.id && e.nombre.trim().toLowerCase() === esc.nombre.trim().toLowerCase(); })) { setMsg({ tipo: "error", texto: "Ya hay una calificación con ese nombre." }); return; }
      // Un parámetro va en una sola escala: se saca de las otras. Si esta queda predeterminada, las demás dejan de serlo.
      var nueva = Object.assign({}, esc, { niveles: copiaNiveles(V2.ordenarNiveles(niveles)) });
      var lista = props.escalas.map(function (e) {
        if (e.id === esc.id) return nueva;
        var c = copiaEscala(e);
        c.parametros = c.parametros.filter(function (pid) { return nueva.parametros.indexOf(pid) < 0; });
        if (nueva.predeterminada) c.predeterminada = false;
        return c;
      });
      if (!props.escala) lista.push(nueva);
      setGuardando(true);
      guardarEscalas(lista)
        .then(function () { setGuardando(false); props.onVolver({ tipo: "ok", texto: "Se guardó la calificación “" + nueva.nombre.trim() + "”." }); })
        .catch(function (e) { setGuardando(false); setMsg({ tipo: "error", texto: "No se pudo guardar: " + ((e && e.message) || e) }); });
    };
    var input = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", font: "inherit", fontSize: 13 });
    var resPrueba = !error ? V2.calificar(+prueba, niveles) : null;

    return <div style={{ maxWidth: 900 }}>
      <div style={{ marginBottom: 12 }}><V2.Boton tipo="link" onClick={function () { props.onVolver(null); }}>← Volver a las calificaciones</V2.Boton></div>
      <V2.Tarjeta titulo={props.escala ? ("Calificación · " + props.escala.nombre) : "Nueva calificación"}>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ flex: "1 1 240px" }}>
            <label htmlFor="esc-nombre" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Nombre de calificación</label>
            <input id="esc-nombre" value={esc.nombre} onChange={function (e) { set({ nombre: e.target.value }); }} placeholder="Ej: Calificación Santander" style={input} />
          </div>
          <div style={{ flex: "2 1 320px" }}>
            <label htmlFor="esc-parametros" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Parámetro de análisis aplicable</label>
            {V2.DesplegableMulti
              ? <V2.DesplegableMulti id="esc-parametros" items={itemsPar} seleccion={esc.parametros} todos="Ninguno elegido" vacio="Todavía no hay parámetros"
                  buscador="Buscar parámetro…" onChange={function (n) { set({ parametros: n }); }} />
              : null}
            {movidos.length > 0 && <div className="v2-sub" style={{ marginTop: 4, color: V2.C.warn }}>{movidos.length} parámetro{movidos.length === 1 ? "" : "s"} se pasa{movidos.length === 1 ? "" : "n"} a esta calificación desde otra.</div>}
          </div>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 14 }}>
          <input type="checkbox" checked={esc.predeterminada} disabled={props.escala && props.escala.predeterminada} onChange={function (e) { set({ predeterminada: e.target.checked }); }} style={{ accentColor: V2.C.green }} />
          <span>Calificación predeterminada <span className="v2-sub" style={{ display: "inline" }}>· se usa para los parámetros sin calificación asignada, el análisis “a medida” y los análisis anteriores</span></span>
        </label>

        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Niveles <span className="v2-sub" style={{ display: "inline", fontWeight: 400 }}>· según el % de cumplimiento de los atributos; podés cambiar el “desde” y el “hasta” de cada nivel; el siguiente arranca en el % que sigue, así no quedan huecos</span></div>
        <div className="v2-tabla-caja">
          <table className="v2-tabla" style={{ minWidth: 520 }}>
            <thead><tr><th>Calificación</th><th style={{ width: 110 }}>Desde (%)</th><th style={{ width: 110 }}>Hasta (%)</th><th style={{ width: 140 }}>Color</th><th style={{ width: 40 }}></th></tr></thead>
            <tbody>
              {niveles.map(function (n, i) {
                var sig = niveles[i + 1];
                var hasta = sig ? (sig.desde - 1) : 100;
                return <tr key={i}>
                  <td style={{ padding: 6 }}><input aria-label={"Nombre del nivel " + (i + 1)} value={n.nombre} placeholder="Ej: Excelente" onChange={function (e) { cambiar(i, { nombre: e.target.value }); }} style={input} /></td>
                  <td style={{ padding: 6 }}><input aria-label={"Desde, nivel " + (i + 1)} type="number" min="0" max="100" value={n.desde} disabled={i === 0} title={i === 0 ? "El primer nivel siempre empieza en 0%" : ""}
                    onChange={function (e) { cambiar(i, { desde: Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)) }); }} style={input} /></td>
                  <td style={{ padding: 6 }}><input aria-label={"Hasta, nivel " + (i + 1)} type="number" min="0" max="100" value={sig ? hasta : 100} disabled={!sig}
                    title={sig ? "Al cambiarlo, el nivel siguiente empieza en el % que sigue" : "El último nivel siempre llega a 100%"}
                    onChange={function (e) { var h = Math.max(0, Math.min(99, parseInt(e.target.value, 10) || 0)); cambiar(i + 1, { desde: h + 1 }); }} style={input} /></td>
                  <td style={{ padding: 6 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: V2.COLORES_NIVEL[n.color] || V2.C.muted, flexShrink: 0 }} />
                      <select aria-label={"Color, nivel " + (i + 1)} value={n.color} onChange={function (e) { cambiar(i, { color: e.target.value }); }} style={input}>
                        {Object.keys(NOMBRES_COLOR).map(function (c) { return <option key={c} value={c}>{NOMBRES_COLOR[c]}</option>; })}
                      </select>
                    </span>
                  </td>
                  <td style={{ padding: 6 }}>{niveles.length > 1 && <V2.Boton tipo="link" chico title="Quitar nivel" onClick={function () { quitar(i); }}>✕</V2.Boton>}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
          <V2.Boton tipo="secundario" chico onClick={agregar} disabled={niveles.length >= 6}>+ Agregar nivel</V2.Boton>
          <V2.Boton tipo="link" chico onClick={function () { set({ niveles: copiaNiveles(V2.NIVELES_DEFECTO) }); }}>Usar los niveles por defecto (Malo / Bueno / Muy bueno)</V2.Boton>
          <V2.Boton tipo="link" chico onClick={function () { set({ niveles: [{ nombre: "No cumple", desde: 0, color: "rojo" }, { nombre: "Cumple", desde: 71, color: "verde" }] }); }}>Usar No cumple (0–70%) / Cumple (71–100%)</V2.Boton>
        </div>

        {!error && <div style={{ marginTop: 16 }}>
          <BarraNiveles niveles={niveles} alto={26} />
          <div className="v2-num v2-sub" style={{ display: "flex", justifyContent: "space-between", marginTop: 2 }}><span>0%</span><span>100%</span></div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 13, flexWrap: "wrap" }}>
            <label htmlFor="cal-prueba">Probar: una llamada que cumple el</label>
            <input id="cal-prueba" type="number" min="0" max="100" value={prueba} onChange={function (e) { setPrueba(Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0))); }} style={Object.assign({}, V2.estiloInput, { width: 70 })} />
            <span>% de los atributos queda</span>
            {resPrueba && <V2.Chip color={resPrueba.color}>{resPrueba.nombre}</V2.Chip>}
          </div>
        </div>}

        {error && <div style={{ marginTop: 12 }}><V2.Aviso tipo="error">{error}</V2.Aviso></div>}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          <V2.Boton onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : (props.escala ? "Guardar cambios" : "Crear calificación")}</V2.Boton>
          <V2.Boton tipo="secundario" onClick={function () { props.onVolver(null); }}>Volver</V2.Boton>
        </div>
        {msg && <div ref={msgRef} style={{ marginTop: 10 }}><V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso></div>}
      </V2.Tarjeta>
    </div>;
  }

  // ── Grilla de escalas ──────────────────────────────────────────────────────────────────
  function PantallaCalificacion() {
    var escalas = V2.useNiveles();
    var par = V2.useParametros();
    var stEd = useState(null); var editando = stEd[0], setEditando = stEd[1];   // null | {escala|null}
    var stB = useState(null); var borrando = stB[0], setBorrando = stB[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];

    if (par.cargando) return <V2.Cargando texto="Cargando calificaciones…" />;
    if (editando) return <EditorEscala escala={editando.escala} escalas={escalas} parametros={par.lista} onVolver={function (m) { setEditando(null); setMsg(m); }} />;

    var porId = {}; par.lista.forEach(function (p) { porId[p.id] = p; });
    var pred = escalas.filter(function (e) { return e.predeterminada; })[0];
    var sinEscala = par.lista.filter(function (p) { return !escalas.some(function (e) { return e.parametros.indexOf(p.id) >= 0; }); });

    var eliminar = function (e) {
      var lista = escalas.filter(function (x) { return x.id !== e.id; }).map(copiaEscala);
      guardarEscalas(lista)
        .then(function () { setBorrando(null); setMsg({ tipo: "ok", texto: "Se eliminó la calificación “" + e.nombre + "”. Sus parámetros pasan a la predeterminada." }); })
        .catch(function (er) { setBorrando(null); setMsg({ tipo: "error", texto: "No se pudo eliminar: " + ((er && er.message) || er) }); });
    };

    return <div>
      <style>{".v2c-fila{cursor:pointer}.v2c-fila:hover td{background:#f3f6f1}.v2c-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
        + ".v2c-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
        + ".v2c-basurero:hover{color:#c0392b;background:#fbe9e7}.v2c-basurero:focus-visible{outline:2px solid #c0392b}"}</style>
      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <span className="v2-sub"><b className="v2-num">{escalas.length}</b> calificaci{escalas.length === 1 ? "ón" : "ones"} · cada parámetro de análisis se califica con la que lo tiene asignado · Tocá una fila para verla o editarla</span>
        <span style={{ marginLeft: "auto" }}><V2.Boton onClick={function () { setMsg(null); setEditando({ escala: null }); }}>+ Nueva calificación</V2.Boton></span>
      </div>

      <div className="v2-tabla-caja">
        <table className="v2-tabla v2-tarjetas">
          <thead><tr><th style={{ width: "40%" }}>Nombre de calificación</th><th>Parámetro de análisis aplicable</th><th style={{ width: 48 }}></th></tr></thead>
          <tbody>
            {escalas.map(function (e) {
              var pars = e.parametros.map(function (pid) { return porId[pid]; }).filter(Boolean);
              return <React.Fragment key={e.id}>
                <tr className="v2c-fila" tabIndex={0} role="button" aria-label={"Abrir " + e.nombre}
                  onClick={function () { setMsg(null); setEditando({ escala: e }); }}
                  onKeyDown={function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setMsg(null); setEditando({ escala: e }); } }}>
                  <td><div style={{ fontWeight: 700, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>{e.nombre}{e.predeterminada && <V2.Chip color={V2.C.info}>Predeterminada</V2.Chip>}</div>
                    <span className="v2-sub v2-num">{V2.ordenarNiveles(e.niveles).map(function (n, i, arr) { return n.nombre + " " + n.desde + "–" + (arr[i + 1] ? arr[i + 1].desde - 1 : 100) + "%"; }).join(" · ")}</span></td>
                  <td data-label="Parámetro aplicable">
                    {pars.length ? <span style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{pars.map(function (p) { return <V2.Chip key={p.id}>{V2.etiquetaParametro(p)}</V2.Chip>; })}</span>
                      : <span className="v2-sub">{e.predeterminada ? ("Los que no tienen calificación asignada" + (sinEscala.length ? (" (" + sinEscala.length + ")") : "")) : "Ninguno"}</span>}
                    {e.predeterminada && pars.length > 0 && sinEscala.length > 0 && <span className="v2-sub">+ {sinEscala.length} sin calificación asignada</span>}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {!e.predeterminada && <button type="button" className="v2c-basurero" title={"Eliminar " + e.nombre} aria-label={"Eliminar " + e.nombre}
                      onClick={function (ev) { ev.stopPropagation(); setBorrando(e.id); }} onKeyDown={function (ev) { ev.stopPropagation(); }}>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                      </svg>
                    </button>}
                  </td>
                </tr>
                {borrando === e.id && <tr><td colSpan={3} style={{ padding: "0 10px 10px" }}>
                  <V2.Aviso tipo="alerta">
                    ¿Eliminar la calificación “{e.nombre}”? Sus parámetros pasan a calificarse con la predeterminada{pred ? (" (“" + pred.nombre + "”)") : ""}.{" "}
                    <V2.Boton tipo="peligro" chico onClick={function () { eliminar(e); }}>Sí, eliminar</V2.Boton>{" "}
                    <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(null); }}>Cancelar</V2.Boton>
                  </V2.Aviso>
                </td></tr>}
              </React.Fragment>;
            })}
          </tbody>
        </table>
      </div>
      <div className="v2-sub" style={{ marginTop: 8 }}>Si cambiás una calificación, lo que ya se ve en Buscar y analizar se recalcula con la versión nueva.</div>
    </div>;
  }

  V2.registrar({ id: "calificacion", titulo: "Calificación del audio", grupo: "Configuración", icono: "🏷️", orden: 0.5, componente: PantallaCalificacion });
})();
