// ═══════════════════════════════════════════════════════════════════════════════════════
// Plan de capacitación de ingreso de gestores (14/12/2026).
// Capacitación → Material → botón "📋 Plan de ingreso de gestores": el documento se ve como una
// hoja con membrete, se edita en el lugar (negrita, títulos, listas numeradas/viñetas, sangría para
// sub-puntos) y se descarga en Word (.doc) o PDF (imprimir → Guardar como PDF).
// Firestore: cap2_config/plan_ingreso = {html, actualizadoPor, actualizadoEn}. Si el doc no existe
// se muestra el texto por defecto (PLAN_DEFECTO) y no se escribe nada hasta que alguien guarde.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef;
  var VERDE = "#2f5d2c", VERDE2 = "#437540";

  var PLAN_DEFECTO = ""
    + "<h1>Plan de capacitación de ingreso de gestores</h1>"
    + "<h2>Protocolo inicial</h2>"
    + "<p>Una vez confirmado el ingreso del postulante, RRHH lo convoca al inicio de la capacitación con fecha y horario.</p>"
    + "<p>El postulante es recibido por personal de RRHH y, luego de una visita general al sector de trabajo, se lo invita a la sala de capacitación, en donde:</p>"
    + "<ol>"
    + "<li>Se le entrega un set de bienvenida definido por RRHH (incluyendo tarjeta de acceso y usuario y clave de Humand).</li>"
    + "<li>Personal de RRHH expone información relevante de la organización.</li>"
    + "<li>Firma reglamentos, normas y demás documentación de RRHH.</li>"
    + "<li>Personal de Capacitación y Calidad se presenta y le entrega usuario y contraseña de Neotel y de la plataforma de capacitación.</li>"
    + "<li>Personal de Capacitación y Calidad explica el plan de capacitación y le entrega el documento respectivo.</li>"
    + "</ol>"
    + "<h2>Plan de capacitación al nuevo gestor</h2>"
    + "<ol>"
    + "<li>Se le otorgan <b>48 hs</b> para la lectura del material de inducción y de cartera, y para rendir los exámenes online.</li>"
    + "<li>Se le explica la metodología de los exámenes online y se lo cita a las 48 hs, momento en el que debe haber aprobado los exámenes.</li>"
    + "<li>En la cita final de capacitación se hará:"
    + "<ol><li>Una revisión del uso de Neotel.</li><li>Un repaso de la cartera asignada.</li><li>Examen A y B.</li></ol>"
    + "</li>"
    + "<li>De aprobarse, se lo convocará al inicio de actividades.</li>"
    + "</ol>";

  // ── Limpieza del HTML: solo títulos, párrafos, listas y negrita/cursiva/subrayado, sin atributos.
  var PERMITIDAS = { H1: "h1", H2: "h2", H3: "h3", P: "p", OL: "ol", UL: "ul", LI: "li", B: "b", STRONG: "b", I: "i", EM: "i", U: "u", BR: "br", DIV: "p" };
  function escTxt(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function limpiarNodo(n) {
    if (n.nodeType === 3) return escTxt(n.nodeValue);
    if (n.nodeType !== 1) return "";
    var hijos = ""; for (var i = 0; i < n.childNodes.length; i++) hijos += limpiarNodo(n.childNodes[i]);
    var t = PERMITIDAS[n.tagName];
    if (!t) return hijos;                       // span, font, etc.: se queda el contenido
    if (t === "br") return "<br>";
    if (t === "p" && n.parentNode && n.parentNode.tagName === "LI") return hijos;   // <div> dentro de un punto
    return "<" + t + ">" + hijos + "</" + t + ">";
  }
  function limpiarHtml(html) {
    var doc = new DOMParser().parseFromString("<body>" + String(html || "") + "</body>", "text/html");
    var out = ""; var b = doc.body;
    for (var i = 0; i < b.childNodes.length; i++) {
      var n = b.childNodes[i];
      if (n.nodeType === 3) { if (n.nodeValue.trim()) out += "<p>" + escTxt(n.nodeValue) + "</p>"; }
      else out += limpiarNodo(n);
    }
    return out.replace(/<p>(\s|<br>)*<\/p>/g, "");
  }

  // ── Estilos en línea (Word y PDF) ─────────────────────────────────────────────────────
  var EST = {
    h1: "font-size:22px;color:" + VERDE + ";margin:4px 0 14px;font-weight:700",
    h2: "font-size:16px;color:" + VERDE + ";margin:22px 0 8px;padding:4px 0 4px 10px;border-left:4px solid " + VERDE2 + ";background:#f1f6ef;font-weight:700",
    h3: "font-size:14px;color:#1d2a1f;margin:14px 0 6px;font-weight:700",
    p: "margin:6px 0;line-height:1.55", ol: "margin:6px 0 6px 24px;padding:0", ul: "margin:6px 0 6px 24px;padding:0", li: "margin:4px 0;line-height:1.5"
  };
  function conEstilos(html) {
    var doc = new DOMParser().parseFromString("<body>" + html + "</body>", "text/html");
    ["h1", "h2", "h3", "p", "ol", "ul", "li"].forEach(function (t) {
      var ns = doc.body.getElementsByTagName(t);
      for (var i = 0; i < ns.length; i++) ns[i].setAttribute("style", EST[t] + (t === "ol" && ns[i].parentNode.tagName === "LI" ? ";list-style-type:lower-alpha" : ""));
    });
    return doc.body.innerHTML;
  }
  function fechaTxt(iso) { var s = String(iso || "").slice(0, 10); return s ? s.split("-").reverse().join("/") : ""; }
  function membrete(logo) {
    return "<table style='width:100%;border-collapse:collapse;margin:0 0 6px'><tr>"
      + "<td style='vertical-align:middle;padding:0 0 10px'>" + (logo ? "<img src='" + logo + "' alt='DASA' height='46' style='height:46px'>" : "<b style='font-size:22px;color:" + VERDE + "'>DASA</b>") + "</td>"
      + "<td style='vertical-align:middle;text-align:right;padding:0 0 10px;color:#6b7a6c;font-size:11px;letter-spacing:.08em;text-transform:uppercase'>Capacitación y Calidad<br><span style='letter-spacing:0;text-transform:none;font-size:12px;color:#1d2a1f'>Plan de ingreso de gestores</span></td>"
      + "</tr></table><div style='height:4px;background:" + VERDE2 + ";border-radius:2px;margin-bottom:16px'></div>";
  }
  function pie(info) {
    return "<div style='margin-top:28px;padding-top:10px;border-top:2px solid " + VERDE2 + ";font-size:11px;color:#6b7a6c'>DASA · Capacitación y Calidad · Documento de uso interno."
      + (info && info.actualizadoEn ? " Última actualización: " + fechaTxt(info.actualizadoEn) + "." : "") + "</div>";
  }
  function documentoHtml(html, logo, info) {
    return "<div style='font-family:Calibri,Segoe UI,Arial,sans-serif;color:#1d2a1f;font-size:14px;line-height:1.55'>"
      + membrete(logo) + conEstilos(html) + pie(info) + "</div>";
  }
  function logoDataUrl() {
    return fetch("img/logo-dasa.png").then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = function () { ok(""); }; fr.readAsDataURL(b); });
    }).catch(function () { return ""; });
  }
  function bajar(blob, nombre) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function descargarWord(html, info) {
    return logoDataUrl().then(function (logo) {
      var doc = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>"
        + "<head><meta charset='utf-8'><title>Plan de ingreso de gestores</title></head><body>" + documentoHtml(html, logo, info) + "</body></html>";
      bajar(new Blob(["﻿", doc], { type: "application/msword" }), "Plan de ingreso de gestores.doc");
    });
  }
  // PDF: se imprime solo la hoja (el navegador ofrece "Guardar como PDF"). Sin ventanas nuevas.
  function imprimir(html, info) {
    var caja = document.createElement("div");
    caja.id = "v2pi-imprimir";
    caja.innerHTML = documentoHtml(html, "img/logo-dasa.png", info);
    var est = document.createElement("style");
    est.textContent = "@media print{html,body{background:#fff!important}body>*:not(#v2pi-imprimir){display:none!important}#v2pi-imprimir{display:block!important}@page{margin:18mm}}#v2pi-imprimir{display:none}";
    document.body.appendChild(est); document.body.appendChild(caja);
    var limpiar = function () { caja.remove(); est.remove(); window.removeEventListener("afterprint", limpiar); };
    window.addEventListener("afterprint", limpiar);
    var img = caja.querySelector("img");
    var listo = function () { setTimeout(function () { window.print(); setTimeout(limpiar, 1500); }, 50); };
    if (img && !img.complete) { img.onload = listo; img.onerror = listo; } else listo();
  }

  var refDoc = function () { return V2.db.collection("cap2_config").doc("plan_ingreso"); };

  var CSS = ".v2pi-hoja{background:#e9eee8;border-radius:8px;padding:18px}"
    + ".v2pi-doc{background:#fff;max-width:860px;margin:0 auto;padding:30px 38px;box-shadow:0 2px 10px rgba(0,0,0,.12);border-radius:4px;font-family:Calibri,'Segoe UI',Arial,sans-serif;color:#1d2a1f;font-size:14.5px;line-height:1.55}"
    + ".v2pi-cuerpo h1{font-size:22px;color:" + VERDE + ";margin:4px 0 14px}"
    + ".v2pi-cuerpo h2{font-size:16px;color:" + VERDE + ";margin:22px 0 8px;padding:4px 0 4px 10px;border-left:4px solid " + VERDE2 + ";background:#f1f6ef}"
    + ".v2pi-cuerpo h3{font-size:14px;margin:14px 0 6px}.v2pi-cuerpo p{margin:6px 0}.v2pi-cuerpo ol,.v2pi-cuerpo ul{margin:6px 0 6px 24px;padding:0}.v2pi-cuerpo li{margin:4px 0}"
    + ".v2pi-cuerpo ol ol{list-style:lower-alpha}"
    + ".v2pi-cuerpo[contenteditable=true]{outline:2px dashed #9dbb98;outline-offset:8px;border-radius:2px;min-height:200px}"
    + ".v2pi-cuerpo[contenteditable=true]:focus{outline-color:" + VERDE2 + "}"
    + ".v2pi-barra{position:sticky;top:0;z-index:2;display:flex;gap:4px;flex-wrap:wrap;align-items:center;background:#fff;border:1px solid #d5ded3;border-radius:8px;padding:6px 8px;margin:0 auto 12px;max-width:860px;box-shadow:0 1px 4px rgba(0,0,0,.06)}"
    + ".v2pi-barra button{border:1px solid transparent;background:none;border-radius:6px;padding:5px 9px;font-size:13px;cursor:pointer;color:#1d2a1f}"
    + ".v2pi-barra button:hover{background:#eef4ec;border-color:#d5ded3}.v2pi-barra button:focus-visible{outline:2px solid " + VERDE2 + "}"
    + ".v2pi-sep{width:1px;height:20px;background:#d5ded3;margin:0 4px}";

  function PlanIngreso(props) {
    var puedeEditar = V2.puede("capacitacion");
    var stD = useState(null); var info = stD[0], setInfo = stD[1];          // {html, actualizadoPor, actualizadoEn, porDefecto}
    var stEd = useState(false); var editando = stEd[0], setEditando = stEd[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stOk = useState(""); var ok = stOk[0], setOk = stOk[1];
    var stCam = useState(false); var cambios = stCam[0], setCambios = stCam[1];
    var stSalir = useState(false); var confirmarSalir = stSalir[0], setConfirmarSalir = stSalir[1];
    var cuerpo = useRef(null);

    useEffect(function () {
      refDoc().get().then(function (s) {
        var d = s.exists ? s.data() : null;
        if (d && d.html) setInfo({ html: limpiarHtml(d.html), actualizadoPor: d.actualizadoPor || "", actualizadoEn: d.actualizadoEn || "" });
        else setInfo({ html: PLAN_DEFECTO, porDefecto: true });
      }).catch(function (e) { setErr("No se pudo leer el plan guardado (" + ((e && e.message) || e) + "). Se muestra el texto original."); setInfo({ html: PLAN_DEFECTO, porDefecto: true }); });
    }, []);
    // Al entrar a editar se carga el HTML una sola vez (el contentEditable no lo controla React).
    useEffect(function () {
      if (cuerpo.current && info) cuerpo.current.innerHTML = info.html;
      if (editando && cuerpo.current) cuerpo.current.focus();
    }, [editando, info]);

    if (!info) return <V2.Cargando texto="Cargando el plan de ingreso…" />;

    var htmlActual = function () { return editando && cuerpo.current ? limpiarHtml(cuerpo.current.innerHTML) : info.html; };
    var cmd = function (c, v) { if (cuerpo.current) cuerpo.current.focus(); document.execCommand(c, false, v || null); setCambios(true); };
    var guardar = function () {
      var html = htmlActual();
      if (!html.replace(/<[^>]+>/g, "").trim()) { setErr("El documento quedó vacío: escribí el plan antes de guardar."); return; }
      setGuardando(true); setErr(""); setOk("");
      var datos = { html: html, actualizadoPor: (V2.usuario && (V2.usuario.nombre || V2.usuario.email)) || "", actualizadoEn: new Date().toISOString() };
      refDoc().set(datos).then(function () {
        setInfo(datos); setEditando(false); setCambios(false); setGuardando(false); setOk("Plan guardado.");
      }).catch(function (e) { setGuardando(false); setErr("No se pudo guardar: " + ((e && e.message) || e)); });
    };
    var cancelar = function () { setEditando(false); setCambios(false); setErr(""); if (cuerpo.current) cuerpo.current.innerHTML = info.html; };
    var volver = function () { if (editando && cambios) { setConfirmarSalir(true); return; } props.onVolver(); };
    var word = function () { setErr(""); descargarWord(htmlActual(), info).catch(function () { setErr("No se pudo armar el Word."); }); };

    var B = function (p) { return <button type="button" title={p.t} aria-label={p.t} onMouseDown={function (e) { e.preventDefault(); }} onClick={p.on}>{p.children}</button>; };

    return <div>
      <style>{CSS}</style>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <V2.Boton tipo="secundario" onClick={volver}>← Volver</V2.Boton>
        <span style={{ fontWeight: 700, fontSize: 16 }}>📋 Plan de ingreso de gestores</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {editando ? <React.Fragment>
            <V2.Boton tipo="secundario" onClick={cancelar} disabled={guardando}>Cancelar</V2.Boton>
            <V2.Boton onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "💾 Guardar"}</V2.Boton>
          </React.Fragment> : <React.Fragment>
            {puedeEditar && <V2.Boton tipo="secundario" onClick={function () { setOk(""); setErr(""); setEditando(true); }}>✎ Editar</V2.Boton>}
            <V2.Boton tipo="secundario" onClick={word}>⬇ Descargar Word</V2.Boton>
            <V2.Boton tipo="secundario" onClick={function () { imprimir(htmlActual(), info); }}>⬇ Descargar PDF</V2.Boton>
          </React.Fragment>}
        </span>
      </div>
      {confirmarSalir && <V2.Aviso tipo="alerta">Tenés cambios sin guardar. ¿Salir igual?{" "}
        <V2.Boton tipo="peligro" chico onClick={function () { setConfirmarSalir(false); props.onVolver(); }}>Salir sin guardar</V2.Boton>{" "}
        <V2.Boton tipo="secundario" chico onClick={function () { setConfirmarSalir(false); }}>Seguir editando</V2.Boton></V2.Aviso>}
      {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
      {ok && <V2.Aviso tipo="ok" onCerrar={function () { setOk(""); }}>{ok}</V2.Aviso>}
      <div className="v2-sub" style={{ margin: "0 0 10px" }}>
        {info.porDefecto ? "Texto original del plan (todavía nadie lo modificó)." : ("Última actualización: " + fechaTxt(info.actualizadoEn) + (info.actualizadoPor ? " · " + info.actualizadoPor : "") + ".")}
        {" "}PDF: se abre la ventana de impresión; elegí “Guardar como PDF”.
      </div>

      <div className="v2pi-hoja">
        {editando && <div className="v2pi-barra" role="toolbar" aria-label="Formato del texto">
          <B t="Título principal" on={function () { cmd("formatBlock", "<h1>"); }}><b>Título</b></B>
          <B t="Subtítulo de sección" on={function () { cmd("formatBlock", "<h2>"); }}><b style={{ color: VERDE }}>Sección</b></B>
          <B t="Texto normal" on={function () { cmd("formatBlock", "<p>"); }}>Párrafo</B>
          <span className="v2pi-sep" />
          <B t="Negrita" on={function () { cmd("bold"); }}><b>N</b></B>
          <B t="Cursiva" on={function () { cmd("italic"); }}><i>K</i></B>
          <B t="Subrayado" on={function () { cmd("underline"); }}><u>S</u></B>
          <span className="v2pi-sep" />
          <B t="Lista numerada" on={function () { cmd("insertOrderedList"); }}>1. Lista</B>
          <B t="Lista con viñetas" on={function () { cmd("insertUnorderedList"); }}>• Viñetas</B>
          <B t="Convertir en sub-punto (sangría)" on={function () { cmd("indent"); }}>→ Sub-punto</B>
          <B t="Quitar sangría" on={function () { cmd("outdent"); }}>← Quitar sangría</B>
          <span className="v2pi-sep" />
          <B t="Deshacer" on={function () { cmd("undo"); }}>↶</B>
          <B t="Rehacer" on={function () { cmd("redo"); }}>↷</B>
          {!info.porDefecto && <B t="Volver al texto original del plan" on={function () { if (cuerpo.current) { cuerpo.current.innerHTML = PLAN_DEFECTO; setCambios(true); } }}>↺ Texto original</B>}
        </div>}
        <div className="v2pi-doc">
          <div dangerouslySetInnerHTML={{ __html: membrete("img/logo-dasa.png") }} />
          <div className="v2pi-cuerpo" ref={cuerpo} contentEditable={editando} suppressContentEditableWarning
            onInput={function () { setCambios(true); }} aria-label="Texto del plan de ingreso" />
          <div dangerouslySetInnerHTML={{ __html: pie(info) }} />
        </div>
      </div>
    </div>;
  }

  V2.PlanIngreso = PlanIngreso;
  V2._planIngreso = { limpiarHtml: limpiarHtml, PLAN_DEFECTO: PLAN_DEFECTO };
})();
