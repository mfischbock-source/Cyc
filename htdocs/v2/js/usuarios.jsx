// ═══════════════════════════════════════════════════════════════════════════════════════
// Configuración → Usuarios. Admin y propietario: lista en vivo, rol y activar/desactivar.
// Propietario: además habilita mails de antemano (invitaciones_v2) con el rol que elija.
// Reglas de sintaxis (Babel 7.24.7 en el navegador): var + function(){}, SIN ?. ni ??
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var ORDEN_ROLES = ["admin", "supervisor", "auditor"];   // "owner" no se asigna desde acá: sale de V2.config.propietarios
  var RE_MAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

  function fmtIngreso(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return V2.fmtFecha(String(iso).slice(0, 10)) + " " + String(iso).slice(11, 16);
  }

  // Basurero de la fila (09/12/2026): pide confirmación en la misma grilla.
  function Basurero(props) { // {titulo, onClick}
    return <button type="button" className="v2u-basurero" title={props.titulo} aria-label={props.titulo}
      onClick={function (e) { e.stopPropagation(); props.onClick(); }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
      </svg>
    </button>;
  }
  var ESTILO_BASURERO = ".v2u-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
    + ".v2u-basurero:hover{color:#c0392b;background:#fbe9e7}.v2u-basurero:focus-visible{outline:2px solid #c0392b}";

  // ── Habilitar mails (solo propietario) ───────────────────────────────────────────────────
  function HabilitarMails(props) { // {usuarios}
    var stTxt = useState(""); var txt = stTxt[0], setTxt = stTxt[1];
    var stRol = useState("supervisor"); var rol = stRol[0], setRol = stRol[1];
    var stMsg = useState(null); var msg = stMsg[0], setMsg = stMsg[1];       // {tipo, texto}
    var stOcup = useState(false); var ocupado = stOcup[0], setOcupado = stOcup[1];
    var stInv = useState(null); var invs = stInv[0], setInvs = stInv[1];
    var stErrInv = useState(""); var errInv = stErrInv[0], setErrInv = stErrInv[1];

    useEffect(function () {
      return V2.db.collection(V2.config.col.invitaciones).onSnapshot(
        function (sn) { setInvs(sn.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); })); setErrInv(""); },
        function (e) { setInvs([]); setErrInv("No se pudieron cargar los mails habilitados: " + ((e && e.message) || e)); });
    }, []);

    var agregar = function () {
      var partes = txt.split(/[\s,;]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
      if (!partes.length) { setMsg({ tipo: "error", texto: "Escribí al menos un mail." }); return; }
      var vistos = {}, validos = [], invalidos = [], repetidos = 0;
      partes.forEach(function (m) { if (vistos[m]) { repetidos++; return; } vistos[m] = true; (RE_MAIL.test(m) ? validos : invalidos).push(m); });
      var porMail = {}; (props.usuarios || []).forEach(function (u) { porMail[String(u.email || "").toLowerCase()] = u; });
      var yaTienen = [], aInvitar = [], aActualizar = [];
      validos.forEach(function (m) {
        var u = porMail[m];
        if (!u) aInvitar.push(m);
        else if (!V2.ROLES[u.role]) aActualizar.push(u);       // ya entró y quedó "esperando aprobación": se le asigna el rol ya
        else yaTienen.push(m + " (" + V2.ROLES[u.role].etiqueta + ")");
      });
      if (!aInvitar.length && !aActualizar.length) {
        setMsg({ tipo: invalidos.length ? "error" : "info", texto: (invalidos.length ? ("No son mails válidos: " + invalidos.join(", ") + ". ") : "") + (yaTienen.length ? ("Ya tienen rol: " + yaTienen.join(", ") + " (cambiáselo en la tabla de abajo).") : "") });
        return;
      }
      setOcupado(true); setMsg(null);
      var batch = V2.db.batch(), quien = (V2.usuario && V2.usuario.email) || "", ahora = new Date().toISOString();
      aInvitar.forEach(function (m) { batch.set(V2.db.collection(V2.config.col.invitaciones).doc(m), { role: rol, creadoPor: quien, creadoEn: ahora }); });
      aActualizar.forEach(function (u) { batch.update(V2.db.collection(V2.config.col.accesos).doc(u.id), { role: rol, origen: "invitacion", actualizadoPor: quien, actualizadoEn: ahora }); });
      batch.commit().then(function () {
        var partesMsg = [];
        if (aInvitar.length) partesMsg.push(aInvitar.length + " mail(s) habilitado(s) como " + V2.ROLES[rol].etiqueta + ": " + aInvitar.join(", "));
        if (aActualizar.length) partesMsg.push(aActualizar.length + " que ya habían entrado pasaron a " + V2.ROLES[rol].etiqueta + ": " + aActualizar.map(function (u) { return u.email; }).join(", "));
        if (yaTienen.length) partesMsg.push("ya tenían rol (sin cambios): " + yaTienen.join(", "));
        if (invalidos.length) partesMsg.push("no son mails válidos (omitidos): " + invalidos.join(", "));
        if (repetidos) partesMsg.push(repetidos + " repetido(s) omitido(s)");
        setMsg({ tipo: invalidos.length ? "alerta" : "ok", texto: partesMsg.join(" · ") + "." });
        setTxt("");
      }).catch(function (e) { setMsg({ tipo: "error", texto: "No se pudo guardar: " + ((e && e.message) || e) }); })
        .finally(function () { setOcupado(false); });
    };
    var quitar = function (id) {
      V2.db.collection(V2.config.col.invitaciones).doc(id).delete().catch(function (e) { setMsg({ tipo: "error", texto: "No se pudo quitar " + id + ": " + ((e && e.message) || e) }); });
    };

    var pendientes = (invs || []).filter(function (i) { return !i.usadoEn; }).sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
    return <V2.Tarjeta titulo="Habilitar mails" style={{ marginBottom: 14 }}>
      <div className="v2-sub" style={{ marginBottom: 8 }}>Pegá uno o varios mails (separados por línea, coma o espacio). Cuando entren con Google, quedan con el rol elegido, sin esperar aprobación. Sirve también para mails que no son @{V2.config.dominio}.</div>
      <textarea value={txt} onChange={function (e) { setTxt(e.target.value); }} rows={3} placeholder={"nombre.apellido@" + V2.config.dominio + "\notra.persona@" + V2.config.dominio}
        style={Object.assign({}, V2.estiloInput, { width: "100%", fontFamily: "inherit" })} disabled={ocupado} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <span>Rol:</span>
        <select value={rol} onChange={function (e) { setRol(e.target.value); }} disabled={ocupado}>
          {ORDEN_ROLES.map(function (r) { return <option key={r} value={r}>{V2.ROLES[r].etiqueta}</option>; })}
        </select>
        <V2.Boton onClick={agregar} disabled={ocupado || props.usuarios === null}>{ocupado ? "Guardando…" : props.usuarios === null ? "Cargando usuarios…" : "Habilitar"}</V2.Boton>
      </div>
      {msg && <V2.Aviso tipo={msg.tipo} onCerrar={function () { setMsg(null); }}>{msg.texto}</V2.Aviso>}
      {errInv && <V2.Aviso tipo="error">{errInv}</V2.Aviso>}
      {invs && pendientes.length > 0 && <div style={{ marginTop: 12 }}>
        <div className="v2-sub" style={{ marginBottom: 6 }}>Habilitados que todavía no entraron ({pendientes.length}):</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {pendientes.map(function (i) {
            return <span key={i.id} className="v2-chip" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              {i.id} · {V2.ROLES[i.role] ? V2.ROLES[i.role].etiqueta : i.role}
              <a onClick={function () { quitar(i.id); }} style={{ cursor: "pointer", fontWeight: 700 }} title="Quitar">✕</a>
            </span>;
          })}
        </div>
      </div>}
    </V2.Tarjeta>;
  }

  // ═══ Gestores (08/12/2026) ════════════════════════════════════════════════════════════
  // Cuentas de usuario y contraseña de la colección "usuarios" (role gestor | ingreso): con ellas
  // los gestores entran a la versión anterior a hacer la capacitación. Cada gestor tiene cliente y
  // cartera: el Material de capacitación con esa categoría le llega solo (ver cursoVisible).
  // Alta: create_user.php (cuenta <usuario>@dasaargentina.com) + doc usuarios/<uid>, igual que la app anterior.
  var ROLES_GESTOR = [{ v: "gestor", label: "Gestor" }, { v: "ingreso", label: "Gestor ingresante" }];
  function carterasDe(catalogo, cli) { var x = (catalogo || []).filter(function (c) { return c.cliente === cli; })[0]; return x ? (x.carteras || []).map(function (ct) { return ct.nombre; }) : []; }

  function SelectorClienteCartera(props) { // {cliente, cartera, catalogo, onChange({cliente, cartera}), compacto}
    var clientes = (props.catalogo || []).map(function (x) { return x.cliente; });
    if (props.cliente && clientes.indexOf(props.cliente) < 0) clientes.push(props.cliente);
    var carteras = carterasDe(props.catalogo, props.cliente);
    if (props.cartera && carteras.indexOf(props.cartera) < 0) carteras.push(props.cartera);
    var car = props.cartera || (carteras.length === 1 ? carteras[0] : "");
    var est = Object.assign({}, V2.estiloInput, props.compacto ? { padding: "4px 6px", fontSize: 12.5 } : {});
    return <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      <select aria-label="Cliente" value={props.cliente || ""} style={est}
        onChange={function (e) { var v = e.target.value; props.onChange({ cliente: v, cartera: carterasDe(props.catalogo, v)[0] || "" }); }}>
        <option value="">Elegí el cliente…</option>
        {clientes.map(function (x) { return <option key={x} value={x}>{x}</option>; })}
      </select>
      {props.cliente && carteras.length > 0 && <select aria-label="Cartera" value={car} style={est} onChange={function (e) { props.onChange({ cliente: props.cliente, cartera: e.target.value }); }}>
        {!car && <option value="">Elegí la cartera…</option>}
        {carteras.map(function (x) { return <option key={x} value={x}>{x}</option>; })}
      </select>}
    </span>;
  }

  function NuevoGestor(props) { // {catalogo, existentes, inicial?: {neotelId, cliente, cartera}, onCerrar, onCreado}
    var stF = useState(Object.assign({ name: "", user: "", legajo: "", neotelId: "", role: "gestor", cliente: "", cartera: "", pass: "" }, props.inicial || {}));
    var stV = useState(false); var verClave = stV[0], setVerClave = stV[1]; var f = stF[0], setF = stF[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    var stG = useState(false); var guardando = stG[0], setGuardando = stG[1];
    var set = function (patch) { setErr(""); setF(Object.assign({}, f, patch)); };
    var input = Object.assign({}, V2.estiloInput, { width: "100%", boxSizing: "border-box" });
    var crear = function () {
      var user = String(f.user || "").trim().toLowerCase();
      if (!f.name.trim()) { setErr("Poné el nombre del gestor."); return; }
      if (!/^[a-z0-9._-]{3,}$/.test(user)) { setErr("El usuario tiene que tener al menos 3 letras o números (sin espacios). Ej: juan.perez"); return; }
      if ((props.existentes || []).some(function (g) { return String(g.user || "").toLowerCase() === user; })) { setErr("Ya hay un gestor con ese usuario."); return; }
      if (!f.cliente) { setErr("Elegí el cliente del gestor."); return; }
      if (!f.cartera && carterasDe(props.catalogo, f.cliente).length > 1) { setErr("Elegí la cartera del gestor."); return; }
      var cartera = f.cartera || carterasDe(props.catalogo, f.cliente)[0] || "";
      if (String(f.pass || "").length < 6) { setErr("Escribí la contraseña del gestor (al menos 6 caracteres)."); return; }
      if (/\s/.test(f.pass)) { setErr("La contraseña no puede tener espacios."); return; }
      var email = user + "@dasaargentina.com";
      setGuardando(true);
      fetch("../create_user.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email, password: f.pass }) })
        .then(function (r) { return r.json().catch(function () { return { error: "Respuesta inválida del servidor (" + r.status + ")" }; }); })
        .then(function (d) {
          if (d.error || !d.uid) throw new Error(d.error || "No se pudo crear la cuenta.");
          var perfil = { name: f.name.trim(), user: user, legajo: f.legajo.trim(), mail: email, cliente: f.cliente, cartera: cartera, neotelId: String(f.neotelId || "").trim(),
            role: f.role, estado: "activo", creadoEn: new Date().toISOString(), creadoPor: (V2.usuario && (V2.usuario.nombre || V2.usuario.email)) || "" };
          return V2.db.collection("usuarios").doc(d.uid).set(perfil).then(function () { return perfil; });
        })
        .then(function (perfil) { setGuardando(false); props.onCreado(perfil); })
        .catch(function (e) { setGuardando(false); setErr((e && e.message) || String(e)); });
    };
    return <V2.Modal titulo={props.inicial && props.inicial.neotelId ? "Dar acceso al gestor " + props.inicial.neotelId + " de Neotel" : "Nuevo gestor"} onCerrar={props.onCerrar} ancho={620}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <V2.Campo etiqueta="Nombre y apellido"><input value={f.name} onChange={function (e) { set({ name: e.target.value }); }} placeholder="Ej: Juan Pérez" style={input} /></V2.Campo>
        <V2.Campo etiqueta="Usuario (para entrar)"><input value={f.user} onChange={function (e) { set({ user: e.target.value }); }} placeholder="Ej: juan.perez" style={input} /></V2.Campo>
        <V2.Campo etiqueta="Rol">
          <select value={f.role} onChange={function (e) { set({ role: e.target.value }); }} style={input}>
            {ROLES_GESTOR.map(function (r) { return <option key={r.v} value={r.v}>{r.label}</option>; })}
          </select>
        </V2.Campo>
        <V2.Campo etiqueta="Legajo"><input value={f.legajo} onChange={function (e) { set({ legajo: e.target.value }); }} placeholder="Ej: G-041" style={input} /></V2.Campo>
        <V2.Campo etiqueta="ID de Neotel"><input value={f.neotelId} onChange={function (e) { set({ neotelId: e.target.value.replace(/\D/g, "") }); }} placeholder="Ej: 1101" style={input} /></V2.Campo>
        <V2.Campo etiqueta="Contraseña (la pone el administrador)">
          <span style={{ display: "flex", gap: 6 }}><input type={verClave ? "text" : "password"} value={f.pass} autoComplete="new-password" onChange={function (e) { set({ pass: e.target.value }); }} placeholder="Mínimo 6 caracteres" style={Object.assign({}, input, { fontFamily: "var(--mono)" })} />
            <V2.Boton tipo="secundario" chico onClick={function () { setVerClave(!verClave); }}>{verClave ? "Ocultar" : "Ver"}</V2.Boton></span>
        </V2.Campo>
      </div>
      <div style={{ marginTop: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Cliente y cartera</div>
        <SelectorClienteCartera cliente={f.cliente} cartera={f.cartera} catalogo={props.catalogo} onChange={set} />
        <div className="v2-sub" style={{ marginTop: 4 }}>El material de ese cliente y esa cartera le llega solo.</div>
      </div>
      {err && <div style={{ marginTop: 10 }}><V2.Aviso tipo="error">{err}</V2.Aviso></div>}
      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        <V2.Boton onClick={crear} disabled={guardando}>{guardando ? "Creando…" : "Crear gestor"}</V2.Boton>
        <V2.Boton tipo="secundario" onClick={props.onCerrar}>Cancelar</V2.Boton>
      </div>
    </V2.Modal>;
  }

  function PanelGestores() {
    var stL = useState(null); var lista = stL[0], setLista = stL[1];
    var stC = useState([]); var catalogo = stC[0], setCatalogo = stC[1];
    var stE = useState(""); var err = stE[0], setErr = stE[1];
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stFC = useState(""); var fCli = stFC[0], setFCli = stFC[1];
    var stN = useState(false); var nuevo = stN[0], setNuevo = stN[1];
    var stOk = useState(null); var ok = stOk[0], setOk = stOk[1];
    var stF = useState({}); var errFila = stF[0], setErrFila = stF[1];
    var stB = useState(null); var borrando = stB[0], setBorrando = stB[1];
    // 14/12/2026: además de los cargados a mano, los gestores que aparecen en Neotel (últimos 30 días),
    // vía Configuración → Conexiones (V2.gestoresNeotel). Los que no tienen cuenta se pueden "dar de alta".
    var stNt = useState(null); var neotel = stNt[0], setNeotel = stNt[1];   // null = cargando · {gestores, desde} · {error}
    var stOr = useState(""); var fOrigen = stOr[0], setFOrigen = stOr[1];   // "" | "manual" | "neotel"
    var stIn = useState(null); var inicial = stIn[0], setInicial = stIn[1];
    var cargarNeotel = function (forzar) {
      setNeotel(null);
      if (!V2.gestoresNeotel) { setNeotel({ error: "No se cargó la pantalla de Conexiones." }); return; }
      V2.gestoresNeotel(forzar).then(function (d) { setNeotel({ gestores: d.gestores || [], desde: d.desde || "" }); }, function (e) { setNeotel({ error: (e && e.message) || "sin detalle" }); });
    };
    useEffect(function () { cargarNeotel(false); }, []);

    useEffect(function () {
      V2.api(V2.config.api.catalogo, { accion: "clientes" }).then(function (d) { setCatalogo(d.clientes || []); }).catch(function () { setCatalogo([]); });
      return V2.db.collection("usuarios").onSnapshot(function (sn) {
        setLista(sn.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }).filter(function (u) { return u.role === "gestor" || u.role === "ingreso"; }));
        setErr("");
      }, function (e) { setLista([]); setErr("No se pudieron cargar los gestores: " + ((e && e.message) || e)); });
    }, []);

    var guardar = function (g, cambios) {
      setErrFila(function (p) { var n = Object.assign({}, p); delete n[g.id]; return n; });
      V2.db.collection("usuarios").doc(g.id).set(Object.assign({}, cambios, { actualizadoEn: new Date().toISOString(), actualizadoPor: (V2.usuario && V2.usuario.email) || "" }), { merge: true })
        .catch(function (e) { setErrFila(function (p) { var n = Object.assign({}, p); n[g.id] = "No se pudo guardar: " + ((e && e.message) || e); return n; }); });
    };
    var eliminar = function (g) {
      setBorrando(null);
      V2.db.collection("usuarios").doc(g.id).delete()
        .catch(function (e) { setErrFila(function (p) { var n = Object.assign({}, p); n[g.id] = "No se pudo eliminar: " + ((e && e.message) || e); return n; }); });
    };
    var norm = function (s) { return String(s || "").toLowerCase(); };
    if (lista === null) return <V2.Cargando texto="Cargando gestores…" />;
    // Neotel: id → datos; y los de Neotel que no tienen cuenta (ningún gestor con ese ID de Neotel).
    var porId = {}, conCuenta = {};
    ((neotel && neotel.gestores) || []).forEach(function (n) { porId[String(n.id)] = n; });
    lista.forEach(function (g) { if (g.neotelId) conCuenta[String(g.neotelId)] = 1; });
    var soloNeotel = ((neotel && neotel.gestores) || []).filter(function (n) { return !conCuenta[String(n.id)]; }).map(function (n) {
      var c = (n.crms || [])[0] || {};
      return { id: "neotel-" + n.id, neotel: n, name: "Operador " + n.id, neotelId: String(n.id), cliente: c.cliente || "", cartera: c.cartera || "" };
    });
    var coincide = function (g) {
      if (fCli && g.cliente !== fCli) return false;
      return !q.trim() || (norm(g.name) + " " + norm(g.user) + " " + norm(g.legajo) + " " + norm(g.neotelId)).indexOf(norm(q.trim())) >= 0;
    };
    var visibles = (fOrigen === "neotel" ? [] : lista).filter(coincide).sort(function (a, b) { return norm(a.name).localeCompare(norm(b.name)); });
    var visiblesNeotel = fOrigen === "manual" ? [] : soloNeotel.filter(coincide).sort(function (a, b) { return Number(a.neotelId) - Number(b.neotelId) || a.neotelId.localeCompare(b.neotelId); });
    var fechaCorta = function (f) { return f ? V2.fmtFecha(f) : "—"; };
    var sinCartera = lista.filter(function (g) { return g.estado !== "inactivo" && (!g.cliente || (!g.cartera && carterasDe(catalogo, g.cliente).length > 1)); }).length;
    var clientesUsados = []; lista.concat(soloNeotel).forEach(function (g) { if (g.cliente && clientesUsados.indexOf(g.cliente) < 0) clientesUsados.push(g.cliente); });
    var est = Object.assign({}, V2.estiloInput, { padding: "4px 6px", fontSize: 12.5 });

    return <div>
      <style>{ESTILO_BASURERO}</style>
      {ok && <V2.Aviso tipo="ok" onCerrar={function () { setOk(null); }}>Se creó a <b>{ok.perfil.name}</b>. Para entrar a la capacitación: usuario <b className="v2-num">{ok.perfil.user}</b> con la contraseña que le pusiste.</V2.Aviso>}
      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
      {sinCartera > 0 && <V2.Aviso tipo="alerta">{sinCartera} gestor{sinCartera === 1 ? "" : "es"} sin cliente o cartera: no les llega el material de su cartera. Completalo en la grilla.</V2.Aviso>}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <input value={q} onChange={function (e) { setQ(e.target.value); }} placeholder="Buscar por nombre, usuario, legajo o ID…" style={Object.assign({}, V2.estiloInput, { minWidth: 260 })} />
        <select aria-label="Filtrar por cliente" value={fCli} onChange={function (e) { setFCli(e.target.value); }} style={V2.estiloInput}>
          <option value="">Todos los clientes</option>
          {clientesUsados.sort().map(function (c) { return <option key={c} value={c}>{c}</option>; })}
        </select>
        <select aria-label="Filtrar por origen" value={fOrigen} onChange={function (e) { setFOrigen(e.target.value); }} style={V2.estiloInput}>
          <option value="">Cargados a mano y de Neotel</option>
          <option value="manual">Cargados a mano</option>
          <option value="neotel">De Neotel sin cuenta</option>
        </select>
        <span className="v2-sub">{visibles.length} cargado{visibles.length === 1 ? "" : "s"} a mano{neotel && neotel.gestores ? " · " + visiblesNeotel.length + " de Neotel sin cuenta" : ""}</span>
        <span style={{ marginLeft: "auto" }}><V2.Boton onClick={function () { setOk(null); setInicial(null); setNuevo(true); }}>+ Nuevo gestor</V2.Boton></span>
      </div>
      {neotel === null && <div className="v2-sub" style={{ marginBottom: 8 }}>Buscando los gestores de Neotel…</div>}
      {neotel && neotel.error && <V2.Aviso tipo="alerta">No se pudieron traer los gestores de Neotel ({neotel.error}). Se muestran solo los cargados a mano.{" "}
        <V2.Boton tipo="link" chico onClick={function () { cargarNeotel(true); }}>Reintentar</V2.Boton></V2.Aviso>}
      {!visibles.length && !visiblesNeotel.length ? <div className="v2-sub" style={{ padding: 20 }}>{lista.length || soloNeotel.length ? "Ningún gestor coincide con el filtro." : "Todavía no hay gestores. Creá el primero con “+ Nuevo gestor”."}</div>
        : <div className="v2-tabla-caja">
          <table className="v2-tabla v2-tarjetas">
            <thead><tr><th>Gestor</th><th style={{ width: 120 }}>Origen</th><th style={{ width: 170 }}>Rol</th><th>Cliente y cartera</th><th style={{ width: 110 }}>ID de Neotel</th><th style={{ width: 110 }}>Acceso</th><th style={{ width: 48 }}></th></tr></thead>
            <tbody>
              {visibles.map(function (g) {
                var activo = g.estado !== "inactivo";
                return <React.Fragment key={g.id}>
                  <tr className={activo ? "" : "v2-fila-sin"}>
                    <td><div style={{ fontWeight: 700 }}>{g.name || g.user || "—"}</div><span className="v2-sub">{g.user || "—"}{g.legajo ? (" · " + g.legajo) : ""}</span></td>
                    <td data-label="Origen"><V2.Chip>Manual</V2.Chip>{g.neotelId && porId[String(g.neotelId)] && <span className="v2-sub" style={{ fontSize: 11.5 }} title="Tiene actividad en Neotel">✓ en Neotel · {fechaCorta(porId[String(g.neotelId)].ultimaFecha)}</span>}</td>
                    <td data-label="Rol"><select aria-label={"Rol de " + (g.name || g.user)} value={g.role} onChange={function (e) { guardar(g, { role: e.target.value }); }} style={est}>
                      {ROLES_GESTOR.map(function (r) { return <option key={r.v} value={r.v}>{r.label}</option>; })}
                    </select></td>
                    <td data-label="Cliente y cartera"><SelectorClienteCartera compacto cliente={g.cliente || ""} cartera={g.cartera || ""} catalogo={catalogo} onChange={function (v) { guardar(g, v); }} /></td>
                    <td data-label="ID de Neotel"><input aria-label={"ID de Neotel de " + (g.name || g.user)} defaultValue={g.neotelId || ""} onBlur={function (e) { var v = e.target.value.replace(/\D/g, ""); if (v !== String(g.neotelId || "")) guardar(g, { neotelId: v }); }} style={Object.assign({}, est, { width: 90 })} /></td>
                    <td data-label="Acceso"><V2.Boton tipo={activo ? "secundario" : "primario"} chico onClick={function () { guardar(g, { estado: activo ? "inactivo" : "activo" }); }}>{activo ? "Desactivar" : "Activar"}</V2.Boton></td>
                    <td style={{ width: 48, textAlign: "right" }}><Basurero titulo={"Eliminar a " + (g.name || g.user)} onClick={function () { setBorrando(g.id); }} /></td>
                  </tr>
                  {borrando === g.id && <tr><td colSpan={7} style={{ padding: "0 10px 10px" }}>
                    <V2.Aviso tipo="alerta">
                      ¿Eliminar a <b>{g.name || g.user}</b>? Deja de entrar a la capacitación y sale de esta lista (sus exámenes ya rendidos quedan en el Seguimiento).{" "}
                      <V2.Boton tipo="peligro" chico onClick={function () { eliminar(g); }}>Sí, eliminar</V2.Boton>{" "}
                      <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(null); }}>Cancelar</V2.Boton>
                    </V2.Aviso>
                  </td></tr>}
                  {errFila[g.id] && <tr><td colSpan={7} style={{ padding: "0 10px 10px" }}><V2.Aviso tipo="error">{errFila[g.id]}</V2.Aviso></td></tr>}
                </React.Fragment>;
              })}
              {visiblesNeotel.map(function (g) {
                var n = g.neotel;
                return <tr key={g.id}>
                  <td><div style={{ fontWeight: 700 }}>{g.name}</div><span className="v2-sub">Sin cuenta · última actividad {fechaCorta(n.ultimaFecha)}{n.marcadas ? " · " + n.marcadas + " llamadas" : ""}</span></td>
                  <td data-label="Origen"><V2.Chip>Neotel</V2.Chip></td>
                  <td data-label="Rol"><span className="v2-sub">—</span></td>
                  <td data-label="Cliente y cartera">{g.cliente ? <span style={{ fontSize: 13 }}>{g.cliente}{g.cartera ? " · " + g.cartera : ""}<span className="v2-sub" style={{ fontSize: 11.5 }}>según sus llamadas</span></span>
                    : <span className="v2-sub">{(n.crms || []).length ? "CRM " + n.crms[0].crm + " (sin cliente cargado)" : "—"}</span>}</td>
                  <td data-label="ID de Neotel"><b className="v2-num">{g.neotelId}</b></td>
                  <td data-label="Acceso"><V2.Boton chico onClick={function () { setOk(null); setInicial({ neotelId: g.neotelId, cliente: g.cliente, cartera: g.cartera }); setNuevo(true); }} title="Crearle usuario y contraseña para la capacitación">Dar acceso</V2.Boton></td>
                  <td></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
      <div className="v2-sub" style={{ marginTop: 12, lineHeight: 1.6 }}><b>Manual</b>: cuenta cargada acá (usuario y contraseña) · <b>Neotel</b>: gestor con actividad en Neotel en los últimos 30 días que todavía no tiene cuenta; con “Dar acceso” se le crea, con su ID de Neotel ya cargado.<br /><b>Gestor ingresante</b>: ve el material de tipo Inicial y Constante · <b>Gestor</b>: ve el de tipo Constante. En los dos casos, el material General y el de su cliente y cartera.</div>
      {nuevo && <NuevoGestor catalogo={catalogo} existentes={lista} inicial={inicial} onCerrar={function () { setNuevo(false); }} onCreado={function (perfil) { setNuevo(false); setOk({ perfil: perfil }); }} />}
    </div>;
  }

  function PantallaUsuarios() {
    var stTab = useState(function () { var t = V2._tabUsuarios || "google"; V2._tabUsuarios = ""; return t; }); var tab = stTab[0], setTab = stTab[1];
    if (!V2.puede("usuarios")) return <V2.Aviso tipo="error">Tu rol no tiene permiso para administrar usuarios.</V2.Aviso>;
    var boton = function (id, txt) {
      var on = tab === id;
      return <button type="button" onClick={function () { setTab(id); }} aria-pressed={on}
        style={{ font: "inherit", fontSize: 13, fontWeight: 600, padding: "7px 14px", borderRadius: 8, cursor: "pointer", border: "1px solid " + (on ? V2.C.green : V2.C.border), background: on ? V2.C.green : V2.C.white, color: on ? "#fff" : V2.C.text }}>{txt}</button>;
    };
    return <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {boton("google", "Supervisores y administradores")}
        {boton("gestores", "Gestores")}
      </div>
      {tab === "google" ? <CuentasGoogle /> : <PanelGestores />}
    </div>;
  }

  function CuentasGoogle() {
    var stLista = useState(null); var lista = stLista[0], setLista = stLista[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stFila = useState({}); var errFila = stFila[0], setErrFila = stFila[1];
    var stEnCurso = useState({}); var enCurso = stEnCurso[0], setEnCurso = stEnCurso[1];
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stB = useState(null); var borrando = stB[0], setBorrando = stB[1];

    useEffect(function () {
      return V2.db.collection(V2.config.col.accesos).onSnapshot(
        function (sn) { setLista(sn.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); })); setErr(""); },
        function (e) { setLista([]); setErr("No se pudieron cargar los usuarios: " + ((e && e.message) || e)); });
    }, []);

    if (!V2.puede("usuarios")) return <V2.Aviso tipo="error">Tu rol no tiene permiso para administrar usuarios.</V2.Aviso>;
    var soyPropietario = V2.puede("invitar");

    var marcar = function (id, valor, msg) {
      setEnCurso(function (p) { var n = Object.assign({}, p); if (valor) n[id] = true; else delete n[id]; return n; });
      setErrFila(function (p) { var n = Object.assign({}, p); if (msg) n[id] = msg; else delete n[id]; return n; });
    };
    var guardar = function (u, cambios) {
      var soyYo = V2.usuario && u.id === V2.usuario.uid;
      var nuevoRol = cambios.role != null ? cambios.role : u.role;
      var nuevoEstado = cambios.estado != null ? cambios.estado : u.estado;
      if (soyYo && (nuevoRol !== V2.usuario.role || nuevoEstado === "inactivo")) { marcar(u.id, false, "No podés cambiarte el rol ni desactivarte a vos mismo."); return; }
      marcar(u.id, true, "");
      V2.db.collection(V2.config.col.accesos).doc(u.id).update(Object.assign({}, cambios, {
        actualizadoPor: (V2.usuario && V2.usuario.email) || "", actualizadoEn: new Date().toISOString()
      })).then(function () { marcar(u.id, false, ""); })
        .catch(function (e) { marcar(u.id, false, "No se pudo guardar: " + ((e && e.message) || e)); });
    };

    // Eliminar (09/12/2026): borra usuarios_v2/<uid> y, si quedó, su invitación. Si vuelve a entrar con
    // Google queda "esperando aprobación" (o sin acceso si no es del dominio).
    var eliminar = function (u) {
      setBorrando(null);
      if (V2.usuario && u.id === V2.usuario.uid) { marcar(u.id, false, "No podés eliminarte a vos mismo."); return; }
      marcar(u.id, true, "");
      var batch = V2.db.batch();
      batch.delete(V2.db.collection(V2.config.col.accesos).doc(u.id));
      if (u.email) batch.delete(V2.db.collection(V2.config.col.invitaciones).doc(String(u.email).toLowerCase()));
      batch.commit().then(function () { marcar(u.id, false, ""); })
        .catch(function (e) { marcar(u.id, false, "No se pudo eliminar: " + ((e && e.message) || e)); });
    };
    var norm = function (s) { return String(s || "").toLowerCase(); };
    var esProp = function (u) { return V2.config.propietarios.indexOf(norm(u.email)) >= 0; };
    var visibles = (lista || []).filter(function (u) { return !q.trim() || (norm(u.email) + " " + norm(u.nombre)).indexOf(norm(q.trim())) >= 0; });
    // Pendientes primero, después por email.
    visibles.sort(function (a, b) {
      var pa = V2.ROLES[a.role] ? 1 : 0, pb = V2.ROLES[b.role] ? 1 : 0;
      return pa !== pb ? pa - pb : norm(a.email).localeCompare(norm(b.email));
    });
    var pendientes = (lista || []).filter(function (u) { return !V2.ROLES[u.role] && u.estado !== "inactivo"; }).length;
    var activos = (lista || []).filter(function (u) { return V2.ROLES[u.role] && u.estado !== "inactivo"; }).length;

    return <div>
      <style>{ESTILO_BASURERO}</style>
      {soyPropietario && <HabilitarMails usuarios={lista} />}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <input value={q} onChange={function (e) { setQ(e.target.value); }} placeholder="Buscar por mail o nombre…" style={Object.assign({}, V2.estiloInput, { minWidth: 260 })} />
        <span className="v2-sub">{lista ? (lista.length + " cuenta(s) · " + activos + " activa(s)") : ""}</span>
        {pendientes > 0 && <V2.Chip color={V2.C.warn}>{pendientes} esperando aprobación</V2.Chip>}
      </div>
      {err && <V2.Aviso tipo="error">{err}</V2.Aviso>}
      {lista === null && <V2.Cargando texto="Cargando usuarios…" />}
      {lista && lista.length === 0 && !err && <div className="v2-sub" style={{ padding: 20 }}>Todavía no ingresó nadie. Las cuentas aparecen acá la primera vez que entran con Google.</div>}
      {lista && lista.length > 0 && visibles.length === 0 && <div className="v2-sub" style={{ padding: 20 }}>Nadie coincide con "{q}".</div>}
      {visibles.length > 0 && <div className="v2-tabla-caja">
        <table className="v2-tabla v2-tarjetas">
          <thead><tr><th>Usuario</th><th>Rol</th><th>Acceso</th><th>Último ingreso</th><th style={{ width: 48 }}></th></tr></thead>
          <tbody>
            {visibles.map(function (u) {
              var ocupado = !!enCurso[u.id];
              var activo = u.estado !== "inactivo";
              var sinRol = !V2.ROLES[u.role];
              var intocable = u.role === "owner" || esProp(u);   // el propietario no se edita desde acá
              return <React.Fragment key={u.id}>
                <tr className={activo ? "" : "v2-fila-sin"}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{u.nombre || u.email}</div>
                    <span className="v2-sub">{u.email}</span>
                    {V2.usuario && u.id === V2.usuario.uid && <div style={{ marginTop: 4 }}><V2.Chip color={V2.C.info}>Vos</V2.Chip></div>}
                  </td>
                  <td data-label="Rol">
                    {intocable ? <V2.Chip color={V2.C.green}>Propietario</V2.Chip>
                      : <select value={sinRol ? "" : u.role} disabled={ocupado} onChange={function (e) { if (e.target.value) guardar(u, { role: e.target.value }); }}>
                        {sinRol && <option value="">Sin rol (pendiente)</option>}
                        {ORDEN_ROLES.map(function (r) { return <option key={r} value={r}>{V2.ROLES[r].etiqueta}</option>; })}
                      </select>}
                  </td>
                  <td data-label="Acceso">
                    {intocable ? <span className="v2-sub">—</span>
                      : <V2.Boton tipo={activo ? "secundario" : "primario"} chico disabled={ocupado} onClick={function () { guardar(u, { estado: activo ? "inactivo" : "activo" }); }}>
                        {activo ? "Desactivar" : "Activar"}
                      </V2.Boton>}
                  </td>
                  <td data-label="Último ingreso">{fmtIngreso(u.ultimoIngreso)}</td>
                  <td style={{ width: 48, textAlign: "right" }}>{!intocable && !(V2.usuario && u.id === V2.usuario.uid) && !ocupado &&
                    <Basurero titulo={"Eliminar a " + (u.nombre || u.email)} onClick={function () { setBorrando(u.id); }} />}</td>
                </tr>
                {borrando === u.id && <tr><td colSpan={5} style={{ padding: "0 10px 10px" }}>
                  <V2.Aviso tipo="alerta">
                    ¿Eliminar a <b>{u.nombre || u.email}</b>? Pierde el acceso a la app. Si vuelve a entrar con Google queda esperando aprobación.{" "}
                    <V2.Boton tipo="peligro" chico onClick={function () { eliminar(u); }}>Sí, eliminar</V2.Boton>{" "}
                    <V2.Boton tipo="secundario" chico onClick={function () { setBorrando(null); }}>Cancelar</V2.Boton>
                  </V2.Aviso>
                </td></tr>}
                {errFila[u.id] && <tr><td colSpan={5} style={{ padding: "0 10px 10px" }}><V2.Aviso tipo="error" onCerrar={function () { marcar(u.id, false, ""); }}>{errFila[u.id]}</V2.Aviso></td></tr>}
              </React.Fragment>;
            })}
          </tbody>
        </table>
      </div>}
      <div className="v2-sub" style={{ marginTop: 14, lineHeight: 1.6 }}>
        <b>Administrador</b>: todo, incluido usuarios y métodos · <b>Supervisor</b>: buscar, escuchar, analizar y descargar · <b>Auditor</b>: buscar, escuchar, ver scores y descargar (no dispara análisis).
      </div>
    </div>;
  }

  V2.registrar({ id: "usuarios", titulo: "Usuarios", grupo: "Configuración", icono: "👥", orden: 2, componente: PantallaUsuarios });
})();
