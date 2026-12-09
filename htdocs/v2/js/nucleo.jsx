// ═══════════════════════════════════════════════════════════════════════════════════════
// NÚCLEO del frontend v2 — lo usan TODAS las pantallas. Contrato en PLAN-V2.md (sección 4).
// Dueño: workstream B (shell). Las demás pantallas lo USAN, no lo editan.
// Reglas de sintaxis (Babel 7.24.7 en el navegador): var + function(){}, SIN ?. ni ??
// ═══════════════════════════════════════════════════════════════════════════════════════
var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef, useMemo = React.useMemo;

var V2 = window.V2 = window.V2 || {};
V2.version = "1";

// ── Configuración ──────────────────────────────────────────────────────────────────────
V2.config = {
  firebase: {
    apiKey: "AIzaSyDfF_nq-LIxj-a-y5gYt1Dm3S3MH88lYyM",
    authDomain: "dasa-calidad.firebaseapp.com",
    projectId: "dasa-calidad",
    storageBucket: "dasa-calidad.firebasestorage.app",
    messagingSenderId: "941746170537",
    appId: "1:941746170537:web:001753bf4bc471cd3e17b8"
  },
  token: "",                  // ya no se usa: el backend pide sesión (/cyc_sesion.jsx)
  audioToken: "",
  // Endpoints: los NUEVOS viven en v2/api/; los que se reusan del backend actual, en la raíz.
  api: {
    buscar: "api/buscar.php",
    catalogo: "api/catalogo.php",
    zip: "api/zip.php",
    transcribir: "../transcribir.php",
    analizar: "../analizar.php",
    audio: "../audio.php",
    audioManual: "../audio_manual.php"   // audios cargados a mano en Buscar y analizar (08/12/2026)
  },
  // Colecciones de Firestore del v2 (NUEVAS: no tocan las del frontend anterior ni del cron)
  col: {
    metodos: "metodos_analisis",   // métodos de análisis (título + prompt)
    resultados: "analisis_v2",     // un doc por grabación × método: id = <grabacion>__<metodoId>
    usuarios: "usuarios",          // solo lectura (nombres de operadores, perfil del logueado)
    agentesViejos: "agentes_ia",   // solo lectura (importar rúbricas al crear métodos)
    analisisViejos: "analisis_llamadas", // solo lectura (reusar transcripciones ya pagadas)
    accesos: "usuarios_v2",        // perfiles del v2: {email, nombre, role, estado} (los administra el admin)
    invitaciones: "invitaciones_v2", // mails habilitados de antemano por el propietario: id = mail, {role, creadoPor, usadoEn?}
    ingresos: "ingresos_v2",       // registro de ingresos (quién entró y cuándo): solo lo ve el propietario
    parametros: "parametros_cliente", // Parámetros de Análisis (ver V2.normalizarParametro)
    listado: "configuracion",         // doc "listado_auditorias": template del Listado de auditorías
    auditorias: "auditorias_guardadas" // "Guardar análisis": id = <grabacion>__<metodoId>, {resultado, fila, gestorNombre, guardadoPor, guardadoEn}
  },
  // Login: entran los mails de este dominio y los que el propietario habilita a mano (Configuración → Usuarios).
  dominio: "dasaargentina.com",
  // Propietarios: rol "owner" (único que ve el registro de ingresos y habilita mails). Se decide por mail, no por Firestore.
  propietarios: ["rfischbock@dasaargentina.com"]
};

// ── Roles y permisos ─────────────────────────────────────────────────────────────────────
// ver = buscar/escuchar/ver scores · analizar = gasta API · descargar = zip de grabaciones
// metodos = crear/editar métodos · usuarios = gestionar accesos. "pendiente" = sin acceso hasta que lo apruebe un admin.
V2.ROLES = {
  owner:      { etiqueta: "Propietario",   permisos: { ver: 1, analizar: 1, descargar: 1, metodos: 1, usuarios: 1, invitar: 1, ingresos: 1, capacitacion: 1 } },
  admin:      { etiqueta: "Administrador", permisos: { ver: 1, analizar: 1, descargar: 1, metodos: 1, usuarios: 1, capacitacion: 1 } },
  supervisor: { etiqueta: "Supervisor",    permisos: { ver: 1, analizar: 1, descargar: 1, capacitacion: 1 } },
  auditor:    { etiqueta: "Auditor",       permisos: { ver: 1, descargar: 1 } },
  // Gestores (08/12/2026): cuentas usuario/contraseña de la colección `usuarios` (se crean en
  // Configuración → Usuarios → Gestores). Solo ven Capacitación → Material y Seguimiento propios.
  gestor:     { etiqueta: "Gestor",            gestor: true, permisos: { miCapacitacion: 1 } },
  ingreso:    { etiqueta: "Gestor ingresante", gestor: true, permisos: { miCapacitacion: 1 } }
};
V2.puede = function (permiso) {
  var r = V2.usuario && V2.ROLES[V2.usuario.role];
  return !!(r && r.permisos[permiso]);
};

try {
  if (!firebase.apps.length) firebase.initializeApp(V2.config.firebase);
  V2.db = firebase.firestore();
  V2.auth = firebase.auth();
} catch (e) { V2.errorInicio = "No se pudo iniciar Firebase: " + ((e && e.message) || e); }

