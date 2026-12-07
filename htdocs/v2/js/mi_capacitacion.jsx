// ═══════════════════════════════════════════════════════════════════════════════════════
// CAPACITACIÓN DEL GESTOR (08/12/2026). Lo que ve un gestor que entra a la v2 con usuario y
// contraseña (perfil en `usuarios`, role gestor | ingreso; ver resolverPerfil en app.jsx):
//   · Material: el material activo que le corresponde (inicial y constante; categoría General o su
//     cliente y cartera — V2._capacitacion.cursoVisible). Abre cada archivo con un visor que mide el
//     tiempo y lo marca visto en cap2_progreso/<uid> (mismo formato que capacitacion.html).
//   · Seguimiento: sus exámenes con fecha, hora y nota (cap2_intentos where uid ==) y "Nuevo examen"
//     para elegir entre los exámenes de su material.
// Rinde multiple choice (regla de Configuración → Corrección y notas de examen). Los exámenes a
// desarrollar y con audio se muestran "próximamente" hasta que esté la corrección con IA en el server.
// Requiere que las reglas de Firestore dejen al gestor leer cap2_cursos y cap2_config, leer y escribir
// SU cap2_progreso/<uid> y crear/leer SUS cap2_intentos (lo mismo que ya hace capacitacion.html,
// más leer los intentos propios).
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var K = function () { return V2._capacitacion; };   // helpers de capacitacion.jsx (cargado antes)
  var MIN_SEG = 15;   // segundos mínimos en pantalla para marcar visto (igual que la app anterior)

  function ahoraISO() { return new Date().toISOString(); }
  function horaDe(iso) {
    var s = String(iso || "");
    if (s.length < 16 || s.indexOf("T") < 0) return "—";
    var d = new Date(s); if (isNaN(d)) return "—";
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function fechaLocal(iso) {
    var s = String(iso || "");
    if (s.indexOf("T") > 0) { var d = new Date(s); if (!isNaN(d)) return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); }
    return V2.fmtFecha(s);
  }
  function errorTexto(e) {
    var m = (e && (e.code || e.message)) || String(e);
    if (/permission/i.test(m)) return "no hay permiso en la base de datos (revisar reglas de Firestore)";
    return m;
  }

  // ── Datos del gestor logueado ──────────────────────────────────────────────────────────
  var datos = {
    cursos: function () {
      return V2.db.collection(K().COL.cursos).get().then(function (sn) {
        return sn.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); })
          .filter(function (c) { return K().cursoVisible(c, V2.usuario); })
          .sort(function (a, b) { return (a.orden || 0) - (b.orden || 0) || String(a.nombre).localeCompare(String(b.nombre)); });
      });
    },
    progreso: function () {
      return V2.db.collection(K().COL.progreso).doc(V2.usuario.uid).get().then(function (d) { return d.exists ? (d.data() || { cursos: {} }) : { cursos: {} }; });
    },
    guardarProgreso: function (p) { return V2.db.collection(K().COL.progreso).doc(V2.usuario.uid).set(p, { merge: true }); },
    intentos: function () {
      return V2.db.collection(K().COL.intentos).where("uid", "==", V2.usuario.uid).get().then(function (sn) {
        return sn.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); })
          .sort(function (a, b) { return String(b.fechaHora || b.fecha).localeCompare(String(a.fechaHora || a.fecha)); });
      });
    },
    registrarIntento: function (it) { return V2.db.collection(K().COL.intentos).doc(it.uid + "__" + it.cursoId + "__" + it.intento).set(it); }
  };

  // Hook: material visible + progreso + intentos, con recarga.
  function useMisDatos(conIntentos) {
    var st = useState({ cursos: null, prog: { cursos: {} }, intentos: null, err: "", errInt: "" }); var d = st[0], setD = st[1];
    var cargar = function () {
      Promise.all([datos.cursos(), datos.progreso().catch(function () { return { cursos: {} }; })]).then(function (r) {
        setD(function (p) { return Object.assign({}, p, { cursos: r[0], prog: r[1] || { cursos: {} }, err: "" }); });
      }).catch(function (e) { setD(function (p) { return Object.assign({}, p, { cursos: [], err: "No se pudo cargar tu material: " + errorTexto(e) }); }); });
      if (conIntentos) datos.intentos().then(function (l) { setD(function (p) { return Object.assign({}, p, { intentos: l, errInt: "" }); }); })
        .catch(function (e) { setD(function (p) { return Object.assign({}, p, { intentos: [], errInt: "No se pudieron leer tus exámenes: " + errorTexto(e) }); }); });
    };
    useEffect(cargar, []);
    return [d, setD, cargar];
  }

  // ── Visor de un archivo con tiempo en pantalla ─────────────────────────────────────────
  function VisorMaterial(props) { // {material, yaVisto, onCerrar, onVisto(seg)}
    var m = props.material;
    var stS = useState(0); var seg = stS[0], setSeg = stS[1];
    useEffect(function () { var t = setInterval(function () { setSeg(function (s) { return s + 1; }); }, 1000); return function () { clearInterval(t); }; }, []);
    var u = m.url || "#", tipo = m.tipo || K().tipoDe(u), visor;
    if (tipo === "audio") visor = <audio src={u} controls style={{ width: "100%" }} />;
    else if (tipo === "video") visor = <video src={u} controls style={{ width: "100%", maxHeight: 460, borderRadius: 10, background: "#000" }} />;
    else if (tipo === "imagen") visor = <img src={u} alt={m.titulo} style={{ maxWidth: "100%", borderRadius: 10 }} />;
    else visor = <div style={{ padding: "34px 20px", textAlign: "center", background: V2.C.bg, borderRadius: 10 }}>
      <a href={u} target="_blank" rel="noopener noreferrer" className="v2-btn v2-btn-primario" style={{ textDecoration: "none" }}>Abrir {tipo === "pdf" ? "el PDF" : tipo === "youtube" ? "el video" : "el archivo"} ↗</a>
      <div className="v2-sub" style={{ marginTop: 10 }}>Se abre en otra pestaña. Cuando termines, volvé acá y marcalo como visto.</div>
    </div>;
    var puede = seg >= MIN_SEG || props.yaVisto;
    return <V2.Modal titulo={(K().ICONO_TIPO[tipo] || "📎") + "  " + m.titulo} onCerrar={props.onCerrar} ancho={760}>
      {visor}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
        <span style={{ marginRight: "auto", fontSize: 13, color: V2.C.muted }}>Tiempo en pantalla: <b style={{ color: V2.C.text }}>{K().fmtSeg(seg)}</b></span>
        <V2.Boton tipo="secundario" onClick={props.onCerrar}>Cerrar</V2.Boton>
        <V2.Boton disabled={!puede} onClick={function () { props.onVisto(seg); }}>{props.yaVisto ? "Listo" : puede ? "✓ Marcar visto" : ("Marcar visto (" + (MIN_SEG - seg) + " s)")}</V2.Boton>
      </div>
    </V2.Modal>;
  }

  // ── Examen multiple choice ─────────────────────────────────────────────────────────────
  function ModalExamen(props) { // {curso, intento, cfg, onCerrar, onResultado(r) → Promise}
    var c = props.curso, cfg = props.cfg;
    var preguntas = (c.evaluacion && c.evaluacion.preguntas) || [];
    var notaMin = (c.evaluacion && c.evaluacion.notaMinima) || cfg.notaMinima;
    var stR = useState({}); var resp = stR[0], setResp = stR[1];
    var stE = useState(null); var res = stE[0], setRes = stE[1];
    var stG = useState(false); var enviando = stG[0], setEnviando = stG[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var faltan = preguntas.filter(function (p, i) { return resp[i] === undefined; }).length;

    var enviar = function () {
      var r = V2.notaMultiple(preguntas, resp, cfg.tipos.multiple.regla);
      r.estado = r.nota >= notaMin ? "aprobado" : "reprobado";
      setEnviando(true); setErr("");
      props.onResultado(r).then(function () { setRes(r); setEnviando(false); })
        .catch(function (e) { setErr("No se pudo guardar el examen: " + errorTexto(e)); setEnviando(false); });
    };

    if (res) {
      var ok = res.estado === "aprobado", nivel = V2.nivelNotaExamen(res.nota, cfg);
      return <V2.Modal titulo={"Examen · " + c.nombre} onCerrar={props.onCerrar} ancho={680}>
        <div style={{ textAlign: "center", padding: "10px 0 16px" }}>
          <div style={{ fontSize: 40, fontWeight: 800, color: ok ? V2.C.green : V2.C.danger }}>{V2.textoNota(res.nota, cfg)}</div>
          <div style={{ marginTop: 4 }}>{nivel && <V2.Chip color={nivel.color}>{nivel.nombre}</V2.Chip>} <V2.Chip color={ok ? V2.C.green : V2.C.danger}>{ok ? "Aprobado" : "No aprobado"}</V2.Chip></div>
          <div className="v2-sub" style={{ marginTop: 8 }}>{res.correctas} de {res.total} correctas · para aprobar: {V2.textoNota(notaMin, cfg)} · intento {props.intento} de {cfg.reintentos}</div>
        </div>
        {cfg.mostrarRespuestas && preguntas.map(function (p, i) {
          var bien = resp[i] === p.correcta;
          return <div key={i} style={{ borderTop: "1px solid " + V2.C.border, padding: "8px 0", fontSize: 13 }}>
            <b>{bien ? "✓" : "✗"} {p.preg}</b>
            {!bien && <div style={{ color: V2.C.green, marginTop: 2 }}>Correcta: {p.opciones[p.correcta]}</div>}
          </div>;
        })}
        <div style={{ textAlign: "right", marginTop: 12 }}><V2.Boton onClick={props.onCerrar}>Cerrar</V2.Boton></div>
      </V2.Modal>;
    }
    return <V2.Modal titulo={"Examen · " + c.nombre} onCerrar={props.onCerrar} ancho={720}>
      <div className="v2-sub" style={{ marginBottom: 12 }}>Intento {props.intento} de {cfg.reintentos} · {preguntas.length} pregunta{preguntas.length === 1 ? "" : "s"} · aprobás con {V2.textoNota(notaMin, cfg)}</div>
      {preguntas.map(function (p, i) {
        return <div key={i} style={{ border: "1px solid " + V2.C.border, borderRadius: 10, padding: 12, marginBottom: 10, background: V2.C.white }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>{i + 1}. {p.preg}</div>
          {(p.opciones || []).map(function (o, k) {
            var sel = resp[i] === k;
            return <label key={k} style={{ display: "flex", gap: 9, alignItems: "center", padding: "7px 10px", borderRadius: 8, marginBottom: 5, cursor: "pointer", border: "1px solid " + (sel ? V2.C.green : V2.C.border), background: sel ? V2.C.green + "12" : V2.C.white }}>
              <input type="radio" name={"preg-" + i} checked={sel} onChange={function () { var n = Object.assign({}, resp); n[i] = k; setResp(n); }} style={{ accentColor: V2.C.green }} />{o}
            </label>;
          })}
        </div>;
      })}
      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center" }}>
        {faltan > 0 && <span className="v2-sub" style={{ display: "inline" }}>Te falta{faltan === 1 ? "" : "n"} responder {faltan}.</span>}
        <V2.Boton tipo="secundario" onClick={props.onCerrar}>Cancelar</V2.Boton>
        <V2.Boton disabled={faltan > 0 || enviando} onClick={enviar}>{enviando ? "Guardando…" : "Entregar examen"}</V2.Boton>
      </div>
    </V2.Modal>;
  }

  // Guarda el resultado en el progreso (mejor nota, intentos, aprobado) y registra el intento.
  function registrarResultado(curso, prog, r, setD) {
    var p = JSON.parse(JSON.stringify(prog || { cursos: {} })); if (!p.cursos) p.cursos = {};
    var pc = p.cursos[curso.id] || (p.cursos[curso.id] = { materiales: {}, examen: null });
    var ex = pc.examen || { mejorNota: 0, aprobado: false, intentos: 0 };
    ex.intentos = (ex.intentos || 0) + 1; ex.mejorNota = Math.max(ex.mejorNota || 0, r.nota); ex.aprobado = !!ex.aprobado || r.estado === "aprobado"; ex.ultimoIntento = V2.hoy();
    pc.examen = ex;
    var u = V2.usuario, cfg = V2.configExamen, niv = V2.nivelNotaExamen(r.nota, cfg);
    var it = { uid: u.uid, cursoId: curso.id, cursoNombre: curso.nombre, gestorNombre: u.nombre || u.user || "", legajo: u.legajo || "",
      fecha: V2.hoy(), fechaHora: ahoraISO(), tipo: V2.tipoExamen(curso.evaluacion), nota: r.nota, nivel: niv ? niv.nombre : "",
      correctas: r.correctas, total: r.total, estado: r.estado, intento: ex.intentos, regla: cfg.tipos.multiple.regla };
    return datos.guardarProgreso(p).then(function () { return datos.registrarIntento(it); }).then(function () {
      setD(function (d) { return Object.assign({}, d, { prog: p, intentos: d.intentos ? [Object.assign({ _id: "nuevo" + ex.intentos }, it)].concat(d.intentos) : d.intentos }); });
    });
  }

  // Estado del examen de un material para el gestor.
  function estadoExamen(curso, prog, cfg) {
    if (!curso.evaluacion) return null;
    var t = V2.tipoExamen(curso.evaluacion);
    var pc = (prog && prog.cursos && prog.cursos[curso.id]) || {};
    var ex = pc.examen || null, usados = (ex && ex.intentos) || 0;
    if (t !== "multiple") return { tipo: t, rendible: false, texto: "Se habilita pronto", ex: ex, usados: usados };
    if (ex && ex.aprobado) return { tipo: t, rendible: false, aprobado: true, texto: "Aprobado · " + V2.textoNota(ex.mejorNota || 0, cfg), ex: ex, usados: usados };
    if (usados >= cfg.reintentos) return { tipo: t, rendible: false, texto: "Sin intentos (" + usados + "/" + cfg.reintentos + ")", ex: ex, usados: usados };
    return { tipo: t, rendible: true, texto: ex ? ("Mejor nota " + V2.textoNota(ex.mejorNota || 0, cfg) + " · " + usados + "/" + cfg.reintentos + " intentos") : "Sin rendir", ex: ex, usados: usados };
  }

  // ═══════════════════════════ Material (gestor) ═══════════════════════════════════════
  function PantallaMiMaterial() {
    var cfg = V2.useConfigExamen();
    var md = useMisDatos(false); var d = md[0], setD = md[1];
    var stA = useState(null); var abierto = stA[0], setAbierto = stA[1];          // id del material abierto
    var stV = useState(null); var viendo = stV[0], setViendo = stV[1];            // {curso, material}
    var stX = useState(null); var rindiendo = stX[0], setRindiendo = stX[1];      // {curso, intento}
    var stTi = useState("todos"); var fTipo = stTi[0], setFTipo = stTi[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];

    if (d.cursos === null) return <V2.Cargando />;
    var prog = d.prog;

    var marcarVisto = function (curso, mat, seg) {
      var p = JSON.parse(JSON.stringify(prog || { cursos: {} })); if (!p.cursos) p.cursos = {};
      var pc = p.cursos[curso.id] || (p.cursos[curso.id] = { materiales: {}, examen: null });
      if (!pc.materiales) pc.materiales = {};
      var prev = pc.materiales[mat.id] || { segundos: 0 };
      pc.materiales[mat.id] = { visto: true, segundos: (prev.segundos || 0) + (seg || 0), ultimaApertura: V2.hoy() };
      setD(function (x) { return Object.assign({}, x, { prog: p }); }); setViendo(null);
      datos.guardarProgreso(p).catch(function (e) { setErr("No se pudo guardar que lo viste: " + errorTexto(e)); });
    };

    var lista = d.cursos.filter(function (c) { return fTipo === "todos" || K().tipoMat(c) === fTipo; });
    var cur = abierto ? d.cursos.filter(function (c) { return c.id === abierto; })[0] : null;

    if (cur) {
      var mats = K().materialesDe(cur), pr = K().progresoCurso(cur, prog), pm = ((prog.cursos || {})[cur.id] || {}).materiales || {};
      var ee = estadoExamen(cur, prog, cfg);
      return <div style={{ maxWidth: 900 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <V2.Boton tipo="secundario" chico onClick={function () { setAbierto(null); }}>← Material</V2.Boton>
          <b style={{ fontSize: 16 }}>{cur.nombre}</b>
        </div>
        {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
        <V2.Tarjeta>
          {cur.descripcion && <div style={{ marginBottom: 10 }}>{cur.descripcion}</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <V2.Chip>{K().tipoMat(cur) === "inicial" ? "Inicial" : "Constante"}</V2.Chip>
            <V2.Chip>{K().textoCategoria(cur)}</V2.Chip>
            <V2.Chip color={pr.completo ? V2.C.green : V2.C.muted}>{pr.vistos}/{pr.total} visto{pr.total === 1 ? "" : "s"}{pr.completo ? " · completo" : ""}</V2.Chip>
          </div>
        </V2.Tarjeta>
        <V2.Tarjeta titulo="Archivos">
          {!mats.length && <span className="v2-sub">Este material no tiene archivos.</span>}
          {mats.map(function (m) {
            var visto = pm[m.id] && pm[m.id].visto, t = m.tipo || K().tipoDe(m.url);
            return <div key={m.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "9px 10px", borderRadius: 9, marginBottom: 6, background: V2.C.bg }}>
              <span style={{ fontSize: 18 }}>{K().ICONO_TIPO[t] || "📎"}</span>
              <span style={{ flex: 1, fontWeight: 600 }}>{m.titulo}</span>
              {visto ? <V2.Chip color={V2.C.green}>✓ Visto</V2.Chip> : <V2.Chip>Pendiente</V2.Chip>}
              <V2.Boton chico tipo={visto ? "secundario" : "primario"} onClick={function () { setViendo({ curso: cur, material: m }); }}>{visto ? "Ver de nuevo" : "Ver"}</V2.Boton>
            </div>;
          })}
        </V2.Tarjeta>
        {ee && <V2.Tarjeta titulo="Examen">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ flex: 1 }}><b>{V2.nombreTipoExamen(ee.tipo)}</b> · {(cur.evaluacion.preguntas || []).length} pregunta(s)<br /><span className="v2-sub" style={{ display: "inline" }}>{ee.texto}</span></span>
            {ee.rendible && <V2.Boton onClick={function () { setRindiendo({ curso: cur, intento: (ee.usados || 0) + 1 }); }}>Rendir examen</V2.Boton>}
            {!ee.rendible && <V2.Chip color={ee.aprobado ? V2.C.green : V2.C.muted}>{ee.aprobado ? "✓ Aprobado" : ee.tipo !== "multiple" ? "Próximamente" : "Sin intentos"}</V2.Chip>}
          </div>
        </V2.Tarjeta>}
        {viendo && <VisorMaterial material={viendo.material} yaVisto={!!(pm[viendo.material.id] && pm[viendo.material.id].visto)} onCerrar={function () { setViendo(null); }} onVisto={function (s) { marcarVisto(viendo.curso, viendo.material, s); }} />}
        {rindiendo && <ModalExamen curso={rindiendo.curso} cfg={cfg} intento={rindiendo.intento} onCerrar={function () { setRindiendo(null); }} onResultado={function (r) { return registrarResultado(rindiendo.curso, prog, r, setD); }} />}
      </div>;
    }

    return <div>
      <V2.Tarjeta>
        <div style={{ display: "flex", gap: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
          <V2.Campo etiqueta="Tipo">
            <select value={fTipo} onChange={function (e) { setFTipo(e.target.value); }} style={V2.estiloInput}>
              <option value="todos">Todos</option><option value="inicial">Inicial</option><option value="constante">Constante</option>
            </select>
          </V2.Campo>
          <span className="v2-sub" style={{ display: "inline" }}>{lista.length} material(es) para vos{V2.usuario.cliente ? (" · " + V2.usuario.cliente + (V2.usuario.cartera ? " · " + V2.usuario.cartera : "")) : ""} · tocá una fila para abrirla</span>
        </div>
      </V2.Tarjeta>
      {d.err && <V2.Aviso tipo="error">{d.err}</V2.Aviso>}
      {!d.err && !lista.length && <V2.Aviso tipo="info">Todavía no tenés material asignado. Si te parece un error, avisale a tu supervisor (puede que falte cargarte el cliente y la cartera).</V2.Aviso>}
      {lista.length > 0 && <div className="v2-tabla-caja"><table className="v2-tabla v2-tarjetas">
        <thead><tr><th>Material</th><th>Tipo</th><th>Categoría</th><th>Avance</th><th>Examen</th></tr></thead>
        <tbody>
          {lista.map(function (c) {
            var pr = K().progresoCurso(c, prog), ee = estadoExamen(c, prog, cfg);
            var abrir = function () { setAbierto(c.id); };
            return <tr key={c.id} className="v2k-fila" tabIndex={0} style={{ cursor: "pointer", whiteSpace: "nowrap" }} onClick={abrir} onKeyDown={function (e) { if (e.key === "Enter") abrir(); }}>
              <td data-label="Material"><b>{c.nombre}</b></td>
              <td data-label="Tipo">{K().tipoMat(c) === "inicial" ? "Inicial" : "Constante"}</td>
              <td data-label="Categoría">{K().textoCategoria(c)}</td>
              <td data-label="Avance"><V2.Chip color={pr.completo ? V2.C.green : V2.C.muted}>{pr.vistos}/{pr.total}{pr.completo ? " ✓" : ""}</V2.Chip></td>
              <td data-label="Examen">{ee ? <span style={{ fontSize: 13 }}>{V2.nombreTipoExamen(ee.tipo)} · <span style={{ color: ee.aprobado ? V2.C.green : V2.C.muted }}>{ee.texto}</span></span> : <span className="v2-sub" style={{ display: "inline" }}>No tiene</span>}</td>
            </tr>;
          })}
        </tbody>
      </table></div>}
    </div>;
  }

  // ═══════════════════════════ Seguimiento (gestor) ════════════════════════════════════
  function PantallaMiSeguimiento() {
    var cfg = V2.useConfigExamen();
    var md = useMisDatos(true); var d = md[0], setD = md[1];
    var stN = useState(false); var eligiendo = stN[0], setEligiendo = stN[1];
    var stX = useState(null); var rindiendo = stX[0], setRindiendo = stX[1];   // {curso, intento}

    if (d.cursos === null || d.intentos === null) return <V2.Cargando />;
    var prog = d.prog;
    var conExamen = d.cursos.filter(function (c) { return c.evaluacion; });
    var est = d.cursos.map(function (c) { return K().progresoCurso(c, prog); });
    var completos = est.filter(function (e) { return e.completo; }).length;
    var aprobados = conExamen.filter(function (c) { var ee = estadoExamen(c, prog, cfg); return ee && ee.aprobado; }).length;
    var nombreDe = function (id, def) { var c = d.cursos.filter(function (x) { return x.id === id; })[0]; return c ? c.nombre : (def || "—"); };

    var Tile = function (p) {
      return <div className="v2-tarjeta" style={{ flex: "1 1 180px", margin: 0 }}>
        <div className="v2-sub">{p.titulo}</div>
        <div style={{ fontSize: 26, fontWeight: 800, color: p.color || V2.C.text }}>{p.valor}</div>
      </div>;
    };

    return <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <Tile titulo="Material completo" valor={completos + " / " + d.cursos.length} />
        <Tile titulo="Exámenes aprobados" valor={aprobados + " / " + conExamen.length} color={aprobados && aprobados === conExamen.length ? V2.C.green : null} />
        <Tile titulo="Exámenes rendidos" valor={d.intentos.length} />
      </div>
      <V2.Tarjeta titulo="Mis exámenes">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          <span className="v2-sub" style={{ display: "inline" }}>Cada vez que rendís un examen queda acá con la fecha, la hora y la nota.</span>
          <V2.Boton onClick={function () { setEligiendo(true); }}>+ Nuevo examen</V2.Boton>
        </div>
        {d.errInt && <V2.Aviso tipo="error">{d.errInt}</V2.Aviso>}
        {!d.errInt && !d.intentos.length && <div className="v2-sub" style={{ padding: "12px 0" }}>Todavía no rendiste ningún examen. Tocá “+ Nuevo examen”.</div>}
        {d.intentos.length > 0 && <div className="v2-tabla-caja"><table className="v2-tabla v2-tarjetas">
          <thead><tr><th>Fecha</th><th>Hora</th><th>Material</th><th>Tipo de examen</th><th>Nota</th><th>Resultado</th><th>Intento</th></tr></thead>
          <tbody>
            {d.intentos.map(function (it) {
              var niv = V2.nivelNotaExamen(it.nota, cfg), ok = it.estado === "aprobado";
              return <tr key={it._id} style={{ whiteSpace: "nowrap" }}>
                <td data-label="Fecha">{fechaLocal(it.fechaHora || it.fecha)}</td>
                <td data-label="Hora">{horaDe(it.fechaHora)}</td>
                <td data-label="Material">{nombreDe(it.cursoId, it.cursoNombre)}</td>
                <td data-label="Tipo">{V2.nombreTipoExamen(it.tipo || "multiple")}</td>
                <td data-label="Nota"><b>{V2.textoNota(it.nota, cfg)}</b>{niv && <span> <V2.Chip color={niv.color}>{niv.nombre}</V2.Chip></span>}</td>
                <td data-label="Resultado"><V2.Chip color={ok ? V2.C.green : V2.C.danger}>{ok ? "Aprobado" : "No aprobado"}</V2.Chip></td>
                <td data-label="Intento">{it.intento || "—"}</td>
              </tr>;
            })}
          </tbody>
        </table></div>}
      </V2.Tarjeta>

      {eligiendo && <V2.Modal titulo="Nuevo examen" onCerrar={function () { setEligiendo(false); }} ancho={720}>
        {!conExamen.length && <div className="v2-sub">Ninguno de tus materiales tiene examen por ahora.</div>}
        {conExamen.map(function (c) {
          var ee = estadoExamen(c, prog, cfg);
          return <div key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: "1px solid " + V2.C.border, borderRadius: 10, marginBottom: 8, flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 200 }}>
              <b>{c.nombre}</b>
              <span className="v2-sub" style={{ display: "block" }}>{V2.nombreTipoExamen(ee.tipo)} · {(c.evaluacion.preguntas || []).length} pregunta(s) · {ee.texto}</span>
            </span>
            {ee.rendible ? <V2.Boton chico onClick={function () { setEligiendo(false); setRindiendo({ curso: c, intento: ee.usados + 1 }); }}>Rendir</V2.Boton>
              : <V2.Chip color={ee.aprobado ? V2.C.green : V2.C.muted}>{ee.aprobado ? "✓ Aprobado" : ee.tipo !== "multiple" ? "Próximamente" : "Sin intentos"}</V2.Chip>}
          </div>;
        })}
      </V2.Modal>}
      {rindiendo && <ModalExamen curso={rindiendo.curso} cfg={cfg} intento={rindiendo.intento} onCerrar={function () { setRindiendo(null); }} onResultado={function (r) { return registrarResultado(rindiendo.curso, prog, r, setD); }} />}
    </div>;
  }

  V2.registrar({ id: "mi-material", titulo: "Material", grupo: "Capacitación", icono: "📘", orden: 10, componente: PantallaMiMaterial });
  V2.registrar({ id: "mi-seguimiento", titulo: "Seguimiento", grupo: "Capacitación", icono: "📈", orden: 11, componente: PantallaMiSeguimiento });
})();
