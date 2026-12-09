// ═══════════════════════════════════════════════════════════════════════════════════════
// CAPACITACIÓN DEL GESTOR (08/12/2026). Lo que ve un gestor que entra a la v2 con usuario y
// contraseña (perfil en `usuarios`, role gestor | ingreso; ver resolverPerfil en app.jsx):
//   · Material: el material activo que le corresponde (inicial y constante; categoría General o su
//     cliente y cartera — V2._capacitacion.cursoVisible). Abre cada archivo con un visor que mide el
//     tiempo y lo marca visto en cap2_progreso/<uid> (mismo formato que capacitacion.html).
//   · Seguimiento: sus exámenes con fecha, hora y nota (cap2_intentos where uid ==) y "Nuevo examen"
//     para elegir entre los exámenes de su material.
// Un material puede tener 0, 1 o varios exámenes (V2.examenesDe). Cada uno se rinde según su tipo:
//   · multiple choice → se corrige acá con la regla de Configuración → Corrección y notas de examen;
//   · a desarrollar → el gestor escribe; · respuesta en audio → graba cada respuesta (MediaRecorder).
//   Estos dos los corrige la IA en el server: ../corregir_examen.php (Whisper para los audios + Claude).
// Requiere que las reglas de Firestore dejen al gestor leer cap2_cursos y cap2_config, leer y escribir
// SU cap2_progreso/<uid> y crear/leer SUS cap2_intentos (lo mismo que ya hace capacitacion.html,
// más leer los intentos propios).
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var K = function () { return V2._capacitacion; };   // helpers de capacitacion.jsx (cargado antes)
  var MIN_SEG = 15;   // segundos mínimos en pantalla para marcar visto (igual que la app anterior)
  var URL_CORREGIR = "../corregir_examen.php";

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
  function mmss(s) { s = Math.max(0, Math.round(+s || 0)); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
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
    registrarIntento: function (it) { return V2.db.collection(K().COL.intentos).doc(it.uid + "__" + it.cursoId + "__" + it.examenId + "__" + it.intento).set(it); }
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

  // ── Estado de un examen para el gestor ─────────────────────────────────────────────────
  function progresoCursoDe(prog, curso) { return (prog && prog.cursos && prog.cursos[curso.id]) || {}; }
  function estadoExamen(curso, ex, i, prog, cfg) {
    var x = V2.progresoExamen(progresoCursoDe(prog, curso), ex, i), usados = (x && x.intentos) || 0, max = V2.intentosExamen(ex, cfg);
    if (x && x.aprobado) return { rendible: false, aprobado: true, texto: "Aprobado · " + V2.textoNota(x.mejorNota || 0, cfg), usados: usados };
    if (usados >= max) return { rendible: false, sinIntentos: true, texto: "Sin intentos (" + usados + "/" + max + ")", usados: usados };
    return { rendible: true, texto: x ? ("Mejor nota " + V2.textoNota(x.mejorNota || 0, cfg) + " · " + usados + "/" + max + " intentos") : "Sin rendir", usados: usados };
  }
  // Todos los exámenes de una lista de materiales: [{curso, ex, i}]
  function paresExamen(cursos) {
    var out = [];
    (cursos || []).forEach(function (c) { V2.examenesActivos(c).forEach(function (ex, i) { out.push({ curso: c, ex: ex, i: i }); }); });
    return out;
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

  // ── Grabador de una respuesta en audio (MediaRecorder) ─────────────────────────────────
  function tipoGrabacion() {
    var op = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
    for (var i = 0; i < op.length; i++) if (MediaRecorder.isTypeSupported(op[i])) return op[i];
    return "";
  }
  function extDeMime(m) { m = String(m || ""); return /ogg/.test(m) ? "ogg" : /mp4|m4a|aac/.test(m) ? "m4a" : /wav/.test(m) ? "wav" : /mpeg|mp3/.test(m) ? "mp3" : "webm"; }
  function Grabador(props) { // {maxSeg, valor: {blob, seg}|null, onChange(valor|null), deshabilitado, cortar, onEstado(estado)}
    var stE = useState("listo"); var estado = stE[0], setEstado = stE[1];     // listo | pidiendo | grabando
    var stS = useState(0); var seg = stS[0], setSeg = stS[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var ref = useRef({});
    var limpiar = function () {
      var r = ref.current;
      if (r.timer) clearInterval(r.timer);
      if (r.stream) r.stream.getTracks().forEach(function (t) { t.stop(); });
      r.timer = null; r.stream = null;
    };
    useEffect(function () { return function () { var r = ref.current; if (r.rec && r.rec.state === "recording") { r.descartar = true; try { r.rec.stop(); } catch (e) {} } limpiar(); }; }, []);
    var detener = function () { var r = ref.current; if (r.rec && r.rec.state === "recording") r.rec.stop(); };
    // Avisa si está grabando (el examen con tiempo espera a que termine) y corta cuando se lo piden.
    useEffect(function () { if (props.onEstado) props.onEstado(estado); }, [estado]);
    useEffect(function () { if (props.cortar) detener(); }, [props.cortar]);
    var iniciar = function () {
      setErr("");
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") { setErr("Este navegador no permite grabar audio. Probá con Chrome o Edge actualizados."); return; }
      setEstado("pidiendo");
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var mime = tipoGrabacion(), r = ref.current, partes = [];
        var rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        r.stream = stream; r.rec = rec; r.seg = 0; r.descartar = false;
        rec.ondataavailable = function (e) { if (e.data && e.data.size) partes.push(e.data); };
        rec.onstop = function () {
          var dur = r.seg; limpiar(); setEstado("listo");
          if (r.descartar) return;
          var blob = new Blob(partes, { type: rec.mimeType || mime || "audio/webm" });
          if (blob.size < 1000 || dur < 1) { setErr("La grabación quedó vacía. Revisá el micrófono y volvé a grabar."); if (props.onVacia) props.onVacia(); return; }
          props.onChange({ blob: blob, seg: dur });
        };
        rec.start(1000);
        setSeg(0); setEstado("grabando");
        r.timer = setInterval(function () {
          r.seg += 1; setSeg(r.seg);
          if (r.seg >= props.maxSeg) detener();
        }, 1000);
      }).catch(function (e) {
        setEstado("listo");
        var n = (e && e.name) || "";
        setErr(n === "NotAllowedError" ? "No diste permiso para usar el micrófono. Habilitalo en el candado de la barra de direcciones y volvé a intentar."
          : n === "NotFoundError" ? "No se encontró ningún micrófono conectado." : ("No se pudo usar el micrófono (" + ((e && e.message) || n || "error") + ")."));
      });
    };
    var v = props.valor;
    return <div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {estado === "grabando" && <>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: V2.C.danger, fontWeight: 700 }}><span style={{ width: 10, height: 10, borderRadius: 5, background: V2.C.danger, display: "inline-block" }} />Grabando {mmss(seg)} / {mmss(props.maxSeg)}</span>
          <V2.Boton chico onClick={detener}>■ Terminar</V2.Boton>
        </>}
        {estado === "pidiendo" && <span className="v2-sub" style={{ display: "inline" }}>Pidiendo permiso para usar el micrófono…</span>}
        {estado === "listo" && !v && <V2.Boton chico disabled={props.deshabilitado} onClick={iniciar}>● Grabar respuesta</V2.Boton>}
        {estado === "listo" && v && <>
          <V2.Chip color={V2.C.green}>✓ Respuesta grabada · {mmss(v.seg)}</V2.Chip>
          <V2.Boton tipo="secundario" chico disabled={props.deshabilitado} onClick={function () { props.onChange(null); iniciar(); }}>Volver a grabar</V2.Boton>
        </>}
        {estado === "listo" && !v && <span className="v2-sub" style={{ display: "inline" }}>Hasta {mmss(props.maxSeg)} minutos. Se corta sola al llegar al máximo.</span>}
      </div>
      {err && <div style={{ color: V2.C.danger, fontSize: 13, marginTop: 6 }}>{err}</div>}
    </div>;
  }

  // ── Corrección con IA (a desarrollar / audio) ─────────────────────────────────────────
  function corregirConIA(curso, ex, resp, cfg) {
    var fd = new FormData();
    fd.append("datos", JSON.stringify({
      tipo: ex.tipo, material: curso.nombre, examen: ex.nombre, prompt: cfg.tipos[ex.tipo].prompt, promptExtra: ex.promptExtra || "",
      preguntas: ex.preguntas.map(function (p, i) { return { preg: p.preg, esperada: p.esperada || "", respuesta: ex.tipo === "desarrollo" ? (resp[i] || "") : "" }; })
    }));
    if (ex.tipo === "audio") ex.preguntas.forEach(function (p, i) { var v = resp[i]; fd.append("audio" + i, v.blob, "respuesta" + (i + 1) + "." + extDeMime(v.blob.type)); });
    return fetch(URL_CORREGIR, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
      return r.json().catch(function () { return { error: "El servidor no devolvió una respuesta válida (HTTP " + r.status + ")." }; }).then(function (j) {
        if (!r.ok || j.error || !j.ok) throw new Error(j.error || ("Error " + r.status));
        return j;
      });
    });
  }

  // ── Rendir un examen (los 3 tipos) ─────────────────────────────────────────────────────
  function ModalExamen(props) { // {curso, examen, indice, intento, cfg, onCerrar, onResultado(r) → Promise}
    var c = props.curso, ex = props.examen, cfg = props.cfg, tipo = ex.tipo;
    var preguntas = ex.preguntas || [];
    var notaMin = ex.notaMinima || cfg.notaMinima;
    var tp = Math.max(0, Math.round(+ex.tiempoPregunta || 0));      // segundos por pregunta (0 = sin límite)
    var maxGrab = tp ? Math.min(cfg.tipos.audio.maxSegundos, tp) : cfg.tipos.audio.maxSegundos;
    var stR = useState({}); var resp = stR[0], setResp = stR[1];
    var stE = useState(null); var res = stE[0], setRes = stE[1];
    var stG = useState(""); var enviando = stG[0], setEnviando = stG[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    // Con tiempo: de a una pregunta, cuenta regresiva y sin volver atrás.
    var stEmp = useState(false); var empezado = stEmp[0], setEmpezado = stEmp[1];
    var stAc = useState(0); var actual = stAc[0], setActual = stAc[1];
    var stRe = useState(tp); var restante = stRe[0], setRestante = stRe[1];
    var stNC = useState({}); var noCont = stNC[0], setNoCont = stNC[1];          // {i: true} preguntas no contestadas
    var stGr = useState("listo"); var estGrab = stGr[0], setEstGrab = stGr[1];
    var stCo = useState(false); var cortando = stCo[0], setCortando = stCo[1];   // se terminó el tiempo mientras grababa
    var contestaCon = function (r, i) { var v = r[i]; return tipo === "multiple" ? v !== undefined : tipo === "desarrollo" ? !!String(v || "").trim() : !!v; };
    var contesta = function (i) { return contestaCon(resp, i); };
    var faltan = preguntas.filter(function (p, i) { return !contesta(i); }).length;
    var setR = function (i, v) { setResp(function (r0) { var n = Object.assign({}, r0); if (v === null) delete n[i]; else n[i] = v; return n; }); };
    var cerrar = function () { if (!enviando) props.onCerrar(); };

    var enviar = function (respFinal, ncFinal) {
      var rr = respFinal || resp, nc = ncFinal || noCont;
      setErr("");
      // Las no contestadas no se mandan a corregir: cuentan 0.
      var idxs = preguntas.map(function (p, i) { return i; }).filter(function (i) { return contestaCon(rr, i); });
      var sinResp = preguntas.length - idxs.length;
      var paso;
      if (tipo === "multiple") {
        var m = V2.notaMultiple(preguntas, rr, cfg.tipos.multiple.regla);
        paso = Promise.resolve({ nota: m.nota, correctas: m.correctas, total: m.total, regla: cfg.tipos.multiple.regla });
      } else {
        var corr;
        if (!idxs.length) corr = Promise.resolve({ preguntas: [], comentarioGeneral: "No se contestó ninguna pregunta a tiempo.", modelo: "" });
        else {
          setEnviando(tipo === "audio" ? "Subiendo y transcribiendo tus respuestas, y corrigiendo con IA…" : "Corrigiendo con IA…");
          var sub = Object.assign({}, ex, { preguntas: idxs.map(function (i) { return preguntas[i]; }) }), subR = {};
          idxs.forEach(function (i, k) { subR[k] = rr[i]; });
          corr = corregirConIA(c, sub, subR, cfg);
        }
        paso = corr.then(function (j) {
          var suma = 0;
          var respuestas = preguntas.map(function (p, i) {
            var k = idxs.indexOf(i);
            if (k < 0) return { preg: p.preg, respuesta: "", puntaje: 0, sinRespuesta: true, comentario: tp ? "No contestada: se terminó el tiempo para responder." : "No contestada." };
            var q = j.preguntas[k] || {};
            suma += +q.puntaje || 0;
            var o = { preg: p.preg, respuesta: tipo === "desarrollo" ? (rr[i] || "") : (q.transcripcion || ""), puntaje: q.puntaje || 0, comentario: q.comentario || "" };
            if (q.audioUrl) o.audioUrl = q.audioUrl;
            return o;
          });
          // Con todas contestadas vale la nota del server; si faltó alguna, promedio sobre el total (las no contestadas = 0).
          var nota = sinResp ? Math.round(suma / Math.max(1, preguntas.length) * 10) / 10 : j.nota;
          return { nota: nota, total: preguntas.length, comentarioGeneral: j.comentarioGeneral || "", modelo: j.modelo || "", respuestas: respuestas };
        });
      }
      paso.then(function (r) {
        r.estado = r.nota >= notaMin ? "aprobado" : "reprobado";
        r.noContestadas = sinResp;
        if (tp) r.tiempoPregunta = tp;
        setEnviando("Guardando…");
        return props.onResultado(r).then(function () { setRes(r); setEnviando(""); });
      }).catch(function (e) {
        setEnviando("");
        setErr((tipo === "multiple" ? "No se pudo guardar el examen: " : "No se pudo corregir el examen: ") + errorTexto(e) + " Tus respuestas siguen acá: podés volver a intentar.");
      });
    };

    // Pasa a la siguiente pregunta (o entrega en la última). Lo que no se contestó queda como no contestada.
    var pasar = function () {
      var nc = noCont;
      if (!contesta(actual)) { nc = Object.assign({}, noCont); nc[actual] = true; setNoCont(nc); }
      setCortando(false);
      if (actual < preguntas.length - 1) { setActual(actual + 1); setRestante(tp); }
      else { setActual(preguntas.length); enviar(resp, nc); }
    };
    var tick = useRef(null);
    tick.current = function () {
      if (!tp || !empezado || res || enviando || actual >= preguntas.length || cortando) return;
      if (restante > 1) { setRestante(restante - 1); return; }
      setRestante(0);
      if (tipo === "audio" && estGrab !== "listo") setCortando(true);   // corta la grabación y espera el archivo
      else pasar();
    };
    useEffect(function () { if (!tp) return; var t = setInterval(function () { tick.current(); }, 1000); return function () { clearInterval(t); }; }, []);
    // Cortada la grabación por tiempo: cuando el grabador queda libre, se pasa (con lo grabado, o sin respuesta si quedó vacía).
    useEffect(function () { if (cortando && estGrab === "listo") { var t = setTimeout(function () { pasar(); }, 300); return function () { clearTimeout(t); }; } }, [cortando, estGrab, resp]);

    var titulo = c.nombre + " · " + ex.nombre;
    if (res) {
      var ok = res.estado === "aprobado", nivel = V2.nivelNotaExamen(res.nota, cfg);
      return <V2.Modal titulo={titulo} onCerrar={props.onCerrar} ancho={720}>
        <div style={{ textAlign: "center", padding: "10px 0 16px" }}>
          <div style={{ fontSize: 40, fontWeight: 800, color: ok ? V2.C.green : V2.C.danger }}>{V2.textoNota(res.nota, cfg)}</div>
          <div style={{ marginTop: 4 }}>{nivel && <V2.Chip color={nivel.color}>{nivel.nombre}</V2.Chip>} {!(nivel && /aprobad/i.test(nivel.nombre)) && <V2.Chip color={ok ? V2.C.green : V2.C.danger}>{ok ? "Aprobado" : "No aprobado"}</V2.Chip>}</div>
          <div className="v2-sub" style={{ marginTop: 8 }}>
            {tipo === "multiple" ? (res.correctas + " de " + res.total + " correctas · ") : "Corregido con IA · "}{res.noContestadas ? (res.noContestadas + " sin contestar · ") : ""}para aprobar: {V2.textoNota(notaMin, cfg)} · intento {props.intento} de {V2.intentosExamen(ex, cfg)}
          </div>
          {res.comentarioGeneral && <div style={{ marginTop: 10, fontSize: 13.5 }}>{res.comentarioGeneral}</div>}
        </div>
        {tipo === "multiple" && cfg.mostrarRespuestas && preguntas.map(function (p, i) {
          var bien = resp[i] === p.correcta, sinR = resp[i] === undefined;
          return <div key={i} style={{ borderTop: "1px solid " + V2.C.border, padding: "8px 0", fontSize: 13 }}>
            <b>{bien ? "✓" : "✗"} {p.preg}</b>{sinR && <span style={{ color: V2.C.danger }}> · no contestada{tp ? " (se terminó el tiempo)" : ""}</span>}
            {!bien && <div style={{ color: V2.C.green, marginTop: 2 }}>Correcta: {p.opciones[p.correcta]}</div>}
          </div>;
        })}
        {tipo !== "multiple" && <DetalleRespuestas respuestas={res.respuestas} tipo={tipo} />}
        <div style={{ textAlign: "right", marginTop: 12 }}><V2.Boton onClick={props.onCerrar}>Cerrar</V2.Boton></div>
      </V2.Modal>;
    }

    var cajaPregunta = function (p, i) {
      var bloqueada = !!enviando || (tp && (i !== actual || cortando));
      return <div key={i} style={{ border: "1px solid " + V2.C.border, borderRadius: 10, padding: 12, marginBottom: 10, background: V2.C.white }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>{i + 1}. {p.preg}</div>
        {tipo === "multiple" && (p.opciones || []).map(function (o, k) {
          var sel = resp[i] === k;
          return <label key={k} style={{ display: "flex", gap: 9, alignItems: "center", padding: "7px 10px", borderRadius: 8, marginBottom: 5, cursor: "pointer", border: "1px solid " + (sel ? V2.C.green : V2.C.border), background: sel ? V2.C.green + "12" : V2.C.white }}>
            <input type="radio" name={"preg-" + i} checked={sel} disabled={bloqueada} onChange={function () { setR(i, k); }} style={{ accentColor: V2.C.green }} />{o}
          </label>;
        })}
        {tipo === "desarrollo" && <textarea aria-label={"Respuesta " + (i + 1)} value={resp[i] || ""} disabled={bloqueada} onChange={function (e) { setR(i, e.target.value); }} rows={4} placeholder="Escribí tu respuesta…"
          style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit", fontSize: 14 })} />}
        {tipo === "audio" && <Grabador maxSeg={maxGrab} valor={resp[i] || null} deshabilitado={bloqueada} cortar={tp ? cortando : false}
          onEstado={tp ? setEstGrab : null} onChange={function (v) { setR(i, v); }} />}
      </div>;
    };
    var encabezado = <div className="v2-sub" style={{ marginBottom: 12 }}>
      {V2.nombreTipoExamen(tipo)} · intento {props.intento} de {V2.intentosExamen(ex, cfg)} · {preguntas.length} pregunta{preguntas.length === 1 ? "" : "s"} · aprobás con {V2.textoNota(notaMin, cfg)}
      {tp ? (" · " + V2.textoTiempo(tp) + " por pregunta") : ""}
      {tipo === "desarrollo" && " · Respondé con tus palabras; lo corrige la IA."}
      {tipo === "audio" && " · Grabá tu respuesta a cada pregunta como si hablaras con un cliente; se transcribe y lo corrige la IA."}
    </div>;

    // ── Examen con tiempo por pregunta ──
    if (tp) {
      if (!empezado) return <V2.Modal titulo={titulo} onCerrar={cerrar} ancho={620}>
        {encabezado}
        <div style={{ border: "1.5px solid " + V2.C.border, borderRadius: 12, padding: 16, background: V2.C.bg, fontSize: 14, lineHeight: 1.5 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>⏱ Examen con tiempo</div>
          Tenés <b>{V2.textoTiempo(tp)}</b> para responder cada pregunta. Las preguntas aparecen de a una y no se puede volver atrás.
          Si se termina el tiempo y no respondiste, <b>la pregunta queda como no contestada</b> (cuenta 0) y pasás a la siguiente.
          {tipo === "audio" && " Si estás grabando cuando se termina el tiempo, se corta y se toma lo que grabaste."}
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
          <V2.Boton tipo="secundario" onClick={cerrar}>Cancelar</V2.Boton>
          <V2.Boton onClick={function () { setEmpezado(true); setActual(0); setRestante(tp); }}>Empezar</V2.Boton>
        </div>
      </V2.Modal>;
      var enCurso = actual < preguntas.length, ultima = actual === preguntas.length - 1;
      var pct = Math.max(0, Math.min(100, restante / tp * 100)), apurado = restante <= Math.min(10, Math.ceil(tp / 4));
      return <V2.Modal titulo={titulo} onCerrar={cerrar} ancho={760}>
        {encabezado}
        {enCurso && <div style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 5 }}>
            <b>Pregunta {actual + 1} de {preguntas.length}</b>
            <span role="timer" aria-live="off" style={{ marginLeft: "auto", fontWeight: 800, fontSize: 18, fontVariantNumeric: "tabular-nums", color: apurado ? V2.C.danger : V2.C.text }}>⏱ {mmss(restante)}</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: V2.C.border, overflow: "hidden" }}>
            <div style={{ width: pct + "%", height: "100%", background: apurado ? V2.C.danger : V2.C.green, transition: "width 1s linear" }} />
          </div>
          {Object.keys(noCont).length > 0 && <div style={{ fontSize: 12.5, color: V2.C.danger, marginTop: 6 }}>No contestada{Object.keys(noCont).length === 1 ? "" : "s"}: pregunta{Object.keys(noCont).length === 1 ? "" : "s"} {Object.keys(noCont).map(function (k) { return +k + 1; }).join(", ")}.</div>}
        </div>}
        {enCurso && cajaPregunta(preguntas[actual], actual)}
        {cortando && <div className="v2-sub">Se terminó el tiempo: guardando lo que grabaste…</div>}
        {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap" }}>
          {enviando && <span style={{ fontSize: 13, color: V2.C.muted, marginRight: "auto" }}>⏳ {enviando}</span>}
          {!enCurso && !enviando && err && <V2.Boton onClick={function () { enviar(); }}>Volver a intentar</V2.Boton>}
          {enCurso && <>
            <V2.Boton tipo="secundario" disabled={!!enviando} onClick={cerrar}>Cancelar</V2.Boton>
            <V2.Boton disabled={!!enviando || cortando || (tipo === "audio" && estGrab !== "listo")} onClick={pasar}>
              {!contesta(actual) ? (ultima ? "Entregar sin responder esta" : "Pasar sin responder") : (ultima ? "Entregar examen" : "Siguiente →")}
            </V2.Boton>
          </>}
        </div>
      </V2.Modal>;
    }

    return <V2.Modal titulo={titulo} onCerrar={cerrar} ancho={760}>
      {encabezado}
      {preguntas.map(cajaPregunta)}
      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap" }}>
        {enviando && <span style={{ fontSize: 13, color: V2.C.muted, marginRight: "auto" }}>⏳ {enviando}</span>}
        {!enviando && faltan > 0 && <span className="v2-sub" style={{ display: "inline" }}>Te falta{faltan === 1 ? "" : "n"} responder {faltan}.</span>}
        <V2.Boton tipo="secundario" disabled={!!enviando} onClick={cerrar}>Cancelar</V2.Boton>
        <V2.Boton disabled={faltan > 0 || !!enviando} onClick={function () { enviar(); }}>{enviando ? "Un momento…" : "Entregar examen"}</V2.Boton>
      </div>
    </V2.Modal>;
  }

  // Respuestas corregidas por la IA (resultado y detalle de un intento).
  function DetalleRespuestas(props) { // {respuestas, tipo, supervisor}
    var sup = !!props.supervisor;
    return <div>{(props.respuestas || []).map(function (r, i) {
      return <div key={i} style={{ borderTop: "1px solid " + V2.C.border, padding: "10px 0", fontSize: 13 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
          <b style={{ flex: 1 }}>{i + 1}. {r.preg}</b>
          <b style={{ color: (r.puntaje || 0) >= 6 ? V2.C.green : V2.C.danger, whiteSpace: "nowrap" }}>{String(Math.round((r.puntaje || 0) * 10) / 10).replace(".", ",")}/10</b>
        </div>
        <div style={{ marginTop: 4, color: V2.C.muted }}>{props.tipo === "audio" ? (sup ? "Lo que dijo (transcripción): " : "Lo que dijiste (transcripción): ") : (sup ? "Respuesta del gestor: " : "Tu respuesta: ")}{r.sinRespuesta ? <span style={{ color: V2.C.danger, fontWeight: 600 }}>No contestada</span> : <span style={{ color: V2.C.text }}>{r.respuesta || "—"}</span>}</div>
        {r.audioUrl && <div style={{ marginTop: 4 }}><audio controls preload="none" src={r.audioUrl} style={{ width: "100%", height: 34 }} /></div>}
        {r.comentario && <div style={{ marginTop: 4 }}>💬 {sup ? <span style={{ color: V2.C.muted }}>Corrección de la IA: </span> : null}{r.comentario}</div>}
      </div>;
    })}</div>;
  }

  V2.DetalleRespuestasExamen = DetalleRespuestas;   // también lo usa el Seguimiento del supervisor (capacitacion.jsx)

  // Guarda el resultado en el progreso (mejor nota, intentos, aprobado) y registra el intento.
  function registrarResultado(curso, ex, idx, prog, r, setD) {
    var p = JSON.parse(JSON.stringify(prog || { cursos: {} })); if (!p.cursos) p.cursos = {};
    var pc = p.cursos[curso.id] || (p.cursos[curso.id] = { materiales: {}, examen: null });
    if (!pc.examenes) pc.examenes = {};
    var prev = V2.progresoExamen(pc, ex, idx);
    var e = prev ? Object.assign({}, prev) : { mejorNota: 0, aprobado: false, intentos: 0 };
    e.intentos = (e.intentos || 0) + 1; e.mejorNota = Math.max(e.mejorNota || 0, r.nota); e.aprobado = !!e.aprobado || r.estado === "aprobado"; e.ultimoIntento = V2.hoy();
    pc.examenes[ex.id] = e;
    if (idx === 0) pc.examen = e;   // la app anterior lee el primer examen de acá
    var u = V2.usuario, cfg = V2.configExamen, niv = V2.nivelNotaExamen(r.nota, cfg);
    var it = { uid: u.uid, cursoId: curso.id, cursoNombre: curso.nombre, examenId: ex.id, examenNombre: ex.nombre, gestorNombre: u.nombre || u.user || "", legajo: u.legajo || "",
      fecha: V2.hoy(), fechaHora: ahoraISO(), tipo: ex.tipo, nota: r.nota, nivel: niv ? niv.nombre : "", total: r.total, estado: r.estado, intento: e.intentos };
    if (r.noContestadas) it.noContestadas = r.noContestadas;
    if (r.tiempoPregunta) it.tiempoPregunta = r.tiempoPregunta;
    if (ex.tipo === "multiple") { it.correctas = r.correctas; it.regla = r.regla; }
    else { it.respuestas = r.respuestas; it.comentarioGeneral = r.comentarioGeneral; it.corregidoPor = "ia"; it.modelo = r.modelo; }
    return datos.guardarProgreso(p).then(function () { return datos.registrarIntento(it); }).then(function () {
      setD(function (d) { return Object.assign({}, d, { prog: p, intentos: d.intentos ? [Object.assign({ _id: it.uid + "__" + it.cursoId + "__" + it.examenId + "__" + it.intento }, it)].concat(d.intentos) : d.intentos }); });
    });
  }

  function ChipEstado(props) { // {estado}
    var ee = props.estado;
    if (ee.aprobado) return <V2.Chip color={V2.C.green}>✓ Aprobado</V2.Chip>;
    if (ee.sinIntentos) return <V2.Chip color={V2.C.muted}>Sin intentos</V2.Chip>;
    return null;
  }

  // ═══════════════════════════ Material (gestor) ═══════════════════════════════════════
  function PantallaMiMaterial() {
    var cfg = V2.useConfigExamen();
    var md = useMisDatos(false); var d = md[0], setD = md[1];
    var stA = useState(null); var abierto = stA[0], setAbierto = stA[1];          // id del material abierto
    var stV = useState(null); var viendo = stV[0], setViendo = stV[1];            // {curso, material}
    var stX = useState(null); var rindiendo = stX[0], setRindiendo = stX[1];      // {curso, ex, i, intento}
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
    var modalExamen = rindiendo && <ModalExamen curso={rindiendo.curso} examen={rindiendo.ex} indice={rindiendo.i} cfg={cfg} intento={rindiendo.intento}
      onCerrar={function () { setRindiendo(null); }} onResultado={function (r) { return registrarResultado(rindiendo.curso, rindiendo.ex, rindiendo.i, prog, r, setD); }} />;

    if (cur) {
      var mats = K().materialesDe(cur), pr = K().progresoCurso(cur, prog), pm = progresoCursoDe(prog, cur).materiales || {};
      var exs = V2.examenesActivos(cur);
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
            <V2.Chip color={pr.completo ? V2.C.green : V2.C.muted}>{pr.vistos}/{pr.total} visto{pr.total === 1 ? "" : "s"}{exs.length ? (" · " + pr.examenesAprobados + "/" + exs.length + " exámenes") : ""}{pr.completo ? " · completo" : ""}</V2.Chip>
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
        {exs.length > 0 && <V2.Tarjeta titulo={exs.length === 1 ? "Examen" : "Exámenes"}>
          {exs.map(function (ex, i) {
            var ee = estadoExamen(cur, ex, i, prog, cfg);
            return <div key={ex.id} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: "9px 10px", borderRadius: 9, marginBottom: 6, background: V2.C.bg }}>
              <span style={{ flex: 1, minWidth: 200 }}><b>{ex.nombre}</b> · {V2.nombreTipoExamen(ex.tipo)} · {ex.preguntas.length} pregunta(s){+ex.tiempoPregunta ? (" · ⏱ " + V2.textoTiempo(ex.tiempoPregunta) + " por pregunta") : ""}<br /><span className="v2-sub" style={{ display: "inline" }}>{ee.texto}</span></span>
              {ee.rendible ? <V2.Boton chico onClick={function () { setRindiendo({ curso: cur, ex: ex, i: i, intento: ee.usados + 1 }); }}>Rendir</V2.Boton> : <ChipEstado estado={ee} />}
            </div>;
          })}
        </V2.Tarjeta>}
        {viendo && <VisorMaterial material={viendo.material} yaVisto={!!(pm[viendo.material.id] && pm[viendo.material.id].visto)} onCerrar={function () { setViendo(null); }} onVisto={function (s) { marcarVisto(viendo.curso, viendo.material, s); }} />}
        {modalExamen}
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
        <thead><tr><th>Material</th><th>Tipo</th><th>Categoría</th><th>Avance</th><th>Exámenes</th></tr></thead>
        <tbody>
          {lista.map(function (c) {
            var pr = K().progresoCurso(c, prog), exs = V2.examenesActivos(c);
            var abrir = function () { setAbierto(c.id); };
            var txtEx;
            if (!exs.length) txtEx = <span className="v2-sub" style={{ display: "inline" }}>No tiene</span>;
            else if (exs.length === 1) { var ee = estadoExamen(c, exs[0], 0, prog, cfg); txtEx = <span style={{ fontSize: 13 }}>{V2.nombreTipoExamen(exs[0].tipo)} · <span style={{ color: ee.aprobado ? V2.C.green : V2.C.muted }}>{ee.texto}</span></span>; }
            else txtEx = <span style={{ fontSize: 13, color: pr.examOk ? V2.C.green : V2.C.text }}>{pr.examenesAprobados}/{exs.length} aprobados</span>;
            return <tr key={c.id} className="v2k-fila" tabIndex={0} style={{ cursor: "pointer", whiteSpace: "nowrap" }} onClick={abrir} onKeyDown={function (e) { if (e.key === "Enter") abrir(); }}>
              <td data-label="Material"><b>{c.nombre}</b></td>
              <td data-label="Tipo">{K().tipoMat(c) === "inicial" ? "Inicial" : "Constante"}</td>
              <td data-label="Categoría">{K().textoCategoria(c)}</td>
              <td data-label="Avance"><V2.Chip color={pr.completo ? V2.C.green : V2.C.muted}>{pr.vistos}/{pr.total}{pr.completo ? " ✓" : ""}</V2.Chip></td>
              <td data-label="Exámenes">{txtEx}</td>
            </tr>;
          })}
        </tbody>
      </table></div>}
      {modalExamen}
    </div>;
  }

  // ═══════════════════════════ Seguimiento (gestor) ════════════════════════════════════
  function PantallaMiSeguimiento() {
    var cfg = V2.useConfigExamen();
    var md = useMisDatos(true); var d = md[0], setD = md[1];
    var stN = useState(false); var eligiendo = stN[0], setEligiendo = stN[1];
    var stX = useState(null); var rindiendo = stX[0], setRindiendo = stX[1];   // {curso, ex, i, intento}
    var stDe = useState(null); var detalle = stDe[0], setDetalle = stDe[1];   // intento abierto

    if (d.cursos === null || d.intentos === null) return <V2.Cargando />;
    var prog = d.prog;
    var pares = paresExamen(d.cursos);
    var est = d.cursos.map(function (c) { return K().progresoCurso(c, prog); });
    var completos = est.filter(function (e) { return e.completo; }).length;
    var aprobados = pares.filter(function (x) { return estadoExamen(x.curso, x.ex, x.i, prog, cfg).aprobado; }).length;
    var nombreDe = function (it) {
      var c = d.cursos.filter(function (x) { return x.id === it.cursoId; })[0];
      var mat = c ? c.nombre : (it.cursoNombre || "—");
      var exN = it.examenNombre;
      if (!exN && c) { var exs = V2.examenesDe(c); var e0 = exs.filter(function (x) { return x.id === it.examenId; })[0] || (exs.length > 1 ? exs[0] : null); exN = e0 ? e0.nombre : ""; }
      return mat + (exN && exN !== "Examen" ? (" · " + exN) : "");
    };

    var Tile = function (p) {
      return <div className="v2-tarjeta" style={{ flex: "1 1 180px", margin: 0 }}>
        <div className="v2-sub">{p.titulo}</div>
        <div style={{ fontSize: 26, fontWeight: 800, color: p.color || V2.C.text }}>{p.valor}</div>
      </div>;
    };

    return <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <Tile titulo="Material completo" valor={completos + " / " + d.cursos.length} />
        <Tile titulo="Exámenes aprobados" valor={aprobados + " / " + pares.length} color={aprobados && aprobados === pares.length ? V2.C.green : null} />
        <Tile titulo="Exámenes rendidos" valor={d.intentos.length} />
      </div>
      <V2.Tarjeta titulo="Mis exámenes">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          <span className="v2-sub" style={{ display: "inline" }}>Cada vez que rendís un examen queda acá con la fecha, la hora y la nota. Tocá uno corregido por IA para ver la devolución.</span>
          <V2.Boton onClick={function () { setEligiendo(true); }}>+ Nuevo examen</V2.Boton>
        </div>
        {d.errInt && <V2.Aviso tipo="error">{d.errInt}</V2.Aviso>}
        {!d.errInt && !d.intentos.length && <div className="v2-sub" style={{ padding: "12px 0" }}>Todavía no rendiste ningún examen. Tocá “+ Nuevo examen”.</div>}
        {d.intentos.length > 0 && <div className="v2-tabla-caja"><table className="v2-tabla v2-tarjetas">
          <thead><tr><th>Fecha</th><th>Hora</th><th>Material · examen</th><th>Tipo de examen</th><th>Nota</th><th>Resultado</th><th>Intento</th></tr></thead>
          <tbody>
            {d.intentos.map(function (it) {
              var niv = V2.nivelNotaExamen(it.nota, cfg), ok = it.estado === "aprobado", conDetalle = !!(it.respuestas && it.respuestas.length);
              return <tr key={it._id} className={conDetalle ? "v2k-fila" : ""} tabIndex={conDetalle ? 0 : undefined} style={{ whiteSpace: "nowrap", cursor: conDetalle ? "pointer" : "default" }}
                onClick={function () { if (conDetalle) setDetalle(it); }} onKeyDown={function (e) { if (conDetalle && e.key === "Enter") setDetalle(it); }}>
                <td data-label="Fecha">{fechaLocal(it.fechaHora || it.fecha)}</td>
                <td data-label="Hora">{horaDe(it.fechaHora)}</td>
                <td data-label="Material">{nombreDe(it)}</td>
                <td data-label="Tipo">{V2.nombreTipoExamen(it.tipo || "multiple")}</td>
                <td data-label="Nota"><b>{V2.textoNota(it.nota, cfg)}</b>{niv && <span> <V2.Chip color={niv.color}>{niv.nombre}</V2.Chip></span>}</td>
                <td data-label="Resultado"><V2.Chip color={ok ? V2.C.green : V2.C.danger}>{ok ? "Aprobado" : "No aprobado"}</V2.Chip>{conDetalle && <span className="v2-sub" style={{ display: "inline", marginLeft: 6 }}>ver devolución ›</span>}</td>
                <td data-label="Intento">{it.intento || "—"}</td>
              </tr>;
            })}
          </tbody>
        </table></div>}
      </V2.Tarjeta>

      {eligiendo && <V2.Modal titulo="Nuevo examen" onCerrar={function () { setEligiendo(false); }} ancho={760}>
        {!pares.length && <div className="v2-sub">Ninguno de tus materiales tiene examen por ahora.</div>}
        {pares.length > 0 && <div className="v2-sub" style={{ marginBottom: 10 }}>Elegí el examen que querés rendir.</div>}
        {pares.map(function (x) {
          var ee = estadoExamen(x.curso, x.ex, x.i, prog, cfg);
          return <div key={x.curso.id + "/" + x.ex.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: "1px solid " + V2.C.border, borderRadius: 10, marginBottom: 8, flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 220 }}>
              <b>{x.curso.nombre}</b>{(V2.examenesActivos(x.curso).length > 1 || x.ex.nombre !== "Examen") && <span> · {x.ex.nombre}</span>}
              <span className="v2-sub" style={{ display: "block" }}>{V2.nombreTipoExamen(x.ex.tipo)} · {x.ex.preguntas.length} pregunta(s){+x.ex.tiempoPregunta ? (" · ⏱ " + V2.textoTiempo(x.ex.tiempoPregunta) + " por pregunta") : ""} · {ee.texto}</span>
            </span>
            {ee.rendible ? <V2.Boton chico onClick={function () { setEligiendo(false); setRindiendo({ curso: x.curso, ex: x.ex, i: x.i, intento: ee.usados + 1 }); }}>Rendir</V2.Boton> : <ChipEstado estado={ee} />}
          </div>;
        })}
      </V2.Modal>}
      {rindiendo && <ModalExamen curso={rindiendo.curso} examen={rindiendo.ex} indice={rindiendo.i} cfg={cfg} intento={rindiendo.intento}
        onCerrar={function () { setRindiendo(null); }} onResultado={function (r) { return registrarResultado(rindiendo.curso, rindiendo.ex, rindiendo.i, prog, r, setD); }} />}
      {detalle && <V2.Modal titulo={nombreDe(detalle)} onCerrar={function () { setDetalle(null); }} ancho={720}>
        <div style={{ textAlign: "center", paddingBottom: 12 }}>
          <div style={{ fontSize: 30, fontWeight: 800, color: detalle.estado === "aprobado" ? V2.C.green : V2.C.danger }}>{V2.textoNota(detalle.nota, cfg)}</div>
          <div className="v2-sub">{fechaLocal(detalle.fechaHora || detalle.fecha)} {horaDe(detalle.fechaHora)} · {V2.nombreTipoExamen(detalle.tipo)} · intento {detalle.intento}</div>
          {detalle.comentarioGeneral && <div style={{ marginTop: 8, fontSize: 13.5 }}>{detalle.comentarioGeneral}</div>}
        </div>
        <DetalleRespuestas respuestas={detalle.respuestas} tipo={detalle.tipo} />
        <div style={{ textAlign: "right", marginTop: 12 }}><V2.Boton onClick={function () { setDetalle(null); }}>Cerrar</V2.Boton></div>
      </V2.Modal>}
    </div>;
  }

  // ── Bienvenida al entrar (08/12/2026): una vez por sesión del navegador ─────────────────
  var FRASES = [
    "Cada material que completás suma: cuanto más te capacitás, mejor es tu trabajo, más eficiente sos en cada llamada y más crecen tu compensación y tu carrera profesional.",
    "Capacitarte es invertir en vos: mejor trabajo, más eficiencia y más oportunidades de compensación y crecimiento profesional.",
    "Lo que aprendés hoy se nota en cada gestión: más capacitación es mejor trabajo, más eficiencia, mejor compensación y más crecimiento profesional."
  ];
  function Bienvenida() {
    var clave = "v2_bienvenida_" + ((V2.usuario && V2.usuario.uid) || "");
    var st = useState(function () {
      if (V2._bienvenidaVista) return false;
      try { if (window.sessionStorage.getItem(clave)) return false; } catch (e) {}
      return true;
    });
    var ver = st[0], setVer = st[1];
    var frase = useState(function () { return FRASES[Math.floor(Math.random() * FRASES.length)]; })[0];
    if (!ver) return null;
    var cerrar = function () { V2._bienvenidaVista = true; try { window.sessionStorage.setItem(clave, "1"); } catch (e) {} setVer(false); };
    var nombre = String((V2.usuario && V2.usuario.nombre) || "").split(/[\s@]/)[0];
    return <V2.Modal titulo="Te damos la bienvenida" onCerrar={cerrar} ancho={520}>
      <div style={{ textAlign: "center", padding: "6px 6px 2px" }}>
        <div style={{ fontSize: 40 }}>🚀</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: V2.C.green, marginTop: 6 }}>¡Hola{nombre ? ", " + nombre : ""}!</div>
        <div style={{ fontSize: 15.5, lineHeight: 1.55, marginTop: 12 }}>{frase}</div>
        <div className="v2-sub" style={{ marginTop: 12 }}>Acá tenés tu material y tus exámenes. ¡Éxitos!</div>
        <div style={{ marginTop: 18 }}><V2.Boton onClick={cerrar}>¡Vamos!</V2.Boton></div>
      </div>
    </V2.Modal>;
  }
  V2.marcarBienvenidaVista = function () { V2._bienvenidaVista = true; };   // para pruebas
  function conBienvenida(Pantalla) { return function () { return <div><Bienvenida /><Pantalla /></div>; }; }

  V2.registrar({ id: "mi-material", titulo: "Material", grupo: "Capacitación", icono: "📘", orden: 10, componente: conBienvenida(PantallaMiMaterial) });
  V2.registrar({ id: "mi-seguimiento", titulo: "Seguimiento", grupo: "Capacitación", icono: "📈", orden: 11, componente: conBienvenida(PantallaMiSeguimiento) });
})();