// ── Colores / estilos base (paleta DASA, maqueta "A+B · Combinada" aprobada) ─────────────
// Mismos valores que las variables CSS de estilos.css (:root). Mismas claves de siempre +
// las nuevas de la maqueta (verdeMed, tinta3, warnBg, dangerBg, infoBg, ok, okBg).
var C = V2.C = {
  dark: "#1e3320", green: "#437540", verdeMed: "#2d5a2b", light: "#2f8f4e",
  pale: "#e8f1e4", paleB: "#cfe0c7", white: "#ffffff", bg: "#f3f6f1",
  text: "#17241a", muted: "#4d6250", tinta3: "#7b8f7d", border: "#dde7d8",
  warn: "#b7791f", warnBg: "#fbf1dc", danger: "#c0392b", dangerBg: "#fbe9e7",
  info: "#2463a6", infoBg: "#e7f0fa", ok: "#2f8f4e", okBg: "#e6f4ea"
};

// ── Formato ──────────────────────────────────────────────────────────────────────────────
V2.fmtDur = function (seg) { seg = parseInt(seg, 10) || 0; return Math.floor(seg / 60) + ":" + ("0" + (seg % 60)).slice(-2); };
V2.hoy = function () { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); };
V2.primeroDeMes = function () { return V2.hoy().slice(0, 8) + "01"; };
V2.fmtFecha = function (iso) { var s = String(iso || ""); return s.length >= 10 ? (s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4)) : "—"; };
V2.scoreColor = function (s) { return s >= 90 ? C.green : s >= 80 ? C.light : s >= 70 ? C.warn : C.danger; };
V2.scoreLabel = function (s) { return s >= 90 ? "Excelente" : s >= 80 ? "Muy bueno" : s >= 70 ? "Bueno" : "Regular"; };
// Audio cargado a mano (audio_manual.php) vs. grabación del NAS (audio.php).
V2.esAudioManual = function (grabacion) { return /^man_\d{6}_[a-f0-9]{20}\.[a-z0-9]+$/.test(String(grabacion || "")); };
V2.urlAudio = function (grabacion) {
  if (V2.esAudioManual(grabacion)) return V2.config.api.audioManual + "?f=" + encodeURIComponent(grabacion);
  return V2.config.api.audio + "?file=" + encodeURIComponent(grabacion) + "&token=" + V2.config.audioToken; };
V2.idResultado = function (grabacion, metodoId) { return String(grabacion) + "__" + String(metodoId); };
// Id estable de un cliente (doc de parametros_cliente y metodoId "param-<slug>" de sus resultados).
V2.slugCliente = function (cliente) {
  return String(cliente || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "sin-cliente";
};
// ── Parámetro de análisis por cliente: tabla de temas + contexto → prompt para la IA ───────
// temas: [{tema, detalle, peso}] · contexto: texto libre que afina el análisis.
// La IA devuelve un criterio por tema con puntaje 100 (cumple) o 0 (no cumple): el % de
// cumplimiento es el promedio ponderado por peso (calcularScore en buscar.jsx).
V2.temasValidos = function (temas) {
  return (temas || []).filter(function (t) { return t && String(t.tema || "").trim(); });
};
// Cada atributo: {tema (= atributo), detalle (= criterio de evaluación), puntos (puntos a verificar),
// peso (% de ponderación), categorias: [tipificaciones a las que aplica; vacío = a todas]}.
V2.armarPromptCliente = function (cliente, temas, contexto) {
  var lista = V2.temasValidos(temas);
  var txt = "Sos auditor de calidad de un call center de cobranzas. " + (cliente ? ("Cliente: " + cliente + ".") : "Parámetro general de DASA: aplica a cualquier cliente (el cliente de la llamada se indica aparte).") + "\n\n";
  if (String(contexto || "").trim()) txt += "CONTEXTO DEL CLIENTE Y CRITERIOS PARA AFINAR EL ANÁLISIS:\n" + String(contexto).trim() + "\n\n";
  if (lista.length) {
    txt += "ATRIBUTOS QUE HAY QUE REVISAR EN LA LLAMADA (devolvé un criterio por atributo, con este mismo nombre, en este orden, y en 'peso' el % de ponderación indicado):\n";
    lista.forEach(function (t, i) {
      var det = String(t.detalle || "").trim(), pts = String(t.puntos || "").trim();
      txt += (i + 1) + ". " + String(t.tema).trim()
        + (det ? (": " + det) : "")
        + (pts ? (" Puntos a verificar: " + pts.replace(/\s*\n\s*/g, "; ") + ".") : "")
        + " (ponderación " + (isNaN(parseInt(t.peso, 10)) ? 1 : Math.max(0, parseInt(t.peso, 10))) + "%)\n";
    });
    txt += "\nPara cada atributo: puntaje 100 si el gestor lo cumple y 0 si no lo cumple (no uses valores intermedios). "
      + "En 'comentario' justificá en una oración, citando entre comillas lo que se dijo en la llamada o aclarando qué faltó. "
      + "En 'analisis' resumí en 2-3 oraciones por qué la llamada obtiene ese nivel de cumplimiento.";
  }
  return txt;
};
// Normaliza una tipificación para comparar (Neotel a veces devuelve acentos rotos, U+FFFD).
V2.normTipif = function (t) {
  return String(t || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f\ufffd]/g, "").replace(/[^A-Z0-9]+/g, " ").trim();
};
// Atributos que aplican a una llamada según su tipificación (sin categorías = aplica a todas).
V2.temasParaTipif = function (temas, tipif) {
  var nt = V2.normTipif(tipif);
  return V2.temasValidos(temas).filter(function (t) {
    var cats = t.categorias || [];
    if (!cats.length) return true;
    return cats.some(function (c) { return c === tipif || V2.normTipif(c) === nt; });
  });
};
// Prompt de un parámetro para UNA llamada: si sus atributos tienen categorías, solo van los que
// aplican a la tipificación de la llamada. Devuelve {prompt, temas} (temas vacío = no aplica ninguno).
V2.promptParaLlamada = function (p, tipif) {
  if (!p.temas || !p.temas.some(function (t) { return t && t.categorias && t.categorias.length; })) return { prompt: p.prompt, temas: p.temas || [] };
  var aplican = V2.temasParaTipif(p.temas, tipif);
  return { prompt: aplican.length ? V2.armarPromptCliente(p.tipo === "dasa" ? "" : p.cliente, aplican, p.contexto) : "", temas: aplican };
};

