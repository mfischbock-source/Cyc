// ═══════════════════════════════════════════════════════════════════════════════════════
// PANTALLA "Corrección y notas de examen" (Configuración). 07/12/2026.
// Define cómo se corrige cada tipo de examen de los materiales y cómo se miden las notas:
//   · Multiple choice → por regla (proporcional / las incorrectas restan / todo o nada).
//   · Preguntas a desarrollar y respuesta en audio → prompt con el que corrige la IA.
//   · Medición: escala (1-10 o 0-100), nota mínima por defecto, intentos, mostrar respuestas,
//     y niveles de nota (Desaprobado / Aprobado / Destacado…) en % de la nota máxima.
// Firestore: cap2_config/global (el mismo doc que lee la app anterior: notaMinima, reintentos y
// mostrarRespuestas siguen con el mismo nombre) + escala, niveles, tipos, actualizadoPor/En.
// Modelo y lectura: V2.normalizarConfigExamen / V2.useConfigExamen / V2.notaMultiple (nucleo.jsx).
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var NOMBRES_COLOR = { rojo: "Rojo", amarillo: "Amarillo", verde: "Verde", azul: "Azul", gris: "Gris" };
  var estiloArea = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit", lineHeight: 1.45 });

  function usuarioActual() {
    if (V2.usuario && V2.usuario.nombre) return V2.usuario.nombre;
    if (V2.auth && V2.auth.currentUser && V2.auth.currentUser.email) return V2.auth.currentUser.email;
    return "—";
  }
  function copia(x) { return JSON.parse(JSON.stringify(x)); }

  function validar(c) {
    if (!(c.notaMinima >= 1 && c.notaMinima <= 10)) return "La nota mínima tiene que estar entre " + (c.escala === "100" ? "10 y 100." : "1 y 10.");
    if (!(c.reintentos >= 1 && c.reintentos <= 20)) return "Los intentos tienen que ser entre 1 y 20.";
    var nv = c.niveles;
    if (!nv.length) return "Tiene que haber al menos un nivel de nota.";
    for (var i = 0; i < nv.length; i++) {
      if (!String(nv[i].nombre || "").trim()) return "El nivel de nota " + (i + 1) + " no tiene nombre.";
      if (!(nv[i].desde >= 0 && nv[i].desde <= 100)) return "“" + nv[i].nombre + "”: el “desde” tiene que estar dentro de la escala.";
      if (i > 0 && nv[i].desde <= nv[i - 1].desde) return "Los niveles de nota tienen que ir de menor a mayor (“" + nv[i].nombre + "”).";
    }
    if (nv[0].desde !== 0) return "El primer nivel de nota tiene que empezar en 0.";
    if (!c.tipos.desarrollo.prompt.trim()) return "Falta el prompt de corrección de “Preguntas a desarrollar”.";
    if (!c.tipos.audio.prompt.trim()) return "Falta el prompt de corrección de “Respuesta en audio”.";
    if (!(c.tipos.audio.maxSegundos >= 10 && c.tipos.audio.maxSegundos <= 600)) return "La duración máxima del audio tiene que ser entre 10 y 600 segundos.";
    return "";
  }

  // Ejemplo en vivo de la regla de multiple choice: 10 preguntas de 4 opciones, 7 bien y 3 mal.
  function ejemploRegla(regla, cfg) {
    var pregs = [], resp = {};
    for (var i = 0; i < 10; i++) { pregs.push({ opciones: ["a", "b", "c", "d"], correcta: 0 }); resp[i] = i < 7 ? 0 : 1; }
    return V2.textoNota(V2.notaMultiple(pregs, resp, regla).nota, cfg);
  }

  function PantallaExamenes() {
    var cfgVivo = V2.useConfigExamen();
    var stC = useState(null); var c = stC[0], setC = stC[1];
    var stS = useState(false); var sucio = stS[0], setSucio = stS[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];

    // Toma lo guardado mientras no haya cambios sin guardar.
    useEffect(function () { if (!sucio) setC(copia(cfgVivo)); }, [cfgVivo]);
    if (!c) return <V2.Cargando />;

    var set = function (patch) { setC(Object.assign({}, c, patch)); setSucio(true); setMsg(null); };
    var setTipo = function (t, patch) { var tipos = Object.assign({}, c.tipos); tipos[t] = Object.assign({}, tipos[t], patch); set({ tipos: tipos }); };
    var setNivel = function (i, patch) { set({ niveles: c.niveles.map(function (n, k) { return k === i ? Object.assign({}, n, patch) : n; }) }); };
    var esc100 = c.escala === "100";
    // Los "desde" de los niveles se guardan en %; en pantalla se ven en la escala elegida.
    var verDesde = function (d) { return esc100 ? d : Math.round(d) / 10; };
    var deDesde = function (v) { v = +v || 0; return esc100 ? v : v * 10; };

    var guardar = function () {
      var lista = V2.ordenarNiveles(c.niveles.map(function (n) { return { nombre: String(n.nombre || "").trim(), desde: Math.round(+n.desde || 0), color: n.color || "gris" }; }));
      var datos = Object.assign({}, c, { niveles: lista });
      var e = validar(datos);
      if (e) { setMsg({ tipo: "error", texto: e }); return; }
      setGuardando(true); setMsg(null);
      var doc = {
        notaMinima: datos.notaMinima, reintentos: datos.reintentos, mostrarRespuestas: !!datos.mostrarRespuestas,
        escala: datos.escala, niveles: lista, tipos: datos.tipos,
        actualizadoPor: usuarioActual(), actualizadoEn: new Date().toISOString()
      };
      V2.db.collection("cap2_config").doc("global").set(doc, { merge: true }).then(function () {
        setGuardando(false); setSucio(false); setMsg({ tipo: "ok", texto: "Guardado. Los próximos exámenes se corrigen y se miden así." });
      }).catch(function (er) { setGuardando(false); setMsg({ tipo: "error", texto: "No se pudo guardar: " + ((er && er.message) || er) }); });
    };
    var descartar = function () { setC(copia(cfgVivo)); setSucio(false); setMsg(null); };

    var nv = V2.ordenarNiveles(c.niveles);
    var aprobDesde = Math.round(c.notaMinima * 10);

    return <div style={{ maxWidth: 980 }}>
      <div className="v2-sub" style={{ marginBottom: 14 }}>
        Cómo se corrige cada tipo de examen de los materiales y cómo se miden las notas. Vale para todos los exámenes; en cada material se puede cambiar la nota mínima y sumar una indicación extra para la IA.
        {c.actualizadoEn && <span> Última modificación: {String(c.actualizadoEn).slice(0, 10).split("-").reverse().join("/")} · {c.actualizadoPor}.</span>}
      </div>

      <V2.Tarjeta titulo="Medición y notas">
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
          <V2.Campo etiqueta="Escala de la nota">
            <select value={c.escala} onChange={function (e) { set({ escala: e.target.value }); }} style={V2.estiloInput}>
              <option value="10">De 1 a 10</option>
              <option value="100">De 0 a 100</option>
            </select>
          </V2.Campo>
          <V2.Campo etiqueta={"Nota mínima para aprobar (por defecto)"}>
            <input type="number" min={esc100 ? 10 : 1} max={esc100 ? 100 : 10} step={esc100 ? 5 : 0.5} value={esc100 ? aprobDesde : c.notaMinima}
              onChange={function (e) { var v = +e.target.value || 0; set({ notaMinima: esc100 ? v / 10 : v }); }} style={Object.assign({}, V2.estiloInput, { width: 90 })} />
          </V2.Campo>
          <V2.Campo etiqueta="Intentos por examen (general)">
            <input type="number" min="1" max="20" value={c.reintentos} onChange={function (e) { set({ reintentos: Math.round(+e.target.value || 0) }); }} style={Object.assign({}, V2.estiloInput, { width: 80 })} />
          </V2.Campo>
          <span className="v2-sub" style={{ alignSelf: "flex-end", maxWidth: 280 }}>Cada examen puede tener su propia cantidad en el editor del material; si no, usa esta.</span>
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: V2.C.muted, marginBottom: 6 }}>Niveles de nota</div>
        <div className="v2-sub" style={{ marginBottom: 8 }}>Cómo se nombra cada tramo de nota en los resultados y en Seguimiento. Aprobar o no lo decide la nota mínima.</div>
        <table className="v2-tabla" style={{ width: "100%", maxWidth: 620, marginBottom: 8 }}>
          <thead><tr><th>Nivel</th><th>Desde la nota</th><th>Hasta</th><th>Color</th><th style={{ width: 40 }}></th></tr></thead>
          <tbody>
            {nv.map(function (n) {
              var i = c.niveles.indexOf(n), sig = nv[nv.indexOf(n) + 1];
              return <tr key={i}>
                <td data-label="Nivel"><input value={n.nombre} onChange={function (e) { setNivel(i, { nombre: e.target.value }); }} style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" })} /></td>
                <td data-label="Desde"><input type="number" min="0" max={esc100 ? 100 : 10} step={esc100 ? 1 : 0.5} value={verDesde(n.desde)} onChange={function (e) { setNivel(i, { desde: deDesde(e.target.value) }); }} style={Object.assign({}, V2.estiloInput, { width: 80 })} /></td>
                <td data-label="Hasta" style={{ color: V2.C.muted, fontSize: 13 }}>{sig ? ("hasta " + (esc100 ? (sig.desde - 1) : verDesde(sig.desde - 5))) : (esc100 ? "100" : "10")}</td>
                <td data-label="Color">
                  <select value={n.color} onChange={function (e) { setNivel(i, { color: e.target.value }); }} style={Object.assign({}, V2.estiloInput, { color: V2.COLORES_NIVEL[n.color] || V2.C.text, fontWeight: 700 })}>
                    {Object.keys(NOMBRES_COLOR).map(function (k) { return <option key={k} value={k}>{NOMBRES_COLOR[k]}</option>; })}
                  </select>
                </td>
                <td>{c.niveles.length > 1 && <V2.Boton tipo="link" chico title="Quitar nivel" onClick={function () { set({ niveles: c.niveles.filter(function (x, k) { return k !== i; }) }); }}>✕</V2.Boton>}</td>
              </tr>;
            })}
          </tbody>
        </table>
        <V2.Boton tipo="secundario" chico onClick={function () { var ult = nv[nv.length - 1]; set({ niveles: c.niveles.concat([{ nombre: "", desde: Math.min(100, (ult ? ult.desde : 0) + 10), color: "gris" }]) }); }}>+ Nivel</V2.Boton>
        <div style={{ margin: "14px 0 4px", position: "relative", maxWidth: 620 }}>
          <div style={{ display: "flex", height: 22, borderRadius: 6, overflow: "hidden", border: "1px solid " + V2.C.border }}>
            {nv.map(function (n, k) {
              var sig = nv[k + 1], ancho = (sig ? sig.desde : 101) - n.desde;
              return <div key={k} title={n.nombre} style={{ flex: Math.max(1, ancho) + " 0 0", background: V2.COLORES_NIVEL[n.color] || V2.C.muted, color: "#fff", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", whiteSpace: "nowrap" }}>{n.nombre}</div>;
            })}
          </div>
          {aprobDesde >= 0 && aprobDesde <= 100 && <div title="Nota mínima para aprobar" style={{ position: "absolute", top: -4, bottom: -4, left: aprobDesde + "%", borderLeft: "2px dashed " + V2.C.text }} />}
          <div className="v2-sub" style={{ marginTop: 6 }}>La línea punteada es la nota mínima para aprobar ({V2.textoNota(c.notaMinima, c)}).</div>
        </div>
      </V2.Tarjeta>

      <V2.Tarjeta titulo="1 · Multiple choice — corrección por regla">
        {V2.REGLAS_MULTIPLE.map(function (r) {
          var sel = c.tipos.multiple.regla === r.id;
          return <label key={r.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 10px", borderRadius: 9, marginBottom: 6, cursor: "pointer", border: "1px solid " + (sel ? V2.C.green : V2.C.border), background: sel ? V2.C.green + "10" : V2.C.white }}>
            <input type="radio" name="regla-multiple" checked={sel} onChange={function () { setTipo("multiple", { regla: r.id }); }} style={{ accentColor: V2.C.green, marginTop: 3 }} />
            <span style={{ flex: 1 }}>
              <b style={{ fontSize: 13.5 }}>{r.nombre}</b>
              <span className="v2-sub" style={{ display: "block" }}>{r.desc}</span>
            </span>
            <span style={{ fontSize: 12, color: V2.C.muted, whiteSpace: "nowrap" }}>7 bien y 3 mal de 10 → <b style={{ color: V2.C.text }}>{ejemploRegla(r.id, c)}</b></span>
          </label>;
        })}
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13 }}>
          <input type="checkbox" checked={!!c.mostrarRespuestas} onChange={function (e) { set({ mostrarRespuestas: e.target.checked }); }} style={{ accentColor: V2.C.green }} />
          Al terminar, mostrarle al gestor cuáles eran las respuestas correctas
        </label>
      </V2.Tarjeta>

      <V2.Tarjeta titulo="2 · Preguntas a desarrollar — corrige la IA">
        <div className="v2-sub" style={{ marginBottom: 8 }}>La IA recibe este prompt, cada pregunta con su respuesta esperada (se carga en el material) y lo que escribió el gestor. Pone de 0 a 10 por pregunta; la nota del examen es el promedio.</div>
        <textarea rows={9} value={c.tipos.desarrollo.prompt} onChange={function (e) { setTipo("desarrollo", { prompt: e.target.value }); }} style={estiloArea} />
        <V2.Boton tipo="link" chico onClick={function () { setTipo("desarrollo", { prompt: V2.PROMPT_EXAMEN_DEFECTO.desarrollo }); }}>Volver al texto sugerido</V2.Boton>
      </V2.Tarjeta>

      <V2.Tarjeta titulo="3 · Preguntas con respuesta en audio — corrige la IA">
        <div className="v2-sub" style={{ marginBottom: 8 }}>El gestor graba su respuesta; se transcribe (Whisper) y la IA la corrige con este prompt, la respuesta esperada y la transcripción. Pone de 0 a 10 por pregunta; la nota del examen es el promedio.</div>
        <V2.Campo etiqueta="Duración máxima de cada respuesta (segundos)">
          <input type="number" min="10" max="600" step="10" value={c.tipos.audio.maxSegundos} onChange={function (e) { setTipo("audio", { maxSegundos: Math.round(+e.target.value || 0) }); }} style={Object.assign({}, V2.estiloInput, { width: 90 })} />
        </V2.Campo>
        <div style={{ height: 8 }} />
        <textarea rows={9} value={c.tipos.audio.prompt} onChange={function (e) { setTipo("audio", { prompt: e.target.value }); }} style={estiloArea} />
        <V2.Boton tipo="link" chico onClick={function () { setTipo("audio", { prompt: V2.PROMPT_EXAMEN_DEFECTO.audio }); }}>Volver al texto sugerido</V2.Boton>
      </V2.Tarjeta>

      <V2.Aviso tipo="info">Los exámenes a desarrollar y con audio los corrige la IA en el servidor (corregir_examen.php): las grabaciones se transcriben con Whisper y se guardan en el servidor para poder escucharlas después.</V2.Aviso>

      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center", margin: "6px 0 30px" }}>
        {sucio && <span style={{ fontSize: 13, color: V2.C.muted }}>Hay cambios sin guardar.</span>}
        {sucio && <V2.Boton tipo="secundario" onClick={descartar}>Descartar cambios</V2.Boton>}
        <V2.Boton onClick={guardar} disabled={guardando || !sucio}>{guardando ? "Guardando…" : "Guardar"}</V2.Boton>
      </div>
    </div>;
  }

  V2.registrar({ id: "examenes", titulo: "Corrección y notas de examen", grupo: "Configuración", icono: "📝", orden: 0.7, componente: PantallaExamenes });
})();
