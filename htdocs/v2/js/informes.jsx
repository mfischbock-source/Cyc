// ═══════════════════════════════════════════════════════════════════════════════════════
// "Informe de auditoría a clientes" (10/12/2026). Reemplaza a "Listado de auditorías" en el menú.
//   · Configuración → Informe de auditoría a clientes: grilla de TIPOS de informe (se pueden
//     agregar): nombre, cliente (o todos) y el prompt con lo que tiene que tener el informe.
//     Firestore: configuracion/informes_auditoria = {tipos:[{id, nombre, cliente, prompt, actualizadoPor, actualizadoEn}]}.
//   · V2.ModalInforme (Buscar y analizar → tildadas → "Informe para el cliente…"): se elige el
//     tipo, el navegador arma el resumen (promedio, calificaciones, atributos, gestores) y manda
//     resumen + llamadas + prompt a ../informe_auditoria.php (Claude). El informe vuelve en Markdown
//     simple: se ve con el membrete de DASA y se sube a Drive o se descarga en .zip para mandar al cliente.
//   · 10/12/2026: la IA devuelve además el análisis de CADA llamada (d.analisis[N]). "☁ Subir a Google Drive"
//     crea una carpeta con Audios/ y Análisis/ (un Google Doc por llamada) y el informe (Google Doc);
//     los marcadores [[audio:N]] y [[analisis:N]] pasan a ser botones a esos archivos de Drive
//     (en el Google Doc y en el .zip). Sin Word ni edición del texto (sacados el 10/12/2026).
// Sintaxis: var + function(){}, SIN ?. ni ??  (Babel 7.24.7 en el navegador).
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var DOC = "informes_auditoria";
  var URL_IA = "../informe_auditoria.php";
  var PROMPT_EJEMPLO = "Informe de calidad de gestión para el cliente.\n"
    + "En cada llamada evaluá si el gestor cumple: saludo y presentación, validación de identidad del titular, información clara de la deuda, "
    + "propuesta de pago, cierre con compromiso (fecha y monto) y trato respetuoso.\n\n"
    + "El informe tiene que tener:\n"
    + "1. Resumen ejecutivo (3 o 4 líneas): cantidad de llamadas auditadas, % de cumplimiento general y conclusión.\n"
    + "2. Cumplimiento por punto evaluado: tabla con cada punto, cuántas llamadas lo cumplen y el %; destacá los más bajos.\n"
    + "3. Calificación por gestor: grilla con una fila por gestor (Gestor · Llamadas auditadas · % de cumplimiento · Calificación · Audios · Análisis); "
    + "en Audios, el botón para descargar cada uno de sus audios, y en Análisis, el botón para descargar el análisis de cada uno.\n"
    + "4. Hallazgos principales: fortalezas y oportunidades de mejora (sin datos del deudor).\n"
    + "5. Plan de acción: qué va a hacer DASA (capacitación, monitoreo, feedback a gestores).\n"
    + "Tono profesional y positivo.";

  function nuevoId() { return "inf" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function normalizarTipos(d) {
    return ((d && d.tipos) || []).filter(function (t) { return t && t.id; }).map(function (t) {
      return { id: t.id, nombre: t.nombre || "", cliente: t.cliente || "", prompt: t.prompt || "", carpetaDrive: t.carpetaDrive || "", actualizadoPor: t.actualizadoPor || "", actualizadoEn: t.actualizadoEn || "" };
    });
  }
  function refDoc() { return V2.db.collection(V2.config.col.listado || "configuracion").doc(DOC); }
  function useTipos() {
    var st = useState(null); var val = st[0], setVal = st[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    useEffect(function () {
      return refDoc().onSnapshot(function (d) { setVal(normalizarTipos(d && d.exists ? d.data() : null)); setErr(""); },
        function (e) { setVal([]); setErr("No se pudieron cargar los tipos de informe: " + ((e && e.message) || e)); });
    }, []);
    return { lista: val, error: err };
  }
  function guardarTipos(lista) {
    return refDoc().set({ tipos: lista, actualizadoPor: (V2.usuario && V2.usuario.email) || "", actualizadoEn: new Date().toISOString() }, { merge: true });
  }
  function useClientes() {
    var st = useState([]); var val = st[0], setVal = st[1];
    useEffect(function () {
      V2.api(V2.config.api.catalogo, { accion: "clientes" }).then(function (d) { setVal((d.clientes || []).map(function (c) { return c.cliente; })); }).catch(function () { setVal([]); });
    }, []);
    return val;
  }

  // ── Markdown simple → HTML (títulos, listas, negritas, tablas). Escapa todo primero. ─────────
  function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function enLinea(t) { return esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>"); }
  function celdas(l) { return l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); }); }
  // opts.audio(n) → HTML que reemplaza al marcador [[audio:N]] (lo pone la IA donde el prompt pide el audio).
  var RE_AUDIO = /\[\[\s*audio\s*:\s*(\d+)\s*\]\]/gi;
  var RE_ANALISIS = /\[\[\s*an[aá]lisis\s*:\s*(\d+)\s*\]\]/gi;
  V2.mdAHtml = function (md, opts) {
    var ls = String(md || "").replace(/\r/g, "").split("\n"), out = [], i = 0, lista = null;
    var cerrarLista = function () { if (lista) { out.push("</" + lista + ">"); lista = null; } };
    while (i < ls.length) {
      var l = ls[i], m;
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < ls.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(ls[i + 1]) && ls[i + 1].indexOf("-") >= 0) {
        cerrarLista();
        var h = celdas(l), filas = []; i += 2;
        while (i < ls.length && /^\s*\|.*\|\s*$/.test(ls[i])) { filas.push(celdas(ls[i])); i++; }
        out.push("<table><thead><tr>" + h.map(function (c) { return "<th>" + enLinea(c) + "</th>"; }).join("") + "</tr></thead><tbody>"
          + filas.map(function (f) { return "<tr>" + f.map(function (c) { return "<td>" + enLinea(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>");
        continue;
      }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) { cerrarLista(); var n = Math.min(4, m[1].length); out.push("<h" + n + ">" + enLinea(m[2]) + "</h" + n + ">"); }
      else if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) { if (lista !== "ul") { cerrarLista(); out.push("<ul>"); lista = "ul"; } out.push("<li>" + enLinea(m[1]) + "</li>"); }
      else if ((m = /^\s*\d+[.\u0029]\s+(.*)$/.exec(l))) { if (lista !== "ol") { cerrarLista(); out.push("<ol>"); lista = "ol"; } out.push("<li>" + enLinea(m[1]) + "</li>"); }
      else if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) { cerrarLista(); out.push("<hr>"); }
      else if (!l.trim()) { cerrarLista(); }
      else { cerrarLista(); out.push("<p>" + enLinea(l) + "</p>"); }
      i++;
    }
    cerrarLista();
    var html = out.join("\n");
    var fa = opts && opts.audio, fn = opts && opts.analisis;
    return html.replace(RE_AUDIO, function (m, n) { return fa ? fa(parseInt(n, 10)) : "🔊 Audio de la llamada " + n; })
      .replace(RE_ANALISIS, function (m, n) { return fn ? fn(parseInt(n, 10)) : "📄 Análisis de la llamada " + n; });
  };
  // Botones a Google Drive (links reales): los usa el Google Doc y la vista previa.
  var EST_BOTON = "display:inline-block;padding:3px 10px;margin:2px 4px 2px 0;border-radius:5px;background:#437540;color:#ffffff;text-decoration:none;font-size:12px;font-weight:bold;white-space:nowrap";
  function botonLink(url, texto) { return "<a href='" + esc(url) + "' target='_blank' rel='noopener' style='" + EST_BOTON + "'>" + esc(texto) + "</a>"; }
  function linkDescarga(id) { return "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(id); }
  function botonesDrive(drive) {
    return {
      // 10/12/2026: solo botones de descarga (el audio y el análisis se ven al descargarlos).
      audio: function (n) { var x = drive.links[n]; return x && x.audioId ? botonLink(linkDescarga(x.audioId), "⬇ Audio " + n) : "(audio " + n + " no disponible)"; },
      analisis: function (n) { var x = drive.links[n]; return x && x.analisisDescarga ? botonLink(x.analisisDescarga, "⬇ Análisis " + n) : "(análisis " + n + " no disponible)"; }
    };
  }
  // ── Presentación del informe (10/12/2026): membrete con logo, datos del informe, tablas con
  // encabezado verde y pie. Los estilos van EN LÍNEA (style="…") para que se vean igual en la vista,
  // en el informe.html del .zip y en el Google Doc de Drive (que ignora casi todo el <style>).
  var VERDE = "#2f5d2c", VERDE2 = "#437540";
  var EST = {
    h1: "font-size:22px;color:" + VERDE + ";margin:4px 0 14px;font-weight:700",
    h2: "font-size:16px;color:" + VERDE + ";margin:22px 0 8px;padding:4px 0 4px 10px;border-left:4px solid " + VERDE2 + ";background:#f1f6ef;font-weight:700",
    h3: "font-size:14px;color:#1d2a1f;margin:14px 0 6px;font-weight:700", h4: "font-size:13.5px;color:#1d2a1f;margin:12px 0 4px;font-weight:700",
    p: "margin:6px 0;line-height:1.55", ul: "margin:6px 0 6px 22px;padding:0", ol: "margin:6px 0 6px 22px;padding:0", li: "margin:3px 0",
    table: "border-collapse:collapse;width:100%;margin:10px 0 14px;font-size:13px",
    th: "background:" + VERDE2 + ";color:#ffffff;border:1px solid " + VERDE2 + ";padding:7px 10px;text-align:left;font-weight:700",
    td: "border:1px solid #d5ded3;padding:6px 10px;text-align:left;vertical-align:middle",
    hr: "border:0;border-top:1px solid #d5ded3;margin:16px 0"
  };
  function conEstilos(html) {
    var out = html.replace(/<(h1|h2|h3|h4|p|ul|ol|li|table|th|hr)>/g, function (m, t) { return "<" + t + " style='" + EST[t] + "'>"; });
    out = out.replace(/<tbody>([\s\S]*?)<\/tbody>/g, function (m, cuerpo) {
      var f = 0;
      return "<tbody>" + cuerpo.replace(/<tr>/g, function () { f++; return f % 2 ? "<tr>" : "<tr style='background:#f6f9f5'>"; }) + "</tbody>";
    });
    return out.replace(/<td>/g, "<td style='" + EST.td + "'>");
  }
  // meta: {cliente, periodo, llamadas, fecha} · logo: src de la imagen ("" = sin logo)
  function membrete(logo, titulo, meta) {
    var dato = function (et, v) { return v ? "<td style='padding:8px 14px;border-right:1px solid #d5ded3;vertical-align:top'><div style='font-size:10.5px;color:#6b7a6c;text-transform:uppercase;letter-spacing:.06em'>" + esc(et) + "</div><div style='font-size:14px;font-weight:700;color:#1d2a1f;margin-top:2px'>" + esc(v) + "</div></td>" : ""; };
    return "<table style='width:100%;border-collapse:collapse;margin:0 0 6px'><tr>"
      + "<td style='vertical-align:middle;padding:0 0 10px'>" + (logo ? "<img src='" + esc(logo) + "' alt='DASA' height='46' style='height:46px'>" : "<b style='font-size:22px;color:" + VERDE + "'>DASA</b>") + "</td>"
      + "<td style='vertical-align:middle;text-align:right;padding:0 0 10px;color:#6b7a6c;font-size:11px;letter-spacing:.08em;text-transform:uppercase'>Informe de auditoría de calidad<br><span style='letter-spacing:0;text-transform:none;font-size:12px;color:#1d2a1f'>" + esc(titulo) + "</span></td>"
      + "</tr></table>"
      + "<div style='height:4px;background:" + VERDE2 + ";border-radius:2px;margin-bottom:14px'></div>"
      + "<table style='border-collapse:collapse;background:#f6f9f5;border:1px solid #d5ded3;border-radius:6px;margin:0 0 18px;width:100%'><tr>"
      + dato("Cliente", meta.cliente || "Varios") + dato("Período", meta.periodo) + dato("Llamadas auditadas", meta.llamadas ? String(meta.llamadas) : "") + dato("Fecha de emisión", meta.fecha)
      + "</tr></table>";
  }
  function pie() {
    return "<div style='margin-top:28px;padding-top:10px;border-top:2px solid " + VERDE2 + ";font-size:11px;color:#6b7a6c'>DASA · Calidad y Capacitación · Informe confidencial para uso del cliente. "
      + "Generado el " + V2.hoy().split("-").reverse().join("/") + ".</div>";
  }
  // El informe completo (membrete + cuerpo + pie), con los botones que correspondan.
  function documentoHtml(md, titulo, meta, logo, opts) {
    return "<div style='font-family:Calibri,Segoe UI,Arial,sans-serif;color:#1d2a1f;font-size:14px;line-height:1.55'>"
      + membrete(logo, titulo, meta) + conEstilos(V2.mdAHtml(md, opts)) + pie() + "</div>";
  }
  function logoDataUrl() {
    return fetch("img/logo-dasa.png").then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok({ blob: b, url: fr.result }); }; fr.onerror = function () { ok(null); }; fr.readAsDataURL(b); });
    }).catch(function () { return null; });
  }
  var CSS_INFORME = ".v2i-hoja{background:#e9eee8;border-radius:8px;padding:18px;max-height:60vh;overflow-y:auto}"
    + ".v2i-doc{background:#fff;max-width:860px;margin:0 auto;padding:28px 34px;box-shadow:0 2px 10px rgba(0,0,0,.12);border-radius:4px}"
    + ".v2i-doc .v2i-btn{display:inline-block;padding:3px 10px;margin:2px 4px 2px 0;border-radius:5px;background:#437540;color:#fff;text-decoration:none;font-size:12px;font-weight:700;white-space:nowrap}.v2i-doc .v2i-btn:hover{background:#2f5d2c}";

  function nombreSeguro(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._ -]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 90) || "informe"; }
  function bajar(blob, nombre) {
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function audiosUsados(md) {
    var vistos = {}, out = [], m; RE_AUDIO.lastIndex = 0;
    while ((m = RE_AUDIO.exec(md))) { var n = parseInt(m[1], 10); if (!vistos[n]) { vistos[n] = 1; out.push(n); } }
    RE_AUDIO.lastIndex = 0;
    return out;
  }
  function extAudio(blob, grab) {
    var t = String((blob && blob.type) || "");
    if (/mpeg|mp3/.test(t)) return "mp3"; if (/wav/.test(t)) return "wav"; if (/ogg/.test(t)) return "ogg"; if (/webm/.test(t)) return "webm"; if (/mp4|m4a|aac/.test(t)) return "m4a";
    var m = /\.([a-z0-9]{2,4})$/i.exec(String(grab || "")); return m ? m[1].toLowerCase() : "wav";
  }
  // Informe para mandar al cliente: .zip con informe.html (con reproductor en cada [[audio:N]]),
  // la carpeta audios/ con las grabaciones que menciona y el logo. Se abre con doble clic, sin internet.
  function htmlAnalisis(n, it, texto, titulo) {
    var f = (it && it.f) || {};
    return "<!doctype html><html lang='es'><head><meta charset='utf-8'><title>Llamada " + n + " - análisis</title><style>body{font-family:Calibri,Segoe UI,Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 18px;line-height:1.5;color:#1d2a1f}"
      + "h1{font-size:20px;color:#2f5d2c}table{border-collapse:collapse}th,td{border:1px solid #c9d4c9;padding:4px 8px;text-align:left}th{background:#e8f0e6}</style></head><body>"
      + "<h1>Llamada " + n + " · análisis</h1><p style='color:#666;font-size:13px'>" + esc(titulo) + "<br>"
      + esc([f.idLlamada ? "ID " + f.idLlamada : "", V2.fmtFecha(String(f.inicio || "").slice(0, 10)), f.tipif, V2.fmtDur(f.durSeg)].filter(Boolean).join(" · ")) + "</p>"
      + V2.mdAHtml(texto || "") + "</body></html>";
  }
  function descargarZip(md, titulo, usadas, setProg, analisis, meta) {
    if (typeof JSZip === "undefined") return Promise.reject(new Error("No se cargó la librería del .zip: recargá la página."));
    var zip = new JSZip(), nums = audiosUsados(md), nombres = {}, faltan = [], hechos = 0;
    setProg({ hechos: 0, total: nums.length });
    var logo = logoDataUrl().then(function (l) { if (l) zip.file("logo-dasa.png", l.blob); return !!l; });
    var cadena = Promise.resolve();
    nums.forEach(function (n) {
      cadena = cadena.then(function () {
        var it = usadas[n - 1];
        if (!it) { faltan.push(n); return; }
        return fetch(V2.urlAudio(it.f.grabacion), { credentials: "same-origin" }).then(function (r) {
          var ct = r.headers.get("content-type") || "";
          if (!r.ok || ct.indexOf("json") >= 0 || ct.indexOf("html") >= 0) throw new Error("no está");
          return r.blob();
        }).then(function (b) {
          var nom = "audios/llamada-" + n + (it.f.idLlamada ? "_" + nombreSeguro(it.f.idLlamada) : "") + "." + extAudio(b, it.f.grabacion);
          zip.file(nom, b); nombres[n] = nom;
        }, function () { faltan.push(n); })
          .then(function () { hechos++; setProg({ hechos: hechos, total: nums.length }); });
      });
    });
    return Promise.all([cadena, logo]).then(function (res) {
      var conLogo = res[1];
      var nAn = {};
      Object.keys(analisis || {}).forEach(function (k) { var n = parseInt(k, 10); if (!analisis[k]) return; nAn[n] = "analisis/llamada-" + n + ".html"; zip.file(nAn[n], htmlAnalisis(n, usadas[n - 1], analisis[k], titulo)); });
      var cuerpo = documentoHtml(md, titulo, meta, conLogo ? "logo-dasa.png" : "", { audio: function (n) {
        if (!nombres[n]) return "<span style='color:#999;font-size:12px'>(audio " + n + " no disponible)</span>";
        return "<a href='" + esc(nombres[n]) + "' download style='" + EST_BOTON + "'>⬇ Audio " + n + "</a>";
      }, analisis: function (n) {
        return nAn[n] ? "<a href='" + esc(nAn[n]) + "' download style='" + EST_BOTON + "'>⬇ Análisis " + n + "</a>" : "<span style='color:#999;font-size:12px'>(análisis " + n + " no disponible)</span>";
      } });
      var html = "<!doctype html><html lang='es'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>" + esc(titulo) + "</title>"
        + "<style>body{background:#e9eee8;margin:0;padding:24px 12px}.hoja{background:#fff;max-width:900px;margin:0 auto;padding:36px 42px;box-shadow:0 2px 12px rgba(0,0,0,.15);border-radius:4px}"
        + "@media print{body{background:#fff;padding:0}.hoja{box-shadow:none;padding:0}}</style></head><body><div class='hoja'>" + cuerpo + "</div></body></html>";
      zip.file("informe.html", html);
      zip.file("LEEME.txt", "Abrí informe.html (doble clic). Los audios están en la carpeta audios/ y el análisis de cada llamada en analisis/; se abren desde el informe.\r\nNo separes informe.html de esas carpetas.\r\n");
      return zip.generateAsync({ type: "blob" }).then(function (b) { bajar(b, nombreSeguro(titulo) + ".zip"); return { audios: Object.keys(nombres).length, faltan: faltan }; });
    });
  }

  // ── Google Drive: carpeta con Audios/ + Análisis/ (un Google Doc por llamada) + el informe ─────
  // Usa las funciones de Drive de listado.jsx (V2.drive) y el token de V2.tokenGoogleDrive (pedido en el click).
  function subirADrive(tok, md, titulo, usadas, analisis, carpetaPadre, compartir, setProg, meta) {
    var D = V2.drive;
    if (!D) return Promise.reject(new Error("No se cargó la parte de Google Drive: recargá la página."));
    var links = {}, faltan = [], hechos = 0, total = usadas.length * 2 + 1;
    var avance = function () { hechos++; setProg({ hechos: hechos, total: total }); };
    var fatal = function (e) { var m = (e && e.message) || ""; return /venci|no está habilitada|no se encontró la carpeta/.test(m); };
    setProg({ hechos: 0, total: total });
    return D.crearCarpeta(tok, nombreSeguro(titulo), D.carpetaIdDe(carpetaPadre)).then(function (carpeta) {
      var pComp = compartir ? D.compartirConLink(tok, carpeta.id).then(function () { return ""; }, function (e) { return (e && e.message) || "error"; }) : Promise.resolve("");
      return Promise.all([pComp, D.crearCarpeta(tok, "Audios", carpeta.id), D.crearCarpeta(tok, "Análisis", carpeta.id)]).then(function (r3) {
        var errComp = r3[0], subA = r3[1], subN = r3[2], cadena = Promise.resolve();
        usadas.forEach(function (it, i) {
          var n = i + 1;
          cadena = cadena.then(function () {
            var x = links[n] = {};
            return D.bajarAudio(it.f.grabacion).then(function (b) {
              return D.subirArchivo(tok, b, { name: "Llamada-" + n + (it.f.idLlamada ? "_" + nombreSeguro(it.f.idLlamada) : "") + "." + extAudio(b, it.f.grabacion), parents: [subA.id] });
            }).then(function (a) { x.audioId = a.id; x.audioVer = a.webViewLink || ("https://drive.google.com/file/d/" + a.id + "/view"); },
              function (e) { if (fatal(e)) throw e; faltan.push("audio de la llamada " + n + " (" + ((e && e.message) || "error") + ")"); })
              .then(function () {
                avance();
                if (!analisis[n]) return;
                var doc = new Blob([htmlAnalisis(n, it, analisis[n], titulo)], { type: "text/html" });
                return D.subirArchivo(tok, doc, { name: "Llamada " + n + (it.f.idLlamada ? " (" + it.f.idLlamada + ")" : "") + " - análisis", mimeType: "application/vnd.google-apps.document", parents: [subN.id] })
                  .then(function (d) { x.analisisVer = d.webViewLink || ("https://docs.google.com/document/d/" + d.id + "/edit"); x.analisisDescarga = "https://docs.google.com/document/d/" + d.id + "/export?format=pdf"; },
                    function (e) { if (fatal(e)) throw e; faltan.push("análisis de la llamada " + n + " (" + ((e && e.message) || "error") + ")"); });
              }).then(avance);
          });
        });
        return cadena.then(function () {
          var drive = { carpeta: carpeta.webViewLink || ("https://drive.google.com/drive/folders/" + carpeta.id), links: links };
          return logoDataUrl().then(function (l) {
          var html = "<html><head><meta charset='utf-8'><title>" + esc(titulo) + "</title></head><body>" + documentoHtml(md, titulo, meta, l ? l.url : "", botonesDrive(drive)) + "</body></html>";
          return D.subirArchivo(tok, new Blob([html], { type: "text/html" }), { name: titulo, mimeType: "application/vnd.google-apps.document", parents: [carpeta.id] }).then(function (d) {
            avance();
            drive.informe = d.webViewLink || ("https://docs.google.com/document/d/" + d.id + "/edit");
            drive.faltan = faltan; drive.errorCompartir = errComp; drive.compartida = compartir && !errComp;
            return drive;
          });
          });
        });
      });
    });
  }

  // ── Datos que van a la IA (sin DNI ni teléfono del deudor) ───────────────────────────────
  var MAX_LLAMADAS = 60, MAX_TRANSCRIPCION = 8000;
  var cacheTx = {};   // grabación → transcripción, para no volver a pagar Whisper en la misma sesión
  function criteriosDe(r) {
    var an = (r && r.analisis) || {}, cr = Array.isArray(an.criterios) ? an.criterios : [];
    return cr.filter(function (c) { return c && c.aplica !== false; });
  }
  function nomCrit(c) { return c.nombre || c.criterio || c.tema || ""; }
  // items: [{f, r|null, tx}] → lo que se manda a informe_auditoria.php.
  function armarDatos(items, mapaOps) {
    var llamadas = [], porCal = {}, attrs = {}, fechas = [], clientes = {}, suma = 0, nVal = 0, conAnalisis = 0;
    items.forEach(function (it) {
      var r = it.r, f = it.f, an = (r && r.analisis) || {};
      var fecha = String(f.inicio || (r && r.fecha) || "").slice(0, 10);
      if (fecha) fechas.push(fecha);
      var cli = (r && r.cliente) || f.cliente || ""; if (cli && !f.manual) clientes[cli] = 1;
      var l = { n: llamadas.length + 1, idLlamada: f.idLlamada || (r && r.idLlamada) || "", fecha: V2.fmtFecha(fecha), cliente: f.manual ? "" : cli, cartera: f.cartera || "", gestor: V2.nombreOperador(mapaOps, (r && r.usuario) || f.usuario),
        tipif: (r && r.tipif) || f.tipif || "", duracion: V2.fmtDur((r && r.durSeg) || f.durSeg) };
      if (it.tx) l.transcripcion = String(it.tx).slice(0, MAX_TRANSCRIPCION);
      if (r) {
        conAnalisis++;
        var valida = r.es_valida !== false, sc = typeof r.score === "number" ? Math.round(r.score) : null;
        var cal = valida ? ((V2.calificarResultado(r) || {}).nombre || "") : "No apta";
        porCal[cal || "Sin calificación"] = (porCal[cal || "Sin calificación"] || 0) + 1;
        if (valida && sc !== null) { suma += sc; nVal++; }
        var cr = valida ? criteriosDe(r) : [];
        cr.forEach(function (c) { var k = nomCrit(c); if (!k) return; var a = attrs[k] || (attrs[k] = { evaluadas: 0, cumple: 0 }); a.evaluadas++; if (Number(c.puntaje) >= 50) a.cumple++; });
        l.analisisPrevio = {
          parametro: r.metodoTitulo || "", calificacion: cal, cumplimiento: valida && sc !== null ? sc + "%" : "",
          noCumplidos: cr.filter(function (c) { return Number(c.puntaje) < 50; }).map(function (c) { return nomCrit(c) + (c.comentario ? ": " + c.comentario : ""); }).join(" · "),
          justificacion: valida ? (an.analisis || "") : ("No apta: " + (an.motivo_invalida || an.motivo || ""))
        };
      }
      llamadas.push(l);
    });
    fechas.sort();
    var esc0 = (V2.escalas || []).filter(function (e) { return e.predeterminada; })[0];
    var escala = esc0 ? V2.ordenarNiveles(esc0.niveles).map(function (nv, k, arr) { return nv.nombre + ": " + nv.desde + "% a " + (arr[k + 1] ? arr[k + 1].desde - 1 : 100) + "%"; }) : [];
    var resumen = { escalaDeCalificacion: escala, llamadasSeleccionadas: items.length, conTranscripcion: llamadas.filter(function (l) { return l.transcripcion; }).length, conAnalisisPrevio: conAnalisis };
    if (conAnalisis) {
      resumen.analisisPrevios = {
        nota: "Solo de las " + conAnalisis + " llamadas que ya estaban analizadas en la plataforma, con su parámetro de análisis.",
        cumplimientoPromedio: nVal ? Math.round(suma / nVal) + "%" : "—", porCalificacion: porCal,
        cumplimientoPorAtributo: Object.keys(attrs).map(function (k) { var a = attrs[k]; return { atributo: k, evaluadas: a.evaluadas, cumplimiento: Math.round(a.cumple / a.evaluadas * 100) + "%" }; })
      };
    }
    return {
      cliente: Object.keys(clientes).join(", "),
      periodo: fechas.length ? (V2.fmtFecha(fechas[0]) + (fechas[fechas.length - 1] !== fechas[0] ? " al " + V2.fmtFecha(fechas[fechas.length - 1]) : "")) : "",
      resumen: resumen, llamadas: llamadas
    };
  }

  // ── Modal: Buscar y analizar → tildadas → "Informe para el cliente…" ───────────────────
  // Paso 1: transcribe las que no tienen transcripción (igual que al analizar). Paso 2: manda las
  // transcripciones + el prompt del tipo de informe a la IA, que analiza y redacta el informe.
  V2.ModalInforme = function (props) { // {items:[{f, r|null}], mapaOps, obtenerTranscripcion(fila), onCerrar}
    var tipos = useTipos();
    V2.useNiveles();
    var items = props.items || [];
    var clientesSel = {};
    items.forEach(function (it) { var c = (it.r && it.r.cliente) || it.f.cliente; if (c && !it.f.manual) clientesSel[c] = 1; });
    var listaCli = Object.keys(clientesSel);
    var lista = (tipos.lista || []).slice().sort(function (a, b) {
      var ra = !a.cliente || listaCli.indexOf(a.cliente) >= 0 ? 0 : 1, rb = !b.cliente || listaCli.indexOf(b.cliente) >= 0 ? 0 : 1;
      return ra - rb || a.nombre.localeCompare(b.nombre);
    });
    var stSel = useState(""); var sel = stSel[0], setSel = stSel[1];
    var tipo = lista.filter(function (t) { return t.id === sel; })[0] || lista[0];
    var stF = useState(null); var fase = stF[0], setFase = stF[1];   // null | {texto, hechos, total}
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stFall = useState([]); var fallidas = stFall[0], setFallidas = stFall[1];
    var stMd = useState(""); var md = stMd[0], setMd = stMd[1];
    var stMe = useState({}); var meta = stMe[0], setMeta = stMe[1];   // {cliente, periodo, llamadas, fecha} para el membrete
    var stAv = useState(""); var aviso = stAv[0], setAviso = stAv[1];
    var stU = useState([]); var usadas = stU[0], setUsadas = stU[1];   // llamada N del informe = usadas[N-1]
    var stZ = useState(null); var progZip = stZ[0], setProgZip = stZ[1];
    var stAn = useState({}); var analisis = stAn[0], setAnalisis = stAn[1];   // N → análisis de la llamada N (lo escribe la IA)
    var stDr = useState(null); var drive = stDr[0], setDrive = stDr[1];         // {carpeta, informe, links:{N:{audioId, audioVer, analisisVer, analisisDescarga}}, faltan}
    var stPD = useState(null); var progDrive = stPD[0], setProgDrive = stPD[1];
    var stCo = useState(true); var compartir = stCo[0], setCompartir = stCo[1];
    var corriendo = !!fase;
    var conAnalisis = items.filter(function (it) { return it.r; }).length;
    var demasiadas = items.length > MAX_LLAMADAS;

    // Transcripciones: de la caché, del análisis ya hecho, o se piden (de a 3 en paralelo).
    var transcribir = function () {
      var pend = items.filter(function (it) { return !cacheTx[it.f.grabacion] && !(it.r && it.r.transcripcion); });
      var hechos = items.length - pend.length, fall = [], i = 0;
      setFase({ texto: "Transcribiendo las llamadas", hechos: hechos, total: items.length });
      return new Promise(function (ok) {
        var activos = 0;
        var siguiente = function () {
          if (i >= pend.length && !activos) { ok(fall); return; }
          while (activos < 3 && i < pend.length) {
            (function (it) {
              activos++;
              props.obtenerTranscripcion(it.f).then(function (t) { if (t && t.transcripcion) cacheTx[it.f.grabacion] = t.transcripcion; else fall.push({ f: it.f, motivo: "sin texto" }); },
                function (e) { fall.push({ f: it.f, motivo: (e && e.message) || "no se pudo transcribir" }); })
                .then(function () { activos--; hechos++; setFase({ texto: "Transcribiendo las llamadas", hechos: hechos, total: items.length }); siguiente(); });
            })(pend[i++]);
          }
        };
        siguiente();
      });
    };
    var generar = function () {
      if (!tipo || demasiadas) return;
      setErr(""); setAviso(""); setFallidas([]); setDrive(null); setAnalisis({});
      transcribir().then(function (fall) {
        setFallidas(fall);
        var usar = items.map(function (it) { return { f: it.f, r: it.r, tx: cacheTx[it.f.grabacion] || (it.r && it.r.transcripcion) || "" }; })
          .filter(function (it) { return it.tx || it.r; });
        if (!usar.length) throw new Error("No se pudo transcribir ninguna de las llamadas tildadas.");
        var datos = armarDatos(usar, props.mapaOps);
        setUsadas(usar);
        setMeta({ cliente: datos.cliente, periodo: datos.periodo, llamadas: usar.length, fecha: V2.hoy().split("-").reverse().join("/") });
        setFase({ texto: "La IA está analizando " + usar.length + " llamada" + (usar.length === 1 ? "" : "s") + " y redactando el informe… puede tardar unos minutos", hechos: 0, total: 0 });
        return V2.api(URL_IA, { informe: { nombre: tipo.nombre, prompt: tipo.prompt }, cliente: datos.cliente, periodo: datos.periodo, resumen: datos.resumen, llamadas: datos.llamadas }, 340000)
          .then(function (d) { setMd(d.informe || ""); setAnalisis(d.analisis && typeof d.analisis === "object" ? d.analisis : {}); if (d.cortado) setAviso("El informe salió muy largo y quedó cortado al final: revisalo o pedí menos detalle en el prompt."); });
      }).catch(function (e) { setErr((e && e.message) || "No se pudo generar el informe."); })
        .then(function () { setFase(null); });
    };
    var titulo = (tipo ? tipo.nombre : "Informe de auditoría") + (listaCli.length ? " - " + listaCli.join(", ") : "") + " - " + V2.hoy().split("-").reverse().join("-");
    var audioPrevia = function (n) {
      var it = usadas[n - 1];
      return it ? "<a class='v2i-btn' href='" + esc(V2.urlAudio(it.f.grabacion)) + "' download='" + esc("llamada-" + n + (it.f.idLlamada ? "_" + nombreSeguro(it.f.idLlamada) : "")) + "' title='Llamada " + n + (it.f.idLlamada ? " · ID " + esc(it.f.idLlamada) : "") + "'>⬇ Audio " + n + "</a>" : "(audio " + n + ")";
    };
    var analisisPrevia = function (n) {
      var t = analisis[n];
      return t ? "<a class='v2i-btn' href='#' data-analisis='" + n + "'>⬇ Análisis " + n + "</a>" : "(análisis " + n + ")";
    };
    // Los botones "⬇ Análisis N" de la vista (sin Drive) bajan el análisis de esa llamada como .html.
    var clickVista = function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[data-analisis]") : null;
      if (!a) return;
      e.preventDefault();
      var n = parseInt(a.getAttribute("data-analisis"), 10);
      bajar(new Blob([htmlAnalisis(n, usadas[n - 1], analisis[n], titulo)], { type: "text/html" }), "llamada-" + n + "_analisis.html");
    };
    var subirDrive = function () {
      setAviso(""); setErr("");
      // El token se pide directo en el click (abre la ventana de Google la primera vez).
      V2.tokenGoogleDrive().then(function (tok) {
        return subirADrive(tok, md, titulo, usadas, analisis, tipo && tipo.carpetaDrive, compartir, setProgDrive, meta);
      }).then(function (d) {
        setDrive(d);
        setAviso("Listo: se subió a Google Drive." + (d.faltan.length ? " No se pudo subir: " + d.faltan.slice(0, 5).join(" · ") + (d.faltan.length > 5 ? "…" : "") + "." : "")
          + (d.errorCompartir ? " No se pudo dejar la carpeta como “cualquiera con el link” (" + d.errorCompartir + "): compartila a mano desde Drive." : ""));
      }, function (e) { setErr((e && e.message) || "No se pudo subir a Google Drive."); }).then(function () { setProgDrive(null); });
    };
    var bajarZip = function () {
      setAviso(""); setErr("");
      descargarZip(md, titulo, usadas, setProgZip, analisis, meta).then(function (r) {
        setAviso("Se descargó el .zip" + (r.audios ? " con " + r.audios + " audio" + (r.audios === 1 ? "" : "s") : " (el informe no tiene audios)") + ". Mandalo completo al cliente: abre informe.html."
          + (r.faltan.length ? " No se encontró el audio de la" + (r.faltan.length === 1 ? " llamada " : "s llamadas ") + r.faltan.join(", ") + "." : ""));
      }, function (e) { setErr("No se pudo armar el .zip: " + ((e && e.message) || e)); }).then(function () { setProgZip(null); });
    };
    var nAudios = md ? audiosUsados(md).length : 0;
    var nAnalisis = Object.keys(analisis).filter(function (k) { return analisis[k]; }).length;
    var pct = fase && fase.total ? Math.round(fase.hechos / fase.total * 100) : 0;

    return <V2.Modal titulo="Informe para el cliente" onCerrar={corriendo ? function () {} : props.onCerrar} ancho={md ? 900 : 660}>
      <style>{CSS_INFORME}</style>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="v2-sub" style={{ lineHeight: 1.5 }}>
          <b>{items.length}</b> llamada{items.length === 1 ? "" : "s"} tildada{items.length === 1 ? "" : "s"}{listaCli.length ? " de " + listaCli.join(", ") : ""}
          {conAnalisis > 0 ? " (" + conAnalisis + " ya analizada" + (conAnalisis === 1 ? "" : "s") + ")" : ""}.
          {" "}Al generar, se transcriben las que falten y la IA <b>analiza cada llamada según el prompt del tipo de informe</b> y redacta el informe.
        </div>
        {demasiadas && <V2.Aviso tipo="error">Son {items.length} llamadas: el informe se arma con hasta {MAX_LLAMADAS}. Destildá algunas.</V2.Aviso>}
        {tipos.error && <V2.Aviso tipo="error">{tipos.error}</V2.Aviso>}
        {tipos.lista === null ? <V2.Cargando texto="Cargando tipos de informe…" /> : !lista.length ?
          <V2.Aviso tipo="alerta">Todavía no hay tipos de informe.{" "}
            {V2.puede("metodos") ? <a style={{ cursor: "pointer", fontWeight: 700 }} onClick={function () { props.onCerrar(); V2.irA("informes"); }}>Crealos en Configuración → Informe de auditoría a clientes</a> : "Pedile a un administrador que los cree en Configuración."}
          </V2.Aviso> :
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 320px" }}>
              <label htmlFor="inf-tipo" style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Tipo de informe</label>
              <select id="inf-tipo" value={tipo ? tipo.id : ""} disabled={corriendo} onChange={function (e) { setSel(e.target.value); }}
                style={Object.assign({}, V2.estiloInput, { width: "100%", fontSize: 14 })}>
                {lista.map(function (t) { return <option key={t.id} value={t.id}>{t.nombre || "(sin nombre)"}{t.cliente ? " · " + t.cliente : " · todos los clientes"}</option>; })}
              </select>
            </div>
            <V2.Boton disabled={corriendo || !items.length || demasiadas || !tipo || !String(tipo.prompt).trim()} onClick={generar}>{corriendo ? "Preparando…" : (md ? "↻ Volver a generar" : "✨ Generar informe")}</V2.Boton>
          </div>}
        {tipo && <details>
          <summary style={{ cursor: "pointer", fontSize: 12.5, color: V2.C.info, fontWeight: 600 }}>Ver el prompt de “{tipo.nombre}”</summary>
          <div className="v2-sub" style={{ whiteSpace: "pre-line", marginTop: 6, fontSize: 12.5, lineHeight: 1.5 }}>{tipo.prompt}</div>
        </details>}
        {tipo && tipo.cliente && listaCli.length > 0 && listaCli.indexOf(tipo.cliente) < 0 &&
          <V2.Aviso tipo="alerta">Este tipo de informe es de {tipo.cliente} y las llamadas tildadas son de {listaCli.join(", ")}.</V2.Aviso>}
        {tipo && !String(tipo.prompt).trim() && <V2.Aviso tipo="alerta">Este tipo de informe no tiene prompt: completalo en Configuración.</V2.Aviso>}
        {fase && <div>
          <V2.Cargando texto={fase.texto + (fase.total ? " (" + fase.hechos + "/" + fase.total + ")…" : "")} />
          {fase.total > 0 && <div style={{ height: 6, background: "#e6ece6", borderRadius: 3, overflow: "hidden" }}><div style={{ width: pct + "%", height: "100%", background: V2.C.green }} /></div>}
        </div>}
        {err && <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso>}
        {fallidas.length > 0 && !corriendo && <V2.Aviso tipo="alerta">
          {fallidas.length} llamada{fallidas.length === 1 ? "" : "s"} no se pudo transcribir y no entra{fallidas.length === 1 ? "" : "n"} en el informe:{" "}
          {fallidas.slice(0, 6).map(function (x) { return (x.f.idLlamada || x.f.grabacion) + " (" + x.motivo + ")"; }).join(" · ")}{fallidas.length > 6 ? "…" : ""}
        </V2.Aviso>}
        {aviso && <V2.Aviso tipo="info" onCerrar={function () { setAviso(""); }}>{aviso}</V2.Aviso>}
        {md && !corriendo && <div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
            <V2.Boton disabled={!!progDrive || !!progZip} onClick={subirDrive} title="Crea en Google Drive una carpeta con los audios, el análisis de cada llamada (Google Doc) y el informe con botones a esos archivos">
              {progDrive ? ("Subiendo a Drive… " + progDrive.hechos + "/" + progDrive.total) : (drive ? "☁ Volver a subir a Drive" : "☁ Subir a Google Drive")}</V2.Boton>
            <V2.Boton tipo="secundario" disabled={!!progZip || !!progDrive} onClick={bajarZip} title="informe.html con los botones de descarga + carpetas audios/ y analisis/ (se abre con doble clic, sin internet)">{progZip ? ("Armando el .zip… " + progZip.hechos + "/" + progZip.total) : "⬇ Descargar informe con audios (.zip)"}</V2.Boton>
            <span className="v2-sub" style={{ display: "inline" }}>{nAudios ? nAudios + " audio" + (nAudios === 1 ? "" : "s") + " en el informe · " : ""}{nAnalisis ? nAnalisis + " análisis por llamada · " : ""}Revisalo antes de mandarlo: lo redacta la IA.</span>
          </div>
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, marginBottom: 8 }}>
            <input type="checkbox" checked={compartir} disabled={!!progDrive} onChange={function (e) { setCompartir(e.target.checked); }} />
            En Drive, que cualquiera con el link pueda ver y descargar (para que el cliente abra los botones sin pedir acceso)
          </label>
          {drive && <V2.Aviso tipo="ok">
            En Google Drive: <a href={drive.carpeta} target="_blank" rel="noopener" style={{ fontWeight: 700 }}>carpeta del informe</a> · <a href={drive.informe} target="_blank" rel="noopener" style={{ fontWeight: 700 }}>informe (Google Doc)</a>.
            {" "}Los botones de descarga del informe (en Drive y en esta vista) llevan a los audios y análisis de esa carpeta.{drive.compartida ? " Cualquiera con el link puede verlos." : " Solo los ve quien tenga acceso a la carpeta."}
          </V2.Aviso>}
          <div className="v2i-hoja"><div className="v2i-doc" onClick={clickVista}
            dangerouslySetInnerHTML={{ __html: documentoHtml(md, titulo, meta, "img/logo-dasa.png", drive ? botonesDrive(drive) : { audio: audioPrevia, analisis: analisisPrevia }) }} /></div>
          {nAnalisis > 0 && md.search(RE_ANALISIS) < 0 && <div className="v2-sub" style={{ marginTop: 6 }}>El prompt no pide botones de análisis en el informe: igual se sube el análisis de cada llamada a Drive (carpeta Análisis).</div>}
        </div>}
      </div>
    </V2.Modal>;
  };

  // ── Configuración → Informe de auditoría a clientes ────────────────────────────────────
  function EditorTipo(props) { // {tipo|null, tipos, clientes, onVolver(msg)}
    var t = props.tipo;
    var stN = useState(t ? t.nombre : ""); var nombre = stN[0], setNombre = stN[1];
    var stC = useState(t ? t.cliente : ""); var cliente = stC[0], setCliente = stC[1];
    var stP = useState(t ? t.prompt : PROMPT_EJEMPLO); var prompt = stP[0], setPrompt = stP[1];
    var stD = useState(t ? t.carpetaDrive : ""); var carpetaDrive = stD[0], setCarpetaDrive = stD[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    var clientes = props.clientes.slice(); if (cliente && clientes.indexOf(cliente) < 0) clientes.push(cliente);

    var guardar = function () {
      var n = nombre.trim();
      if (n.length < 3) { setErr("Poné un nombre al informe (al menos 3 letras)."); return; }
      if (prompt.trim().length < 20) { setErr("Escribí el prompt: qué tiene que tener el informe (al menos 20 letras)."); return; }
      var nuevo = { id: t ? t.id : nuevoId(), nombre: n, cliente: cliente, prompt: prompt.trim(), carpetaDrive: carpetaDrive.trim(), actualizadoPor: (V2.usuario && V2.usuario.email) || "", actualizadoEn: new Date().toISOString() };
      var lista = props.tipos.filter(function (x) { return x.id !== nuevo.id; }).concat([nuevo]);
      setGuardando(true); setErr("");
      guardarTipos(lista).then(function () { props.onVolver({ tipo: "ok", texto: "Se guardó el informe “" + n + "”." }); })
        .catch(function (e) { setGuardando(false); setErr("No se pudo guardar: " + ((e && e.message) || e)); });
    };
    var etq = { display: "block", fontWeight: 700, fontSize: 13, marginBottom: 4 };
    return <div>
      <div style={{ marginBottom: 12 }}><V2.Boton tipo="secundario" onClick={function () { props.onVolver(null); }} disabled={guardando}>← Volver</V2.Boton></div>
      <V2.Tarjeta titulo={t ? "Informe · " + t.nombre : "Nuevo tipo de informe"}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ flex: "2 1 280px" }}>
            <label htmlFor="inf-nombre" style={etq}>Nombre del informe</label>
            <input id="inf-nombre" value={nombre} maxLength={100} placeholder="Ej: Informe mensual de calidad" onChange={function (e) { setNombre(e.target.value); setErr(""); }}
              style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" })} />
          </div>
          <div style={{ flex: "1 1 220px" }}>
            <label htmlFor="inf-cliente" style={etq}>Cliente</label>
            <select id="inf-cliente" value={cliente} onChange={function (e) { setCliente(e.target.value); }} style={Object.assign({}, V2.estiloInput, { width: "100%" })}>
              <option value="">Todos los clientes</option>
              {clientes.map(function (c) { return <option key={c} value={c}>{c}</option>; })}
            </select>
          </div>
        </div>
        <label htmlFor="inf-prompt" style={etq}>Prompt del informe</label>
        <div className="v2-sub" style={{ marginBottom: 6, lineHeight: 1.5 }}>
          Qué tiene que analizar en cada llamada y qué tiene que tener el informe: criterios, secciones, tablas, foco y tono. Al generarlo desde Buscar y analizar,
          la IA recibe la transcripción de cada llamada tildada (y su análisis, si ya estaba analizada), la analiza según este prompt y redacta el informe.
          La IA respeta lo que pidas: título, grillas (por ejemplo, la calificación de cada gestor), el análisis de cada audio y, si pedís <b>el audio de cada llamada</b>,
          el informe trae un botón para descargarlo; si pedís <b>el análisis de cada audio</b>, un botón para descargar ese análisis (en una grilla por gestor van los botones de todas sus llamadas).
          Con “☁ Subir a Google Drive” los audios y el análisis de cada llamada quedan en una carpeta de Drive y los botones llevan ahí.
          {!t && <span> Arranca con un ejemplo: adaptalo.</span>}
        </div>
        <textarea id="inf-prompt" value={prompt} rows={12} onChange={function (e) { setPrompt(e.target.value); setErr(""); }}
          style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box", fontFamily: "inherit", lineHeight: 1.5, resize: "vertical" })} />
        {t && prompt !== PROMPT_EJEMPLO && <div style={{ marginTop: 4 }}><a className="v2-sub" style={{ cursor: "pointer", display: "inline" }} onClick={function () { setPrompt(PROMPT_EJEMPLO); }}>Usar el prompt de ejemplo</a></div>}
        <label htmlFor="inf-drive" style={Object.assign({}, etq, { marginTop: 12 })}>Carpeta de Google Drive (opcional)</label>
        <div className="v2-sub" style={{ marginBottom: 6 }}>Link o ID de la carpeta donde se crea, en cada informe, una carpeta con los audios, el análisis de cada llamada y el informe. Vacío = en “Mi unidad” de quien lo genera.</div>
        <input id="inf-drive" value={carpetaDrive} placeholder="https://drive.google.com/drive/folders/…" onChange={function (e) { setCarpetaDrive(e.target.value); }}
          style={Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" })} />
        {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <V2.Boton onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : (t ? "Guardar" : "Crear informe")}</V2.Boton>
          <V2.Boton tipo="secundario" onClick={function () { props.onVolver(null); }} disabled={guardando}>Cancelar</V2.Boton>
        </div>
      </V2.Tarjeta>
    </div>;
  }

  function PantallaInformes() {
    var tipos = useTipos();
    var clientes = useClientes();
    var stEd = useState(null); var editando = stEd[0], setEditando = stEd[1];   // null | {tipo|null}
    var stB = useState(""); var borrando = stB[0], setBorrando = stB[1];
    var stM = useState(null); var msg = stM[0], setMsg = stM[1];
    if (tipos.lista === null) return <V2.Cargando texto="Cargando tipos de informe…" />;
    if (editando) return <EditorTipo tipo={editando.tipo} tipos={tipos.lista} clientes={clientes} onVolver={function (m) { setEditando(null); setMsg(m); }} />;

    var eliminar = function (t) {
      guardarTipos(tipos.lista.filter(function (x) { return x.id !== t.id; }))
        .then(function () { setBorrando(""); setMsg({ tipo: "ok", texto: "Se eliminó el informe “" + t.nombre + "”." }); })
        .catch(function (e) { setBorrando(""); setMsg({ tipo: "error", texto: "No se pudo eliminar: " + ((e && e.message) || e) }); });
    };
    var lista = tipos.lista.slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
    return <div>
      <style>{".v2i-fila{cursor:pointer}.v2i-fila:hover td{background:#f3f6f1}.v2i-fila:focus-visible{outline:2px solid #437540;outline-offset:-2px}"
        + ".v2i-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
        + ".v2i-basurero:hover{color:#c0392b;background:#fbe9e7}"}</style>
      {tipos.error && <V2.Aviso tipo="error">{tipos.error}</V2.Aviso>}
      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <span className="v2-sub" style={{ maxWidth: 760, lineHeight: 1.5 }}><b className="v2-num">{lista.length}</b> tipo{lista.length === 1 ? "" : "s"} de informe · En <b>Buscar y analizar</b>,
          tildá llamadas (analizadas o no) y tocá <b>“Informe para el cliente”</b>: elegís uno de estos, la IA analiza cada llamada según su prompt, redacta el informe y lo subís a Google Drive (o lo bajás en .zip) para mandarlo. Tocá una fila para editarla.</span>
        {V2.puede("metodos") && <span style={{ marginLeft: "auto" }}><V2.Boton onClick={function () { setMsg(null); setEditando({ tipo: null }); }}>+ Nuevo informe</V2.Boton></span>}
      </div>
      <div className="v2-tabla-caja">
        <table className="v2-tabla">
          <thead><tr><th style={{ width: "28%" }}>Informe</th><th style={{ width: "18%" }}>Cliente</th><th>Prompt</th><th style={{ width: 48 }}></th></tr></thead>
          <tbody>
            {lista.map(function (t) {
              if (borrando === t.id) return <tr key={t.id}><td colSpan={4} style={{ padding: "6px 10px" }}>
                <V2.Aviso tipo="alerta">¿Eliminar el informe “{t.nombre}”?{" "}
                  <V2.Boton tipo="peligro" chico onClick={function () { eliminar(t); }}>Sí, eliminar</V2.Boton>{" "}
                  <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(""); }}>Cancelar</V2.Boton></V2.Aviso>
              </td></tr>;
              return <tr key={t.id} className="v2i-fila" tabIndex={0} role="button" aria-label={"Abrir " + t.nombre}
                onClick={function () { setMsg(null); setEditando({ tipo: t }); }}
                onKeyDown={function (e) { if (e.key === "Enter") { setMsg(null); setEditando({ tipo: t }); } }}>
                <td><b>{t.nombre}</b>{t.actualizadoEn && <span className="v2-sub">Actualizado {V2.fmtFecha(t.actualizadoEn)}</span>}</td>
                <td>{t.cliente || <span className="v2-sub">Todos los clientes</span>}</td>
                <td><span className="v2-sub" style={{ fontSize: 12.5, whiteSpace: "pre-line", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{t.prompt}</span></td>
                <td style={{ textAlign: "right" }}>{V2.puede("metodos") && <button type="button" className="v2i-basurero" title={"Eliminar " + t.nombre} aria-label={"Eliminar " + t.nombre}
                  onClick={function (e) { e.stopPropagation(); setBorrando(t.id); }} onKeyDown={function (e) { e.stopPropagation(); }}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                  </svg></button>}</td>
              </tr>;
            })}
            {!lista.length && <tr><td colSpan={4} style={{ padding: 18, textAlign: "center" }}>
              <span className="v2-sub" style={{ marginBottom: 8 }}>Todavía no hay tipos de informe.</span>
              {V2.puede("metodos") && <V2.Boton tipo="secundario" chico onClick={function () { setEditando({ tipo: null }); }}>Crear el primero (arranca con un prompt de ejemplo)</V2.Boton>}
            </td></tr>}
          </tbody>
        </table>
      </div>
    </div>;
  }

  V2.registrar({ id: "informes", titulo: "Informe de auditoría a clientes", grupo: "Configuración", icono: "📄", orden: 0.7, componente: PantallaInformes });
})();