// ── Parámetros de Análisis (colección parametros_cliente) ─────────────────────────────────
// Doc: {nombre, tipo: "cliente"|"dasa", cliente, predeterminado, temas, contexto, prompt, actualizadoPor, actualizadoEn}
// Puede haber varios por cliente (uno marcado como predeterminado) y generales de DASA (sin cliente).
// Docs anteriores al 03/12/2026 (id = slug del cliente, sin "tipo"): parámetro de cliente predeterminado.
// Los resultados en analisis_v2 usan metodoId = "param-" + id del doc.
V2.normalizarParametro = function (id, d) {
  d = d || {};
  var tipo = d.tipo === "dasa" ? "dasa" : "cliente";
  return {
    id: id, tipo: tipo, cliente: tipo === "cliente" ? (d.cliente || "") : "",
    nombre: d.nombre || (tipo === "dasa" ? "Parámetro DASA" : ("Parámetro " + (d.cliente || ""))),
    predeterminado: tipo === "cliente" ? (d.predeterminado !== false) : false,
    temas: Array.isArray(d.temas) ? d.temas : null, contexto: typeof d.contexto === "string" ? d.contexto : null,
    prompt: d.prompt || "", actualizadoPor: d.actualizadoPor || "", actualizadoEn: d.actualizadoEn || "", _crudo: d
  };
};
V2.etiquetaParametro = function (p) { return p ? (p.nombre + (p.tipo === "dasa" ? " · DASA" : (" · " + p.cliente))) : "—"; };
// Predeterminado de un cliente: el marcado; si hay varios o ninguno, el modificado más recientemente.
V2.parametroPredeterminado = function (lista, cliente) {
  var deCli = (lista || []).filter(function (p) { return p.tipo === "cliente" && p.cliente === cliente && String(p.prompt || "").trim(); });
  deCli.sort(function (a, b) { return (b.predeterminado ? 1 : 0) - (a.predeterminado ? 1 : 0) || String(b.actualizadoEn).localeCompare(String(a.actualizadoEn)); });
  return deCli[0] || null;
};
V2.parametros = []; V2._parSubs = []; V2._parUnsub = null; V2._parEstado = { cargando: true, error: "" };
// Hook: {lista, cargando, error} de todos los parámetros, en vivo (un solo listener para toda la app).
V2.useParametros = function () {
  var st = useState({ lista: V2.parametros, cargando: V2._parEstado.cargando, error: V2._parEstado.error }); var val = st[0], setVal = st[1];
  useEffect(function () {
    V2._parSubs.push(setVal);
    if (!V2._parUnsub && V2.db) {
      V2._parUnsub = V2.db.collection(V2.config.col.parametros).onSnapshot(function (sn) {
        V2.parametros = sn.docs.map(function (d) { return V2.normalizarParametro(d.id, d.data()); })
          .sort(function (a, b) { return (a.tipo === b.tipo ? 0 : a.tipo === "dasa" ? -1 : 1) || String(a.cliente).localeCompare(String(b.cliente)) || String(a.nombre).localeCompare(String(b.nombre)); });
        V2._parEstado = { cargando: false, error: "" };
        V2._parSubs.forEach(function (f) { f({ lista: V2.parametros, cargando: false, error: "" }); });
      }, function (e) {
        V2._parEstado = { cargando: false, error: "No se pudieron cargar los parámetros: " + ((e && e.message) || e) };
        V2._parSubs.forEach(function (f) { f({ lista: V2.parametros, cargando: false, error: V2._parEstado.error }); });
      });
    }
    return function () { V2._parSubs = V2._parSubs.filter(function (f) { return f !== setVal; }); };
  }, []);
  return val;
};

