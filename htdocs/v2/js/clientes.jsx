// ═══════════════════════════════════════════════════════════════════════════════════════
// Configuración → Clientes (10/12/2026). Lista los clientes (los de la lista fija del server,
// _lib.php, + los agregados acá) y deja agregar clientes nuevos o carteras nuevas a uno que ya
// existe. Lo agregado lo guarda api/clientes.php en el server (v2/api/datos/clientes.json) y se
// suma al catálogo (catalogo.php): filtros de Buscar y analizar, Parámetros, Material y Gestores.
// Si la cartera tiene CRM (base ECRM_xxxx de Neotel), también se buscan sus llamadas.
// Reglas de sintaxis (Babel 7.24.7 en el navegador): var + function(){}, SIN ?. ni ??
// ═══════════════════════════════════════════════════════════════════════════════════════
(function () {
  var URL_API = "api/clientes.php";

  function Basurero(props) { // {titulo, onClick}
    return <button type="button" className="v2c-basurero" title={props.titulo} aria-label={props.titulo}
      onClick={function (e) { e.stopPropagation(); props.onClick(); }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
      </svg>
    </button>;
  }
  var ESTILO = ".v2c-fila{cursor:pointer}.v2c-fila:hover td{background:#f3f8f3}"
    + ".v2c-basurero{border:0;background:none;color:#7b8f7d;padding:6px;border-radius:6px;cursor:pointer;display:inline-grid;place-items:center}"
    + ".v2c-basurero:hover{color:#c0392b;background:#fbe9e7}.v2c-basurero:focus-visible{outline:2px solid #c0392b}"
    + ".v2c-chip{display:inline-block;padding:2px 8px;margin:2px 4px 2px 0;border-radius:10px;background:#eef3ee;font-size:12.5px;white-space:nowrap}"
    + ".v2c-chip.sin{background:#fff4e0;color:#8a5a00}.v2c-chip.nuevo{background:#e3f1ff}"
    + ".v2c-origen{font-size:12px;padding:2px 8px;border-radius:10px;white-space:nowrap}"
    + ".v2c-origen.base{background:#eceff1;color:#455a64}.v2c-origen.agregado{background:#e3f1ff;color:#1a5fa0}"
    ;

  function textoCartera(c) { return c.nombre + (c.crm ? " · CRM " + c.crm : " · sin CRM"); }

  // ── Editor de un cliente (nuevo, o uno existente para sumarle carteras) ───────────────────
  function EditorCliente(props) { // {cliente | null, clientes, ocupados, onCancelar, onGuardado(nombre)}
    var existente = props.cliente;
    var base = existente ? existente.carteras.filter(function (c) { return c.origen === "base"; }) : [];
    var agregadas = existente ? existente.carteras.filter(function (c) { return c.origen !== "base"; }) : [];
    var stNom = useState(existente ? existente.cliente : ""); var nombre = stNom[0], setNombre = stNom[1];
    var stFilas = useState(agregadas.length ? agregadas.map(function (c) { return { nombre: c.nombre, crm: c.crm ? String(c.crm) : "" }; })
      : (existente ? [] : [{ nombre: "", crm: "" }]));
    var filas = stFilas[0], setFilas = stFilas[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stOcup = useState(false); var ocupado = stOcup[0], setOcupado = stOcup[1];

    var setFila = function (i, patch) { setFilas(filas.map(function (f, j) { return j === i ? Object.assign({}, f, patch) : f; })); setErr(""); };
    var quitarFila = function (i) { setFilas(filas.filter(function (f, j) { return j !== i; })); setErr(""); };

    // CRM de otros clientes (para avisar antes de mandar).
    var duenoCrm = {};
    (props.clientes || []).forEach(function (cl) {
      if (existente && cl.cliente === existente.cliente) return;
      cl.carteras.forEach(function (c) { if (c.crm) duenoCrm[c.crm] = cl.cliente; });
    });

    var guardar = function () {
      var nom = String(nombre || "").trim();
      if (nom.length < 2) { setErr("Escribí el nombre del cliente (al menos 2 letras)."); return; }
      if (!existente) {
        var yaEsta = (props.clientes || []).filter(function (cl) { return cl.cliente.toLowerCase() === nom.toLowerCase(); })[0];
        if (yaEsta) { setErr("“" + yaEsta.cliente + "” ya existe: tocalo en la grilla para sumarle carteras."); return; }
      }
      var limpias = [], vistos = {};
      for (var i = 0; i < filas.length; i++) {
        var f = filas[i], n = String(f.nombre || "").trim(), crm = String(f.crm || "").trim();
        if (!n && !crm) continue;
        if (crm && (!/^\d{1,4}$/.test(crm) || Number(crm) < 1)) { setErr("El CRM de “" + (n || crm) + "” tiene que ser un número de 1 a 9999 (el de la base ECRM_xxxx de Neotel)."); return; }
        if (crm && duenoCrm[Number(crm)]) { setErr("El CRM " + Number(crm) + " ya es de " + duenoCrm[Number(crm)] + "."); return; }
        var k = crm ? "c" + Number(crm) : "n" + n.toLowerCase();
        if (vistos[k]) { setErr("La cartera “" + (n || crm) + "” está repetida."); return; }
        vistos[k] = true;
        limpias.push({ nombre: n, crm: crm });
      }
      if (!existente && !limpias.length) { setErr("Cargá al menos una cartera del cliente (con su CRM si ya está en Neotel)."); return; }
      setOcupado(true); setErr("");
      V2.api(URL_API, { accion: "guardar", cliente: nom, carteras: limpias })
        .then(function () { props.onGuardado(nom); })
        .catch(function (e) { setErr((e && e.message) || String(e)); })
        .finally(function () { setOcupado(false); });
    };

    return <div className="v2-tarjeta" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <V2.Boton tipo="secundario" onClick={props.onCancelar} disabled={ocupado}>← Volver</V2.Boton>
        <strong style={{ fontSize: 16 }}>{existente ? existente.cliente : "Nuevo cliente"}</strong>
        {existente && existente.origen === "base" ? <span className="v2c-origen base">Lista fija</span> : null}
      </div>

      {!existente ? <V2.Campo etiqueta="Nombre del cliente">
        <input style={Object.assign({}, V2.estiloInput, { maxWidth: 360 })} value={nombre} maxLength={60} autoFocus placeholder="Ej.: Naranja X"
          onChange={function (e) { setNombre(e.target.value); setErr(""); }} />
      </V2.Campo> : null}

      {base.length ? <div style={{ margin: "6px 0 12px" }}>
        <div className="v2-sub" style={{ marginBottom: 4 }}>Carteras de la lista fija (no se cambian desde acá):</div>
        {base.map(function (c) { return <span key={"b" + c.crm + c.nombre} className="v2c-chip">{textoCartera(c)}</span>; })}
      </div> : null}

      <div className="v2-sub" style={{ margin: "10px 0 6px" }}>
        {existente && base.length ? "Carteras agregadas" : "Carteras"} · el <b>CRM</b> es el número de la base de Neotel (ECRM_xxxx). Si todavía no lo tiene, dejalo vacío:
        el cliente aparece en Parámetros, Material y Gestores, pero no se buscan sus llamadas hasta cargarle el CRM.
      </div>
      <div style={{ maxWidth: 560 }}>
        <div style={{ display: "flex", gap: 8, fontSize: 11, fontWeight: 700, color: "var(--tinta-3)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 4 }}>
          <span style={{ flex: 1 }}>Cartera</span><span style={{ width: 90 }}>CRM</span><span style={{ width: 30 }}></span>
        </div>
        {filas.map(function (f, i) {
          return <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
            <input style={Object.assign({}, V2.estiloInput, { flex: 1, minWidth: 0 })} value={f.nombre} maxLength={60} placeholder="Nombre de la cartera"
              aria-label={"Cartera " + (i + 1)} onChange={function (e) { setFila(i, { nombre: e.target.value }); }} />
            <input style={Object.assign({}, V2.estiloInput, { width: 90, boxSizing: "border-box" })} value={f.crm} maxLength={4} inputMode="numeric" placeholder="—"
              aria-label={"CRM de la cartera " + (i + 1)} onChange={function (e) { setFila(i, { crm: e.target.value.replace(/\D/g, "") }); }} />
            <Basurero titulo="Quitar cartera" onClick={function () { quitarFila(i); }} />
          </div>;
        })}
        {!filas.length ? <div className="v2-sub" style={{ padding: "4px 0" }}>Sin carteras agregadas.</div> : null}
      </div>
      <V2.Boton tipo="secundario" chico style={{ marginTop: 8 }} disabled={ocupado}
        onClick={function () { setFilas(filas.concat([{ nombre: "", crm: "" }])); }}>+ Agregar cartera</V2.Boton>

      {err ? <V2.Aviso tipo="error">{err}</V2.Aviso> : null}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <V2.Boton onClick={guardar} disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</V2.Boton>
        <V2.Boton tipo="secundario" onClick={props.onCancelar} disabled={ocupado}>Cancelar</V2.Boton>
      </div>
    </div>;
  }

  // ── Pantalla ───────────────────────────────────────────────────────────────────────────
  function PantallaClientes() {
    var stLista = useState(null); var lista = stLista[0], setLista = stLista[1];
    var stOcup = useState([]); var ocupados = stOcup[0], setOcupados = stOcup[1];
    var stErr = useState(""); var err = stErr[0], setErr = stErr[1];
    var stMsg = useState(""); var msg = stMsg[0], setMsg = stMsg[1];
    var stEd = useState(null); var editando = stEd[0], setEditando = stEd[1];   // null | "nuevo" | nombre del cliente
    var stQ = useState(""); var q = stQ[0], setQ = stQ[1];
    var stBorr = useState(""); var borrando = stBorr[0], setBorrando = stBorr[1];
    var stOcupB = useState(false); var ocupadoB = stOcupB[0], setOcupadoB = stOcupB[1];
    var puedeEditar = V2.puede("metodos");

    var cargar = function () {
      setErr("");
      return V2.api(URL_API, { accion: "listar" })
        .then(function (d) { setLista(d.clientes || []); setOcupados(d.ocupados || []); })
        .catch(function (e) { setLista([]); setErr("No se pudo cargar la lista de clientes: " + ((e && e.message) || e)); });
    };
    useEffect(function () { cargar(); }, []);

    var borrar = function (cl) {
      setOcupadoB(true); setErr(""); setMsg("");
      V2.api(URL_API, { accion: "borrar", cliente: cl.cliente })
        .then(function () { setBorrando(""); setMsg(cl.origen === "base" ? "Se quitaron las carteras agregadas a " + cl.cliente + "." : "Se borró el cliente " + cl.cliente + "."); return cargar(); })
        .catch(function (e) { setErr((e && e.message) || String(e)); })
        .finally(function () { setOcupadoB(false); });
    };

    var cliEd = editando && editando !== "nuevo" ? (lista || []).filter(function (c) { return c.cliente === editando; })[0] : null;
    if (editando && (editando === "nuevo" || cliEd)) {
      return <div>
        <style>{ESTILO}</style>
        <EditorCliente cliente={cliEd} clientes={lista || []} ocupados={ocupados}
          onCancelar={function () { setEditando(null); }}
          onGuardado={function (nom) { setEditando(null); setMsg("Guardado: " + nom + ". Ya aparece en Buscar y analizar, Parámetros, Material y Gestores (al volver a abrir esas pantallas)."); cargar(); }} />
      </div>;
    }

    var qn = V2.normTipif ? V2.normTipif(q) : q.toLowerCase();
    var filtrados = (lista || []).filter(function (cl) {
      if (!q.trim()) return true;
      var txt = cl.cliente + " " + cl.carteras.map(function (c) { return c.nombre + " " + (c.crm || ""); }).join(" ");
      return (V2.normTipif ? V2.normTipif(txt) : txt.toLowerCase()).indexOf(qn) >= 0;
    });
    var nAgregados = (lista || []).filter(function (cl) { return cl.origen === "agregado"; }).length;

    return <div>
      <style>{ESTILO}</style>
      <div className="v2-sub" style={{ marginBottom: 10, maxWidth: 820, fontSize: 12.5 }}>
        Los clientes y carteras de esta lista son los que aparecen en los filtros de Buscar y analizar, en Parámetros de análisis,
        en Material y en Gestores. Podés agregar clientes nuevos o carteras nuevas; los de la lista fija no se cambian desde acá.
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <input style={Object.assign({}, V2.estiloInput, { width: 280, maxWidth: "100%" })} placeholder="Buscar cliente, cartera o CRM…" value={q}
          onChange={function (e) { setQ(e.target.value); }} />
        <span className="v2-sub">{lista ? (lista.length + " clientes" + (nAgregados ? " · " + nAgregados + " agregados" : "")) : ""}</span>
        <span style={{ flex: 1 }} />
        {puedeEditar ? <V2.Boton onClick={function () { setMsg(""); setEditando("nuevo"); }}>+ Nuevo cliente</V2.Boton> : null}
      </div>
      {err ? <V2.Aviso tipo="error" onCerrar={function () { setErr(""); }}>{err}</V2.Aviso> : null}
      {msg ? <V2.Aviso tipo="ok" onCerrar={function () { setMsg(""); }}>{msg}</V2.Aviso> : null}
      {lista === null ? <V2.Cargando texto="Cargando clientes…" /> :
        <div className="v2-tabla-caja"><table className="v2-tabla">
          <thead><tr><th style={{ width: "24%" }}>Cliente</th><th>Carteras</th><th style={{ width: 110 }}>Origen</th><th style={{ width: 50 }}></th></tr></thead>
          <tbody>
            {filtrados.map(function (cl) {
              var tieneAgregado = cl.origen === "agregado" || cl.carteras.some(function (c) { return c.origen !== "base"; });
              if (borrando === cl.cliente) {
                return <tr key={cl.cliente}><td colSpan={4} style={{ background: "#fdf3f2" }}>
                  <span style={{ marginRight: 10 }}>{cl.origen === "base" ? "¿Quitar las carteras agregadas a " + cl.cliente + "? (las de la lista fija quedan)" : "¿Borrar el cliente " + cl.cliente + "? Deja de aparecer en los desplegables; lo ya cargado con ese cliente (material, gestores, parámetros) no se borra."}</span>
                  <V2.Boton tipo="peligro" chico disabled={ocupadoB} onClick={function () { borrar(cl); }}>{ocupadoB ? "Borrando…" : "Sí, borrar"}</V2.Boton>{" "}
                  <V2.Boton tipo="secundario" chico disabled={ocupadoB} onClick={function () { setBorrando(""); }}>Cancelar</V2.Boton>
                </td></tr>;
              }
              return <tr key={cl.cliente} className={puedeEditar ? "v2c-fila" : ""} tabIndex={puedeEditar ? 0 : -1}
                onClick={function () { if (puedeEditar) { setMsg(""); setEditando(cl.cliente); } }}
                onKeyDown={function (e) { if (puedeEditar && e.key === "Enter") { setMsg(""); setEditando(cl.cliente); } }}>
                <td><strong>{cl.cliente}</strong></td>
                <td>{cl.carteras.length ? cl.carteras.map(function (c) {
                  return <span key={(c.crm || "") + c.nombre} className={"v2c-chip" + (!c.crm ? " sin" : (c.origen !== "base" ? " nuevo" : ""))}
                    title={!c.crm ? "Sin CRM: no se buscan sus llamadas en Neotel" : ""}>{textoCartera(c)}</span>;
                }) : <span className="v2-sub">Sin carteras</span>}</td>
                <td><span className={"v2c-origen " + cl.origen}>{cl.origen === "base" ? "Lista fija" : "Agregado"}</span></td>
                <td>{puedeEditar && tieneAgregado ? <Basurero titulo={cl.origen === "base" ? "Quitar carteras agregadas" : "Borrar cliente"} onClick={function () { setBorrando(cl.cliente); }} /> : null}</td>
              </tr>;
            })}
            {!filtrados.length ? <tr><td colSpan={4} className="v2-sub">{q ? "Ningún cliente coincide con la búsqueda." : "No hay clientes."}</td></tr> : null}
          </tbody>
        </table></div>}
    </div>;
  }

  V2.registrar({ id: "clientes", titulo: "Clientes", grupo: "Configuración", icono: "🏢", orden: 1.5, componente: PantallaClientes });
})();
