// ═══════════════════════════════════════════════════════════════════════════════════════
// "Listado de auditorías" (03/12/2026).
//   · Configuración → Listado de auditorías: template del listado (título, carpeta de Drive,
//     columnas y sus encabezados). Firestore: configuracion/listado_auditorias.
//   · V2.ModalListado (lo abre Buscar y analizar con las llamadas tildadas): crea en Google
//     Drive una carpeta con las grabaciones + un Google Sheet con el listado, o baja lo mismo
//     en un .zip (carpeta con las grabaciones + listado .xlsx).
// Drive: token OAuth de Google con el permiso drive.file (V2.tokenGoogleDrive). El Sheet se
// crea subiendo un .xlsx (librería XLSX) que Drive convierte a Google Sheets.
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var DOC = "listado_auditorias";

  // Campos disponibles para las columnas (clave → encabezado por defecto).
  var CAMPOS = [
    { k: "fecha", t: "Fecha" }, { k: "hora", t: "Hora" }, { k: "cliente", t: "Cliente" }, { k: "cartera", t: "Cartera" },
    { k: "idLlamada", t: "ID de llamada" }, { k: "gestor", t: "Gestor" }, { k: "deudor", t: "Deudor" }, { k: "dni", t: "DNI" },
    { k: "telefono", t: "Teléfono" }, { k: "duracion", t: "Duración" }, { k: "tipif", t: "Tipificación" },
    { k: "parametro", t: "Parámetro de análisis" }, { k: "calificacion", t: "Calificación" }, { k: "cumplimiento", t: "% cumplimiento" },
    { k: "temasCumplidos", t: "Atributos cumplidos" }, { k: "temasNoCumplidos", t: "Atributos no cumplidos" },
    { k: "justificacion", t: "Justificación" }, { k: "recomendacion", t: "Recomendación" },
    { k: "grabacion", t: "Grabación" }, { k: "analizadoPor", t: "Analizado por" }, { k: "analizadoEn", t: "Fecha de análisis" }
  ];
  var ACTIVAS_DEFECTO = ["fecha", "cliente", "idLlamada", "gestor", "deudor", "dni", "duracion", "tipif", "parametro", "calificacion", "cumplimiento", "temasNoCumplidos", "justificacion", "grabacion"];
  function plantillaDefecto() {
    return {
      titulo: "Auditoría {fecha}", carpetaDrive: "",
      columnas: CAMPOS.map(function (c) { return { campo: c.k, encabezado: c.t, activa: ACTIVAS_DEFECTO.indexOf(c.k) >= 0 }; })
        .sort(function (a, b) { return (b.activa ? 1 : 0) - (a.activa ? 1 : 0) || ACTIVAS_DEFECTO.indexOf(a.campo) - ACTIVAS_DEFECTO.indexOf(b.campo); })
    };
  }
  // Completa una plantilla guardada con los campos nuevos que no tenga.
  function normalizar(x) {
    var base = plantillaDefecto();
    if (!x) return base;
    var cols = (x.columnas || []).filter(function (c) { return CAMPOS.some(function (k) { return k.k === c.campo; }); })
      .map(function (c) { return { campo: c.campo, encabezado: c.encabezado || "", activa: !!c.activa }; });
    CAMPOS.forEach(function (k) { if (!cols.some(function (c) { return c.campo === k.k; })) cols.push({ campo: k.k, encabezado: k.t, activa: false }); });
    return { titulo: x.titulo || base.titulo, carpetaDrive: x.carpetaDrive || "", columnas: cols, actualizadoPor: x.actualizadoPor || "", actualizadoEn: x.actualizadoEn || "" };
  }
  function nombreCampo(k) { var c = CAMPOS.filter(function (x) { return x.k === k; })[0]; return c ? c.t : k; }

  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function ahoraTexto() { var d = new Date(); return V2.hoy().split("-").reverse().join("-") + " " + p2(d.getHours()) + "." + p2(d.getMinutes()); }
  function resolverTitulo(patron, n) {
    var u = (V2.usuario && (V2.usuario.nombre || V2.usuario.email)) || "";
    return String(patron || "Auditoría {fecha}").replace(/\{fecha\}/g, ahoraTexto()).replace(/\{usuario\}/g, u).replace(/\{cantidad\}/g, String(n)).trim() || ("Auditoría " + ahoraTexto());
  }
  function nombreSeguro(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._ -]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "x"; }
  function carpetaIdDe(txt) {
    var s = String(txt || "").trim(); if (!s) return "";
    var m = /\/folders\/([A-Za-z0-9_-]+)/.exec(s) || /[?&]id=([A-Za-z0-9_-]+)/.exec(s);
    return m ? m[1] : (/^[A-Za-z0-9_-]{10,}$/.test(s) ? s : "");
  }

  // Hook: plantilla vigente (en vivo).
  function usePlantilla() {
    var st = useState(null); var val = st[0], setVal = st[1];
    useEffect(function () {
      return V2.db.collection(V2.config.col.listado).doc(DOC).onSnapshot(function (d) { setVal(normalizar(d && d.exists ? d.data() : null)); }, function () { setVal(normalizar(null)); });
    }, []);
    return val;
  }

  // ── Datos de una fila del listado ──────────────────────────────────────────────────────
  function esBinario(an) {
    var cr = Array.isArray(an && an.criterios) ? an.criterios : [];
    return cr.length > 0 && cr.every(function (c) { return !c || c.aplica === false || c.puntaje === 0 || c.puntaje === 100; });
  }
  function valorCampo(k, it, mapaOps) {
    var r = it.r, f = it.f, an = r.analisis || {}, cr = Array.isArray(an.criterios) ? an.criterios : [];
    var valida = r.es_valida !== false, s = typeof r.score === "number" ? r.score : null;
    var nom = function (c) { return c.nombre || c.criterio || ""; };
    switch (k) {
      case "fecha": return V2.fmtFecha(f.inicio || r.fecha);
      case "hora": return String(f.inicio || "").slice(11, 16);
      case "cliente": return r.cliente || f.cliente || "";
      case "cartera": return r.cartera || f.cartera || "";
      case "idLlamada": return r.idLlamada || f.idLlamada || "";
      case "gestor": return V2.nombreOperador(mapaOps, r.usuario || f.usuario);
      case "deudor": return r.titular || f.titular || "";
      case "dni": return r.dni || f.dni || "";
      case "telefono": return f.telefono || "";
      case "duracion": return V2.fmtDur(r.durSeg || f.durSeg);
      case "tipif": return r.tipif || f.tipif || "";
      case "parametro": return r.metodoTitulo || "";
      case "calificacion": if (!valida) return "No apta"; var n = V2.calificarResultado(r); return n ? n.nombre : "";
      case "cumplimiento": return valida && s !== null ? Math.round(s) : "";
      case "temasCumplidos": return esBinario(an) ? cr.filter(function (c) { return c && c.puntaje === 100; }).map(nom).join(" · ") : "";
      case "temasNoCumplidos": return esBinario(an) ? cr.filter(function (c) { return c && c.puntaje === 0; }).map(function (c) { return nom(c) + (c.comentario ? (": " + c.comentario) : ""); }).join(" · ") : "";
      case "justificacion": return valida ? (an.analisis || "") : ("No apta: " + (an.motivo_invalida || an.motivo || "sin motivo"));
      case "recomendacion": return an.recomendacion || "";
      case "grabacion": return it.archivo || "";
      case "analizadoPor": return r.analizadoPor || "";
      case "analizadoEn": return V2.fmtFecha(r.analizadoEn);
    }
    return "";
  }
  // Arma el .xlsx del listado. links: true → la columna Grabación es un hipervínculo (it.link).
  function armarXlsx(items, plantilla, mapaOps, tituloHoja) {
    var cols = plantilla.columnas.filter(function (c) { return c.activa; });
    var aoa = [cols.map(function (c) { return c.encabezado || nombreCampo(c.campo); })];
    items.forEach(function (it) { aoa.push(cols.map(function (c) { return valorCampo(c.campo, it, mapaOps); })); });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    var anchos = { justificacion: 60, temasNoCumplidos: 50, temasCumplidos: 40, recomendacion: 45, grabacion: 34, parametro: 26, gestor: 22, deudor: 24, cliente: 18 };
    ws["!cols"] = cols.map(function (c) { return { wch: anchos[c.campo] || 14 }; });
    var iGrab = -1; cols.forEach(function (c, i) { if (c.campo === "grabacion") iGrab = i; });
    if (iGrab >= 0) items.forEach(function (it, i) {
      if (!it.link) return;
      var ref = XLSX.utils.encode_cell({ r: i + 1, c: iGrab });
      if (ws[ref]) ws[ref].l = { Target: it.link, Tooltip: "Abrir la grabación" };
    });
    ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: cols.length - 1 } }) };
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, String(tituloHoja || "Auditoría").slice(0, 31).replace(/[\\\/?*\[\]:]/g, " "));
    var buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  // ── Audio ──────────────────────────────────────────────────────────────────────────────
  function bajarAudio(grab) {
    return fetch(V2.urlAudio(grab), { credentials: "same-origin" }).then(function (resp) {
      var ct = resp.headers.get("content-type") || "";
      if (!resp.ok || ct.indexOf("json") >= 0 || ct.indexOf("html") >= 0) throw new Error("no está en el NAS");
      return resp.blob();
    });
  }
  function nombreArchivo(it, blob) {
    var grab = String(it.r.grabacion || it.f.grabacion || "");
    var ext = (/\.(wav|mp3|gsm|ogg)$/i.exec(grab) || [])[1] || (blob && blob.type.indexOf("mpeg") >= 0 ? "mp3" : "wav");
    var nivel = valorCampo("calificacion", it, {});
    return nombreSeguro([String(it.f.inicio || it.r.fecha || "").slice(0, 10), it.r.cliente || it.f.cliente, it.r.idLlamada || it.f.idLlamada, nivel].filter(Boolean).join("_")).replace(/ /g, "-") + "." + ext.toLowerCase();
  }
  // Corre fn(item) de a `n` en paralelo, informando avance. Un error con .fatal corta todo.
  function enLotes(items, n, fn, onAvance) {
    var i = 0, hechos = 0, fatal = null;
    var worker = function () {
      if (fatal || i >= items.length) return Promise.resolve();
      var it = items[i++];
      return Promise.resolve().then(function () { return fn(it); }).catch(function (e) { if (e && e.fatal) fatal = e; })
        .then(function () { hechos++; onAvance(hechos); return worker(); });
    };
    var hilos = []; for (var k = 0; k < Math.min(n, items.length); k++) hilos.push(worker());
    return Promise.all(hilos).then(function () { if (fatal) throw fatal; });
  }

  // ── Google Drive ───────────────────────────────────────────────────────────────────────
  var DRIVE = "https://www.googleapis.com/drive/v3/files";
  var DRIVE_UP = "https://www.googleapis.com/upload/drive/v3/files";
  // Pide (o reusa) un token de Google con permiso para crear archivos en Drive. Tiene que
  // llamarse directo desde el click (abre un popup de Google la primera vez en la sesión).
  V2.tokenGoogleDrive = function () {
    if (V2._gTok && V2._gTok.exp > Date.now()) return Promise.resolve(V2._gTok.token);
    var u = V2.auth && V2.auth.currentUser;
    if (!u || !u.reauthenticateWithPopup) return Promise.reject(new Error("Para crear en Google Drive hay que entrar con la cuenta de Google de DASA."));
    var prov = new firebase.auth.GoogleAuthProvider();
    prov.addScope("https://www.googleapis.com/auth/drive.file");
    if (u.email) prov.setCustomParameters({ login_hint: u.email });
    return u.reauthenticateWithPopup(prov).then(function (cred) {
      var tok = cred && cred.credential && cred.credential.accessToken;
      if (!tok) throw new Error("Google no devolvió el permiso para Drive.");
      V2._gTok = { token: tok, exp: Date.now() + 50 * 60000 };
      return tok;
    }, function (e) {
      var c = (e && e.code) || "";
      if (c === "auth/popup-blocked") throw new Error("El navegador bloqueó la ventana de Google. Permití ventanas emergentes para este sitio y probá de nuevo.");
      if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") throw new Error("Se cerró la ventana de Google sin dar el permiso.");
      if (c === "auth/user-mismatch") throw new Error("Elegí en Google la misma cuenta con la que entraste a la plataforma.");
      throw new Error("Google no dio el permiso para Drive (" + ((e && e.message) || c || "error") + ").");
    });
  };
  function errorDrive(resp) {
    return resp.text().then(function (t) {
      var m = ""; try { var j = JSON.parse(t); m = (j.error && (j.error.message || j.error.status)) || ""; } catch (e) {}
      if (resp.status === 401) { V2._gTok = null; m = "el permiso de Google venció; probá de nuevo"; }
      if (resp.status === 403 && /has not been used|disabled/i.test(m)) m = "la API de Google Drive no está habilitada en el proyecto de Google Cloud (ver Configuración → Listado de auditorías)";
      if (resp.status === 404) m = "no se encontró la carpeta de Drive configurada (o tu cuenta no tiene acceso)";
      throw new Error("Google Drive: " + (m || ("error " + resp.status)));
    });
  }
  function driveJson(resp) { return resp.ok ? resp.json() : errorDrive(resp); }
  function crearCarpeta(tok, nombre, padre) {
    var meta = { name: nombre, mimeType: "application/vnd.google-apps.folder" };
    if (padre) meta.parents = [padre];
    return fetch(DRIVE + "?supportsAllDrives=true&fields=id,webViewLink", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(meta) }).then(driveJson);
  }
  // Subida: multipart hasta 4,5 MB; más grande, subida reanudable (una sola parte).
  function subirArchivo(tok, blob, meta) {
    var campos = "&supportsAllDrives=true&fields=id,webViewLink,name";
    var tipo = blob.type || "application/octet-stream";
    if (blob.size <= 4.5 * 1024 * 1024) {
      var b = "dasa" + Date.now() + Math.random().toString(36).slice(2);
      var cuerpo = new Blob(["--" + b + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(meta) + "\r\n--" + b + "\r\nContent-Type: " + tipo + "\r\n\r\n", blob, "\r\n--" + b + "--"]);
      return fetch(DRIVE_UP + "?uploadType=multipart" + campos, { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "multipart/related; boundary=" + b }, body: cuerpo }).then(driveJson);
    }
    return fetch(DRIVE_UP + "?uploadType=resumable" + campos, { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": tipo }, body: JSON.stringify(meta) })
      .then(function (r) {
        if (!r.ok) return errorDrive(r);
        var loc = r.headers.get("Location");
        if (!loc) throw new Error("Google Drive no devolvió la dirección de subida para un archivo grande.");
        return fetch(loc, { method: "PUT", headers: { "Content-Type": tipo }, body: blob }).then(driveJson);
      });
  }

  // Para el Informe para el cliente (informes.jsx, 10/12/2026): las mismas funciones de Drive.
  // compartirConLink: "cualquiera con el link puede ver" (lo hereda todo lo que está adentro).
  V2.drive = {
    carpetaIdDe: carpetaIdDe, crearCarpeta: crearCarpeta, subirArchivo: subirArchivo, bajarAudio: bajarAudio,
    compartirConLink: function (tok, id) {
      return fetch(DRIVE + "/" + encodeURIComponent(id) + "/permissions?supportsAllDrives=true", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ role: "reader", type: "anyone" }) }).then(driveJson);
    }
  };

  // ── Exportaciones ──────────────────────────────────────────────────────────────────────
  // items: [{r: resultado, f: fila}] · onEstado({fase, hechos, total, errores})
  function exportarDrive(tok, items, plantilla, mapaOps, titulo, onEstado) {
    var errores = [];
    onEstado({ fase: "Creando la carpeta en Google Drive…", hechos: 0, total: items.length, errores: errores });
    return crearCarpeta(tok, titulo, carpetaIdDe(plantilla.carpetaDrive)).then(function (carpeta) {
      return crearCarpeta(tok, "Grabaciones", carpeta.id).then(function (sub) {
        onEstado({ fase: "Subiendo grabaciones…", hechos: 0, total: items.length, errores: errores });
        return enLotes(items, 3, function (it) {
          return bajarAudio(it.r.grabacion || it.f.grabacion).then(function (blob) {
            it.archivo = nombreArchivo(it, blob);
            return subirArchivo(tok, blob, { name: it.archivo, parents: [sub.id] });
          }).then(function (arch) { it.link = arch.webViewLink || ""; }, function (e) {
            it.archivo = "(no se pudo subir: " + ((e && e.message) || "error") + ")"; errores.push((it.r.idLlamada || it.f.idLlamada || "llamada") + ": " + ((e && e.message) || "error"));
            if (/permiso de Google venció|no está habilitada/.test((e && e.message) || "")) { e.fatal = true; throw e; }
          });
        }, function (h) { onEstado({ fase: "Subiendo grabaciones…", hechos: h, total: items.length, errores: errores }); }).then(function () {
          onEstado({ fase: "Creando el Google Sheet…", hechos: items.length, total: items.length, errores: errores });
          var xlsx = armarXlsx(items, plantilla, mapaOps, titulo);
          return subirArchivo(tok, xlsx, { name: titulo, mimeType: "application/vnd.google-apps.spreadsheet", parents: [carpeta.id] });
        }).then(function (hoja) {
          return { carpeta: carpeta.webViewLink || ("https://drive.google.com/drive/folders/" + carpeta.id), hoja: hoja.webViewLink || ("https://docs.google.com/spreadsheets/d/" + hoja.id), errores: errores };
        });
      });
    });
  }
  function exportarZip(items, plantilla, mapaOps, titulo, onEstado) {
    if (!window.JSZip) return Promise.reject(new Error("No se pudo cargar el compresor de archivos (revisá la conexión)."));
    var errores = [], zip = new window.JSZip(), carpeta = nombreSeguro(titulo);
    onEstado({ fase: "Bajando grabaciones…", hechos: 0, total: items.length, errores: errores });
    return enLotes(items, 3, function (it) {
      return bajarAudio(it.r.grabacion || it.f.grabacion).then(function (blob) {
        it.archivo = nombreArchivo(it, blob); it.link = "Grabaciones/" + it.archivo;
        zip.file(carpeta + "/Grabaciones/" + it.archivo, blob);
      }, function (e) { it.archivo = "(sin audio: " + ((e && e.message) || "error") + ")"; errores.push((it.r.idLlamada || it.f.idLlamada || "llamada") + ": " + ((e && e.message) || "error")); });
    }, function (h) { onEstado({ fase: "Bajando grabaciones…", hechos: h, total: items.length, errores: errores }); }).then(function () {
      onEstado({ fase: "Armando el archivo…", hechos: items.length, total: items.length, errores: errores });
      zip.file(carpeta + "/" + carpeta + ".xlsx", armarXlsx(items, plantilla, mapaOps, titulo));
      return zip.generateAsync({ type: "blob" });
    }).then(function (blob) {
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = carpeta + ".zip";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      return { zip: carpeta + ".zip", errores: errores };
    });
  }

  // ── Modal de exportación (Buscar y analizar → tildadas → "Listado de auditoría") ────────
  V2.ModalListado = function (props) { // {items:[{r,f}], sinAnalisis, mapaOps, onCerrar}
    var plantilla = usePlantilla();
    V2.useNiveles();
    var stT = useState(""); var titulo = stT[0], setTitulo = stT[1];
    var stE = useState(null); var estado = stE[0], setEstado = stE[1];   // {fase, hechos, total, errores}
    var stR = useState(null); var res = stR[0], setRes = stR[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var items = props.items || [];
    useEffect(function () { if (plantilla && !titulo) setTitulo(resolverTitulo(plantilla.titulo, items.length)); }, [plantilla]);
    if (!plantilla) return <V2.Modal titulo="Listado de auditoría" onCerrar={props.onCerrar} ancho={620}><V2.Cargando texto="Cargando el template…" /></V2.Modal>;

    var corriendo = !!estado && !res && !err;
    var copiaItems = function () { return items.map(function (it) { return { r: it.r, f: it.f }; }); };
    var aDrive = function () {
      setErr(""); setRes(null);
      // El permiso de Google se pide YA (dentro del click), si no el navegador bloquea el popup.
      V2.tokenGoogleDrive().then(function (tok) {
        setEstado({ fase: "Empezando…", hechos: 0, total: items.length, errores: [] });
        return exportarDrive(tok, copiaItems(), plantilla, props.mapaOps, titulo.trim() || resolverTitulo(plantilla.titulo, items.length), setEstado);
      }).then(function (r) { setRes(Object.assign({ destino: "drive" }, r)); }, function (e) { setErr((e && e.message) || "No se pudo crear en Google Drive."); });
    };
    var aZip = function () {
      setErr(""); setRes(null);
      exportarZip(copiaItems(), plantilla, props.mapaOps, titulo.trim() || resolverTitulo(plantilla.titulo, items.length), setEstado)
        .then(function (r) { setRes(Object.assign({ destino: "zip" }, r)); }, function (e) { setErr((e && e.message) || "No se pudo armar el archivo."); });
    };
    var cols = plantilla.columnas.filter(function (c) { return c.activa; });
    var pct = estado && estado.total ? Math.round(estado.hechos / estado.total * 100) : 0;

    return <V2.Modal titulo="Listado de auditoría" onCerrar={corriendo ? function () {} : props.onCerrar} ancho={660}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="v2-sub" style={{ lineHeight: 1.5 }}>
          <b>{items.length}</b> llamada{items.length === 1 ? "" : "s"} analizada{items.length === 1 ? "" : "s"}: se crea una carpeta con sus grabaciones y un listado con {cols.length} columnas
          ({cols.slice(0, 5).map(function (c) { return c.encabezado || nombreCampo(c.campo); }).join(", ")}{cols.length > 5 ? "…" : ""}).
          {props.sinAnalisis > 0 && <span> {props.sinAnalisis} tildada{props.sinAnalisis === 1 ? "" : "s"} sin analizar no se incluye{props.sinAnalisis === 1 ? "" : "n"}.</span>}
        </div>
        <div>
          <label htmlFor="listado-titulo" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Nombre de la carpeta y del listado</label>
          <input id="listado-titulo" value={titulo} disabled={corriendo} onChange={function (e) { setTitulo(e.target.value); }} style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", fontSize: 14 })} />
        </div>

        {!res && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <V2.Boton disabled={corriendo || !items.length} onClick={aDrive}>Crear en Google Drive (carpeta + Google Sheet)</V2.Boton>
          <V2.Boton tipo="secundario" disabled={corriendo || !items.length} onClick={aZip}>Descargar .zip</V2.Boton>
        </div>}
        {!res && <div className="v2-sub">Drive: la primera vez Google pide permiso para que la plataforma cree archivos en tu Drive.{plantilla.carpetaDrive ? " Se crea dentro de la carpeta configurada." : " Se crea en “Mi unidad”."} El .zip trae la carpeta con las grabaciones y el listado en Excel (se abre con Google Sheets).</div>}

        {estado && !res && !err && <div>
          <div style={{ fontSize: 13, marginBottom: 4 }}>{estado.fase} <span className="v2-num">{estado.hechos}/{estado.total}</span></div>
          <div style={{ height: 8, background: V2.C.border, borderRadius: 4, overflow: "hidden" }}><div style={{ width: pct + "%", height: "100%", background: V2.C.green, transition: "width .2s" }} /></div>
        </div>}
        {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); setEstado(null); }}>{err}{/Drive|Google/.test(err) ? " Mientras tanto podés usar “Descargar .zip”." : ""}</V2.Aviso>}
        {res && res.destino === "drive" && <V2.Aviso tipo="ok">
          Listo. <a href={res.hoja} target="_blank" rel="noopener">Abrir el Google Sheet</a> · <a href={res.carpeta} target="_blank" rel="noopener">Abrir la carpeta</a>
        </V2.Aviso>}
        {res && res.destino === "zip" && <V2.Aviso tipo="ok">Listo: se descargó {res.zip}.</V2.Aviso>}
        {res && res.errores.length > 0 && <V2.Aviso tipo="alerta">{res.errores.length} grabación{res.errores.length === 1 ? "" : "es"} no se pudo{res.errores.length === 1 ? "" : "ieron"} incluir (quedan en el listado con el motivo): {res.errores.slice(0, 5).join(" · ")}{res.errores.length > 5 ? "…" : ""}</V2.Aviso>}
        {res && <div><V2.Boton tipo="secundario" onClick={props.onCerrar}>Cerrar</V2.Boton></div>}
      </div>
    </V2.Modal>;
  };

  // ── Configuración → Listado de auditorías ──────────────────────────────────────────────
  function usuarioActual() {
    if (V2.usuario && V2.usuario.nombre) return V2.usuario.nombre;
    if (V2.auth && V2.auth.currentUser && V2.auth.currentUser.email) return V2.auth.currentUser.email;
    return "—";
  }
  var EJEMPLO = { f: { inicio: V2.hoy() + " 10:42:00", cliente: "Banco Santander", cartera: "Santander", idLlamada: "8802109", usuario: "", titular: "GARCIA MARIA", dni: "21498025", telefono: "1143386477", durSeg: 312, tipif: "PROMESA DE PAGO" },
    r: { metodoTitulo: "Parámetro Banco Santander", score: 71.43, es_valida: true, analizadoPor: "Laura Gómez", analizadoEn: new Date().toISOString(),
      analisis: { analisis: "Se presenta y valida al titular, pero no fija fecha de pago.", recomendacion: "Cerrar siempre con fecha y monto.",
        criterios: [{ nombre: "Validación de identidad", puntaje: 100 }, { nombre: "Ofrecimiento del plan", puntaje: 100 }, { nombre: "Cierre con fecha de pago", puntaje: 0, comentario: "El titular dice \"veo\"." }] } },
    archivo: "2026-12-03_Banco-Santander_8802109_Bueno.wav" };

  function PantallaListado() {
    var vivo = usePlantilla();
    V2.useNiveles();
    var stP = useState(null); var pl = stP[0], setPl = stP[1];
    var stB = useState(""); var base = stB[0], setBase = stB[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];
    useEffect(function () {
      if (!vivo) return;
      var f = JSON.stringify({ titulo: vivo.titulo, carpetaDrive: vivo.carpetaDrive, columnas: vivo.columnas });
      if (pl === null || JSON.stringify({ titulo: pl.titulo, carpetaDrive: pl.carpetaDrive, columnas: pl.columnas }) === base) { setPl(JSON.parse(f)); setBase(f); }
    }, [vivo]);
    if (!pl) return <V2.Cargando texto="Cargando el template…" />;

    var firma = JSON.stringify({ titulo: pl.titulo, carpetaDrive: pl.carpetaDrive, columnas: pl.columnas });
    var cambiado = firma !== base;
    var activas = pl.columnas.filter(function (c) { return c.activa; });
    var carpetaMal = pl.carpetaDrive.trim() && !carpetaIdDe(pl.carpetaDrive);
    var set = function (patch) { setMsg(null); setPl(Object.assign({}, pl, patch)); };
    var setCol = function (i, patch) { set({ columnas: pl.columnas.map(function (c, k) { return k === i ? Object.assign({}, c, patch) : c; }) }); };
    var mover = function (i, d) { var j = i + d; if (j < 0 || j >= pl.columnas.length) return; var n = pl.columnas.slice(); var x = n[i]; n[i] = n[j]; n[j] = x; set({ columnas: n }); };
    var guardar = function () {
      if (!activas.length) { setMsg({ tipo: "error", texto: "Activá al menos una columna." }); return; }
      if (carpetaMal) { setMsg({ tipo: "error", texto: "La carpeta de Drive no se reconoce: pegá el link de la carpeta (https://drive.google.com/drive/folders/…) o dejala vacía." }); return; }
      setGuardando(true);
      var datos = { titulo: pl.titulo.trim() || "Auditoría {fecha}", carpetaDrive: pl.carpetaDrive.trim(), columnas: pl.columnas, actualizadoPor: usuarioActual(), actualizadoEn: new Date().toISOString() };
      V2.db.collection(V2.config.col.listado).doc(DOC).set(datos)
        .then(function () { setGuardando(false); var f = JSON.stringify({ titulo: datos.titulo, carpetaDrive: datos.carpetaDrive, columnas: datos.columnas }); setPl(JSON.parse(f)); setBase(f); setMsg({ tipo: "ok", texto: "Template guardado." }); })
        .catch(function (e) { setGuardando(false); setMsg({ tipo: "error", texto: "No se pudo guardar: " + ((e && e.message) || e) }); });
    };
    var input = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", font: "inherit", fontSize: 13 });

    return <div style={{ maxWidth: 980 }}>
      <V2.Tarjeta titulo="Template del Listado de auditorías">
        <div className="v2-sub" style={{ marginBottom: 12, lineHeight: 1.5 }}>
          En <b>Buscar y analizar</b>, al tildar llamadas analizadas y tocar <b>“Listado de auditoría”</b>, se crea una carpeta de Google Drive con las grabaciones
          y un Google Sheet con estas columnas (o lo mismo en un .zip).
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <div style={{ flex: "1 1 280px" }}>
            <label htmlFor="listado-patron" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Título de la carpeta y del listado</label>
            <input id="listado-patron" value={pl.titulo} onChange={function (e) { set({ titulo: e.target.value }); }} placeholder="Auditoría {fecha}" style={input} />
            <div className="v2-sub" style={{ marginTop: 4 }}>Se puede usar {"{fecha}"}, {"{usuario}"} y {"{cantidad}"}. Ejemplo: “{resolverTitulo(pl.titulo, 12)}”.</div>
          </div>
          <div style={{ flex: "1 1 280px" }}>
            <label htmlFor="listado-carpeta" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Carpeta de Google Drive donde se crean (opcional)</label>
            <input id="listado-carpeta" value={pl.carpetaDrive} onChange={function (e) { set({ carpetaDrive: e.target.value }); }} placeholder="https://drive.google.com/drive/folders/…" style={input} />
            <div className="v2-sub" style={{ marginTop: 4, color: carpetaMal ? V2.C.danger : undefined }}>{carpetaMal ? "No se reconoce el link de la carpeta." : "Vacía: en “Mi unidad” de quien exporta. Para una carpeta compartida, quien exporta necesita permiso de edición."}</div>
          </div>
        </div>

        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Columnas <span className="v2-sub" style={{ display: "inline", fontWeight: 400 }}>· {activas.length} activas · se exportan en este orden</span></div>
        <div className="v2-tabla-caja">
          <table className="v2-tabla" style={{ minWidth: 520 }}>
            <thead><tr><th style={{ width: 60 }}>Incluir</th><th>Dato</th><th>Encabezado en el listado</th><th style={{ width: 70 }}></th></tr></thead>
            <tbody>
              {pl.columnas.map(function (c, i) {
                return <tr key={c.campo} style={c.activa ? {} : { opacity: 0.55 }}>
                  <td style={{ padding: 6, textAlign: "center" }}><input type="checkbox" aria-label={"Incluir " + nombreCampo(c.campo)} checked={c.activa} onChange={function (e) { setCol(i, { activa: e.target.checked }); }} style={{ accentColor: V2.C.green }} /></td>
                  <td style={{ padding: 6 }}>{nombreCampo(c.campo)}</td>
                  <td style={{ padding: 6 }}><input aria-label={"Encabezado de " + nombreCampo(c.campo)} value={c.encabezado} disabled={!c.activa} onChange={function (e) { setCol(i, { encabezado: e.target.value }); }} style={input} /></td>
                  <td style={{ padding: 6, whiteSpace: "nowrap" }}>
                    <V2.Boton tipo="link" chico title="Subir" disabled={i === 0} onClick={function () { mover(i, -1); }}>↑</V2.Boton>
                    <V2.Boton tipo="link" chico title="Bajar" disabled={i === pl.columnas.length - 1} onClick={function () { mover(i, 1); }}>↓</V2.Boton>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>

        <div style={{ fontWeight: 700, fontSize: 13, margin: "16px 0 6px" }}>Vista previa (fila de ejemplo)</div>
        <div className="v2-tabla-caja">
          <table className="v2-tabla" style={{ fontSize: 12 }}>
            <thead><tr>{activas.map(function (c) { return <th key={c.campo} style={{ whiteSpace: "nowrap" }}>{c.encabezado || nombreCampo(c.campo)}</th>; })}</tr></thead>
            <tbody><tr>{activas.map(function (c) { var v = valorCampo(c.campo, EJEMPLO, {}); return <td key={c.campo} style={{ maxWidth: 260 }}>{c.campo === "grabacion" ? <a>{v}</a> : String(v)}</td>; })}</tr></tbody>
          </table>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          <V2.Boton onClick={guardar} disabled={guardando || !cambiado}>{guardando ? "Guardando…" : "Guardar"}</V2.Boton>
          {cambiado && !guardando && <V2.Boton tipo="secundario" onClick={function () { setPl(JSON.parse(base)); setMsg(null); }}>Descartar cambios</V2.Boton>}
          <V2.Boton tipo="link" chico onClick={function () { var d = plantillaDefecto(); set({ titulo: d.titulo, columnas: d.columnas }); }}>Volver a las columnas por defecto</V2.Boton>
          {vivo && vivo.actualizadoEn && <span className="v2-sub" style={{ marginLeft: "auto" }}>Última modificación: {V2.fmtFecha(vivo.actualizadoEn)} · {vivo.actualizadoPor || "—"}</span>}
        </div>
        {msg && <div style={{ marginTop: 10 }}><V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso></div>}
      </V2.Tarjeta>

      <details className="v2-tarjeta" style={{ marginTop: 14 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13 }}>Para IT: qué hace falta para crear en Google Drive</summary>
        <ol style={{ fontSize: 13, lineHeight: 1.6, margin: "8px 0 0", paddingLeft: 20 }}>
          <li>En Google Cloud, proyecto <b>dasa-calidad</b>: habilitar la <b>Google Drive API</b>.</li>
          <li>En la pantalla de consentimiento OAuth (tipo <b>Interno</b>, dominio dasaargentina.com): agregar el permiso <code>https://www.googleapis.com/auth/drive.file</code> (solo deja tocar los archivos que crea la plataforma).</li>
          <li>Si el servidor tiene una Content-Security-Policy, permitir <code>connect-src https://www.googleapis.com</code> y las ventanas de <code>accounts.google.com</code> (las mismas que usa el login).</li>
        </ol>
        <div className="v2-sub" style={{ marginTop: 6 }}>Hasta que esté, “Descargar .zip” baja lo mismo para subirlo a mano.</div>
      </details>
    </div>;
  }

  // 10/12/2026: la pantalla de Configuración se reemplazó por "Informe de auditoría a clientes" (informes.jsx).
  // El template guardado (o el de por defecto) lo sigue usando el modal de Buscar y analizar.
  // V2.registrar({ id: "listado", titulo: "Listado de auditorías", grupo: "Configuración", icono: "📋", orden: 0.7, componente: PantallaListado });
})();