// ── Calificación del audio: niveles según el % de cumplimiento de los temas ───────────────
// Se configura en Configuración → Calificación del audio (configuracion/calificacion).
// Cada nivel va desde su "desde" (%) hasta el "desde" del siguiente menos 1.
V2.COLORES_NIVEL = { rojo: "#c0392b", amarillo: "#b7791f", verde: "#2f8f4e", azul: "#2463a6", gris: "#7b8f7d" };
V2.NIVELES_DEFECTO = [
  { nombre: "Malo", desde: 0, color: "rojo" },
  { nombre: "Bueno", desde: 60, color: "amarillo" },
  { nombre: "Muy bueno", desde: 81, color: "verde" }
];
V2.ordenarNiveles = function (niveles) {
  return (niveles && niveles.length ? niveles : V2.NIVELES_DEFECTO).slice().sort(function (a, b) { return (+a.desde || 0) - (+b.desde || 0); });
};
// {nombre, color(hex), desde, hasta} para un % (0-100), o null si no hay score.
V2.calificar = function (score, niveles) {
  if (typeof score !== "number" || isNaN(score)) return null;
  var s = Math.round(score), lista = V2.ordenarNiveles(niveles || V2.niveles), elegido = lista[0];
  lista.forEach(function (n) { if (s >= (+n.desde || 0)) elegido = n; });
  var i = lista.indexOf(elegido), sig = lista[i + 1];
  return { nombre: elegido.nombre, color: V2.COLORES_NIVEL[elegido.color] || elegido.color || V2.C.muted, desde: +elegido.desde || 0, hasta: sig ? (+sig.desde - 1) : 100 };
};
// ── Escalas de calificación por parámetro (07/12/2026) ────────────────────────────────────
// configuracion/calificacion = {escalas: [{id, nombre, niveles, parametros: [ids de parámetro], predeterminada}],
// niveles (copia de la predeterminada, compatibilidad)}. Cada parámetro de análisis se califica con la
// escala que lo tiene asignado; si ninguna lo tiene, con la predeterminada. Docs viejos (solo
// `niveles`) = una única escala "Escala general" predeterminada.
V2.normalizarEscalas = function (x) {
  var lista = (x && Array.isArray(x.escalas) && x.escalas.length) ? x.escalas
    : [{ id: "general", nombre: "Calificación general", niveles: (x && x.niveles && x.niveles.length) ? x.niveles : V2.NIVELES_DEFECTO, parametros: [], predeterminada: true }];
  var out = lista.map(function (e, i) {
    return { id: e.id || ("escala" + i), nombre: e.nombre || ("Escala " + (i + 1)), niveles: (e.niveles && e.niveles.length) ? e.niveles : V2.NIVELES_DEFECTO,
      parametros: Array.isArray(e.parametros) ? e.parametros : [], predeterminada: !!e.predeterminada };
  });
  if (!out.some(function (e) { return e.predeterminada; })) out[0].predeterminada = true;
  return out;
};
V2.escalas = V2.normalizarEscalas(null);
V2.niveles = V2.NIVELES_DEFECTO;
V2.escalaPredeterminada = function () { return V2.escalas.filter(function (e) { return e.predeterminada; })[0] || V2.escalas[0]; };
V2.escalaDeParametro = function (parametroId) {
  var e = parametroId ? V2.escalas.filter(function (x) { return x.parametros.indexOf(parametroId) >= 0; })[0] : null;
  return e || V2.escalaPredeterminada();
};
V2.nivelesPara = function (parametroId) { return V2.escalaDeParametro(parametroId).niveles; };
// Calificación de un resultado de analisis_v2, con la escala de SU parámetro (vigente).
V2.parametroDeResultado = function (r) {
  if (!r) return "";
  if (r.parametroId) return r.parametroId;
  var m = String(r.metodoId || ""); return m.indexOf("param-") === 0 ? m.slice(6) : "";
};
V2.calificarResultado = function (r) { return r ? V2.calificar(r.score, V2.nivelesPara(V2.parametroDeResultado(r))) : null; };
V2._nivSubs = []; V2._nivUnsub = null;
// Hook: escalas vigentes (se escuchan en vivo; un solo listener para toda la app). Devuelve la lista.
V2.useNiveles = function () {
  var st = useState(V2.escalas); var esc = st[0], setEsc = st[1];
  useEffect(function () {
    V2._nivSubs.push(setEsc);
    if (!V2._nivUnsub && V2.db) {
      V2._nivUnsub = V2.db.collection("configuracion").doc("calificacion").onSnapshot(function (d) {
        V2.escalas = V2.normalizarEscalas(d && d.exists ? d.data() : null);
        V2.niveles = V2.escalaPredeterminada().niveles;
        V2._nivSubs.forEach(function (f) { f(V2.escalas); });
      }, function () {});
    }
    return function () { V2._nivSubs = V2._nivSubs.filter(function (f) { return f !== setEsc; }); };
  }, []);
  return esc;
};

