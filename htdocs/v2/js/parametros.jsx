// ═══════════════════════════════════════════════════════════════════════════════════════
// PANTALLA "Parámetros de Análisis" (Configuración). 11-12/2026.
// Listado de todos los parámetros + crear / editar / eliminar. Cada parámetro es:
//   · de un CLIENTE (se elige el cliente; uno por cliente queda como predeterminado), o
//   · de DASA (general, sirve para cualquier cliente).
// Contenido: tabla de temas a revisar {tema, detalle, peso} + contexto libre. Con eso
// V2.armarPromptCliente arma el prompt guardado (la IA marca cumple / no cumple por tema).
// Firestore: V2.config.col.parametros ("parametros_cliente"); modelo en V2.normalizarParametro.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  // Respaldo si catalogo.php no responde (misma lista que metodos.jsx).
  var CLIENTES_RESPALDO = ["Banco Galicia", "Banco Santander", "QIDA", "Edenor", "Edesur", "AYSA", "CREDIPEXPRESS", "Argenpesos", "Banco Hipotecario"];

  function usuarioActual() {
    if (V2.usuario && V2.usuario.nombre) return V2.usuario.nombre;
    if (V2.auth && V2.auth.currentUser && V2.auth.currentUser.email) return V2.auth.currentUser.email;
    return "—";
  }
  function fmtFechaHora(iso) {
    var s = String(iso || "");
    if (s.length < 10) return "—";
    return V2.fmtFecha(s) + (s.length >= 16 ? (" " + s.slice(11, 16)) : "");
  }

  // Atributos de ejemplo (suman 100 % de ponderación).
  var TEMAS_EJEMPLO = [
    { tema: "Saludo y presentación", detalle: "Se presenta con nombre y dice que llama de DASA en representación del cliente.", puntos: "Nombre del gestor\nNombre de DASA\nCliente al que representa", peso: 10 },
    { tema: "Validación de identidad", detalle: "Confirma que habla con el titular antes de hablar de la deuda.", puntos: "Nombre completo o DNI del titular", peso: 20 },
    { tema: "Información de la deuda", detalle: "Informa la deuda de forma clara.", puntos: "Monto\nAntigüedad o días de atraso", peso: 20 },
    { tema: "Propuesta de pago", detalle: "Ofrece al menos una alternativa de pago concreta.", puntos: "Plan, quita o fecha de pago", peso: 25 },
    { tema: "Cierre con compromiso", detalle: "Cierra con el compromiso confirmado por el titular.", puntos: "Fecha de pago\nMonto\nConfirmación del titular", peso: 15 },
    { tema: "Trato cordial", detalle: "Mantiene un tono respetuoso, sin amenazas ni presión indebida.", puntos: "", peso: 10 }
  ];
  function temaVacio() { return { tema: "", detalle: "", puntos: "", peso: 0, categorias: [] }; }
  function copiaTemas(t) {
    return (t || []).map(function (x) {
      return { tema: x.tema || "", detalle: x.detalle || "", puntos: x.puntos || "", peso: parseInt(x.peso, 10) > 0 ? parseInt(x.peso, 10) : 0,
        categorias: Array.isArray(x.categorias) ? x.categorias.slice() : [] };
    });
  }
  // Reparte 100 % en partes iguales (el resto, a los primeros).
  function repartir(temas) {
    var val = temas.filter(function (t) { return String(t.tema || "").trim(); }), n = val.length;
    if (!n) return temas;
    var base = Math.floor(100 / n), resto = 100 - base * n, k = 0;
    return temas.map(function (t) { if (!String(t.tema || "").trim()) return t; var pz = base + (k < resto ? 1 : 0); k++; return Object.assign({}, t, { peso: pz }); });
  }

  // Estado inicial del editor. Docs viejos (solo prompt): el prompt pasa al contexto y la tabla arranca vacía.
  // ── Borrador sin guardar (07/12/2026): lo que se va cargando en el editor queda en este navegador
  // hasta que se guarda o se descarta, así no se pierde al ir a otra pantalla o recargar.
  var LS_BORRADOR = "dasa_v2_borrador_parametro_";
  function claveBorrador(p) { return LS_BORRADOR + (p ? p.id : "nuevo"); }
  function leerBorrador(p) {
    try {
      var b = JSON.parse(localStorage.getItem(claveBorrador(p)) || "null");
      // Si el parámetro se guardó después (desde otro lado), el borrador ya no corresponde.
      if (!b || !b.datos || (b.base || "") !== ((p && p.actualizadoEn) || "")) return null;
      return b;
    } catch (e) { return null; }
  }
  function guardarBorrador(p, datos) { try { localStorage.setItem(claveBorrador(p), JSON.stringify({ base: (p && p.actualizadoEn) || "", en: new Date().toISOString(), datos: datos })); } catch (e) {} }
  function borrarBorrador(p) { try { localStorage.removeItem(claveBorrador(p)); } catch (e) {} }
  V2.hayBorradorParametro = function (p) { return !!leerBorrador(p); };

  function inicialDe(p) {
    if (!p) return { tipo: "cliente", cliente: "", nombre: "", predeterminado: true, temas: [], contexto: "" };
    var temas = p.temas ? copiaTemas(p.temas) : [];
    var contexto = p.contexto !== null ? p.contexto : (p.temas ? "" : (p.prompt || ""));
    return { tipo: p.tipo, cliente: p.cliente, nombre: p.nombre, predeterminado: p.predeterminado, temas: temas, contexto: contexto };
  }

  // ── Editor (crear o editar un parámetro) ───────────────────────────────────────────────
  function EditorParametro(props) { // {parametro|null, lista, clientes, metodos, onVolver}
    V2.useNiveles();   // para mostrar con qué escala se califica (y actualizarlo en vivo)
    var p = props.parametro;
    var original = inicialDe(p);
    var borradorIni = useState(function () { return leerBorrador(p); })[0];
    var ini = borradorIni ? Object.assign({}, original, borradorIni.datos) : original;
    var stRec = useState(!!borradorIni); var recuperado = stRec[0], setRecuperado = stRec[1];
    var stTipo = useState(ini.tipo); var tipo = stTipo[0], setTipo = stTipo[1];
    var stCli = useState(ini.cliente); var cliente = stCli[0], setCliente = stCli[1];
    var stNom = useState(ini.nombre); var nombre = stNom[0], setNombre = stNom[1];
    var stPred = useState(ini.predeterminado); var predet = stPred[0], setPredet = stPred[1];
    var stT = useState(ini.temas.length ? ini.temas : [temaVacio()]); var temas = stT[0], setTemas = stT[1];
    var stC = useState(ini.contexto); var contexto = stC[0], setContexto = stC[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];
    // El aviso queda al pie del editor: al aparecer, se lleva a la vista para que no pase desapercibido.
    var msgRef = useRef(null);
    useEffect(function () { if (msg && msgRef.current && msgRef.current.scrollIntoView) msgRef.current.scrollIntoView({ block: "center", behavior: "smooth" }); }, [msg]);

    // Guarda el borrador en cada cambio (si difiere de lo guardado).
    var actual = { tipo: tipo, cliente: cliente, nombre: nombre, predeterminado: predet, temas: temas, contexto: contexto };
    var firmaActual = JSON.stringify(actual);
    var firmaOriginal = JSON.stringify({ tipo: original.tipo, cliente: original.cliente, nombre: original.nombre, predeterminado: original.predeterminado, temas: original.temas.length ? original.temas : [temaVacio()], contexto: original.contexto });
    var hayCambios = firmaActual !== firmaOriginal;
    useEffect(function () {
      if (hayCambios) guardarBorrador(p, actual); else borrarBorrador(p);
    }, [firmaActual]);
    var descartar = function () {
      borrarBorrador(p); setRecuperado(false); setMsg(null);
      setTipo(original.tipo); setCliente(original.cliente); setNombre(original.nombre); setPredet(original.predeterminado);
      setTemas(original.temas.length ? original.temas : [temaVacio()]); setContexto(original.contexto);
    };

    var validos = V2.temasValidos(temas);
    var pesoTotal = validos.reduce(function (a, t) { return a + (parseInt(t.peso, 10) > 0 ? parseInt(t.peso, 10) : 0); }, 0);
    var sinPeso = validos.filter(function (t) { return !(parseInt(t.peso, 10) > 0); }).length;
    // Tipificaciones (categorías) de las carteras del cliente, últimos 90 días: opciones de "Categoría que aplica".
    var stTip = useState({ lista: [], cargando: true }); var tipifs = stTip[0], setTipifs = stTip[1];
    useEffect(function () {
      var vivo = true;
      var cat = props.catalogo || [];
      var crms = [];
      cat.forEach(function (c) { if (tipo === "dasa" || c.cliente === cliente) (c.carteras || []).forEach(function (ct) { crms.push(ct.crm); }); });
      if (tipo === "cliente" && !cliente) { setTipifs({ lista: [], cargando: false }); return; }
      setTipifs({ lista: [], cargando: true });
      var d = new Date(); d.setDate(d.getDate() - 90);
      var desde = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
      V2.api(V2.config.api.catalogo, { accion: "tipificaciones", crms: crms, desde: desde, hasta: V2.hoy() }, 60000)
        .then(function (r) { if (vivo) setTipifs({ lista: (r.tipificaciones || []).map(function (x) { return x.tipif; }), cargando: false }); })
        .catch(function (e) { if (vivo) setTipifs({ lista: [], cargando: false, error: (e && e.message) || "error" }); });
      return function () { vivo = false; };
    }, [tipo, cliente]);
    var opcionesCategoria = function (sel) {
      var l = tipifs.lista.slice();
      (sel || []).forEach(function (c) { if (l.indexOf(c) < 0) l.push(c); });   // las ya elegidas aunque no aparezcan en los últimos 90 días
      return l.map(function (c) { return { key: c, label: c }; });
    };
    var nombreFinal = nombre.trim() || (tipo === "dasa" ? "Parámetro DASA" : ("Parámetro " + cliente));
    var promptFinal = V2.armarPromptCliente(tipo === "dasa" ? "" : cliente, temas, contexto);
    // Otros parámetros del mismo cliente (para avisar qué pasa con el predeterminado)
    var hermanos = (props.lista || []).filter(function (x) { return x.tipo === "cliente" && x.cliente === cliente && (!p || x.id !== p.id); });
    var predActual = hermanos.filter(function (x) { return x.predeterminado; })[0];

    var cambiarTema = function (i, patch) { setMsg(null); setTemas(temas.map(function (t, k) { return k === i ? Object.assign({}, t, patch) : t; })); };

    // Copiar los atributos (y el contexto) de otro parámetro, de cualquier cliente o de DASA (10/12/2026).
    // Reemplaza la tabla; "Deshacer" vuelve a lo que había.
    var otrosParametros = (props.lista || []).filter(function (x) { return (!p || x.id !== p.id) && V2.temasValidos(x.temas || []).length; })
      .slice().sort(function (a, b) { return V2.etiquetaParametro(a).localeCompare(V2.etiquetaParametro(b)); });
    var stCop = useState(null); var copiado = stCop[0], setCopiado = stCop[1];   // {de, n, otroCliente, antes:{temas, contexto}}
    var copiarDeParametro = function (id) {
      var x = (props.lista || []).filter(function (o) { return o.id === id; })[0];
      if (!x) return;
      var nuevos = copiaTemas(V2.temasValidos(x.temas || []));
      setCopiado({ de: V2.etiquetaParametro(x), n: nuevos.length, conCategorias: nuevos.some(function (t) { return t.categorias.length; }) && (x.tipo !== tipo || x.cliente !== cliente),
        antes: { temas: temas, contexto: contexto } });
      setTemas(nuevos.length ? nuevos : [temaVacio()]);
      if (String(x.contexto || "").trim()) setContexto(x.contexto);
      setMsg(null);
    };
    var deshacerCopia = function () {
      if (!copiado) return;
      setTemas(copiado.antes.temas); setContexto(copiado.antes.contexto); setCopiado(null);
    };

    var cargarDeMetodo = function (id) {
      var m = props.metodos.filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      setContexto(m.prompt || "");
      setMsg({ tipo: "info", texto: "Se copió el texto de “" + m.titulo + "” en el contexto. Pasá a la tabla los atributos que tenga y tocá Guardar." });
    };

    var guardar = function () {
      if (tipo === "cliente" && !cliente) { setMsg({ tipo: "error", texto: "Elegí el cliente." }); return; }
      if (!validos.length) { setMsg({ tipo: "error", texto: "Cargá al menos un atributo para revisar en la llamada." }); return; }
      // La ponderación ya no frena el guardado (07/12/2026): se guarda igual y se avisa.
      var avisoPeso = "";
      if (sinPeso) avisoPeso = sinPeso + " atributo" + (sinPeso === 1 ? "" : "s") + " con 0 % de ponderación (se revisa" + (sinPeso === 1 ? "" : "n") + " pero no cuenta" + (sinPeso === 1 ? "" : "n") + " en el %)";
      if (pesoTotal !== 100) avisoPeso += (avisoPeso ? " y " : "") + "la ponderación suma " + pesoTotal + " % en vez de 100 % (el cumplimiento se calcula en proporción)";
      var dup = (props.lista || []).some(function (x) { return (!p || x.id !== p.id) && x.nombre.trim().toLowerCase() === nombreFinal.toLowerCase() && x.tipo === tipo && x.cliente === (tipo === "dasa" ? "" : cliente); });
      if (dup) { setMsg({ tipo: "error", texto: "Ya hay un parámetro “" + nombreFinal + "” " + (tipo === "dasa" ? "de DASA" : ("para " + cliente)) + ". Usá otro nombre." }); return; }
      setGuardando(true); setMsg(null);
      var esPred = tipo === "cliente" && (predet || !hermanos.length);
      var datos = { nombre: nombreFinal, tipo: tipo, cliente: tipo === "dasa" ? "" : cliente, predeterminado: esPred,
        temas: copiaTemas(validos), contexto: String(contexto || "").trim(), prompt: promptFinal, actualizadoPor: usuarioActual(), actualizadoEn: new Date().toISOString() };
      var col = V2.db.collection(V2.config.col.parametros);
      var ref = p ? col.doc(p.id) : col.doc();
      var batch = V2.db.batch();
      batch.set(ref, datos);
      // Un solo predeterminado por cliente: se desmarcan los demás.
      if (esPred) hermanos.filter(function (x) { return x.predeterminado; }).forEach(function (x) { batch.update(col.doc(x.id), { predeterminado: false }); });
      batch.commit()
        .then(function () {
          borrarBorrador(p); setGuardando(false);
          props.onVolver(avisoPeso
            ? { tipo: "alerta", texto: "Se guardó “" + nombreFinal + "” (" + validos.length + " atributos). Atención: " + avisoPeso + ". Podés ajustarlo abriéndolo de nuevo." }
            : { tipo: "ok", texto: "Se guardó “" + nombreFinal + "” (" + validos.length + " atributos)." });
        })
        .catch(function (e) { setGuardando(false); setMsg({ tipo: "error", texto: "No se pudo guardar: " + ((e && e.message) || e) }); });
    };

    var celda = { padding: "6px 6px", verticalAlign: "top" };
    var input = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", font: "inherit", fontSize: 13 });
    var opcionTipo = function (valor, titulo, texto) {
      var on = tipo === valor;
      return <label style={{ flex: "1 1 220px", display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: "1px solid " + (on ? V2.C.green : V2.C.border), background: on ? V2.C.pale : V2.C.white, borderRadius: 8, cursor: p ? "default" : "pointer", opacity: p && !on ? 0.5 : 1 }}>
        <input type="radio" name="param-tipo" checked={on} disabled={!!p} onChange={function () { setTipo(valor); setMsg(null); }} style={{ marginTop: 3, accentColor: V2.C.green }} />
        <span><b style={{ fontSize: 14 }}>{titulo}</b><span className="v2-sub" style={{ display: "block" }}>{texto}</span></span>
      </label>;
    };

    return <div>
      <div style={{ marginBottom: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <V2.Boton tipo="link" onClick={function () { props.onVolver(hayCambios ? { tipo: "info", texto: "Los cambios de “" + (nombre.trim() || "el parámetro nuevo") + "” quedaron como borrador sin guardar: abrilo de nuevo para seguir." } : null); }}>← Volver al listado</V2.Boton>
        {hayCambios && <span className="v2-sub">Cambios sin guardar · quedan como borrador en este navegador hasta que toques Guardar</span>}
      </div>
      {recuperado && <V2.Aviso tipo="info">Se recuperó lo que habías cargado sin guardar{borradorIni && borradorIni.en ? (" (" + V2.fmtFecha(borradorIni.en) + " " + String(borradorIni.en).slice(11, 16) + ")") : ""}. Tocá Guardar para que quede en la plataforma, o{" "}
        <a style={{ cursor: "pointer" }} onClick={descartar}>descartá el borrador</a>.</V2.Aviso>}
      <V2.Tarjeta titulo={p ? ("Editar · " + V2.etiquetaParametro(p)) : "Nuevo parámetro de análisis"}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          {opcionTipo("cliente", "Definido por cliente", "Se usa por defecto para las llamadas de ese cliente.")}
          {opcionTipo("dasa", "Definido por DASA", "General: se puede elegir para cualquier llamada.")}
        </div>
        {p && <div className="v2-sub" style={{ marginTop: -6, marginBottom: 10 }}>El tipo no se cambia después de creado: para otro tipo, creá un parámetro nuevo.</div>}

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
          {tipo === "cliente" && <div style={{ flex: "1 1 220px" }}>
            <label htmlFor="param-cliente" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Cliente</label>
            <select id="param-cliente" value={cliente} onChange={function (e) { setCliente(e.target.value); setMsg(null); }} style={input}>
              <option value="">Elegir cliente…</option>
              {props.clientes.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
            </select>
          </div>}
          <div style={{ flex: "2 1 260px" }}>
            <label htmlFor="param-nombre" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Nombre</label>
            <input id="param-nombre" value={nombre} onChange={function (e) { setNombre(e.target.value); setMsg(null); }} placeholder={tipo === "dasa" ? "Ej: Calidad general DASA" : ("Ej: Parámetro " + (cliente || "del cliente"))} style={input} />
          </div>
        </div>
        {tipo === "cliente" && cliente && <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 14 }}>
          <input type="checkbox" checked={predet || !hermanos.length} disabled={!hermanos.length} onChange={function (e) { setPredet(e.target.checked); }} style={{ accentColor: V2.C.green }} />
          <span>Predeterminado para {cliente}{!hermanos.length ? " (es el único)" : (predActual && predet ? (" · reemplaza a “" + predActual.nombre + "”") : "")}</span>
        </label>}

        <div style={{ fontSize: 13, marginBottom: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <b>Se califica con:</b> <V2.Chip>{V2.escalaDeParametro(p ? p.id : "").nombre}</V2.Chip>
          <span className="v2-sub" style={{ display: "inline" }}>{p && V2.escalas.some(function (e) { return e.parametros.indexOf(p.id) >= 0; }) ? "" : "(la escala predeterminada) · "}se cambia en <a style={{ cursor: "pointer" }} onClick={function () { V2.irA("calificacion"); }}>Configuración → Calificación del audio</a></span>
        </div>
        <div className="v2-sub" style={{ marginBottom: 10, lineHeight: 1.5 }}>
          <b>Atributos a revisar:</b> lo que la IA verifica en cada llamada. Cada atributo se marca como cumplido o no; el % de cumplimiento (según la ponderación) define la calificación
          (<a style={{ cursor: "pointer" }} onClick={function () { V2.irA("calificacion"); }}>Configuración → Calificación del audio</a>).
          Si un atributo tiene <b>categoría que aplica</b>, solo se revisa en las llamadas con esas tipificaciones.
        </div>
        {otrosParametros.length > 0 && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8, fontSize: 13 }}>
          <label htmlFor="param-copiar-par" style={{ fontWeight: 700 }}>Copiar atributos de otro parámetro:</label>
          <select id="param-copiar-par" value="" onChange={function (e) { copiarDeParametro(e.target.value); }} style={V2.estiloInput}>
            <option value="">Elegir cliente / parámetro…</option>
            {otrosParametros.map(function (x) { return <option key={x.id} value={x.id}>{V2.etiquetaParametro(x)} · {V2.temasValidos(x.temas || []).length} atributos</option>; })}
          </select>
          <span className="v2-sub" style={{ display: "inline" }}>Reemplaza los atributos de la tabla (y el contexto, si tiene). Después se pueden ajustar.</span>
        </div>}
        {copiado && <V2.Aviso tipo="ok" onCerrar={function () { setCopiado(null); }}>
          Se copiaron {copiado.n} atributo{copiado.n === 1 ? "" : "s"} de “{copiado.de}”. Revisalos y tocá Guardar.
          {copiado.conCategorias ? " Ojo: las categorías que aplican son tipificaciones del otro cliente; revisá que correspondan a este." : ""}{" "}
          <a style={{ cursor: "pointer", fontWeight: 700 }} onClick={deshacerCopia}>Deshacer</a>
        </V2.Aviso>}
        <div className="v2-tabla-caja" style={{ marginBottom: 8 }}>
          <table className="v2-tabla" style={{ minWidth: 960 }}>
            <thead><tr>
              <th style={{ width: 28 }}>#</th>
              <th style={{ width: "18%" }}>Atributo</th>
              <th style={{ width: "24%" }}>Criterio de evaluación</th>
              <th style={{ width: "22%" }}>Puntos a verificar</th>
              <th style={{ width: 96 }} title="Cuánto cuenta este atributo en el %. Entre todos tienen que sumar 100 %.">% ponderación</th>
              <th style={{ width: "20%" }}>Categoría que aplica</th>
            </tr></thead>
            <tbody>
              {temas.map(function (t, i) {
                return <tr key={i}>
                  <td style={celda} className="v2-num">{i + 1}</td>
                  <td style={celda}><input aria-label={"Atributo " + (i + 1)} value={t.tema} placeholder="Ej: Validación de identidad" onChange={function (e) { cambiarTema(i, { tema: e.target.value }); }} style={input} /></td>
                  <td style={celda}><textarea aria-label={"Criterio de evaluación, atributo " + (i + 1)} value={t.detalle} rows={2} placeholder="Ej: Confirma que habla con el titular antes de hablar de la deuda."
                    onChange={function (e) { cambiarTema(i, { detalle: e.target.value }); }} style={Object.assign({}, input, { resize: "vertical", lineHeight: 1.4 })} /></td>
                  <td style={celda}><textarea aria-label={"Puntos a verificar, atributo " + (i + 1)} value={t.puntos || ""} rows={2} placeholder={"Uno por línea. Ej:\nNombre completo\nDNI"}
                    onChange={function (e) { cambiarTema(i, { puntos: e.target.value }); }} style={Object.assign({}, input, { resize: "vertical", lineHeight: 1.4 })} /></td>
                  <td style={celda}>
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <input aria-label={"% de ponderación, atributo " + (i + 1)} type="number" min="0" max="100" value={t.peso || ""} placeholder="0"
                        onChange={function (e) { cambiarTema(i, { peso: Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)) }); }}
                        style={Object.assign({}, input, { textAlign: "right" }, String(t.tema || "").trim() && !(parseInt(t.peso, 10) > 0) ? { borderColor: V2.C.warn, background: V2.C.warnBg } : {})}
                        title={String(t.tema || "").trim() && !(parseInt(t.peso, 10) > 0) ? "Falta el % de ponderación de este atributo" : ""} />
                      <span className="v2-sub" style={{ display: "inline" }}>%</span>
                    </span>
                  </td>
                  <td style={celda}>
                    {V2.DesplegableMulti
                      ? <V2.DesplegableMulti id={"param-cat-" + i} flotante items={opcionesCategoria(t.categorias)} seleccion={t.categorias || []}
                          todos="Todas las categorías" vacio={tipifs.error ? "No se pudieron cargar" : "Sin categorías"} cargando={tipifs.cargando}
                          buscador="Buscar tipificación…" onChange={function (n) { cambiarTema(i, { categorias: n }); }} />
                      : <span className="v2-sub">—</span>}
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
          <V2.Boton tipo="secundario" chico onClick={function () { setTemas(temas.concat([temaVacio()])); }}>+ Agregar atributo</V2.Boton>
          {!validos.length && <V2.Boton tipo="secundario" chico onClick={function () { setTemas(copiaTemas(TEMAS_EJEMPLO)); setMsg({ tipo: "info", texto: "Se cargaron atributos de ejemplo. Adaptalos y tocá Guardar." }); }}>Cargar atributos de ejemplo</V2.Boton>}
          {validos.length > 0 && pesoTotal !== 100 && <V2.Boton tipo="secundario" chico onClick={function () { setMsg(null); setTemas(repartir(temas)); }}>Repartir en partes iguales</V2.Boton>}
          <span className="v2-num" style={{ fontSize: 13, fontWeight: 700, color: pesoTotal === 100 ? V2.C.ok : V2.C.warn }}>Ponderación total: {pesoTotal} %{pesoTotal === 100 ? " ✓" : " (debería sumar 100 %)"}</span>
          <span className="v2-sub">{validos.length} atributo{validos.length === 1 ? "" : "s"} · Para quitar uno, borrá su nombre.</span>
          {tipifs.error && <span style={{ fontSize: 12, color: V2.C.danger }}>No se pudieron cargar las categorías ({tipifs.error}).</span>}
        </div>

        <label htmlFor="param-contexto" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Contexto para afinar el análisis</label>
        {props.metodos.length > 0 && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6, fontSize: 13 }}>
          <label htmlFor="param-copiar" className="v2-sub">Copiar de un método anterior:</label>
          <select id="param-copiar" value="" onChange={function (e) { cargarDeMetodo(e.target.value); }} style={V2.estiloInput}>
            <option value="">Elegir…</option>
            {props.metodos.map(function (m) { return <option key={m.id} value={m.id}>{m.titulo}{m.cliente ? (" (" + m.cliente + ")") : ""}</option>; })}
          </select>
        </div>}
        <textarea id="param-contexto" value={contexto} onChange={function (e) { setContexto(e.target.value); setMsg(null); }} rows={5}
          placeholder={tipo === "dasa" ? "Ejemplo: Criterios de calidad comunes a todas las carteras. No se considera cierre si el titular dice \"veo\" o \"te aviso\"."
            : ("Ejemplo: " + (cliente || "El cliente") + " es una cartera de mora temprana. El gestor debe ofrecer primero el pago total y recién después un plan en cuotas.")}
          style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", fontFamily: "inherit", lineHeight: 1.5, resize: "vertical" })} />

        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 13, color: V2.C.info, fontWeight: 600 }}>Ver el prompt que recibe la IA</summary>
          <div style={{ fontSize: 12, lineHeight: 1.55, marginTop: 6, background: V2.C.bg, borderRadius: 8, padding: "10px 12px", whiteSpace: "pre-wrap", maxHeight: 260, overflowY: "auto" }}>{promptFinal}</div>
        </details>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
          <V2.Boton onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : (p ? "Guardar cambios" : "Crear parámetro")}</V2.Boton>
          {hayCambios
            ? <V2.Boton tipo="secundario" onClick={function () { borrarBorrador(p); props.onVolver(null); }} title="Descarta los cambios sin guardar y vuelve al listado">Descartar cambios</V2.Boton>
            : <V2.Boton tipo="secundario" onClick={function () { props.onVolver(null); }}>Volver</V2.Boton>}
          {p && p.actualizadoEn && <span className="v2-sub" style={{ marginLeft: "auto" }}>Última modificación: {fmtFechaHora(p.actualizadoEn)} · {p.actualizadoPor || "—"}</span>}
        </div>
        {p && p.prompt && !p.temas && <div style={{ marginTop: 10 }}><V2.Aviso tipo="alerta">Este parámetro tenía solo un prompt de texto: quedó en el contexto. Cargá los atributos en la tabla para que la calificación use el % de cumplimiento.</V2.Aviso></div>}
        {msg && <div ref={msgRef} style={{ marginTop: 10 }}><V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso></div>}
      </V2.Tarjeta>
    </div>;
  }

  // ── Listado ────────────────────────────────────────────────────────────────────────────
  function PantallaParametros() {
    var par = V2.useParametros();
    var stC = useState(null); var clientes = stC[0], setClientes = stC[1];
    var stMe = useState([]); var metodos = stMe[0], setMetodos = stMe[1];
    var stEd = useState(null); var editando = stEd[0], setEditando = stEd[1];   // null | {parametro|null}
    var stCat = useState([]); var catalogo = stCat[0], setCatalogo = stCat[1];   // [{cliente, carteras:[{crm,nombre}]}]
    var stF = useState(""); var filtro = stF[0], setFiltro = stF[1];             // "" | "dasa" | <cliente>
    var stB = useState(null); var borrando = stB[0], setBorrando = stB[1];      // id a confirmar
    var stMsg = useState(null); var msg = stMsg[0], setMsg = stMsg[1];

    useEffect(function () {
      V2.api(V2.config.api.catalogo, { accion: "clientes" })
        .then(function (d) { setCatalogo(d.clientes || []); var l = (d.clientes || []).map(function (c) { return c.cliente; }); setClientes(l.length ? l : CLIENTES_RESPALDO); })
        .catch(function () { setClientes(CLIENTES_RESPALDO); });
      V2.db.collection(V2.config.col.metodos).get()
        .then(function (sn) { setMetodos(sn.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).filter(function (m) { return m.prompt; })
          .sort(function (a, b) { return String(a.titulo || "").localeCompare(String(b.titulo || ""), "es"); })); })
        .catch(function () { setMetodos([]); });
    }, []);

    if (!clientes || par.cargando) return <V2.Cargando texto="Cargando parámetros…" />;
    var lista = par.lista;
    // Clientes del catálogo + los que ya tienen parámetro aunque no estén en el catálogo.
    var todosClientes = clientes.slice();
    lista.forEach(function (p) { if (p.cliente && todosClientes.indexOf(p.cliente) < 0) todosClientes.push(p.cliente); });

    if (editando) return <EditorParametro parametro={editando.parametro} lista={lista} clientes={todosClientes} catalogo={catalogo} metodos={metodos}
      onVolver={function (m) { setEditando(null); setMsg(m); }} />;

    var visibles = lista.filter(function (p) { return !filtro || (filtro === "dasa" ? p.tipo === "dasa" : p.cliente === filtro); });
    var sinParam = clientes.filter(function (c) { return !V2.parametroPredeterminado(lista, c); });

    var eliminar = function (p) {
      var col = V2.db.collection(V2.config.col.parametros);
      var batch = V2.db.batch();
      batch.delete(col.doc(p.id));
      // Si era el predeterminado, pasa a serlo el más reciente que quede de ese cliente.
      if (p.tipo === "cliente" && p.predeterminado) {
        var resto = lista.filter(function (x) { return x.id !== p.id && x.tipo === "cliente" && x.cliente === p.cliente; })
          .sort(function (a, b) { return String(b.actualizadoEn).localeCompare(String(a.actualizadoEn)); });
        if (resto[0]) batch.update(col.doc(resto[0].id), { predeterminado: true });
      }
      batch.commit()
        .then(function () { setBorrando(null); setMsg({ tipo: "ok", texto: "Se eliminó “" + p.nombre + "”. Los análisis ya hechos con él se conservan." }); })
        .catch(function (e) { setBorrando(null); setMsg({ tipo: "error", texto: "No se pudo eliminar: " + ((e && e.message) || e) }); });
    };

    return <div>
      <style>{".v2p-fila{cursor:pointer}.v2p-fila:hover td{background:#f3f6f1}.v2p-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
        + ".v2p-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
        + ".v2p-basurero:hover{color:#c0392b;background:#fbe9e7}.v2p-basurero:focus-visible{outline:2px solid #c0392b}"}</style>
      {par.error && <V2.Aviso tipo="error">{par.error}</V2.Aviso>}
      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <span className="v2-sub"><b className="v2-num">{lista.length}</b> parámetro{lista.length === 1 ? "" : "s"} · <b className="v2-num">{lista.filter(function (p) { return p.tipo === "dasa"; }).length}</b> de DASA</span>
        <span className="v2-sub">· Tocá una fila para verla o editarla</span>
        <select aria-label="Filtrar por cliente" value={filtro} onChange={function (e) { setFiltro(e.target.value); }} style={V2.estiloInput}>
          <option value="">Todos</option>
          <option value="dasa">Definidos por DASA</option>
          {todosClientes.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
        </select>
        <span style={{ marginLeft: "auto" }}><V2.Boton onClick={function () { setMsg(null); setEditando({ parametro: null }); }}>+ Nuevo parámetro</V2.Boton></span>
      </div>

      {V2.hayBorradorParametro(null) && <V2.Aviso tipo="info">Tenés un parámetro nuevo a medio cargar.{" "}
        <a style={{ cursor: "pointer" }} onClick={function () { setMsg(null); setEditando({ parametro: null }); }}>Seguir cargándolo</a></V2.Aviso>}
      {sinParam.length > 0 && <V2.Aviso tipo="alerta">Clientes sin parámetro predeterminado: {sinParam.join(" · ")}. Sus llamadas se pueden analizar eligiendo un parámetro de DASA o de otro cliente.</V2.Aviso>}

      {!lista.length ? <div className="v2-tarjeta" style={{ textAlign: "center", padding: "36px 20px" }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Todavía no hay parámetros</div>
          <div className="v2-sub" style={{ marginBottom: 14 }}>Creá uno por cliente o uno general de DASA con los atributos que la IA tiene que revisar.</div>
          <V2.Boton onClick={function () { setEditando({ parametro: null }); }}>+ Nuevo parámetro</V2.Boton>
        </div>
        : <div className="v2-tabla-caja">
          <table className="v2-tabla v2-tarjetas">
            <thead><tr><th>Parámetro</th><th>Definido por</th><th>Atributos</th><th>Última modificación</th><th><span className="v2-sub" style={{ display: "none" }}>Eliminar</span></th></tr></thead>
            <tbody>
              {visibles.map(function (p) {
                var nTemas = p.temas ? V2.temasValidos(p.temas).length : 0;
                return <React.Fragment key={p.id}>
                  <tr className="v2p-fila" tabIndex={0} role="button" aria-label={"Abrir " + p.nombre}
                    onClick={function () { setMsg(null); setEditando({ parametro: p }); }}
                    onKeyDown={function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMsg(null); setEditando({ parametro: p }); } }}>
                    <td><div style={{ fontWeight: 700 }}>{p.nombre}</div>
                      {p.tipo === "cliente" && p.predeterminado && <span className="v2-sub">Predeterminado para {p.cliente}</span>}
                      {V2.hayBorradorParametro(p) && <span style={{ display: "block", fontSize: 11, color: V2.C.warn, marginTop: 2 }}>✎ Tiene cambios sin guardar</span>}</td>
                    <td data-label="Definido por">{p.tipo === "dasa" ? <V2.Chip color={V2.C.info}>DASA</V2.Chip> : <V2.Chip>{p.cliente}</V2.Chip>}</td>
                    <td data-label="Atributos" className="v2-num">{nTemas ? nTemas : <span style={{ color: V2.C.warn }}>Solo texto</span>}</td>
                    <td data-label="Modificado">{fmtFechaHora(p.actualizadoEn)}<span className="v2-sub">{p.actualizadoPor || "—"}</span></td>
                    <td style={{ width: 48, textAlign: "right" }}>
                      <button type="button" className="v2p-basurero" title={"Eliminar " + p.nombre} aria-label={"Eliminar " + p.nombre}
                        onClick={function (e) { e.stopPropagation(); setBorrando(p.id); }} onKeyDown={function (e) { e.stopPropagation(); }}>
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                  {borrando === p.id && <tr><td colSpan={5} style={{ padding: "0 10px 10px" }}>
                    <V2.Aviso tipo="alerta">
                      ¿Eliminar “{p.nombre}”? Ya no se va a poder elegir para analizar; los análisis hechos con él se conservan.{" "}
                      <V2.Boton tipo="peligro" chico onClick={function () { eliminar(p); }}>Sí, eliminar</V2.Boton>{" "}
                      <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(null); }}>Cancelar</V2.Boton>
                    </V2.Aviso>
                  </td></tr>}
                </React.Fragment>;
              })}
              {!visibles.length && <tr><td colSpan={5} className="v2-sub" style={{ padding: 20, textAlign: "center" }}>No hay parámetros con ese filtro.</td></tr>}
            </tbody>
          </table>
        </div>}
    </div>;
  }

  V2.registrar({ id: "parametros", titulo: "Parámetros de Análisis", grupo: "Configuración", icono: "🎯", orden: 0, componente: PantallaParametros });
})();
