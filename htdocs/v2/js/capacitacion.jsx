// ═══════════════════════════════════════════════════════════════════════════════════════
// PANTALLAS "Capacitación" de la v2 — lado supervisor: Cursos (crear/editar) y Seguimiento.
// Portado de capacitacion.html (Cursos, CursoEditor, Seguimiento) con los MISMOS datos:
// cap2_cursos / cap2_progreso / cap2_intentos / usuarios. Los gestores siguen haciendo sus
// cursos en la app anterior (/anterior/ → Capacitación): lo que se carga acá les aparece allá.
// Suma lo de Mariana (29/07): material con "revisar cada X días" → Vence pronto / Vencido.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var COL = { cursos: "cap2_cursos", progreso: "cap2_progreso", intentos: "cap2_intentos" };
  var URL_UPLOAD = "../upload.php";
  var DIAS_AVISO = 15;   // "vence pronto" cuando faltan menos de esto

  var AUDIENCIAS = [
    { v: "induccion", label: "Inducción", desc: "Gestores que ingresan", icon: "🌱" },
    { v: "continua", label: "Continua", desc: "Gestores en actividad", icon: "📈" },
    { v: "cartera", label: "Por cartera", desc: "Solo una cartera", icon: "🏦" }
  ];
  // ── Tipo y categoría del material (07/12/2026) ─────────────────────────────────────────
  // tipo: "inicial" (gestores que ingresan) | "constante" (gestores en actividad).
  // categoria: "general" | "cartera" (con cliente y, opcional, cartera puntual del cliente).
  // Para que la app anterior (capacitacion.html, donde los gestores hacen los cursos) siga mostrando
  // lo mismo, se mantienen audiencia (induccion/continua/cartera) y cartera (= nombre del cliente).
  var TIPOS_MAT = [{ v: "inicial", label: "Inicial" }, { v: "constante", label: "Constante" }];
  function tipoMat(c) { return (c.tipo === "inicial" || c.tipo === "constante") ? c.tipo : (c.audiencia === "induccion" ? "inicial" : "constante"); }
  function categoriaMat(c) { return (c.categoria === "general" || c.categoria === "cartera") ? c.categoria : (c.audiencia === "cartera" ? "cartera" : "general"); }
  function clienteMat(c) { return c.cliente || (categoriaMat(c) === "cartera" ? (c.cartera || "") : ""); }
  function carteraMat(c) { return c.carteraNombre || ""; }
  function conAudiencia(c) {
    var t = tipoMat(c), cat = categoriaMat(c), cli = cat === "cartera" ? clienteMat(c) : "";
    return Object.assign({}, c, { tipo: t, categoria: cat, cliente: cli, carteraNombre: cat === "cartera" ? carteraMat(c) : "",
      audiencia: cat === "cartera" ? "cartera" : (t === "inicial" ? "induccion" : "continua"), cartera: cat === "cartera" ? cli : null });
  }
  var CORTO_EXAMEN = { multiple: "Multiple choice", desarrollo: "A desarrollar", audio: "Respuesta en audio" };   // grilla en una línea
  function textoCategoria(c) { return categoriaMat(c) === "cartera" ? ((clienteMat(c) || "Sin cliente") + (carteraMat(c) ? (" · " + carteraMat(c)) : "")) : "General"; }

  // Carteras de un cliente según el catálogo de Neotel.
  function carterasDeCliente(catalogo, cli) {
    var x = (catalogo || []).filter(function (c) { return c.cliente === cli; })[0];
    return x ? (x.carteras || []).map(function (ct) { return ct.nombre; }) : [];
  }
  // Categoría (08/12/2026): un desplegable con "General" y los clientes; si se elige un cliente,
  // otro con las carteras de ese cliente (se elige la primera sola). Ya no existen "Por cartera"
  // ni "Todas las carteras".
  function SelectorCategoria(props) { // {material, catalogo, onChange(patch), compacto}
    var c = props.material, cat = categoriaMat(c), cli = clienteMat(c), car = carteraMat(c);
    var clientes = (props.catalogo || []).map(function (x) { return x.cliente; });
    if (cli && clientes.indexOf(cli) < 0) clientes.push(cli);
    var carteras = carterasDeCliente(props.catalogo, cli);
    if (car && carteras.indexOf(car) < 0) carteras.push(car);
    if (!car && carteras.length === 1) car = carteras[0];   // cliente con una sola cartera: va esa
    var est = Object.assign({}, V2.estiloInput, props.compacto ? { padding: "4px 6px", fontSize: 12.5, maxWidth: 165 } : {});
    var parar = function (e) { e.stopPropagation(); };
    return <span style={{ display: "flex", gap: 6, flexWrap: props.compacto ? "nowrap" : "wrap", alignItems: "center" }} onClick={parar} onKeyDown={parar}>
      <select aria-label="Categoría" value={cat === "cartera" ? cli : "general"} style={est}
        onChange={function (e) {
          var v = e.target.value;
          if (v === "general") { props.onChange({ categoria: "general", cliente: "", carteraNombre: "" }); return; }
          props.onChange({ categoria: "cartera", cliente: v, carteraNombre: carterasDeCliente(props.catalogo, v)[0] || "" });
        }}>
        <option value="general">General</option>
        {cat === "cartera" && !cli && <option value="">Elegí el cliente…</option>}
        {clientes.map(function (x) { return <option key={x} value={x}>{x}</option>; })}
      </select>
      {cat === "cartera" && cli && carteras.length > 0 && <select aria-label="Cartera" value={car} onChange={function (e) { props.onChange({ categoria: "cartera", cliente: cli, carteraNombre: e.target.value }); }} style={est}>
        {!car && <option value="">Elegí la cartera…</option>}
        {carteras.map(function (x) { return <option key={x} value={x}>{x}</option>; })}
      </select>}
    </span>;
  }

  function audInfo(v) { for (var i = 0; i < AUDIENCIAS.length; i++) if (AUDIENCIAS[i].v === v) return AUDIENCIAS[i]; return AUDIENCIAS[1]; }
  var ICONO_TIPO = { pdf: "📄", video: "🎬", audio: "🎧", imagen: "🖼️", doc: "📊", youtube: "▶️", link: "🔗", archivo: "📎" };

  function tipoDe(nombre) {
    var s = String(nombre || "").toLowerCase();
    if (/youtube\.com|youtu\.be/.test(s)) return "youtube";
    if (/^https?:\/\//.test(s)) return "link";
    var e = s.split(".").pop();
    if (e === "pdf") return "pdf";
    if (["mp4", "webm", "mov"].indexOf(e) >= 0) return "video";
    if (["mp3", "wav", "m4a", "ogg"].indexOf(e) >= 0) return "audio";
    if (["jpg", "jpeg", "png", "gif", "webp"].indexOf(e) >= 0) return "imagen";
    if (["ppt", "pptx", "doc", "docx", "xls", "xlsx"].indexOf(e) >= 0) return "doc";
    return "archivo";
  }
  function fmtSeg(s) { s = Math.round(+s || 0); var m = Math.floor(s / 60); return m > 0 ? (m + "m " + (s % 60) + "s") : (s + "s"); }
  function idCorto() { return "m" + Math.random().toString(36).slice(2, 9); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function copia(o) { return JSON.parse(JSON.stringify(o)); }

  // ── Vencimiento de material (pedido de Mariana: "revisar cada X días") ────────────────
  function estadoMaterial(mat, hoyIso) {
    var dias = +mat.revisarCadaDias || 0;
    if (!dias || !mat.actualizadoEn) return { estado: "ok" };
    var vence = new Date(mat.actualizadoEn + "T00:00:00");
    vence.setDate(vence.getDate() + dias);
    var hoy = new Date((hoyIso || V2.hoy()) + "T00:00:00");
    var faltan = Math.round((vence - hoy) / 86400000);
    var venceIso = vence.getFullYear() + "-" + ("0" + (vence.getMonth() + 1)).slice(-2) + "-" + ("0" + vence.getDate()).slice(-2);
    if (faltan < 0) return { estado: "vencido", vence: venceIso, faltan: faltan };
    if (faltan <= DIAS_AVISO) return { estado: "pronto", vence: venceIso, faltan: faltan };
    return { estado: "ok", vence: venceIso, faltan: faltan };
  }
  function ChipVence(props) {
    var e = props.estado;
    if (e.estado === "vencido") return <V2.Chip color={V2.C.danger} title={"Venció el " + V2.fmtFecha(e.vence)}>Vencido</V2.Chip>;
    if (e.estado === "pronto") return <V2.Chip color={V2.C.warn} title={"Vence el " + V2.fmtFecha(e.vence)}>Vence pronto ({e.faltan} d)</V2.Chip>;
    return null;
  }

  // ── Progreso (misma cuenta que capacitacion.html, para que coincidan los números) ──────
  function materialesDe(curso) { if (curso.materiales) return curso.materiales; return [].concat.apply([], (curso.modulos || []).map(function (m) { return m.materiales || []; })); }
  function progresoCurso(curso, prog) {
    var mats = materialesDe(curso);
    var pc = (prog && prog.cursos && prog.cursos[curso.id]) || { materiales: {}, examen: {} };
    var pm = pc.materiales || {};
    var vistos = mats.filter(function (m) { return pm[m.id] && pm[m.id].visto; }).length;
    var total = mats.length;
    var exs = V2.examenesActivos(curso);   // 0, 1 o varios exámenes activos: hay que aprobarlos todos
    var aprobados = exs.filter(function (ex, i) { var x = V2.progresoExamen(pc, ex, i); return x && x.aprobado; }).length;
    var examOk = aprobados === exs.length;
    var sospechoso = mats.some(function (m) { var x = pm[m.id]; return x && x.visto && (x.segundos || 0) < 15; });
    var pct = total ? Math.round(vistos / total * 100) : (examOk ? 100 : 0);
    var segundos = mats.reduce(function (a, m) { return a + ((pm[m.id] && pm[m.id].segundos) || 0); }, 0);
    return { vistos: vistos, total: total, pct: pct, completo: (total === 0 || vistos === total) && examOk, examOk: examOk, sospechoso: sospechoso, segundos: segundos, examen: pc.examen || null, examenes: exs.length, examenesAprobados: aprobados };
  }
  // Quién ve un material (igual que capacitacion.html, donde lo hacen los gestores):
  // tipo inicial o constante → gestores y gestores ingresantes (desde 08/12/2026 ven los dos tipos); categoría con cliente
  // (y cartera) → solo los gestores de ese cliente (y esa cartera, si el gestor la tiene cargada).
  function cursoVisible(curso, u) {
    if (!curso.activo) return false;
    var uid = u.uid;
    if (Array.isArray(curso.asignadosA) && curso.asignadosA.indexOf(uid) >= 0) return true;
    var tipo = tipoMat(curso), cat = categoriaMat(curso);
    if (u.role !== "gestor" && u.role !== "ingreso") return false;
    if (cat === "cartera") {
      if (String(clienteMat(curso)) !== String(u.cliente || "")) return false;
      if (carteraMat(curso) && u.cartera && String(carteraMat(curso)) !== String(u.cartera)) return false;
    }
    return true;
  }

  // ── Datos ───────────────────────────────────────────────────────────────────────────────
  var datos = {
    cursos: function () {
      return V2.db.collection(COL.cursos).get().then(function (sn) {
        var arr = sn.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
        arr.sort(function (a, b) { return (a.orden || 0) - (b.orden || 0) || String(a.nombre).localeCompare(String(b.nombre)); });
        return arr;
      });
    },
    guardar: function (curso) {
      var id = curso.id || ("cur" + Date.now());
      var data = Object.assign({}, curso, { id: id, updatedAt: V2.hoy() });
      if (!data.createdAt) data.createdAt = V2.hoy();
      return V2.db.collection(COL.cursos).doc(id).set(data, { merge: true }).then(function () { return data; });
    },
    borrar: function (id) { return V2.db.collection(COL.cursos).doc(id).delete(); },
    gestores: function () {
      return V2.db.collection("usuarios").get().then(function (sn) {
        return sn.docs.map(function (d) { return Object.assign({ uid: d.id }, d.data()); })
          .filter(function (u) { return (u.role === "gestor" || u.role === "ingreso") && u.estado !== "inactivo"; });
      });
    },
    progresos: function () {
      return V2.db.collection(COL.progreso).get().then(function (sn) { var o = {}; sn.docs.forEach(function (d) { o[d.id] = d.data(); }); return o; });
    },
    intentos: function () {
      return V2.db.collection(COL.intentos).get().then(function (sn) {
        return sn.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); }).sort(function (a, b) { return String(b.fechaHora || b.fecha).localeCompare(String(a.fechaHora || a.fecha)); });
      });
    }
  };

  function subirArchivo(file, cartera) {
    var fd = new FormData();
    fd.append("file", file); fd.append("subtipo", "cap2"); fd.append("cartera", cartera || "General");
    return fetch(URL_UPLOAD, { method: "POST", body: fd }).then(function (r) {
      return r.json().catch(function () { return { error: "Respuesta no válida del servidor" }; }).then(function (j) {
        if (!r.ok || j.error) throw new Error(j.error || ("Error " + r.status));
        return j;
      });
    });
  }

  // Fecha y hora de un intento (los viejos solo tienen `fecha`, sin hora).
  function fechaHoraTexto(it) {
    var s = String(it.fechaHora || ""), d = s.indexOf("T") > 0 ? new Date(s) : null;
    if (d && !isNaN(d)) return { fecha: ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(), hora: ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) };
    return { fecha: V2.fmtFecha(it.fecha), hora: "—" };
  }
  function errorTexto(e) {
    var m = String((e && e.message) || e);
    if (/quota|exhausted/i.test(m)) return "Firestore agotó la cuota diaria del plan gratis. Probá mañana o pasá el proyecto a Blaze.";
    if (/permission/i.test(m)) return "Firestore no dejó hacer esto con tu usuario (reglas de seguridad): " + m;
    return m;
  }

  function Barra(props) {
    var p = Math.min(100, props.pct || 0);
    return <div style={{ height: 8, background: V2.C.pale, borderRadius: 6, overflow: "hidden", minWidth: 60 }}>
      <div style={{ height: "100%", width: p + "%", background: p >= 100 ? V2.C.green : V2.C.light }} />
    </div>;
  }

  // ── Un examen dentro del editor de material (08/12/2026: un material puede tener varios) ──
  function preguntaVacia(t) { return t === "multiple" ? { preg: "", opciones: ["", "", "", ""], correcta: 0 } : { preg: "", esperada: "" }; }
  // Lo que se guarda de cada examen según el tipo (no arrastra campos del otro tipo).
  function limpiarExamen(ex) {
    var t = V2.tipoExamen(ex);
    var out = { id: ex.id, nombre: String(ex.nombre || "").trim(), tipo: t, notaMinima: ex.notaMinima, preguntas: ex.preguntas.map(function (p) {
      return t === "multiple" ? { preg: p.preg, opciones: p.opciones, correcta: p.correcta || 0 } : { preg: p.preg, esperada: p.esperada || "" };
    }) };
    if (t !== "multiple" && ex.promptExtra) out.promptExtra = ex.promptExtra;
    out.tiempoPregunta = Math.max(0, Math.round(+ex.tiempoPregunta || 0));
    out.intentos = Math.max(0, Math.min(20, Math.round(+ex.intentos || 0)));   // 0 = los de la configuración general
    out.activo = ex.activo !== false;   // 09/12/2026: solo los activos los ven y rinden los gestores
    return out;
  }
  // ✨ Crear preguntas con IA (09/12/2026): los exámenes se arman SIEMPRE con los documentos del material
  // (PDF, Word, PowerPoint, Excel; uno o varios) → generar_examen.php. Pedido corto opcional + dificultad
  // + cantidad. Las preguntas se tildan y "Guardar en el examen" las suma a las que ya tenía y guarda
  // el material en el momento.
  var URL_GENERAR = "../generar_examen.php";
  var DIFICULTADES = [{ v: "facil", t: "Fácil" }, { v: "media", t: "Media" }, { v: "dificil", t: "Difícil" }];
  var EXT_IA = ["pdf", "docx", "pptx", "xlsx"];
  function documentosIA(mat) {
    return ((mat && mat.materiales) || []).filter(function (m) {
      if (!m.path || m.link) return false;
      var ult = String(m.path).split("/").pop();
      return ult.indexOf(".") >= 0 ? EXT_IA.indexOf(ult.split(".").pop().toLowerCase()) >= 0 : (m.tipo === "pdf" || m.tipo === "doc");   // sin extensión en el path: por el tipo
    });
  }
  // Indicación que arranca escrita (09/12/2026, editable): a quién va dirigido el examen.
  var PEDIDO_IA_DEFECTO = "El examen es para gestores de cobranza que gestionan deudas morosas por llamadas, WhatsApp y mail.";
  function GeneradorPreguntasIA(props) { // {examen, material, onGuardar(preguntas) → Promise}
    var ex = props.examen, mat = props.material || {};
    var stP = useState(PEDIDO_IA_DEFECTO); var pedido = stP[0], setPedido = stP[1];
    var stD = useState("media"); var dif = stD[0], setDif = stD[1];
    var stN = useState(5); var cant = stN[0], setCant = stN[1];
    var stG = useState(null); var gen = stG[0], setGen = stG[1];   // null | {cargando} | {error} | {preguntas, elegidas, leidos, noLeidos, tipo, guardando, guardado}
    var docs = documentosIA(mat);
    var otros = ((mat.materiales) || []).filter(function (m) { return docs.indexOf(m) < 0 && !m.link; }).length;
    var nombreTipo = (V2.TIPOS_EXAMEN.filter(function (t) { return t.id === ex.tipo; })[0] || {}).nombre || ex.tipo;
    var generar = function () {
      setGen({ cargando: true });
      V2.api(URL_GENERAR, {
        tipo: ex.tipo, pedido: pedido.trim(), dificultad: dif, cantidad: cant,
        material: { nombre: mat.nombre || "", descripcion: mat.descripcion || "", archivos: (mat.materiales || []).map(function (m) { return m.titulo || ""; }) },
        documentos: docs.map(function (m) { return { path: m.path, titulo: m.titulo || "" }; }),
        existentes: ex.preguntas.map(function (p) { return p.preg; }).filter(function (t) { return String(t || "").trim(); })
      }, 240000).then(function (r) {
        setGen({ preguntas: r.preguntas || [], elegidas: (r.preguntas || []).map(function () { return true; }), leidos: r.leidos || [], noLeidos: r.noLeidos || [], tipo: ex.tipo });
      }).catch(function (e) { setGen({ error: (e && e.message) || String(e) }); });
    };
    var guardar = function () {
      var elegidas = gen.preguntas.filter(function (p, i) { return gen.elegidas[i]; });
      setGen(Object.assign({}, gen, { guardando: true, errorGuardar: "" }));
      Promise.resolve(props.onGuardar(elegidas)).then(function () {
        setGen({ guardado: elegidas.length });
      }, function (e) { setGen(Object.assign({}, gen, { guardando: false, errorGuardar: (e && e.message) || String(e) })); });
    };
    var estArea = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" });
    var listas = gen && gen.preguntas && gen.tipo === ex.tipo;
    var nElegidas = listas ? gen.elegidas.filter(Boolean).length : 0;
    return <div style={{ border: "1.5px dashed " + V2.C.green, borderRadius: 12, padding: 12, marginBottom: 12, background: V2.C.white }}>
      <b style={{ fontSize: 13.5, display: "block", marginBottom: 4 }}>✨ Crear preguntas con IA · {nombreTipo}</b>
      {docs.length > 0
        ? <div className="v2-sub" style={{ marginBottom: 8 }}>Se arman con {docs.length === 1 ? "el documento" : ("los " + docs.length + " documentos")} del material: {docs.map(function (m) { return m.titulo; }).join(" · ")}.{otros ? (" Audios, videos e imágenes no se usan.") : ""}</div>
        : <V2.Aviso tipo="alerta">Para crear el examen, primero subí el material arriba (uno o varios documentos: PDF, Word, PowerPoint o Excel). La IA arma las preguntas con lo que dicen.</V2.Aviso>}
      <V2.Campo etiqueta="Indicación para la IA (se puede editar)">
        <textarea value={pedido} onChange={function (e) { setPedido(e.target.value); }} rows={2} style={estArea}
          placeholder="Ej.: enfocate en validación de identidad y en cómo responder cuando el deudor dice que no puede pagar" />
        {pedido !== PEDIDO_IA_DEFECTO && <a href="#" className="v2-sub" style={{ cursor: "pointer" }} onClick={function (e) { e.preventDefault(); setPedido(PEDIDO_IA_DEFECTO); }}>↺ Volver al texto por defecto</a>}
      </V2.Campo>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
        <V2.Campo etiqueta="Dificultad">
          <select value={dif} onChange={function (e) { setDif(e.target.value); }} style={V2.estiloInput}>
            {DIFICULTADES.map(function (d) { return <option key={d.v} value={d.v}>{d.t}</option>; })}
          </select>
        </V2.Campo>
        <V2.Campo etiqueta="Cantidad de preguntas">
          <select value={cant} onChange={function (e) { setCant(+e.target.value); }} style={V2.estiloInput}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20].map(function (n) { return <option key={n} value={n}>{n}</option>; })}
          </select>
        </V2.Campo>
        <V2.Boton onClick={generar} disabled={!docs.length || !!(gen && (gen.cargando || gen.guardando))}>{gen && gen.cargando ? "Creando…" : (listas ? "Crear otras" : "Crear preguntas")}</V2.Boton>
        {listas && <V2.Boton disabled={!nElegidas || gen.guardando} onClick={guardar}>{gen.guardando ? "Guardando…" : ("💾 Guardar " + nElegidas + " en el examen")}</V2.Boton>}
        {listas && <V2.Boton tipo="secundario" disabled={gen.guardando} onClick={function () { setGen(null); }}>Descartar</V2.Boton>}
      </div>
      {gen && gen.cargando && <div className="v2-sub" style={{ marginTop: 10 }}>⏳ La IA está leyendo el material y armando las preguntas…</div>}
      {gen && gen.error && <div style={{ marginTop: 10 }}><V2.Aviso tipo="error">{gen.error}</V2.Aviso></div>}
      {gen && gen.errorGuardar && <div style={{ marginTop: 10 }}><V2.Aviso tipo="error">No se guardó: {gen.errorGuardar}</V2.Aviso></div>}
      {gen && gen.guardado && <div style={{ marginTop: 10 }}><V2.Aviso tipo="ok">✓ Se guardaron {gen.guardado} pregunta{gen.guardado === 1 ? "" : "s"} en el examen. Podés crear más: se suman a estas.</V2.Aviso></div>}
      {listas && <div style={{ marginTop: 12 }}>
        <div className="v2-sub" style={{ marginBottom: 6 }}>Tildá las que querés guardar.{gen.leidos.length ? (" Leyó: " + gen.leidos.join(", ") + ".") : ""}{gen.noLeidos.length ? (" No pudo leer: " + gen.noLeidos.join("; ") + ".") : ""}</div>
        {gen.preguntas.map(function (p, i) {
          return <label key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", border: "1px solid " + V2.C.border, borderRadius: 8, marginBottom: 6, background: gen.elegidas[i] ? V2.C.green + "0d" : V2.C.bg, cursor: "pointer" }}>
            <input type="checkbox" checked={gen.elegidas[i]} onChange={function (e) { var el = gen.elegidas.slice(); el[i] = e.target.checked; setGen(Object.assign({}, gen, { elegidas: el })); }} style={{ accentColor: V2.C.green, marginTop: 3 }} />
            <span style={{ fontSize: 13 }}><b>{i + 1}. {p.preg}</b>
              {p.opciones && <span style={{ display: "block", marginTop: 3 }}>{p.opciones.map(function (o, k) { return <span key={k} style={{ display: "block", color: k === p.correcta ? V2.C.green : V2.C.text, fontWeight: k === p.correcta ? 700 : 400 }}>{k === p.correcta ? "✓ " : "○ "}{o}</span>; })}</span>}
              {typeof p.esperada === "string" && <span className="v2-sub" style={{ display: "block", marginTop: 3 }}>Esperada: {p.esperada}</span>}
              {p.fuente && <span className="v2-sub" style={{ display: "block", marginTop: 3 }}>📄 Sale de: {p.fuente}</span>}
            </span>
          </label>;
        })}
      </div>}
      {gen && gen.preguntas && gen.tipo !== ex.tipo && <div className="v2-sub" style={{ marginTop: 10 }}>Cambiaste el tipo de examen: creá las preguntas de nuevo.</div>}
    </div>;
  }

  function EditorExamen(props) { // {examen, indice, cfg, material, onChange(ex), onGuardarExamen, onCerrar}
    var ex = props.examen, cfgEx = props.cfg, tipoEx = ex.tipo, i0 = props.indice;
    var setEv = function (patch) { props.onChange(Object.assign({}, ex, patch)); };
    var setPreg = function (i, patch) { setEv({ preguntas: ex.preguntas.map(function (p, k) { return k === i ? Object.assign({}, p, patch) : p; }) }); };
    // Cambiar el tipo conserva el texto de cada pregunta (y lo que ya tenga de opciones / respuesta esperada).
    var cambiarTipo = function (t) {
      setEv({ tipo: t, preguntas: ex.preguntas.map(function (p) {
        var n = Object.assign({}, p);
        if (t === "multiple" && !(n.opciones && n.opciones.length)) { n.opciones = ["", "", "", ""]; n.correcta = 0; }
        if (t !== "multiple" && typeof n.esperada !== "string") n.esperada = "";
        return n;
      }) });
    };
    var estArea = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" });
    return <div data-examen={ex.id} style={{ border: "1.5px solid " + V2.C.border, borderRadius: 12, padding: 14, marginBottom: 14, background: V2.C.bg }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
        <V2.Campo etiqueta={"Examen " + (i0 + 1) + " · nombre"} ancho={320}>
          <input value={ex.nombre} onChange={function (e) { setEv({ nombre: e.target.value }); }} placeholder="Ej.: Examen teórico" style={Object.assign({}, V2.estiloInput, { fontWeight: 700 })} />
        </V2.Campo>
        <span className="v2-sub" style={{ display: "inline", paddingBottom: 8 }}>Nota mínima, intentos y activar: en la grilla de arriba.</span>
        <span style={{ marginLeft: "auto" }}><V2.Boton tipo="secundario" chico onClick={props.onCerrar}>Cerrar ▲</V2.Boton></span>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: V2.C.muted, marginBottom: 6 }}>Tipo de examen</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {V2.TIPOS_EXAMEN.map(function (t) {
            var sel = tipoEx === t.id;
            return <button key={t.id} type="button" onClick={function () { if (!sel) cambiarTipo(t.id); }}
              style={{ flex: "1 1 200px", textAlign: "left", cursor: "pointer", padding: "9px 12px", borderRadius: 10, border: "1.5px solid " + (sel ? V2.C.green : V2.C.border), background: sel ? V2.C.green + "12" : V2.C.white, color: V2.C.text }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{sel ? "● " : "○ "}{t.nombre}</div>
              <div style={{ fontSize: 12, color: V2.C.muted, marginTop: 2 }}>{t.desc}</div>
            </button>;
          })}
        </div>
        <div className="v2-sub" style={{ marginTop: 6 }}>
          {tipoEx === "multiple" ? ("Se corrige con la regla “" + (V2.REGLAS_MULTIPLE.filter(function (r) { return r.id === cfgEx.tipos.multiple.regla; })[0] || {}).nombre + "”") : "Lo corrige la IA con el prompt general"}
          {" "}de Configuración → Corrección y notas de examen.{tipoEx === "audio" ? (" Cada respuesta se graba hasta " + cfgEx.tipos.audio.maxSegundos + " segundos.") : ""}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
          <label htmlFor={"tiempo-" + ex.id} style={{ fontSize: 12, fontWeight: 600, color: V2.C.muted }}>Tiempo para responder cada pregunta</label>
          <select id={"tiempo-" + ex.id} value={+ex.tiempoPregunta || 0} onChange={function (e) { setEv({ tiempoPregunta: +e.target.value || 0 }); }} style={Object.assign({}, V2.estiloInput, { width: 140 })}>
            {V2.TIEMPOS_PREGUNTA.concat(V2.TIEMPOS_PREGUNTA.indexOf(+ex.tiempoPregunta || 0) < 0 ? [+ex.tiempoPregunta] : []).map(function (s) { return <option key={s} value={s}>{V2.textoTiempo(s)}</option>; })}
          </select>
          <span className="v2-sub" style={{ display: "inline" }}>{+ex.tiempoPregunta
            ? ("Las preguntas se muestran de a una, con cuenta regresiva. Si no contesta a tiempo, la pregunta queda como no contestada (cuenta 0) y pasa a la siguiente." + (tipoEx === "audio" ? " Si está grabando cuando se termina el tiempo, se corta y se toma lo grabado." : ""))
            : "Sin límite: ve todas las preguntas juntas y entrega cuando termina."}</span>
        </div>
      </div>
      <GeneradorPreguntasIA examen={ex} material={props.material}
        onGuardar={function (nuevas) {
          // Se suman a las que ya tenía (las vacías se descartan) y se guarda el material en el momento.
          var cargadas = ex.preguntas.filter(function (p) { return String(p.preg || "").trim(); });
          var nuevo = Object.assign({}, ex, { preguntas: cargadas.concat(nuevas) });
          props.onChange(nuevo);
          return props.onGuardarExamen(nuevo);
        }} />
      {ex.preguntas.length > 0 && <div style={{ fontSize: 12, fontWeight: 600, color: V2.C.muted, margin: "4px 0 6px" }}>Preguntas del examen ({ex.preguntas.length}) · se pueden corregir o quitar</div>}
      {ex.preguntas.map(function (p, i) {
        return <div key={i} style={{ border: "1px solid " + V2.C.border, borderRadius: 10, padding: 12, marginBottom: 10, background: V2.C.white }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input value={p.preg} onChange={function (e) { setPreg(i, { preg: e.target.value }); }} placeholder={"Pregunta " + (i + 1)} style={Object.assign({}, V2.estiloInput, { flex: 1, fontSize: 14, fontWeight: 600 })} />
            {<V2.Boton tipo="peligro" chico title="Quitar esta pregunta" onClick={function () { setEv({ preguntas: ex.preguntas.filter(function (x, k) { return k !== i; }) }); }}>✕</V2.Boton>}
          </div>
          {tipoEx === "multiple" && (p.opciones || []).map(function (o, k) {
            return <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 5 }}>
              <input type="radio" name={"correcta-" + ex.id + "-" + i} checked={p.correcta === k} onChange={function () { setPreg(i, { correcta: k }); }} style={{ accentColor: V2.C.green }} title="Respuesta correcta" />
              <input value={o} onChange={function (e) { setPreg(i, { opciones: p.opciones.map(function (x, n) { return n === k ? e.target.value : x; }) }); }} placeholder={"Opción " + (k + 1)}
                style={Object.assign({}, V2.estiloInput, { flex: 1, borderColor: p.correcta === k ? V2.C.green : V2.C.border })} />
              {p.opciones.length > 2 && <V2.Boton tipo="link" chico title="Quitar esta opción" onClick={function (e) { e.preventDefault();
                var ops = p.opciones.filter(function (x, n) { return n !== k; });
                setPreg(i, { opciones: ops, correcta: p.correcta === k ? 0 : (p.correcta > k ? p.correcta - 1 : p.correcta) }); }}>✕</V2.Boton>}
            </label>;
          })}
          {tipoEx !== "multiple" && <V2.Campo etiqueta={tipoEx === "audio" ? "Qué tiene que decir en el audio (respuesta esperada o puntos a mencionar)" : "Respuesta esperada (o puntos que tiene que mencionar)"}>
            <textarea value={p.esperada || ""} onChange={function (e) { setPreg(i, { esperada: e.target.value }); }} rows={3}
              placeholder={tipoEx === "audio" ? "Ej.: saluda, se presenta con nombre y empresa, confirma que habla con el titular antes de dar información de la deuda" : "Ej.: tiene que mencionar los 3 pasos: validar identidad, informar la deuda, ofrecer opciones de pago"}
              style={estArea} />
          </V2.Campo>}
          {tipoEx === "multiple" && <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            {(p.opciones || []).length < 6 && <V2.Boton tipo="link" chico onClick={function () { setPreg(i, { opciones: (p.opciones || []).concat([""]) }); }}>+ Opción</V2.Boton>}
            <span className="v2-sub" style={{ display: "inline" }}>El punto marcado es la respuesta correcta.</span>
          </div>}
        </div>;
      })}
      {tipoEx !== "multiple" && <div style={{ marginTop: 12 }}>
        <V2.Campo etiqueta="Indicación extra para la IA en este examen (opcional, se suma al prompt general)">
          <textarea value={ex.promptExtra || ""} onChange={function (e) { setEv({ promptExtra: e.target.value }); }} rows={2}
            placeholder="Ej.: en este examen sé más exigente con el uso del guion de Santander" style={estArea} />
        </V2.Campo>
      </div>}
    </div>;
  }

  // ── Visor de documentos dentro de la página (09/12/2026) ──────────────────────────────
  // Abrir en otra pestaña no siempre anda (popups bloqueados, archivos de la demo), así que el
  // documento se ve debajo de su fila. PDF: PDF.js de cdnjs (la CSP de v2 deja scripts de cdnjs y
  // fetch al mismo sitio; no deja iframes propios). El worker se carga como script y PDF.js trabaja
  // en el hilo principal (un Worker de otro dominio o de blob: lo frena la CSP).
  var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  var PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  var cargaPdfjs = null;
  function cargarScript(src) {
    return new Promise(function (ok, mal) {
      var el = document.createElement("script"); el.src = src; el.async = true;
      el.onload = function () { ok(); }; el.onerror = function () { mal(new Error("No se pudo cargar el visor de PDF.")); };
      document.head.appendChild(el);
    });
  }
  function pdfjs() {
    if (window.pdfjsLib && window.pdfjsWorker) return Promise.resolve(window.pdfjsLib);
    if (!cargaPdfjs) {
      cargaPdfjs = cargarScript(PDFJS).then(function () { return cargarScript(PDFJS_WORKER); }).then(function () {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; return window.pdfjsLib; });
      cargaPdfjs.catch(function () { cargaPdfjs = null; });
    }
    return cargaPdfjs;
  }
  var MAX_PAGINAS = 60;
  function VisorPdf(props) { // {url}
    var ref = useRef(null);
    var stE = useState({ cargando: true }); var est = stE[0], setEst = stE[1];
    useEffect(function () {
      var vivo = true, doc = null, caja = ref.current;
      setEst({ cargando: true });
      pdfjs().then(function (lib) { return lib.getDocument({ url: props.url, isEvalSupported: false }).promise; }).then(function (d) {
        doc = d; if (!vivo) return;
        var n = Math.min(d.numPages, MAX_PAGINAS), ancho = Math.max(300, (caja.clientWidth || 800) - 4);
        var sig = function (i) {
          if (!vivo || i > n) { if (vivo) setEst({ paginas: d.numPages, mostradas: n }); return; }
          return d.getPage(i).then(function (pg) {
            var v0 = pg.getViewport({ scale: 1 }), esc = ancho / v0.width, ratio = window.devicePixelRatio || 1;
            var vp = pg.getViewport({ scale: esc * ratio });
            var cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height;
            cv.style.width = Math.round(vp.width / ratio) + "px"; cv.style.display = "block"; cv.style.margin = "0 auto 8px"; cv.style.boxShadow = "0 1px 4px rgba(0,0,0,.15)"; cv.style.background = "#fff";
            if (caja) caja.appendChild(cv);
            if (i === 1 && vivo) setEst({ cargando: true, paginas: d.numPages, parcial: true });
            return pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise.then(function () { return sig(i + 1); });
          });
        };
        return sig(1);
      }).catch(function (e) { if (vivo) setEst({ error: (e && e.message) || String(e) }); });
      return function () { vivo = false; if (doc) doc.destroy(); if (caja) caja.innerHTML = ""; };
    }, [props.url]);
    return <div>
      {est.cargando && !est.parcial && <div className="v2-sub" style={{ padding: 10 }}>⏳ Abriendo el documento…</div>}
      {est.error && <V2.Aviso tipo="error">No se pudo mostrar el PDF acá ({est.error}). Probá con “Abrir en otra pestaña”.</V2.Aviso>}
      <div ref={ref} style={{ maxHeight: 640, overflow: "auto", background: "#e9ece8", borderRadius: 8, padding: est.error ? 0 : 8 }} />
      {est.paginas > MAX_PAGINAS && !est.cargando && <div className="v2-sub" style={{ marginTop: 4 }}>Se muestran las primeras {MAX_PAGINAS} de {est.paginas} páginas: el resto, en otra pestaña.</div>}
    </div>;
  }
  function esPdf(m) { return m.tipo === "pdf" || /\.pdf(\?|#|$)/i.test(String(m.path || m.url || "")); }
  function VisorDocumento(props) { // {m}
    var m = props.m;
    var cuerpo;
    if (m.tipo === "audio") cuerpo = <audio controls autoPlay src={m.url} style={{ width: "100%" }} />;
    else if (m.tipo === "video") cuerpo = <video controls src={m.url} style={{ width: "100%", maxHeight: 420, borderRadius: 8, background: "#000" }} />;
    else if (m.tipo === "imagen") cuerpo = <img src={m.url} alt={m.titulo} style={{ maxWidth: "100%", maxHeight: 480, borderRadius: 8 }} />;
    else if (!m.link && esPdf(m)) cuerpo = <VisorPdf url={m.url} />;
    else cuerpo = <V2.Aviso tipo="info">{m.link ? "Es un link: se abre en otra pestaña." : "Word, Excel y PowerPoint no se pueden ver dentro de la página: descargalo o abrilo en otra pestaña."}</V2.Aviso>;
    return <div>
      {cuerpo}
      <div style={{ display: "flex", gap: 14, marginTop: 6 }}>
        <a href={m.url} target="_blank" rel="noopener noreferrer" className="v2-sub">Abrir en otra pestaña ↗</a>
        {!m.link && <a href={m.url} download={m.titulo || true} className="v2-sub">⬇ Descargar</a>}
      </div>
    </div>;
  }

  // ═══════════════════════════ Editor de curso ═════════════════════════════════════════
  function EditorCurso(props) { // {curso, gestores, onCancelar, onGuardado}
    var base = props.curso || {};
    var st = useState(function () {
      return {
        id: base.id || null, nombre: base.nombre || "", descripcion: base.descripcion || "", audiencia: base.audiencia || "continua",
        cartera: base.cartera || "", tipo: tipoMat(base), categoria: categoriaMat(base), cliente: clienteMat(base), carteraNombre: carteraMat(base), activo: base.activo !== false, orden: base.orden || 0, asignadosA: (base.asignadosA || []).slice(),
        materiales: copia(materialesDe(base)), examenes: copia(V2.examenesDe(base))
      };
    });
    var c = st[0], setC = st[1];
    var stSub = useState(""); var subiendo = stSub[0], setSubiendo = stSub[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stDrag = useState(false); var drag = stDrag[0], setDrag = stDrag[1];
    var stQG = useState(""); var qG = stQG[0], setQG = stQG[1];
    var stVi = useState(""); var viendo = stVi[0], setViendo = stVi[1];          // archivo con la vista previa abierta
    var stRn = useState(""); var renombrando = stRn[0], setRenombrando = stRn[1]; // archivo con el nombre en edición
    var examenRef = useRef(null);
    var set = function (patch) { setC(function (prev) { return Object.assign({}, prev, patch); }); };

    var carteras = props.gestores.map(function (g) { return g.cliente || g.cartera; })
      .filter(function (x, i, a) { return x && a.indexOf(x) === i; }).sort();
    if (c.cartera && carteras.indexOf(c.cartera) < 0) carteras.push(c.cartera);

    var agregarArchivos = function (files) {
      var cola = Array.prototype.slice.call(files);
      var siguiente = function () {
        var f = cola.shift();
        if (!f) { setSubiendo(""); return; }
        setSubiendo(f.name); setErr("");
        subirArchivo(f, (c.categoria === "cartera" && c.cliente) || "General").then(function (r) {
          var mat = { id: idCorto(), titulo: f.name.replace(/\.[^.]+$/, ""), tipo: tipoDe(f.name), url: r.url, path: r.path || "", tamanio: r.size || f.size, actualizadoEn: V2.hoy(), revisarCadaDias: 0 };
          setC(function (prev) { return Object.assign({}, prev, { materiales: prev.materiales.concat([mat]) }); });
        }).catch(function (e) { setErr("No se pudo subir “" + f.name + "”: " + errorTexto(e)); }).then(siguiente);
      };
      siguiente();
    };
    var agregarLink = function () {
      var u = window.prompt("Pegá el link (YouTube, Drive, cualquier URL):");
      if (!u || !u.trim()) return; u = u.trim();
      if (!/^https?:\/\//i.test(u)) { setErr("El link tiene que empezar con http:// o https://"); return; }
      var mat = { id: idCorto(), titulo: tipoDe(u) === "youtube" ? "Video de YouTube" : "Enlace", tipo: tipoDe(u), url: u, tamanio: 0, actualizadoEn: V2.hoy(), revisarCadaDias: 0, link: true };
      set({ materiales: c.materiales.concat([mat]) });
    };
    var setMat = function (j, patch) { set({ materiales: c.materiales.map(function (x, k) { return k === j ? Object.assign({}, x, patch) : x; }) }); };
    var delMat = function (j) { set({ materiales: c.materiales.filter(function (x, k) { return k !== j; }) }); };
    var moverMat = function (j, d) {
      var arr = c.materiales.slice(), k = j + d;
      if (k < 0 || k >= arr.length) return;
      var t = arr[j]; arr[j] = arr[k]; arr[k] = t; set({ materiales: arr });
    };

    var cfgEx = V2.useConfigExamen();
    var setExamen = function (k, ex) { set({ examenes: c.examenes.map(function (x, n) { return n === k ? ex : x; }) }); };
    var agregarExamen = function () {
      var id = "ex" + Date.now().toString(36);   // arranca inactivo: se activa desde la grilla cuando tiene preguntas
      set({ examenes: c.examenes.concat([{ id: id, nombre: "Examen " + (c.examenes.length + 1), tipo: "multiple", notaMinima: cfgEx.notaMinima, intentos: 0, activo: false, preguntas: [] }]) });
      setExAbierto(id);
      setTimeout(function () { if (examenRef.current) { var l = examenRef.current.querySelectorAll("[data-examen]"); if (l.length) l[l.length - 1].scrollIntoView({ behavior: "smooth", block: "start" }); } }, 50);
    };
    var stXA = useState(null); var exAbierto = stXA[0], setExAbierto = stXA[1];
    var stXB = useState(null); var exBorrando = stXB[0], setExBorrando = stXB[1];
    var stXE = useState({}); var errEx = stXE[0], setErrEx = stXE[1];
    // Grilla de exámenes (09/12/2026): nota mínima, intentos, activo y quitar. Si el material ya está
    // guardado, el cambio se guarda en el momento (como la grilla de Material).
    var cambiarExGrilla = function (k, patch) {
      var exN = Object.assign({}, c.examenes[k], patch);
      setErrEx(function (p) { var n = Object.assign({}, p); delete n[exN.id]; return n; });
      if (patch.activo === true) { var m = errorExamen(exN, k); if (m) { setErrEx(function (p) { var n = Object.assign({}, p); n[exN.id] = "No se puede activar: " + m; return n; }); return; } }
      var c2 = Object.assign({}, c, { examenes: c.examenes.map(function (x, n) { return n === k ? exN : x; }) });
      setC(c2);
      if (c.id) guardar(c2, true).catch(function (e) { setErrEx(function (p) { var n = Object.assign({}, p); n[exN.id] = (e && e.message) || String(e); return n; }); });
    };
    var quitarExGrilla = function (k) {
      var ex = c.examenes[k], c2 = Object.assign({}, c, { examenes: c.examenes.filter(function (x, n) { return n !== k; }) });
      setExBorrando(null); if (exAbierto === ex.id) setExAbierto(null);
      setC(c2);
      if (c.id) guardar(c2, true).catch(function () {});
    };

    // Qué le falta a un examen para poder activarse ("" = está completo).
    var errorExamen = function (ex, k) {
      var nom = "“" + (ex.nombre || ("Examen " + (k + 1))) + "”";
      if (!ex.preguntas.length) return nom + " no tiene preguntas: crealas con IA y guardalas.";
      for (var i = 0; i < ex.preguntas.length; i++) {
        var p = ex.preguntas[i];
        if (!String(p.preg || "").trim()) return nom + ": la pregunta " + (i + 1) + " está vacía (completala o quitala).";
        if (ex.tipo === "multiple" && (p.opciones || []).some(function (o) { return !String(o).trim(); })) return nom + ": completá todas las opciones de la pregunta " + (i + 1) + " (o quitá las que sobran).";
        if (ex.tipo !== "multiple" && !String(p.esperada || "").trim()) return nom + ", pregunta " + (i + 1) + ": escribí la respuesta esperada, la IA la necesita para corregir.";
      }
      return "";
    };
    // Desde "💾 Guardar en el examen": guarda el material con ese examen actualizado y sigue en el editor.
    var guardarExamen = function (exNuevo) {
      var c2 = Object.assign({}, c, { examenes: c.examenes.map(function (x) { return x.id === exNuevo.id ? exNuevo : x; }) });
      return guardar(c2, true);
    };
    var guardar = function (cOver, quedarse) {
      var c = (cOver && cOver.examenes) ? cOver : st[0];
      var fallar = function (m) { setErr(m); if (quedarse) return Promise.reject(new Error(m)); };
      if (!c.nombre.trim()) return fallar("Poné un nombre al material.");
      if (c.categoria === "cartera" && !c.cliente) return fallar("Elegí el cliente en Categoría.");
      if (c.categoria === "cartera" && !c.carteraNombre && carterasDeCliente(props.catalogo, c.cliente).length > 1) return fallar("Elegí la cartera de " + c.cliente + ".");
      for (var k = 0; k < c.examenes.length; k++) {
        var ex = c.examenes[k];
        if (!String(ex.nombre || "").trim()) return fallar("El examen " + (k + 1) + " no tiene nombre.");
        // Los inactivos se guardan como borrador (pueden no tener preguntas todavía).
        var mEx = ex.activo !== false ? errorExamen(ex, k) : "";
        if (mEx) return fallar(mEx + " (o desactivalo en la grilla para guardarlo como borrador)");
      }
      setGuardando(true); setErr("");
      var unica = carterasDeCliente(props.catalogo, c.cliente);
      var exs = c.examenes.map(limpiarExamen);
      var exsAct = exs.filter(function (x) { return x.activo; });
      var aGuardar = Object.assign({}, c, { examenes: exs, evaluacion: exsAct[0] || null });   // evaluacion = el primer activo, para la app anterior
      var pr = datos.guardar(conAudiencia(aGuardar.categoria === "cartera" && !aGuardar.carteraNombre && unica.length === 1 ? Object.assign({}, aGuardar, { carteraNombre: unica[0] }) : aGuardar));
      if (quedarse) return pr.then(function (d) {   // sigue en el editor; si era nuevo, ya tiene id
        setGuardando(false); setC(function (prev) { return Object.assign({}, prev, { id: d.id }); });
      }, function (e) { setGuardando(false); var m = "No se pudo guardar: " + errorTexto(e); setErr(m); throw new Error(m); });
      pr.then(props.onGuardado).catch(function (e) { setErr("No se pudo guardar: " + errorTexto(e)); setGuardando(false); });
    };

    var gestoresF = props.gestores.filter(function (g) { return !qG || norm((g.name || g.user) + " " + (g.legajo || "")).indexOf(norm(qG)) >= 0; });

    return <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <V2.Boton tipo="secundario" chico onClick={props.onCancelar}>← Volver</V2.Boton>
        <style>{".v2k-fila{cursor:pointer}.v2k-fila:hover td{background:#f3f6f1}.v2k-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
          + ".v2k-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center;font-size:15px}"
          + ".v2k-basurero:hover{color:#c0392b;background:#fbe9e7}.v2k-basurero:focus-visible{outline:2px solid #c0392b}"
          + ".v2k-lapiz:hover{color:#437540;background:#eef4ec}"}</style>
      </div>
      {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}

      <V2.Tarjeta titulo="Datos del material">
        <div style={{ display: "grid", gap: 10 }}>
          <V2.Campo etiqueta="Nombre"><input value={c.nombre} onChange={function (e) { set({ nombre: e.target.value }); }} placeholder="Ej: Guion Santander" style={V2.estiloInput} /></V2.Campo>
          <V2.Campo etiqueta="Descripción"><textarea value={c.descripcion} onChange={function (e) { set({ descripcion: e.target.value }); }} rows={2} style={Object.assign({}, V2.estiloInput, { resize: "vertical" })} /></V2.Campo>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
            <V2.Campo etiqueta="Tipo">
              <select value={c.tipo} onChange={function (e) { set({ tipo: e.target.value }); }} style={V2.estiloInput}>
                {TIPOS_MAT.map(function (a) { return <option key={a.v} value={a.v}>{a.label}</option>; })}
              </select>
            </V2.Campo>
            <V2.Campo etiqueta="Categoría"><SelectorCategoria material={c} catalogo={props.catalogo} onChange={set} /></V2.Campo>
            {c.id && !c.activo && <V2.Boton tipo="secundario" chico title="Este material está inactivo: los gestores no lo ven" onClick={function () { set({ activo: true }); }}>Inactivo · activar</V2.Boton>}
          </div>
        </div>
      </V2.Tarjeta>

      <V2.Tarjeta titulo="Material">
        <div onDragOver={function (e) { e.preventDefault(); setDrag(true); }} onDragLeave={function () { setDrag(false); }}
          onDrop={function (e) { e.preventDefault(); setDrag(false); if (e.dataTransfer.files && e.dataTransfer.files.length) agregarArchivos(e.dataTransfer.files); }}
          style={{ border: "2px dashed " + (drag ? V2.C.green : V2.C.border), background: drag ? V2.C.pale : V2.C.bg, borderRadius: 10, padding: "18px 14px", textAlign: "center", marginBottom: 10 }}>
          <div style={{ fontWeight: 600 }}>{subiendo ? ("⏳ Subiendo " + subiendo + "…") : "Arrastrá archivos acá (PDF, Word, Excel, PPT, video, audio, imagen)"}</div>
          <div className="v2-sub" style={{ marginTop: 6 }}>
            <label className="v2-btn v2-btn-primario v2-btn-chico" style={{ cursor: "pointer", display: "inline-block", marginRight: 10 }}>⬆ Subir documento
              <input type="file" multiple style={{ display: "none" }} onChange={function (e) { agregarArchivos(e.target.files); e.target.value = ""; }} /></label>
          </div>
        </div>
        {!c.materiales.length && <div className="v2-sub" style={{ textAlign: "center" }}>Todavía no hay documentos.</div>}
        {/* 09/12/2026: los documentos son una grilla; tocando la fila se ve el documento (audio, video e
            imagen acá mismo; PDF, Office y links en otra pestaña, porque la CSP no deja iframes propios). */}
        {c.materiales.length > 0 && <div className="v2-tabla-caja">
          <table className="v2-tabla v2-tarjetas">
            <thead><tr><th>Documentos</th><th style={{ width: 110 }}>Tipo</th><th style={{ width: 90 }}></th></tr></thead>
            <tbody>
              {c.materiales.map(function (m, j) {
                var abierto = viendo === m.id, editandoNom = renombrando === m.id;
                var ver = function () { if (!m.url || editandoNom) return; setViendo(abierto ? "" : m.id); };
                var parar = function (e) { e.stopPropagation(); };
                return <React.Fragment key={m.id}>
                  <tr className="v2k-fila" tabIndex={0} title={m.url ? (abierto ? "Tocá para cerrarlo" : "Tocá para verlo") : "Sin archivo"} style={{ background: abierto ? V2.C.pale : undefined }}
                    onClick={ver} onKeyDown={function (e) { if (e.key === "Enter" && e.target === e.currentTarget) ver(); }}>
                    <td><span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 17 }}>{ICONO_TIPO[m.tipo] || "📎"}</span>
                      {editandoNom
                        ? <input autoFocus aria-label={"Nombre del documento " + (j + 1)} value={m.titulo} onClick={parar} onChange={function (e) { setMat(j, { titulo: e.target.value }); }}
                          onBlur={function () { setRenombrando(""); }} onKeyDown={function (e) { parar(e); if (e.key === "Enter") setRenombrando(""); }} style={Object.assign({}, V2.estiloInput, { flex: 1 })} />
                        : <b style={{ fontWeight: 600 }}>{abierto ? "▾ " : ""}{m.titulo || "(sin nombre)"}</b>}
                      {!m.url && <span className="v2-sub" style={{ display: "inline" }}>sin archivo</span>}
                    </span></td>
                    <td data-label="Tipo">{m.link ? "Link" : (m.tipo || "—")}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={parar}>
                      <button type="button" className="v2k-basurero v2k-lapiz" title="Cambiar el nombre" aria-label={"Cambiar el nombre de " + m.titulo} onClick={function () { setRenombrando(editandoNom ? "" : m.id); }}>✎</button>
                      <button type="button" className="v2k-basurero" title="Quitar este documento" aria-label={"Quitar " + m.titulo} onClick={function () { if (abierto) setViendo(""); delMat(j); }}>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                  {abierto && <tr><td colSpan={3} style={{ padding: "0 10px 10px" }}><VisorDocumento m={m} /></td></tr>}
                </React.Fragment>;
              })}
            </tbody>
          </table>
        </div>}
      </V2.Tarjeta>

      <div ref={examenRef}><V2.Tarjeta titulo="Exámenes">
        <div className="v2-sub" style={{ marginBottom: 10 }}>
          Un material puede no tener examen, tener uno o varios; cada uno con su tipo. Los gestores ven y rinden solo los <b>activos</b>, con la nota mínima y los intentos de la grilla, y para completar el material tienen que aprobar todos los activos. Un examen nuevo arranca inactivo: creá las preguntas con IA, guardalas y activalo. Tocá un examen para ver y editar sus preguntas.
        </div>
        {c.examenes.length > 0 && <div className="v2-tabla-caja" style={{ marginBottom: 12 }}>
          <table className="v2-tabla v2-tarjetas">
            <thead><tr><th>Examen</th><th style={{ width: 150 }}>{cfgEx.escala === "100" ? "Nota mínima (10-100)" : "Nota mínima (1-10)"}</th><th style={{ width: 200 }}>Intentos</th><th style={{ width: 190 }}>Estado</th><th style={{ width: 48 }}></th></tr></thead>
            <tbody>
              {c.examenes.map(function (ex, k) {
                var activo = ex.activo !== false, abierto = exAbierto === ex.id, esc100 = cfgEx.escala === "100";
                var est = Object.assign({}, V2.estiloInput, { padding: "4px 6px", fontSize: 12.5 });
                var parar = function (e) { e.stopPropagation(); };
                return <React.Fragment key={ex.id}>
                  <tr className={activo ? "" : "v2-fila-sin"} style={{ cursor: "pointer", background: abierto ? V2.C.pale : undefined }} tabIndex={0} title="Tocá para ver y editar las preguntas"
                    onClick={function () { setExAbierto(abierto ? null : ex.id); }} onKeyDown={function (e) { if (e.key === "Enter") setExAbierto(abierto ? null : ex.id); }}>
                    <td><div style={{ fontWeight: 700 }}>{abierto ? "▾ " : "▸ "}{ex.nombre || ("Examen " + (k + 1))}</div>
                      <span className="v2-sub">{V2.nombreTipoExamen(ex.tipo)} · {ex.preguntas.length} pregunta(s){+ex.tiempoPregunta ? (" · ⏱ " + V2.textoTiempo(ex.tiempoPregunta)) : ""}</span></td>
                    <td data-label="Nota mínima" onClick={parar}>
                      <input key={ex.id + "-" + ex.notaMinima + "-" + cfgEx.escala} type="number" aria-label={"Nota mínima de " + ex.nombre} min={esc100 ? 10 : 1} max={esc100 ? 100 : 10} step={esc100 ? 5 : 0.5}
                        defaultValue={esc100 ? Math.round((+ex.notaMinima || cfgEx.notaMinima) * 10) : (+ex.notaMinima || cfgEx.notaMinima)}
                        onBlur={function (e) { var v = +e.target.value || 0; if (esc100) v = v / 10; v = Math.max(1, Math.min(10, v || cfgEx.notaMinima)); if (v !== +ex.notaMinima) cambiarExGrilla(k, { notaMinima: v }); }}
                        onKeyDown={function (e) { if (e.key === "Enter") e.target.blur(); }} style={Object.assign({}, est, { width: 80 })} /></td>
                    <td data-label="Intentos" onClick={parar}>
                      <select aria-label={"Intentos de " + ex.nombre} value={+ex.intentos || 0} onChange={function (e) { cambiarExGrilla(k, { intentos: +e.target.value || 0 }); }} style={est}>
                        <option value={0}>Config. general ({cfgEx.reintentos})</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20].map(function (n) { return <option key={n} value={n}>{n === 1 ? "1 intento" : (n + " intentos")}</option>; })}
                      </select></td>
                    <td data-label="Estado" onClick={parar}><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                      <V2.Chip color={activo ? V2.C.green : V2.C.muted}>{activo ? "Activo" : "Inactivo"}</V2.Chip>
                      <V2.Boton tipo={activo ? "secundario" : "primario"} chico onClick={function () { cambiarExGrilla(k, { activo: !activo }); }}>{activo ? "Desactivar" : "Activar"}</V2.Boton></span></td>
                    <td style={{ textAlign: "right" }} onClick={parar}>
                      <button type="button" className="v2k-basurero" title={"Quitar " + ex.nombre} aria-label={"Quitar " + ex.nombre} onClick={function () { setExBorrando(ex.id); }}>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                        </svg>
                      </button></td>
                  </tr>
                  {exBorrando === ex.id && <tr><td colSpan={5} style={{ padding: "0 10px 10px" }}>
                    <V2.Aviso tipo="alerta">¿Quitar “{ex.nombre || "este examen"}” y sus preguntas?{c.id ? " Se borra en el momento." : ""} Los intentos que ya rindieron quedan en el Seguimiento.{" "}
                      <V2.Boton tipo="peligro" chico onClick={function () { quitarExGrilla(k); }}>Sí, quitar</V2.Boton>{" "}
                      <V2.Boton tipo="secundario" chico onClick={function () { setExBorrando(null); }}>Cancelar</V2.Boton></V2.Aviso>
                  </td></tr>}
                  {errEx[ex.id] && <tr><td colSpan={5} style={{ padding: "0 10px 10px" }}><V2.Aviso tipo="error" onCerrar={function () { setErrEx(function (p) { var n = Object.assign({}, p); delete n[ex.id]; return n; }); }}>{errEx[ex.id]}</V2.Aviso></td></tr>}
                </React.Fragment>;
              })}
            </tbody>
          </table>
        </div>}
        {c.examenes.map(function (ex, k) {
          if (exAbierto !== ex.id) return null;
          return <EditorExamen key={ex.id} examen={ex} indice={k} cfg={cfgEx} material={c} onGuardarExamen={guardarExamen}
            onChange={function (nuevo) { setExamen(k, nuevo); }} onCerrar={function () { setExAbierto(null); }} />;
        })}
        <V2.Boton tipo="secundario" chico onClick={agregarExamen}>+ Agregar examen</V2.Boton>
      </V2.Tarjeta></div>

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", margin: "6px 0 30px" }}>
        <V2.Boton tipo="secundario" onClick={props.onCancelar}>Cancelar</V2.Boton>
        <V2.Boton onClick={guardar} disabled={guardando || !!subiendo}>{guardando ? "Guardando…" : "Guardar"}</V2.Boton>
      </div>
    </div>;
  }

  // ═══════════════════════════ Pantalla Cursos ═════════════════════════════════════════
  function PantallaCursos() {
    var stC = useState(null); var cursos = stC[0], setCursos = stC[1];
    var stG = useState([]); var gestores = stG[0], setGestores = stG[1];
    var stEd = useState(null); var editando = stEd[0], setEditando = stEd[1];
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stTi = useState("todos"); var fTipo = stTi[0], setFTipo = stTi[1];
    var stCa = useState("todas"); var fCat = stCa[0], setFCat = stCa[1];
    var stE = useState("todos"); var fEst = stE[0], setFEst = stE[1];
    var stBo = useState(null); var borrando = stBo[0], setBorrando = stBo[1];
    var stCat = useState([]); var catalogo = stCat[0], setCatalogo = stCat[1];   // [{cliente, carteras:[{crm,nombre}]}]
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stPlan = useState(false); var verPlan = stPlan[0], setVerPlan = stPlan[1];   // 14/12/2026: plan_ingreso.jsx
    var puedeEditar = V2.puede("capacitacion");

    var cargar = function () {
      datos.cursos().then(setCursos).catch(function (e) { setErr("No se pudieron cargar los cursos: " + errorTexto(e)); setCursos([]); });
    };
    useEffect(function () {
      cargar();
      datos.gestores().then(setGestores).catch(function () { setGestores([]); });
      V2.api(V2.config.api.catalogo, { accion: "clientes" }).then(function (d) { setCatalogo(d.clientes || []); }).catch(function () { setCatalogo([]); });
    }, []);

    var accion = function (p, okMsg) { p.then(cargar).catch(function (e) { setErr(okMsg + ": " + errorTexto(e)); }); };
    // Cambio en la grilla (tipo / categoría): se ve al instante y se guarda.
    var cambiarEnGrilla = function (c, patch) {
      var nuevo = conAudiencia(Object.assign({}, c, patch));
      setCursos(function (prev) { return (prev || []).map(function (x) { return x.id === c.id ? nuevo : x; }); });
      if (nuevo.categoria === "cartera" && (!nuevo.cliente || (!nuevo.carteraNombre && carterasDeCliente(catalogo, nuevo.cliente).length > 1))) return;   // se guarda cuando elija cliente y cartera
      datos.guardar(nuevo).catch(function (e) { setErr("No se pudo guardar “" + c.nombre + "”: " + errorTexto(e)); cargar(); });
    };

    if (verPlan && V2.PlanIngreso) return <V2.PlanIngreso onVolver={function () { setVerPlan(false); }} />;
    if (editando) return <EditorCurso curso={editando} gestores={gestores} catalogo={catalogo} onCancelar={function () { setEditando(null); }} onGuardado={function () { setEditando(null); cargar(); }} />;
    if (cursos === null) return <V2.Cargando texto="Cargando material…" />;

    var hoy = V2.hoy();
    var conVence = function (c) {
      var mats = materialesDe(c), venc = 0, pronto = 0;
      mats.forEach(function (m) { var e = estadoMaterial(m, hoy); if (e.estado === "vencido") venc++; else if (e.estado === "pronto") pronto++; });
      return { venc: venc, pronto: pronto };
    };
    var filtrados = cursos.filter(function (c) {
      if (q && norm(c.nombre + " " + (c.descripcion || "")).indexOf(norm(q)) < 0) return false;
      if (fTipo !== "todos" && tipoMat(c) !== fTipo) return false;
      if (fCat !== "todas" && (fCat === "general" ? categoriaMat(c) !== "general" : clienteMat(c) !== fCat)) return false;
      return true;
    });
    var clientesFiltro = []; cursos.forEach(function (c) { var x = clienteMat(c); if (categoriaMat(c) === "cartera" && x && clientesFiltro.indexOf(x) < 0) clientesFiltro.push(x); });
    var abrir = function (c) { setErr(""); setEditando(c); };

    return <div>
      <style>{".v2k-fila{cursor:pointer}.v2k-fila:hover td{background:#f3f6f1}.v2k-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
        + ".v2k-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
        + ".v2k-basurero:hover{color:#c0392b;background:#fbe9e7}.v2k-basurero:focus-visible{outline:2px solid #c0392b}"}</style>
      {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
      <div className="v2-tarjeta" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <V2.Campo etiqueta="Buscar"><input value={q} onChange={function (e) { setQ(e.target.value); }} placeholder="Nombre del material" style={V2.estiloInput} /></V2.Campo>
        <V2.Campo etiqueta="Tipo">
          <select value={fTipo} onChange={function (e) { setFTipo(e.target.value); }} style={V2.estiloInput}>
            <option value="todos">Todos</option>
            {TIPOS_MAT.map(function (a) { return <option key={a.v} value={a.v}>{a.label}</option>; })}
          </select>
        </V2.Campo>
        <V2.Campo etiqueta="Categoría">
          <select value={fCat} onChange={function (e) { setFCat(e.target.value); }} style={V2.estiloInput}>
            <option value="todas">Todas</option>
            <option value="general">General</option>
            {clientesFiltro.map(function (x) { return <option key={x} value={x}>{x}</option>; })}
          </select>
        </V2.Campo>
        <span className="v2-sub">{filtrados.length} material(es) · tocá una fila para verla o editarla</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {V2.PlanIngreso && <V2.Boton tipo="secundario" onClick={function () { setVerPlan(true); }}>📋 Plan de ingreso de gestores</V2.Boton>}
          {puedeEditar && <V2.Boton onClick={function () { abrir({}); }}>+ Nuevo material</V2.Boton>}
        </span>
      </div>
      <div className="v2-sub" style={{ margin: "0 0 10px" }}>Los gestores ven este material al entrar con su usuario y contraseña (y en la versión anterior): lo ven si es General o de su cliente y cartera.</div>

      {!filtrados.length ? <V2.Tarjeta><div className="v2-sub" style={{ textAlign: "center", padding: 16 }}>{cursos.length ? "Ningún material coincide con el filtro." : "Todavía no hay material. Creá el primero con “+ Nuevo material”."}</div></V2.Tarjeta>
        : <div className="v2-tabla-caja">
          <table className="v2-tabla v2-tarjetas">
            <thead><tr><th>Material</th><th style={{ width: 130 }}>Tipo</th><th style={{ width: 330 }}>Categoría</th><th style={{ width: 80 }}>Archivos</th><th style={{ width: 200 }}>Examen</th><th style={{ width: 48 }}></th></tr></thead>
            <tbody>
              {filtrados.map(function (c) {
                var mats = materialesDe(c);
                return <React.Fragment key={c.id}>
                  <tr className="v2k-fila" tabIndex={0} role="button" aria-label={"Abrir " + c.nombre} style={c.activo ? {} : { opacity: 0.6 }}
                    onClick={function () { abrir(c); }} onKeyDown={function (e) { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrir(c); } }}>
                    <td><div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 360 }} title={c.activo ? c.nombre : (c.nombre + " · Inactivo: los gestores no lo ven")}>{c.nombre}</div></td>
                    <td data-label="Tipo" onClick={function (e) { e.stopPropagation(); }}>
                      {puedeEditar ? <select aria-label={"Tipo de " + c.nombre} value={tipoMat(c)} onChange={function (e) { cambiarEnGrilla(c, { tipo: e.target.value }); }} onKeyDown={function (e) { e.stopPropagation(); }}
                        style={Object.assign({}, V2.estiloInput, { padding: "4px 6px", fontSize: 12.5 })}>
                        {TIPOS_MAT.map(function (a) { return <option key={a.v} value={a.v}>{a.label}</option>; })}
                      </select> : (tipoMat(c) === "inicial" ? "Inicial" : "Constante")}
                    </td>
                    <td data-label="Categoría">
                      {puedeEditar ? <SelectorCategoria material={c} catalogo={catalogo} compacto onChange={function (patch) { cambiarEnGrilla(c, patch); }} /> : textoCategoria(c)}
                      {categoriaMat(c) === "cartera" && (!clienteMat(c) || (!carteraMat(c) && carterasDeCliente(catalogo, clienteMat(c)).length > 1)) && <span style={{ display: "block", fontSize: 11, color: V2.C.warn, marginTop: 2 }}>{!clienteMat(c) ? "Elegí el cliente" : "Elegí la cartera"} para que se guarde</span>}
                    </td>
                    <td data-label="Archivos" className="v2-num">{mats.length}</td>
                    <td data-label="Examen" style={{ whiteSpace: "nowrap" }}>{(function () { var exs = V2.examenesDe(c);
                      if (!exs.length) return <span className="v2-sub" style={{ display: "inline" }}>No</span>;
                      var detalle = exs.map(function (x) { return x.nombre + ": " + V2.nombreTipoExamen(x.tipo) + " (" + x.preguntas.length + " preg.)"; }).join(" · ");
                      return <V2.Chip color={V2.C.ok} title={detalle}>{exs.length === 1 ? (CORTO_EXAMEN[exs[0].tipo] + " · " + exs[0].preguntas.length + " preg.") : (exs.length + " exámenes")}</V2.Chip>; })()}</td>
                    <td style={{ textAlign: "right" }}>
                      {puedeEditar && <button type="button" className="v2k-basurero" title={"Borrar " + c.nombre} aria-label={"Borrar " + c.nombre}
                        onClick={function (e) { e.stopPropagation(); setBorrando(c.id); }} onKeyDown={function (e) { e.stopPropagation(); }}>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                        </svg>
                      </button>}
                    </td>
                  </tr>
                  {borrando === c.id && <tr><td colSpan={6} style={{ padding: "0 10px 10px" }}>
                    <V2.Aviso tipo="alerta">
                      ¿Borrar “{c.nombre}”? No se puede deshacer y los gestores dejan de verlo.{" "}
                      <V2.Boton tipo="peligro" chico onClick={function () { setBorrando(null); accion(datos.borrar(c.id), "No se pudo borrar"); }}>Sí, borrar</V2.Boton>{" "}
                      <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(null); }}>Cancelar</V2.Boton>
                    </V2.Aviso>
                  </td></tr>}
                </React.Fragment>;
              })}
            </tbody>
          </table>
        </div>}
    </div>;
  }

  // ═══════════════════════════ Pantalla Seguimiento ════════════════════════════════════
  function PantallaSeguimiento() {
    var cfgSeg = V2.useConfigExamen();
    var stTab = useState("equipo"); var tab = stTab[0], setTab = stTab[1];
    var stD = useState(null); var d = stD[0], setD = stD[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stCart = useState("todas"); var fCart = stCart[0], setFCart = stCart[1];
    var stRol = useState("todos"); var fRol = stRol[0], setFRol = stRol[1];
    var stEst = useState("todos"); var fEst = stEst[0], setFEst = stEst[1];
    var stDet = useState(null); var detalle = stDet[0], setDetalle = stDet[1];
    var stTE = useState("todos"); var fTipoEx = stTE[0], setFTipoEx = stTE[1];
    var stVI = useState(null); var verIntento = stVI[0], setVerIntento = stVI[1];   // intento abierto en el historial

    useEffect(function () {
      Promise.all([datos.cursos(), datos.gestores(), datos.progresos(), datos.intentos()]).then(function (r) {
        setD({ cursos: r[0], gestores: r[1], prog: r[2], intentos: r[3] });
      }).catch(function (e) { setErr("No se pudo cargar el seguimiento: " + errorTexto(e)); setD({ cursos: [], gestores: [], prog: {}, intentos: [] }); });
    }, []);
    if (d === null) return <V2.Cargando texto="Cargando seguimiento…" />;

    var carteras = d.gestores.map(function (u) { return u.cliente || u.cartera; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).sort();
    var filas = d.gestores.map(function (u) {
      var prog = d.prog[u.uid] || { cursos: {} };
      var mis = d.cursos.filter(function (c) { return cursoVisible(c, u); });
      var est = mis.map(function (c) { return progresoCurso(c, prog); });
      var completos = est.filter(function (e) { return e.completo; }).length;
      var vistM = est.reduce(function (a, e) { return a + e.vistos; }, 0), totM = est.reduce(function (a, e) { return a + e.total; }, 0);
      return {
        u: u, mis: mis, total: est.length, completos: completos,
        pct: totM ? Math.round(vistM / totM * 100) : (est.length && completos === est.length ? 100 : 0),
        seg: est.reduce(function (a, e) { return a + e.segundos; }, 0),
        sospechoso: est.some(function (e) { return e.sospechoso; }),
        examTotal: mis.filter(function (c) { return V2.examenesActivos(c).length; }).length,
        examOk: mis.filter(function (c, i) { return V2.examenesActivos(c).length && est[i].examOk; }).length,
        estado: est.length && completos === est.length ? "completo" : "pendiente"
      };
    });
    var filasF = filas.filter(function (f) {
      if (q && norm((f.u.name || f.u.user) + " " + (f.u.legajo || "")).indexOf(norm(q)) < 0) return false;
      if (fCart !== "todas" && String(f.u.cliente || f.u.cartera) !== fCart) return false;
      if (fRol === "nuevos" && f.u.role !== "ingreso") return false;
      if (fRol === "continuos" && f.u.role !== "gestor") return false;
      if (fEst === "completos" && f.estado !== "completo") return false;
      if (fEst === "pendientes" && f.estado !== "pendiente") return false;
      if (fEst === "sospechosos" && !f.sospechoso) return false;
      return true;
    }).sort(function (a, b) { return a.pct - b.pct; });
    var intF = d.intentos.filter(function (it) {
      if (q && norm((it.gestorNombre || "") + " " + (it.legajo || "") + " " + (it.cursoNombre || "") + " " + (it.examenNombre || "")).indexOf(norm(q)) < 0) return false;
      if (fTipoEx !== "todos" && (it.tipo || "multiple") !== fTipoEx) return false;
      if (fEst === "aprobados" && it.estado !== "aprobado") return false;
      if (fEst === "reprobados" && it.estado !== "reprobado") return false;
      return true;
    });

    var exportar = function () {
      var rows = filasF.map(function (f) {
        return { Gestor: f.u.name || f.u.user, Legajo: f.u.legajo || "", Cartera: f.u.cliente || f.u.cartera || "", Rol: f.u.role, "Cursos completos": f.completos + "/" + f.total, "% avance": f.pct, Tiempo: fmtSeg(f.seg), "Exámenes aprobados": f.examOk + "/" + f.examTotal, Alerta: f.sospechoso ? "Revisar tiempos" : "" };
      });
      var ws = XLSX.utils.json_to_sheet(rows), wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Seguimiento");
      XLSX.writeFile(wb, "seguimiento-capacitacion-" + V2.hoy() + ".xlsx");
    };
    var promedioEquipo = filas.length ? Math.round(filas.reduce(function (a, f) { return a + f.pct; }, 0) / filas.length) : 0;

    return <div>
      {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <V2.Boton tipo={tab === "equipo" ? "primario" : "secundario"} chico onClick={function () { setTab("equipo"); setFEst("todos"); }}>Equipo</V2.Boton>
        <V2.Boton tipo={tab === "historial" ? "primario" : "secundario"} chico onClick={function () { setTab("historial"); setFEst("todos"); }}>Historial de exámenes</V2.Boton>
        {tab === "equipo" && <span className="v2-sub" style={{ alignSelf: "center" }}>Avance promedio del equipo: <b>{promedioEquipo}%</b> · {filas.filter(function (f) { return f.estado === "completo"; }).length}/{filas.length} al día</span>}
      </div>
      <div className="v2-tarjeta" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <V2.Campo etiqueta="Buscar"><input value={q} onChange={function (e) { setQ(e.target.value); }} placeholder={tab === "equipo" ? "Gestor o legajo" : "Gestor, legajo o material"} style={V2.estiloInput} /></V2.Campo>
        {tab === "equipo" && <V2.Campo etiqueta="Cartera">
          <select value={fCart} onChange={function (e) { setFCart(e.target.value); }} style={V2.estiloInput}>
            <option value="todas">Todas</option>{carteras.map(function (x) { return <option key={x} value={x}>{x}</option>; })}
          </select></V2.Campo>}
        {tab === "equipo" && <V2.Campo etiqueta="Tipo">
          <select value={fRol} onChange={function (e) { setFRol(e.target.value); }} style={V2.estiloInput}>
            <option value="todos">Todos</option><option value="nuevos">Nuevos (inducción)</option><option value="continuos">En actividad</option>
          </select></V2.Campo>}
        {tab === "historial" && <V2.Campo etiqueta="Tipo de examen">
          <select value={fTipoEx} onChange={function (e) { setFTipoEx(e.target.value); }} style={V2.estiloInput}>
            <option value="todos">Todos</option>
            {V2.TIPOS_EXAMEN.map(function (t) { return <option key={t.id} value={t.id}>{t.nombre}</option>; })}
          </select></V2.Campo>}
        <V2.Campo etiqueta="Estado">
          <select value={fEst} onChange={function (e) { setFEst(e.target.value); }} style={V2.estiloInput}>
            <option value="todos">Todos</option>
            {tab === "equipo" ? [<option key="c" value="completos">Al día</option>, <option key="p" value="pendientes">Pendientes</option>, <option key="s" value="sospechosos">A revisar (vio material en menos de 15 s)</option>]
              : [<option key="a" value="aprobados">Aprobados</option>, <option key="r" value="reprobados">Reprobados</option>]}
          </select></V2.Campo>
        {tab === "equipo" && <span style={{ marginLeft: "auto" }}><V2.Boton tipo="secundario" chico disabled={!filasF.length} onClick={exportar}>⬇ Excel</V2.Boton></span>}
      </div>

      {tab === "equipo" && <V2.Tarjeta>
        <div className="v2-tabla-caja"><table className="v2-tabla v2-tarjetas">
          <thead><tr><th>Gestor</th><th>Cartera</th><th>Avance</th><th>Tiempo</th><th>Exámenes</th><th></th></tr></thead>
          <tbody>
            {filasF.map(function (f) {
              var abierto = detalle === f.u.uid;
              return <React.Fragment key={f.u.uid}>
                <tr>
                  <td style={{ fontWeight: 600 }}>{f.u.name || f.u.user}
                    {f.u.role === "ingreso" && <V2.Chip color={V2.C.info}>nuevo</V2.Chip>}
                    {f.sospechoso && <span title="Marcó material como visto en menos de 15 segundos" style={{ color: V2.C.warn }}> ⚠</span>}
                    <span className="v2-sub">{f.u.legajo || ""}</span></td>
                  <td data-label="Cartera">{f.u.cliente || f.u.cartera || "—"}</td>
                  <td data-label="Avance" style={{ minWidth: 140 }}><div style={{ display: "flex", gap: 8, alignItems: "center" }}><div style={{ flex: 1 }}><Barra pct={f.pct} /></div><span className="v2-sub v2-num">{f.completos}/{f.total}</span></div></td>
                  <td data-label="Tiempo" className="v2-num">{fmtSeg(f.seg)}</td>
                  <td data-label="Exámenes" className="v2-num">{f.examTotal ? (f.examOk + "/" + f.examTotal) : "—"}</td>
                  <td style={{ whiteSpace: "nowrap" }}><V2.Boton tipo="link" chico onClick={function () { setDetalle(abierto ? null : f.u.uid); }}>{abierto ? "Cerrar" : "Ver cursos"}</V2.Boton>
                    {" · "}<V2.Boton tipo="link" chico title="Ver los exámenes que rindió, con sus respuestas" onClick={function () { setTab("historial"); setFEst("todos"); setFTipoEx("todos"); setQ(f.u.legajo || f.u.name || f.u.user || ""); }}>Ver exámenes</V2.Boton></td>
                </tr>
                {abierto && <tr><td colSpan={6} style={{ background: V2.C.bg, padding: "6px 12px 10px" }}>
                  {!f.mis.length && <span className="v2-sub">No tiene cursos asignados.</span>}
                  {f.mis.map(function (c) {
                    var e = progresoCurso(c, d.prog[f.u.uid] || { cursos: {} });
                    return <div key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "6px 0", borderBottom: "1px solid " + V2.C.border, fontSize: 13, flexWrap: "wrap" }}>
                      <span style={{ flex: "1 1 200px" }}>{audInfo(c.audiencia).icon} {c.nombre}</span>
                      <span className="v2-sub">{e.vistos}/{e.total} vistos</span>
                      <span style={{ width: 90 }}><Barra pct={e.pct} /></span>
                      {e.examenes > 1 && <V2.Chip color={e.examOk ? V2.C.green : V2.C.muted}>{e.examenesAprobados}/{e.examenes} exámenes aprobados</V2.Chip>}
                      {e.examenes === 1 && <V2.Chip color={e.examOk ? V2.C.green : V2.C.muted}>{e.examen ? ("nota " + V2.textoNota(e.examen.mejorNota || 0, cfgSeg)) : "sin rendir"}</V2.Chip>}
                      {e.completo && <V2.Chip color={V2.C.green}>✓ completo</V2.Chip>}
                    </div>;
                  })}
                </td></tr>}
              </React.Fragment>;
            })}
            {!filasF.length && <tr><td colSpan={6} className="v2-sub" style={{ padding: 18, textAlign: "center" }}>Sin gestores para el filtro.</td></tr>}
          </tbody>
        </table></div>
      </V2.Tarjeta>}

      {tab === "historial" && <V2.Tarjeta>
        <div className="v2-sub" style={{ marginBottom: 8 }}>{intF.length} examen(es) rendido(s). Tocá uno para ver las respuestas del gestor, escuchar sus audios y leer la corrección de la IA.</div>
        <div className="v2-tabla-caja"><table className="v2-tabla v2-tarjetas">
          <thead><tr><th>Fecha</th><th>Hora</th><th>Gestor</th><th>Material · examen</th><th>Tipo de examen</th><th>Nota</th><th>Intento</th><th>Resultado</th></tr></thead>
          <tbody>
            {intF.map(function (it, i) {
              var ok = it.estado === "aprobado", niv = V2.nivelNotaExamen(it.nota, cfgSeg);
              var abrir = function () { setVerIntento(it); };
              return <tr key={it._id || i} className="v2k-fila" tabIndex={0} style={{ whiteSpace: "nowrap" }} onClick={abrir} onKeyDown={function (e) { if (e.key === "Enter") abrir(); }}>
                <td data-label="Fecha" className="v2-num">{fechaHoraTexto(it).fecha}</td>
                <td data-label="Hora" className="v2-num">{fechaHoraTexto(it).hora}</td>
                <td style={{ fontWeight: 600 }}>{it.gestorNombre} <span className="v2-sub" style={{ display: "inline" }}>{it.legajo || ""}</span></td>
                <td data-label="Material">{it.cursoNombre}{it.examenNombre && it.examenNombre !== "Examen" ? (" · " + it.examenNombre) : ""}</td>
                <td data-label="Tipo">{CORTO_EXAMEN[it.tipo || "multiple"] || V2.nombreTipoExamen(it.tipo)}</td>
                <td data-label="Nota" className="v2-num"><b style={{ color: ok ? V2.C.ok : V2.C.danger }}>{V2.textoNota(it.nota, cfgSeg)}</b></td>
                <td data-label="Intento" className="v2-num">#{it.intento}</td>
                <td data-label="Resultado">{niv && !/aprobad/i.test(niv.nombre) ? <V2.Chip color={niv.color}>{niv.nombre}</V2.Chip> : <V2.Chip color={ok ? V2.C.ok : V2.C.danger}>{ok ? "Aprobado" : "No aprobado"}</V2.Chip>}{it.respuestas && it.respuestas.length ? <span style={{ marginLeft: 8, fontSize: 12.5, color: V2.C.green, fontWeight: 600 }}>ver respuestas ›</span> : null}</td>
              </tr>;
            })}
            {!intF.length && <tr><td colSpan={8} className="v2-sub" style={{ padding: 18, textAlign: "center" }}>Sin exámenes rendidos.</td></tr>}
          </tbody>
        </table></div>
      </V2.Tarjeta>}

      {verIntento && <V2.Modal titulo={verIntento.gestorNombre + " · " + verIntento.cursoNombre + (verIntento.examenNombre && verIntento.examenNombre !== "Examen" ? (" · " + verIntento.examenNombre) : "")} onCerrar={function () { setVerIntento(null); }} ancho={760}>
        {(function () {
          var it = verIntento, ok = it.estado === "aprobado", niv = V2.nivelNotaExamen(it.nota, cfgSeg), fh = fechaHoraTexto(it);
          return <div>
            <div style={{ textAlign: "center", paddingBottom: 12 }}>
              <div style={{ fontSize: 32, fontWeight: 800, color: ok ? V2.C.green : V2.C.danger }}>{V2.textoNota(it.nota, cfgSeg)}</div>
              <div style={{ marginTop: 4 }}>{niv && <V2.Chip color={niv.color}>{niv.nombre}</V2.Chip>} {!(niv && /aprobad/i.test(niv.nombre)) && <V2.Chip color={ok ? V2.C.green : V2.C.danger}>{ok ? "Aprobado" : "No aprobado"}</V2.Chip>}</div>
              <div className="v2-sub" style={{ marginTop: 6 }}>{fh.fecha}{fh.hora !== "—" ? (" " + fh.hora) : ""} · {V2.nombreTipoExamen(it.tipo || "multiple")} · intento #{it.intento}{it.legajo ? (" · legajo " + it.legajo) : ""}
                {(it.tipo || "multiple") === "multiple" && it.total ? (" · " + (it.correctas || 0) + " de " + it.total + " correctas") : ""}{it.noContestadas ? (" · " + it.noContestadas + " sin contestar" + (it.tiempoPregunta ? " (tiempo: " + V2.textoTiempo(it.tiempoPregunta) + " por pregunta)" : "")) : ""}{it.corregidoPor === "ia" ? " · corregido con IA" : ""}</div>
              {it.comentarioGeneral && <div style={{ marginTop: 8, fontSize: 13.5 }}>{it.comentarioGeneral}</div>}
            </div>
            {it.respuestas && it.respuestas.length && V2.DetalleRespuestasExamen
              ? <V2.DetalleRespuestasExamen respuestas={it.respuestas} tipo={it.tipo} supervisor />
              : <div className="v2-sub" style={{ borderTop: "1px solid " + V2.C.border, paddingTop: 10 }}>{(it.tipo || "multiple") === "multiple" ? "Multiple choice: se guarda la nota y la cantidad de respuestas correctas, no cada respuesta elegida." : "Este intento no tiene las respuestas guardadas."}</div>}
            <div style={{ textAlign: "right", marginTop: 12 }}><V2.Boton onClick={function () { setVerIntento(null); }}>Cerrar</V2.Boton></div>
          </div>;
        })()}
      </V2.Modal>}
    </div>;
  }

  V2.registrar({ id: "cap-cursos", titulo: "Material", grupo: "Capacitación", icono: "📚", orden: 1, componente: PantallaCursos });
  V2.registrar({ id: "cap-seguimiento", titulo: "Seguimiento", grupo: "Capacitación", icono: "📊", orden: 2, componente: PantallaSeguimiento });
  V2._capacitacion = { estadoMaterial: estadoMaterial, progresoCurso: progresoCurso, cursoVisible: cursoVisible,   // también los usa mi_capacitacion.jsx
    materialesDe: materialesDe, tipoMat: tipoMat, textoCategoria: textoCategoria, tipoDe: tipoDe, ICONO_TIPO: ICONO_TIPO, fmtSeg: fmtSeg, COL: COL };   // para probar desde la consola
})();