// Hash corto de un texto (identifica un prompt "a medida": mismo texto = mismos resultados guardados).
V2.hashTexto = function (t) {
  var h = 5381, s = String(t || "");
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

// ── API (POST JSON con token). Devuelve el JSON; lanza Error con mensaje legible si falla. ──
V2.api = function (url, body, timeoutMs) {
  var ctrl = new AbortController();
  var to = setTimeout(function () { ctrl.abort(); }, timeoutMs || 120000);
  return fetch(url, {
    method: "POST", signal: ctrl.signal,
    headers: { "Content-Type": "application/json", "X-DASA-Token": V2.config.token },
    body: JSON.stringify(body || {})
  }).then(function (r) {
    return r.text().then(function (t) {
      var d = null; try { d = JSON.parse(t); } catch (e) {}
      if (!d) throw new Error("Respuesta inválida del servidor (HTTP " + r.status + ")");
      if (d.error) { var err = new Error(d.error); err.codigo = d.codigo || ""; err.datos = d; throw err; }
      return d;
    });
  }).catch(function (e) {
    if (e && e.name === "AbortError") throw new Error("Tardó demasiado en responder. Probá con un rango más chico.");
    throw e;
  }).finally(function () { clearTimeout(to); });
};

// ── Operadores: neotelId → {nombre, cliente}. Lee "usuarios" una vez por sesión. ─────────
V2._opsP = null;
V2.cargarOperadores = function () {
  if (V2._opsP) return V2._opsP;
  V2._opsP = V2.db.collection(V2.config.col.usuarios).get().then(function (sn) {
    var m = {};
    sn.docs.forEach(function (d) { var u = d.data() || {}; var id = String(u.neotelId || "").trim(); if (id) m[id] = { nombre: u.name || u.nombre || u.user || ("Operador " + id), cliente: u.cliente || "" }; });
    return m;
  }).catch(function () { V2._opsP = null; return {}; });
  return V2._opsP;
};
V2.useOperadores = function () {
  var st = useState({}); var mapa = st[0], setMapa = st[1];
  useEffect(function () { var vivo = true; V2.cargarOperadores().then(function (m) { if (vivo) setMapa(m); }); return function () { vivo = false; }; }, []);
  return mapa;
};
V2.nombreOperador = function (mapa, id) { var k = String(id == null ? "" : id).trim(); return (mapa && mapa[k]) ? mapa[k].nombre : (k ? ("Operador " + k) : "—"); };

// ── Auditorías guardadas: copia del análisis + los datos de la llamada, para verlos sin volver a buscar. ──
// items = [{r: resultado, f: fila}]. Un doc por análisis (guardar dos veces el mismo lo pisa). Devuelve cuántos guardó.
V2.CAMPOS_FILA_AUDITORIA = ["grabacion", "cliente", "cartera", "crm", "inicio", "idLlamada", "durSeg", "tipif", "titular", "dni", "telefono", "usuario", "manual", "nombreArchivo"];
V2.guardarAuditorias = function (items, mapaOps) {
  if (!V2.db) return Promise.reject(new Error("sin conexión a la base"));
  var quien = (V2.usuario && V2.usuario.nombre) || (V2.auth && V2.auth.currentUser && V2.auth.currentUser.email) || "—";
  var ahora = new Date().toISOString();
  var col = V2.db.collection(V2.config.col.auditorias);
  var lotes = [], lote = null, n = 0;
  items.forEach(function (it) {
    var r = it.r || {}, f = it.f || {};
    if (!r.grabacion) return;
    var fila = {};
    V2.CAMPOS_FILA_AUDITORIA.forEach(function (k) { if (f[k] !== undefined && f[k] !== null) fila[k] = f[k]; });
    if (!fila.grabacion) fila.grabacion = r.grabacion;
    var doc = { resultado: JSON.parse(JSON.stringify(r)), fila: fila,
      gestorNombre: f.usuario ? V2.nombreOperador(mapaOps, f.usuario) : "",
      guardadoPor: quien, guardadoEn: ahora };
    if (!lote || n % 400 === 0) { lote = V2.db.batch(); lotes.push(lote); }
    lote.set(col.doc(V2.idResultado(r.grabacion, r.metodoId || "sin-metodo")), doc);
    n++;
  });
  return Promise.all(lotes.map(function (b) { return b.commit(); })).then(function () { return n; });
};

// ── Registro de pantallas: cada archivo de pantalla se registra acá; la app arma el menú. ──
// V2.registrar({id, titulo, grupo, icono, orden, componente})   grupo: "Calidad de audios" | "Capacitación" | "Configuración"
V2.pantallas = V2.pantallas || [];
// Navegar a otra pantalla llevando datos (ej: Control interno → Buscar con el gestor y el mes cargados).
// La pantalla destino los toma UNA vez al montarse con V2.tomarPedido(id). El shell define V2._navegar.
V2.irA = function (id, datos) { V2.pedidoPantalla = { id: id, datos: datos || null }; if (V2._navegar) V2._navegar(id); };
V2.tomarPedido = function (id) { var p = V2.pedidoPantalla; if (p && p.id === id) { V2.pedidoPantalla = null; return p.datos; } return null; };
V2.registrar = function (p) { V2.pantallas = V2.pantallas.filter(function (x) { return x.id !== p.id; }).concat([p]); };

// ── Componentes base (la app nueva los usa en TODAS las pantallas) ────────────────────────
// Firmas estables: el dueño del núcleo puede mejorar el estilo, NO cambiar las props.
// Estilo: clases CSS de estilos.css (lenguaje visual de la maqueta aprobada), no inline.
V2.Boton = function (props) {
  var tipo = props.tipo || "primario"; // primario | secundario | peligro | link
  var dis = !!props.disabled;
  var claseTipo = tipo === "primario" ? "v2-btn-primario" : tipo === "peligro" ? "v2-btn-peligro" : tipo === "link" ? "v2-btn-link" : "v2-btn-secundario";
  var clase = "v2-btn " + claseTipo + (props.chico ? " v2-btn-chico" : "");
  return <button type={props.submit ? "submit" : "button"} className={clase} title={props.title} disabled={dis} onClick={props.onClick} style={props.style || {}}>{props.children}</button>;
};
V2.Tarjeta = function (props) {
  return <div className="v2-tarjeta" style={props.style || {}}>
    {props.titulo && <div className="v2-tarjeta-titulo">{props.titulo}</div>}
    {props.children}
  </div>;
};
V2.Campo = function (props) { // {etiqueta, children}
  return <label className="v2-campo" style={{ minWidth: props.ancho || 0 }}>
    <span>{props.etiqueta}</span>{props.children}
  </label>;
};
V2.estiloInput = { fontSize: 13, padding: "6px 9px", border: "1px solid " + C.border, borderRadius: 7, background: C.white, color: C.text };
V2.Aviso = function (props) { // {tipo: error|ok|info|alerta, onCerrar, children}
  var t = props.tipo || "info";
  var clase = "v2-aviso v2-aviso-" + (t === "error" ? "error" : t === "ok" ? "ok" : t === "alerta" ? "alerta" : "info");
  return <div className={clase}>
    <span style={{ flex: 1 }}>{props.children}</span>
    {props.onCerrar && <span className="v2-aviso-cerrar" onClick={props.onCerrar}>✕</span>}
  </div>;
};
V2.Chip = function (props) {
  var col = props.color;
  var estilo = col ? { color: col, background: col + "14", borderColor: col + "44" } : {};
  return <span className="v2-chip" data-clickable={props.onClick ? "true" : "false"} title={props.title} onClick={props.onClick} style={estilo}>{props.children}</span>;
};
V2.Cargando = function (props) { return <div className="v2-cargando">⏳ {props.texto || "Cargando…"}</div>; };
V2.Modal = function (props) { // {titulo, onCerrar, ancho, children}
  var cajaRef = useRef(null);
  useEffect(function () {
    var previo = document.activeElement;
    var enfocables = function () {
      var c = cajaRef.current; if (!c) return [];
      return Array.prototype.slice.call(c.querySelectorAll('button, [href], input, select, textarea, audio[controls], [tabindex]:not([tabindex="-1"])'))
        .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
    };
    // Foco inicial dentro del modal y trampa de Tab/Shift+Tab: el teclado no se escapa a la pantalla de atrás.
    var lista = enfocables(); if (lista.length) lista[0].focus(); else if (cajaRef.current) cajaRef.current.focus();
    var f = function (e) {
      if (e.key === "Escape" && props.onCerrar) { props.onCerrar(); return; }
      if (e.key !== "Tab") return;
      var els = enfocables(); if (!els.length) { e.preventDefault(); return; }
      var primero = els[0], ultimo = els[els.length - 1];
      if (e.shiftKey && (document.activeElement === primero || !cajaRef.current.contains(document.activeElement))) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && (document.activeElement === ultimo || !cajaRef.current.contains(document.activeElement))) { e.preventDefault(); primero.focus(); }
    };
    window.addEventListener("keydown", f);
    return function () { window.removeEventListener("keydown", f); if (previo && previo.focus) { try { previo.focus(); } catch (e) {} } };
  }, []);
  return <div className="v2-modal-velo" onClick={props.onCerrar}>
    <div className="v2-modal" ref={cajaRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={typeof props.titulo === "string" ? props.titulo : undefined} onClick={function (e) { e.stopPropagation(); }} style={{ maxWidth: props.ancho || 820 }}>
      <div className="v2-modal-header">
        <div className="v2-modal-titulo">{props.titulo}</div>
        <button type="button" className="v2-modal-cerrar" onClick={props.onCerrar} aria-label="Cerrar">✕</button>
      </div>
      <div className="v2-modal-cuerpo">{props.children}</div>
    </div>
  </div>;
};

// ── Límite de errores: envuelve una pantalla para que un error de React no tumbe toda la app. ──
// Nuevo (no existía en el contrato): sin props además de children; no cambia ningún componente existente.
function ErrorBoundaryV2(props) { React.Component.call(this, props); this.state = { error: null }; }
ErrorBoundaryV2.prototype = Object.create(React.Component.prototype);
ErrorBoundaryV2.prototype.constructor = ErrorBoundaryV2;
ErrorBoundaryV2.getDerivedStateFromError = function (error) { return { error: error }; };
ErrorBoundaryV2.prototype.componentDidCatch = function (error, info) {
  console.error("[V2] Error en pantalla:", error, info && info.componentStack);
};
ErrorBoundaryV2.prototype.render = function () {
  if (this.state.error) {
    var detalle = (this.state.error && (this.state.error.message || String(this.state.error))) || "Error desconocido";
    return <V2.Tarjeta titulo="⚠️ Esta pantalla tuvo un error">
      <V2.Aviso tipo="error">{detalle}</V2.Aviso>
      <V2.Boton onClick={function () { window.location.reload(); }}>Recargar</V2.Boton>
    </V2.Tarjeta>;
  }
  return this.props.children || null;
};
V2.ErrorBoundary = ErrorBoundaryV2;

// ── Exámenes: tipos, corrección y notas (07/12/2026) ─────────────────────────────────────
// Cada material puede tener un examen de uno de 3 tipos (evaluacion.tipo):
//   "multiple"   multiple choice (preguntas {preg, opciones, correcta}) → se corrige por regla.
//   "desarrollo" preguntas a desarrollar ({preg, esperada}) → corrige la IA con un prompt.
//   "audio"      preguntas con respuesta en audio ({preg, esperada}) → se transcribe y corrige la IA.
// Docs viejos sin tipo = multiple choice. La configuración (Configuración → Corrección y notas de
// examen) vive en cap2_config/global, el MISMO doc que ya leía la app anterior (notaMinima,
// reintentos, mostrarRespuestas siguen iguales) + escala, niveles y tipos.
// La nota se guarda SIEMPRE de 0 a 10 (como siempre); la escala solo cambia cómo se muestra.
// Los niveles de nota van en % (0-100) de la nota máxima.
V2.TIPOS_EXAMEN = [
  { id: "multiple", nombre: "Multiple choice", desc: "Opciones con una respuesta correcta. Se corrige solo, por regla." },
  { id: "desarrollo", nombre: "Preguntas a desarrollar", desc: "El gestor escribe la respuesta. La corrige la IA." },
  { id: "audio", nombre: "Preguntas con respuesta en audio", desc: "El gestor graba la respuesta. Se transcribe y la corrige la IA." }
];
V2.tipoExamen = function (ev) { var t = ev && ev.tipo; return (t === "desarrollo" || t === "audio") ? t : "multiple"; };
V2.nombreTipoExamen = function (t) { var x = V2.TIPOS_EXAMEN.filter(function (k) { return k.id === t; })[0]; return x ? x.nombre : "Multiple choice"; };
V2.REGLAS_MULTIPLE = [
  { id: "proporcional", nombre: "Proporcional", desc: "Cada respuesta correcta suma lo mismo: nota = correctas ÷ total." },
  { id: "descuenta", nombre: "Las incorrectas restan", desc: "Corrige el azar: cada respuesta mal descuenta 1 ÷ (opciones − 1) de pregunta. Las sin responder no restan. Nunca baja de 0." },
  { id: "todo", nombre: "Todo o nada", desc: "Nota máxima si están todas bien; si hay alguna mal, 0." }
];
V2.PROMPT_EXAMEN_DEFECTO = {
  desarrollo: "Sos el corrector de los exámenes de capacitación de los gestores de cobranzas de DASA.\n" +
    "Por cada pregunta vas a recibir: la pregunta, la respuesta esperada (o los puntos que tiene que mencionar) y lo que escribió el gestor.\n" +
    "Poné un puntaje de 0 a 10 a cada respuesta según cuánto de lo esperado cubre, si lo que dice es correcto y si se entiende.\n" +
    "Una respuesta con un error grave de procedimiento (por ejemplo, prometer algo que no corresponde o faltar el respeto al deudor) no puede pasar de 4.\n" +
    "No descuentes por ortografía ni por la forma de escribir.\n" +
    "Devolvé por cada pregunta el puntaje y un comentario breve y constructivo dirigido al gestor.",
  audio: "Sos el corrector de los exámenes de capacitación de los gestores de cobranzas de DASA.\n" +
    "El gestor respondió cada pregunta grabando un audio; vas a recibir la pregunta, la respuesta esperada y la transcripción automática de lo que dijo.\n" +
    "Poné un puntaje de 0 a 10 a cada respuesta: 7 puntos por el contenido (cubre lo esperado y es correcto) y 3 por la forma (claridad, seguridad, tono amable y profesional, como en una llamada real).\n" +
    "La transcripción automática puede tener errores de palabras: no los penalices.\n" +
    "Devolvé por cada pregunta el puntaje y un comentario breve y constructivo dirigido al gestor."
};
V2.CONFIG_EXAMEN_DEFECTO = {
  notaMinima: 6, reintentos: 3, mostrarRespuestas: true,
  escala: "10",   // "10" = de 1 a 10 · "100" = de 0 a 100
  niveles: [{ nombre: "Desaprobado", desde: 0, color: "rojo" }, { nombre: "Aprobado", desde: 60, color: "verde" }, { nombre: "Destacado", desde: 90, color: "azul" }],
  tipos: {
    multiple: { regla: "proporcional" },
    desarrollo: { prompt: V2.PROMPT_EXAMEN_DEFECTO.desarrollo },
    audio: { prompt: V2.PROMPT_EXAMEN_DEFECTO.audio, maxSegundos: 120 }
  }
};
V2.normalizarConfigExamen = function (d) {
  var D = V2.CONFIG_EXAMEN_DEFECTO; d = d || {};
  var t = d.tipos || {};
  var m = t.multiple || {}, de = t.desarrollo || {}, au = t.audio || {};
  var regla = V2.REGLAS_MULTIPLE.some(function (r) { return r.id === m.regla; }) ? m.regla : "proporcional";
  return {
    notaMinima: d.notaMinima > 0 ? +d.notaMinima : D.notaMinima,
    reintentos: d.reintentos > 0 ? +d.reintentos : D.reintentos,
    mostrarRespuestas: d.mostrarRespuestas !== false,
    escala: d.escala === "100" ? "100" : "10",
    niveles: (d.niveles && d.niveles.length) ? V2.ordenarNiveles(d.niveles) : D.niveles,
    tipos: {
      multiple: { regla: regla },
      desarrollo: { prompt: de.prompt || D.tipos.desarrollo.prompt },
      audio: { prompt: au.prompt || D.tipos.audio.prompt, maxSegundos: au.maxSegundos > 0 ? +au.maxSegundos : D.tipos.audio.maxSegundos }
    },
    actualizadoPor: d.actualizadoPor || "", actualizadoEn: d.actualizadoEn || ""
  };
};
V2.configExamen = V2.normalizarConfigExamen(null);
V2._cfgExSubs = [];
V2.useConfigExamen = function () {
  var st = useState(V2.configExamen); var cfg = st[0], setCfg = st[1];
  useEffect(function () {
    V2._cfgExSubs.push(setCfg);
    if (!V2._cfgExUnsub && V2.db) {
      V2._cfgExUnsub = V2.db.collection("cap2_config").doc("global").onSnapshot(function (d) {
        V2.configExamen = V2.normalizarConfigExamen(d && d.exists ? d.data() : null);
        V2._cfgExSubs.forEach(function (f) { f(V2.configExamen); });
      }, function () {});
    }
    return function () { V2._cfgExSubs = V2._cfgExSubs.filter(function (f) { return f !== setCfg; }); };
  }, []);
  return cfg;
};
// Nota (0-10) de un multiple choice según la regla. resp = {indicePregunta: indiceOpcion}.
V2.notaMultiple = function (preguntas, resp, regla) {
  var total = preguntas.length, bien = 0, mal = 0, descuento = 0;
  preguntas.forEach(function (p, i) {
    var r = resp[i];
    if (r === undefined || r === null || r === "") return;
    if (r === p.correcta) bien++;
    else { mal++; descuento += 1 / Math.max(1, (p.opciones || []).length - 1); }
  });
  var frac = !total ? 0 : regla === "todo" ? (bien === total ? 1 : 0) : regla === "descuenta" ? Math.max(0, (bien - descuento) / total) : bien / total;
  return { nota: Math.round(frac * 100) / 10, correctas: bien, incorrectas: mal, total: total };
};
// Nota (0-10) → texto según la escala: "7,5/10" o "75/100".
V2.textoNota = function (nota, cfg) {
  cfg = cfg || V2.configExamen;
  var n = +nota || 0;
  if (cfg.escala === "100") return Math.round(n * 10) + "/100";
  return (Math.round(n * 10) / 10).toString().replace(".", ",") + "/10";
};
V2.nivelNotaExamen = function (nota, cfg) { cfg = cfg || V2.configExamen; return V2.calificar((+nota || 0) * 10, cfg.niveles); };
// ── Varios exámenes por material (08/12/2026) ─────────────────────────────────────────────
// curso.examenes = [{id, nombre, tipo, notaMinima, preguntas, promptExtra}] (0, 1 o varios).
// Docs viejos con un solo `evaluacion` = un examen con id "ex1". Al guardar se mantiene
// `evaluacion` = el primer examen, para que la app anterior (capacitacion.html) siga mostrando uno.
// Progreso: cap2_progreso/<uid>.cursos[cursoId].examenes[examenId] = {mejorNota, aprobado, intentos,
// ultimoIntento}; el del PRIMER examen también va en .examen (lo que lee la app anterior).
V2.examenesDe = function (c) {
  c = c || {};
  var arr = Array.isArray(c.examenes) ? c.examenes.filter(Boolean) : (c.evaluacion ? [Object.assign({ id: "ex1", nombre: "Examen" }, c.evaluacion)] : []);
  return arr.map(function (e, i) {
    return Object.assign({}, e, { id: e.id || ("ex" + (i + 1)), nombre: e.nombre || (arr.length > 1 ? ("Examen " + (i + 1)) : "Examen"), tipo: V2.tipoExamen(e), preguntas: e.preguntas || [] });
  });
};
// Exámenes activos (09/12/2026): los que ven y rinden los gestores y los que cuentan para completar el
// material. `activo: false` = borrador o pausado; sin el campo (docs viejos) = activo.
V2.examenesActivos = function (c) { return V2.examenesDe(c).filter(function (e) { return e.activo !== false; }); };
// Tiempo para responder cada pregunta (examen.tiempoPregunta, en segundos; 0 = sin límite).
V2.TIEMPOS_PREGUNTA = [0, 15, 30, 45, 60, 90, 120, 180, 300];
V2.textoTiempo = function (seg) {
  seg = Math.round(+seg || 0); if (!seg) return "Sin límite";
  var m = Math.floor(seg / 60), s = seg % 60;
  return m ? (m + " min" + (s ? " " + s + " s" : "")) : (s + " s");
};
// Intentos permitidos de un examen: los suyos (examen.intentos, 08/12/2026) o los generales de
// Configuración → Corrección y notas de examen (cap2_config/global.reintentos).
V2.intentosExamen = function (ex, cfg) {
  var n = Math.round(+((ex && ex.intentos) || 0));
  return n > 0 ? n : ((cfg || V2.configExamen || {}).reintentos || 3);
};
V2.progresoExamen = function (pc, ex, i) {
  var m = (pc && pc.examenes) || {};
  return m[ex.id] || (i === 0 && pc && pc.examen && pc.examen.intentos ? pc.examen : null);
};
