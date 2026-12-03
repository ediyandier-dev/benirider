/* Recados Benidorm: cliente, ayudante y coordinador.
 * Sin Supabase configurado funciona en modo demo (localStorage, sincroniza pestañas). */
(function () {
  "use strict";

  const CFG = window.APP_CONFIG || {};
  const DEMO = !(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const TARIFA = Number(CFG.TARIFA_BASE) || 0;

  const TIPOS = {
    compra: { t: "Compra", i: "🛒" },
    farmacia: { t: "Farmacia", i: "💊" },
    correos: { t: "Correos y paquetes", i: "📦" },
    gestion: { t: "Papeles y gestiones", i: "📄" },
    acompanar: { t: "Acompañar (médico, paseo)", i: "🤝" },
    otro: { t: "Otra cosa", i: "✳️" },
  };
  const ESTADOS = {
    pendiente: "Buscando ayudante",
    aceptado: "Ayudante asignado",
    en_camino: "De camino",
    hecho: "Hecho, falta pagar",
    cobrado: "Terminado y pagado",
    cancelado: "Cancelado",
  };
  const ORDEN = ["pendiente", "aceptado", "en_camino", "hecho", "cobrado"];
  const CUANDO = { hoy: "Hoy, lo antes posible", manana: "Mañana", otro: "Otro día (lo hablamos)" };

  // ---------- utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const euros = (n) => (Number(n) || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  const hora = (iso) => (iso ? new Date(iso).toLocaleString("es-ES", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  const telHref = (t) => "tel:" + String(t || "").replace(/[^\d+]/g, "");
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const codigo = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

  const ls = {
    get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } },
  };
  const ss = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) { /* nada */ } },
  };

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.remove("hide");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hide"), 4500);
  }

  function pitido() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25].forEach((d) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.25, ctx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.2);
        o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.2);
      });
    } catch (e) { /* sin audio */ }
  }
  function avisoNavegador(titulo, cuerpo) {
    try {
      if ("Notification" in window && Notification.permission === "granted") new Notification(titulo, { body: cuerpo });
    } catch (e) { /* sin notificaciones */ }
  }

  // Códigos de los recados que ha pedido este cliente en este dispositivo
  const misCodigos = () => ls.get("rb_mis_codigos", []);
  const guardarCodigo = (c) => { const l = misCodigos(); if (!l.includes(c)) l.unshift(c); ls.set("rb_mis_codigos", l.slice(0, 30)); };

  // =====================================================================
  //  ALMACÉN DEMO (localStorage)
  // =====================================================================
  function crearDemoStore() {
    const KEY = "rb_demo_v1";
    const subs = [];
    let mem = null;

    function semilla() {
      const ahora = Date.now();
      const a = [
        { id: "a1", nombre: "Lucía (demo)", telefono: "600 000 001", zona: "Rincón de Loix", email: "", aprobado: true, activo: true, creado: new Date(ahora - 864e5 * 20).toISOString() },
        { id: "a2", nombre: "Rafa (demo)", telefono: "600 000 002", zona: "Centro / Casco antiguo", email: "", aprobado: true, activo: true, creado: new Date(ahora - 864e5 * 9).toISOString() },
        { id: "a3", nombre: "Marta (demo)", telefono: "600 000 003", zona: "Poniente", email: "", aprobado: false, activo: true, creado: new Date(ahora - 864e5).toISOString() },
      ];
      const r = [
        { id: uid(), codigo: codigo(), creado: new Date(ahora - 36e5 * 3).toISOString(), cliente_nombre: "Carmen (demo)", cliente_telefono: "600 111 222", direccion: "Calle de ejemplo 1, 3ºB", tipo: "farmacia", descripcion: "Recoger mi receta en la farmacia de abajo. Llevo la tarjeta sanitaria.", cuando: "hoy", estado: "pendiente", ayudante_id: null },
        { id: uid(), codigo: codigo(), creado: new Date(ahora - 36e5 * 26).toISOString(), cliente_nombre: "José (demo)", cliente_telefono: "600 333 444", direccion: "Avenida de ejemplo 5, 1ºA", tipo: "compra", descripcion: "Leche, pan, fruta y agua (6 botellas).", cuando: "hoy", estado: "cobrado", ayudante_id: "a1", aceptado_en: new Date(ahora - 36e5 * 25).toISOString(), hecho_en: new Date(ahora - 36e5 * 24).toISOString(), gastos: 18.4, tarifa: TARIFA, metodo_pago: "efectivo", cobrado_en: new Date(ahora - 36e5 * 24).toISOString() },
      ];
      return { ayudantes: a, recados: r };
    }
    function load() {
      if (mem) return mem;
      const d = ls.get(KEY, null);
      mem = d && Array.isArray(d.recados) ? d : semilla();
      if (!d) ls.set(KEY, mem);
      return mem;
    }
    function save(d) { mem = d; ls.set(KEY, d); subs.forEach((f) => f()); }
    function mutar(fn) { const d = JSON.parse(JSON.stringify(load())); const r = fn(d); save(d); return r; }

    window.addEventListener("storage", (e) => {
      if (e.key === KEY) { mem = null; subs.forEach((f) => f()); }
    });

    const yo = () => ss.get("rb_demo_ayudante");
    const conAyudante = (d, r) => ({ ...r, ayudante: d.ayudantes.find((a) => a.id === r.ayudante_id) || null });
    const ordenar = (l) => l.sort((x, y) => y.creado.localeCompare(x.creado));

    return {
      demo: true,
      onChange(f) { subs.push(f); },
      reset() { localStorage.removeItem && ls.set(KEY, null); mem = null; save(semilla()); },

      async crearRecado(datos) {
        return mutar((d) => {
          const r = { id: uid(), codigo: codigo(), creado: new Date().toISOString(), estado: "pendiente", ayudante_id: null, ...datos };
          d.recados.push(r);
          return { id: r.id, codigo: r.codigo };
        });
      },
      async misRecados(codigos) {
        const d = load();
        return ordenar(d.recados.filter((r) => codigos.includes(r.codigo)).map((r) => {
          const x = conAyudante(d, r);
          return { ...x, ayudante: x.ayudante ? { nombre: x.ayudante.nombre, telefono: x.ayudante.telefono } : null };
        }));
      },
      async cancelarCliente(cod) {
        return mutar((d) => {
          const r = d.recados.find((x) => x.codigo === cod);
          if (!r || !["pendiente", "aceptado"].includes(r.estado)) return false;
          r.estado = "cancelado"; return true;
        });
      },

      // Ayudante
      async sesionAyudante() {
        const id = yo();
        return load().ayudantes.find((a) => a.id === id) || null;
      },
      async ayudantesDemo() { return load().ayudantes; },
      entrarDemo(id) { ss.set("rb_demo_ayudante", id); subs.forEach((f) => f()); },
      async salir() { ss.set("rb_demo_ayudante", null); ss.set("rb_demo_coord", null); subs.forEach((f) => f()); },
      async registrarAyudante(datos) {
        return mutar((d) => {
          const a = { id: uid(), aprobado: false, activo: true, creado: new Date().toISOString(), ...datos };
          d.ayudantes.push(a); ss.set("rb_demo_ayudante", a.id); return a;
        });
      },
      async disponibles() {
        // Sin dirección ni teléfono hasta que se acepta
        return ordenar(load().recados.filter((r) => r.estado === "pendiente"))
          .map(({ id, creado, tipo, descripcion, cuando }) => ({ id, creado, tipo, descripcion, cuando }));
      },
      async misAsignados() {
        const id = yo();
        return ordenar(load().recados.filter((r) => r.ayudante_id && r.ayudante_id === id));
      },
      async aceptar(id) {
        return mutar((d) => {
          const me = d.ayudantes.find((a) => a.id === yo());
          const r = d.recados.find((x) => x.id === id);
          if (!me || !me.aprobado || !me.activo || !r || r.estado !== "pendiente") return false;
          r.estado = "aceptado"; r.ayudante_id = me.id; r.aceptado_en = new Date().toISOString(); return true;
        });
      },
      async avanzar(id, estado, extra = {}) {
        return mutar((d) => {
          const r = d.recados.find((x) => x.id === id);
          if (!r || r.ayudante_id !== yo()) return false;
          const ok = { aceptado: ["en_camino", "pendiente"], en_camino: ["hecho", "pendiente"], hecho: ["cobrado"] }[r.estado] || [];
          if (!ok.includes(estado)) return false;
          if (estado === "pendiente") { r.ayudante_id = null; r.aceptado_en = null; }
          if (estado === "hecho") r.hecho_en = new Date().toISOString();
          if (estado === "cobrado") Object.assign(r, { gastos: extra.gastos, tarifa: extra.tarifa, metodo_pago: extra.metodo_pago, cobrado_en: new Date().toISOString() });
          r.estado = estado; return true;
        });
      },

      // Coordinador
      async sesionCoordinador() { return ss.get("rb_demo_coord") === "1" ? { email: "demo" } : null; },
      entrarCoordDemo() { ss.set("rb_demo_coord", "1"); subs.forEach((f) => f()); },
      async todos() { const d = load(); return ordenar(d.recados.map((r) => conAyudante(d, r))); },
      async ayudantes() { return load().ayudantes.slice().sort((x, y) => y.creado.localeCompare(x.creado)); },
      async cambiarAyudante(id, cambios) { return mutar((d) => { Object.assign(d.ayudantes.find((a) => a.id === id) || {}, cambios); return true; }); },
      async asignar(recadoId, ayudanteId) {
        return mutar((d) => {
          const r = d.recados.find((x) => x.id === recadoId);
          if (!r) return false;
          r.ayudante_id = ayudanteId || null;
          r.estado = ayudanteId ? "aceptado" : "pendiente";
          r.aceptado_en = ayudanteId ? new Date().toISOString() : null;
          return true;
        });
      },
      async cancelar(recadoId) { return mutar((d) => { const r = d.recados.find((x) => x.id === recadoId); if (r) r.estado = "cancelado"; return !!r; }); },
    };
  }

  // =====================================================================
  //  ALMACÉN SUPABASE
  // =====================================================================
  function cargarScript(src) {
    return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
  }
  async function crearSupabaseStore() {
    await cargarScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js");
    const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    const subs = [];
    const avisar = () => subs.forEach((f) => f());
    sb.auth.onAuthStateChange(() => avisar());
    sb.channel("cambios")
      .on("postgres_changes", { event: "*", schema: "public", table: "avisos" }, avisar)
      .on("postgres_changes", { event: "*", schema: "public", table: "recados" }, avisar)
      .subscribe();
    setInterval(avisar, 30000); // respaldo por si se corta el tiempo real

    const chk = ({ data, error }) => { if (error) throw error; return data; };
    const usuario = async () => (await sb.auth.getUser()).data.user;

    return {
      demo: false,
      onChange(f) { subs.push(f); },
      async crearRecado(d) {
        const r = chk(await sb.rpc("crear_recado", { p_nombre: d.cliente_nombre, p_telefono: d.cliente_telefono, p_direccion: d.direccion, p_tipo: d.tipo, p_descripcion: d.descripcion, p_cuando: d.cuando }));
        return Array.isArray(r) ? r[0] : r;
      },
      async misRecados(codigos) { return codigos.length ? chk(await sb.rpc("ver_mis_recados", { p_codigos: codigos })) || [] : []; },
      async cancelarCliente(cod) { return chk(await sb.rpc("cancelar_recado_cliente", { p_codigo: cod })); },

      async enviarEnlace(email) {
        chk(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.href.split("#")[0] + location.hash } }));
      },
      async salir() { await sb.auth.signOut(); },
      async usuario() { return usuario(); },
      async sesionAyudante() {
        const u = await usuario(); if (!u) return null;
        const { data } = await sb.from("ayudantes").select("*").eq("user_id", u.id).maybeSingle();
        return data || { sinFicha: true, email: u.email };
      },
      async registrarAyudante(d) { return chk(await sb.from("ayudantes").insert(d).select().single()); },
      async disponibles() { return chk(await sb.rpc("recados_disponibles")) || []; },
      async misAsignados() {
        const yo = await this.sesionAyudante();
        if (!yo || !yo.id) return [];
        return chk(await sb.from("recados").select("*").eq("ayudante_id", yo.id).order("creado", { ascending: false }));
      },
      async aceptar(id) { return chk(await sb.rpc("aceptar_recado", { p_id: id })); },
      async avanzar(id, estado, x = {}) {
        return chk(await sb.rpc("avanzar_recado", { p_id: id, p_estado: estado, p_gastos: x.gastos ?? null, p_tarifa: x.tarifa ?? null, p_metodo: x.metodo_pago ?? null }));
      },
      async sesionCoordinador() {
        const u = await usuario(); if (!u) return null;
        const es = chk(await sb.rpc("es_coordinador"));
        return es ? { email: u.email } : { noAutorizado: true, email: u.email };
      },
      async todos() { return chk(await sb.from("recados").select("*, ayudante:ayudantes(id,nombre,telefono)").order("creado", { ascending: false }).limit(300)); },
      async ayudantes() { return chk(await sb.from("ayudantes").select("*").order("creado", { ascending: false })); },
      async cambiarAyudante(id, cambios) { chk(await sb.from("ayudantes").update(cambios).eq("id", id)); return true; },
      async asignar(recadoId, ayudanteId) {
        chk(await sb.from("recados").update({ ayudante_id: ayudanteId || null, estado: ayudanteId ? "aceptado" : "pendiente", aceptado_en: ayudanteId ? new Date().toISOString() : null }).eq("id", recadoId));
        return true;
      },
      async cancelar(recadoId) { chk(await sb.from("recados").update({ estado: "cancelado" }).eq("id", recadoId)); return true; },
    };
  }

  // =====================================================================
  //  VISTAS
  // =====================================================================
  let store;
  const vista = () => $("#vista");
  const ruta = () => (location.hash.replace(/^#/, "") || "cliente").split("/");

  function chip(estado) { return `<span class="chip e-${esc(estado)}">${esc(ESTADOS[estado] || estado)}</span>`; }
  function tipoTxt(t) { const x = TIPOS[t] || TIPOS.otro; return `${x.i} ${esc(x.t)}`; }

  function pasos(estado) {
    if (estado === "cancelado") return "";
    const i = ORDEN.indexOf(estado);
    return `<ol class="pasos">${["Recado recibido", "Un ayudante lo ha aceptado", "Va de camino", "Recado hecho", "Pagado"].map((t, n) => `<li class="${n <= i ? "hecho" : ""}">${t}</li>`).join("")}</ol>`;
  }

  // ---------------- CLIENTE ----------------
  async function vistaCliente(sub) {
    if (sub === "mis") return vistaMisRecados();
    if (sub === "ok") return vistaPedidoOk();
    const g = ls.get("rb_cliente", {});
    const q = new URLSearchParams(location.search);
    const tipoIni = TIPOS[q.get("tipo")] ? q.get("tipo") : "compra";
    if (q.get("tel")) g.telefono = q.get("tel");
    vista().innerHTML = `
      <div class="app-hero">
        <h1>Pedir un recado</h1>
        <p>Rellena lo que puedas. Si tienes dudas, te llamamos.</p>
      </div>
      <form id="f-recado" novalidate>
        <fieldset style="border:0;padding:0;margin:0">
          <legend><label style="margin-top:8px">1. ¿Qué necesitas?</label></legend>
          <div class="tipos">
            ${Object.entries(TIPOS).map(([k, v]) => `
              <input type="radio" name="tipo" id="t-${k}" value="${k}" ${k === tipoIni ? "checked" : ""}>
              <label for="t-${k}"><span class="ico" aria-hidden="true">${v.i}</span>${esc(v.t)}</label>`).join("")}
          </div>
        </fieldset>

        <label for="descripcion">2. Cuéntanos el recado</label>
        <textarea id="descripcion" name="descripcion" required maxlength="1000" placeholder="Ejemplo: Pan, leche y fruta. O: recoger un paquete en Correos."></textarea>

        <label for="cuando">3. ¿Cuándo?</label>
        <select id="cuando" name="cuando">${Object.entries(CUANDO).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select>

        <label for="nombre">4. Tu nombre</label>
        <input id="nombre" name="nombre" required maxlength="80" autocomplete="name" value="${esc(g.nombre)}">

        <label for="telefono">5. Tu teléfono</label>
        <input id="telefono" name="telefono" type="tel" inputmode="tel" required maxlength="20" autocomplete="tel" value="${esc(g.telefono)}">
        <p class="ayuda">El ayudante te llamará a este número.</p>

        <label for="direccion">6. Tu dirección en Benidorm</label>
        <input id="direccion" name="direccion" required maxlength="200" autocomplete="street-address" value="${esc(g.direccion)}" placeholder="Calle, número, piso y puerta">
        <p class="ayuda">Solo la ve el ayudante que acepta tu recado.</p>

        <p id="f-error" class="aviso bad hide" role="alert" style="background:var(--bad-soft);color:var(--bad);border:2px solid currentColor"></p>
        <div style="margin-top:22px"><button class="btn full" type="submit">Enviar mi recado</button></div>
      </form>
      <p style="margin-top:18px"><a href="#cliente/mis">Ver mis recados</a></p>
      ${CFG.COORDINADOR_TELEFONO ? `<p><a class="btn sec full" href="${telHref(CFG.COORDINADOR_TELEFONO)}">📞 Prefiero llamar</a></p>` : ""}
    `;
    $("#f-recado").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, err = $("#f-error");
      const datos = {
        tipo: f.tipo.value, descripcion: f.descripcion.value.trim(), cuando: f.cuando.value,
        cliente_nombre: f.nombre.value.trim(), cliente_telefono: f.telefono.value.trim(), direccion: f.direccion.value.trim(),
      };
      const falta = [];
      if (!datos.descripcion) falta.push("el recado");
      if (!datos.cliente_nombre) falta.push("tu nombre");
      if (datos.cliente_telefono.replace(/\D/g, "").length < 9) falta.push("un teléfono de 9 cifras");
      if (!datos.direccion) falta.push("tu dirección");
      if (falta.length) { err.textContent = "Falta " + falta.join(", ") + "."; err.classList.remove("hide"); err.scrollIntoView({ block: "center" }); return; }
      const btn = f.querySelector("button[type=submit]");
      btn.disabled = true; btn.textContent = "Enviando…";
      try {
        const r = await store.crearRecado(datos);
        guardarCodigo(r.codigo);
        ls.set("rb_cliente", { nombre: datos.cliente_nombre, telefono: datos.cliente_telefono, direccion: datos.direccion });
        location.hash = "cliente/ok";
      } catch (ex) {
        console.error(ex);
        err.textContent = "No se ha podido enviar. Inténtalo otra vez en un momento."; err.classList.remove("hide");
        btn.disabled = false; btn.textContent = "Enviar mi recado";
      }
    });
  }

  function vistaPedidoOk() {
    vista().innerHTML = `
      <div class="aviso ok" style="font-size:1.15rem">✓ Recado enviado.</div>
      <h1>Ya estamos avisando a los ayudantes</h1>
      <p>Cuando uno lo acepte, lo verás aquí y te llamará por teléfono.</p>
      <div class="fila">
        <a class="btn" href="#cliente/mis">Ver cómo va</a>
        <a class="btn sec" href="#cliente">Pedir otro recado</a>
      </div>`;
  }

  async function vistaMisRecados() {
    const cods = misCodigos();
    const lista = await store.misRecados(cods);
    vista().innerHTML = `
      <div class="app-hero"><h1>Mis recados</h1><p>Aquí ves cómo va cada recado que has pedido.</p></div>
      ${lista.length ? "" : `<div class="card vacio">Aún no has pedido ningún recado desde este móvil.</div>`}
      ${lista.map((r) => `
        <article class="card recado">
          <div class="cab"><h3>${tipoTxt(r.tipo)}</h3>${chip(r.estado)}</div>
          <p>${esc(r.descripcion)}</p>
          ${pasos(r.estado)}
          ${r.ayudante ? `<p><b>Tu ayudante:</b> ${esc(r.ayudante.nombre)}</p><p><a class="btn sec full" href="${telHref(r.ayudante.telefono)}">📞 Llamar a ${esc(r.ayudante.nombre)}</a></p>` : ""}
          ${r.estado === "cobrado" ? `<p><b>Pagado:</b> ${euros(Number(r.gastos || 0) + Number(r.tarifa || 0))}</p>` : ""}
          <p class="muted">Pedido el ${hora(r.creado)} · Código ${esc(r.codigo)}</p>
          ${["pendiente", "aceptado"].includes(r.estado) ? `<button class="btn bad peq" data-action="cliente-cancelar" data-codigo="${esc(r.codigo)}">Cancelar este recado</button>` : ""}
        </article>`).join("")}
      <a class="btn full" href="#cliente">Pedir un recado nuevo</a>`;
  }

  // ---------------- AYUDANTE ----------------
  let vistosPendientes = null; // ids ya vistos para no repetir avisos

  async function vistaAyudante(sub) {
    const yo = await store.sesionAyudante();
    if (!yo) return pantallaEntrarAyudante();
    if (yo.sinFicha) return pantallaRegistroAyudante(yo.email);
    if (!yo.aprobado) {
      vista().innerHTML = `
        <h1>Hola, ${esc(yo.nombre)}</h1>
        <div class="aviso info">Tu registro está pendiente. El coordinador tiene que aprobarte antes de que te lleguen recados.</div>
        ${store.demo ? `<p class="muted">En la demo, entra como coordinador y apruébate en «Ayudantes».</p>` : ""}
        <button class="btn sec" data-action="salir">Salir</button>`;
      return;
    }
    const [disp, mios] = await Promise.all([store.disponibles(), store.misAsignados()]);
    const activos = mios.filter((r) => ["aceptado", "en_camino", "hecho"].includes(r.estado));
    const hechos = mios.filter((r) => r.estado === "cobrado");
    const ganado = hechos.reduce((s, r) => s + Number(r.tarifa || 0), 0);
    const tab = sub === "mios" ? "mios" : "disponibles";
    const permiso = "Notification" in window ? Notification.permission : "unsupported";

    vista().innerHTML = `
      <div class="app-hero"><h1>Hola, ${esc(yo.nombre)}</h1><p>Recados en Benidorm que puedes hacer ahora.</p></div>
      ${permiso === "default" ? `<button class="btn sec full" data-action="pedir-avisos">🔔 Activar avisos en este móvil</button>` : ""}
      <div class="stats" style="margin-top:14px">
        <div class="stat"><b>${disp.length}</b>Recados libres</div>
        <div class="stat"><b>${activos.length}</b>En marcha</div>
        <div class="stat"><b>${euros(ganado)}</b>Ganado (${hechos.length} ${hechos.length === 1 ? "recado" : "recados"})</div>
      </div>
      <nav class="tabs" style="margin:20px 0 12px">
        <a href="#ayudante" ${tab === "disponibles" ? 'aria-current="page"' : ""}>Recados libres (${disp.length})</a>
        <a href="#ayudante/mios" ${tab === "mios" ? 'aria-current="page"' : ""}>Mis recados (${activos.length})</a>
      </nav>
      ${tab === "disponibles" ? listaDisponibles(disp) : listaMios(activos, hechos)}
      <button class="btn sec peq" data-action="salir" style="margin-top:20px">Salir</button>`;
  }

  function listaDisponibles(disp) {
    if (!disp.length) return `<div class="card vacio">No hay recados libres ahora. Te avisaremos cuando entre uno.</div>`;
    return disp.map((r) => `
      <article class="card recado">
        <div class="cab"><h3>${tipoTxt(r.tipo)}</h3><span class="muted">${hora(r.creado)}</span></div>
        <p>${esc(r.descripcion)}</p>
        <p><b>Cuándo:</b> ${esc(CUANDO[r.cuando] || r.cuando)}</p>
        <p class="muted">Verás la dirección y el teléfono al aceptarlo.</p>
        <button class="btn ok full" data-action="aceptar" data-id="${esc(r.id)}">Acepto este recado</button>
      </article>`).join("");
  }

  function listaMios(activos, hechos) {
    const tarjeta = (r) => `
      <article class="card recado">
        <div class="cab"><h3>${tipoTxt(r.tipo)}</h3>${chip(r.estado)}</div>
        <p>${esc(r.descripcion)}</p>
        <dl>
          <dt>Cliente</dt><dd>${esc(r.cliente_nombre)}</dd>
          <dt>Dirección</dt><dd>${esc(r.direccion)}</dd>
          <dt>Cuándo</dt><dd>${esc(CUANDO[r.cuando] || r.cuando)}</dd>
        </dl>
        ${r.estado !== "cobrado" ? `<div class="fila" style="margin-bottom:10px">
          <a class="btn sec" href="${telHref(r.cliente_telefono)}">📞 Llamar</a>
          <a class="btn sec" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.direccion + ", Benidorm")}">🗺️ Cómo llegar</a>
        </div>` : ""}
        ${r.estado === "aceptado" ? `<button class="btn full" data-action="avanzar" data-estado="en_camino" data-id="${esc(r.id)}">Voy de camino</button>` : ""}
        ${r.estado === "en_camino" ? `<button class="btn full" data-action="avanzar" data-estado="hecho" data-id="${esc(r.id)}">Recado hecho</button>` : ""}
        ${r.estado === "hecho" ? formCobro(r) : ""}
        ${["aceptado", "en_camino"].includes(r.estado) ? `<button class="btn bad peq" style="margin-top:10px" data-action="avanzar" data-estado="pendiente" data-id="${esc(r.id)}">No puedo hacerlo, devolverlo</button>` : ""}
        ${r.estado === "cobrado" ? `<p><b>Cobrado:</b> ${euros(Number(r.gastos || 0) + Number(r.tarifa || 0))} (${esc(r.metodo_pago)})</p>` : ""}
      </article>`;
    return (activos.length ? activos.map(tarjeta).join("") : `<div class="card vacio">No tienes recados en marcha.</div>`) +
      (hechos.length ? `<h2>Terminados</h2>${hechos.slice(0, 10).map(tarjeta).join("")}` : "");
  }

  function formCobro(r) {
    return `
      <form class="f-cobro" data-id="${esc(r.id)}">
        <label for="g-${esc(r.id)}">Lo que has pagado tú (ticket), en €</label>
        <input id="g-${esc(r.id)}" name="gastos" inputmode="decimal" placeholder="0,00" value="0">
        <label for="t-${esc(r.id)}">Servicio, en €</label>
        <input id="t-${esc(r.id)}" name="tarifa" inputmode="decimal" value="${String(TARIFA).replace(".", ",")}">
        <label for="m-${esc(r.id)}">Cómo te paga</label>
        <select id="m-${esc(r.id)}" name="metodo"><option value="efectivo">Efectivo</option><option value="bizum">Bizum</option><option value="tarjeta">Tarjeta</option></select>
        <p class="aviso info" style="margin-top:14px">Total a cobrar: <b class="total">${euros(TARIFA)}</b></p>
        <button class="btn ok full" type="submit">Cobrado</button>
      </form>`;
  }

  function pantallaEntrarAyudante() {
    if (store.demo) {
      store.ayudantesDemo().then((l) => {
        vista().innerHTML = `
          <h1>Entrar como ayudante</h1>
          <p>En la demo, elige quién eres:</p>
          <div class="roles">${l.map((a) => `<button class="btn sec" data-action="demo-ayudante" data-id="${esc(a.id)}">${esc(a.nombre)}<small>${esc(a.zona || "")}${a.aprobado ? "" : " · pendiente de aprobar"}</small></button>`).join("")}</div>
          <h2>¿Quieres ser ayudante?</h2>
          ${formRegistro()}`;
        enlazarRegistro();
      });
      return;
    }
    pantallaLogin("Entrar como ayudante", "Te mandamos un enlace a tu correo. Pulsa en él y entrarás sin contraseña.");
  }

  function pantallaRegistroAyudante(email) {
    vista().innerHTML = `<h1>Hazte ayudante</h1><p class="muted">Has entrado como ${esc(email)}. Completa tus datos.</p>${formRegistro()}`;
    enlazarRegistro(email);
  }

  function formRegistro() {
    return `
      <form id="f-registro">
        <label for="r-nombre">Tu nombre</label><input id="r-nombre" name="nombre" required maxlength="80" autocomplete="name">
        <label for="r-tel">Tu teléfono</label><input id="r-tel" name="telefono" type="tel" required maxlength="20" autocomplete="tel">
        <label for="r-zona">Zona de Benidorm donde te mueves</label><input id="r-zona" name="zona" maxlength="80" placeholder="Ej.: Rincón de Loix, Centro, Poniente">
        <button class="btn full" type="submit" style="margin-top:20px">Enviar mi registro</button>
      </form>`;
  }
  function enlazarRegistro(email) {
    $("#f-registro").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const d = { nombre: f.nombre.value.trim(), telefono: f.telefono.value.trim(), zona: f.zona.value.trim() };
      if (!d.nombre || d.telefono.replace(/\D/g, "").length < 9) return toast("Pon tu nombre y un teléfono de 9 cifras.");
      if (email) d.email = email;
      try { await store.registrarAyudante(d); toast("Registro enviado. El coordinador lo revisará."); render(); }
      catch (ex) { console.error(ex); toast("No se ha podido guardar. Inténtalo de nuevo."); }
    });
  }

  function pantallaLogin(titulo, texto, extra = "") {
    vista().innerHTML = `
      <h1>${esc(titulo)}</h1>
      ${extra}
      <p>${esc(texto)}</p>
      <form id="f-login">
        <label for="l-email">Tu correo</label>
        <input id="l-email" type="email" required autocomplete="email" inputmode="email">
        <button class="btn full" type="submit" style="margin-top:18px">Enviarme el enlace</button>
      </form>`;
    $("#f-login").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await store.enviarEnlace($("#l-email").value.trim()); toast("Revisa tu correo y pulsa el enlace."); }
      catch (ex) { console.error(ex); toast("No se ha podido enviar el enlace."); }
    });
  }

  // ---------------- COORDINADOR ----------------
  async function vistaCoordinador(sub) {
    const s = await store.sesionCoordinador();
    if (!s) {
      if (store.demo) {
        vista().innerHTML = `
          <h1>Panel del coordinador</h1>
          <p>Aquí ves todos los recados, asignas ayudantes y apruebas registros.</p>
          <div class="aviso demo">En la versión real se entra con el correo del coordinador.</div>
          <button class="btn full" data-action="demo-coord">Entrar en la demo</button>`;
        return;
      }
      return pantallaLogin("Panel del coordinador", "Te mandamos un enlace a tu correo para entrar.");
    }
    if (s.noAutorizado) {
      vista().innerHTML = `<h1>Sin permiso</h1><p>${esc(s.email)} no está dado de alta como coordinador.</p><button class="btn sec" data-action="salir">Salir</button>`;
      return;
    }
    const [recs, ays] = await Promise.all([store.todos(), store.ayudantes()]);
    const tab = sub === "ayudantes" ? "ayudantes" : "recados";
    const hoy = new Date().toDateString();
    const cuenta = (e) => recs.filter((r) => r.estado === e).length;
    const cobradoHoy = recs.filter((r) => r.estado === "cobrado" && r.cobrado_en && new Date(r.cobrado_en).toDateString() === hoy);
    const pendAprob = ays.filter((a) => !a.aprobado).length;
    const filtro = ss.get("rb_filtro") || "activos";
    const visibles = recs.filter((r) => filtro === "todos" ? true : filtro === "activos" ? !["cobrado", "cancelado"].includes(r.estado) : r.estado === filtro);
    const aprobados = ays.filter((a) => a.aprobado && a.activo);

    vista().innerHTML = `
      <div class="app-hero"><h1>Panel del coordinador</h1><p>Todos los recados y ayudantes de un vistazo.</p></div>
      <div class="stats">
        <div class="stat"><b>${cuenta("pendiente")}</b>Sin ayudante</div>
        <div class="stat"><b>${cuenta("aceptado") + cuenta("en_camino")}</b>En marcha</div>
        <div class="stat"><b>${cuenta("hecho")}</b>Falta cobrar</div>
        <div class="stat"><b>${euros(cobradoHoy.reduce((t, r) => t + Number(r.gastos || 0) + Number(r.tarifa || 0), 0))}</b>Cobrado hoy (${cobradoHoy.length})</div>
      </div>
      <nav class="tabs" style="margin:20px 0 12px">
        <a href="#coordinador" ${tab === "recados" ? 'aria-current="page"' : ""}>Recados</a>
        <a href="#coordinador/ayudantes" ${tab === "ayudantes" ? 'aria-current="page"' : ""}>Ayudantes${pendAprob ? ` (${pendAprob} por aprobar)` : ""}</a>
      </nav>
      ${tab === "recados" ? `
        <label for="filtro">Mostrar</label>
        <select id="filtro">${[["activos", "Activos"], ["pendiente", "Sin ayudante"], ["hecho", "Falta cobrar"], ["cobrado", "Pagados"], ["cancelado", "Cancelados"], ["todos", "Todos"]].map(([v, t]) => `<option value="${v}" ${v === filtro ? "selected" : ""}>${t}</option>`).join("")}</select>
        <div style="margin-top:14px">
        ${visibles.length ? visibles.map((r) => `
          <article class="card recado">
            <div class="cab"><h3>${tipoTxt(r.tipo)}</h3>${chip(r.estado)}</div>
            <p>${esc(r.descripcion)}</p>
            <dl>
              <dt>Cliente</dt><dd>${esc(r.cliente_nombre)} · <a href="${telHref(r.cliente_telefono)}">${esc(r.cliente_telefono)}</a></dd>
              <dt>Dirección</dt><dd>${esc(r.direccion)}</dd>
              <dt>Cuándo</dt><dd>${esc(CUANDO[r.cuando] || r.cuando)}</dd>
              <dt>Pedido</dt><dd>${hora(r.creado)}</dd>
              <dt>Ayudante</dt><dd>${r.ayudante ? esc(r.ayudante.nombre) : "—"}</dd>
              ${r.estado === "cobrado" ? `<dt>Cobrado</dt><dd>${euros(Number(r.gastos || 0) + Number(r.tarifa || 0))} (${esc(r.metodo_pago)})</dd>` : ""}
            </dl>
            ${["pendiente", "aceptado", "en_camino"].includes(r.estado) ? `
              <label for="as-${esc(r.id)}">Asignar a</label>
              <select id="as-${esc(r.id)}" data-action="asignar" data-id="${esc(r.id)}">
                <option value="">— Nadie (libre para todos) —</option>
                ${aprobados.map((a) => `<option value="${esc(a.id)}" ${r.ayudante_id === a.id ? "selected" : ""}>${esc(a.nombre)}</option>`).join("")}
              </select>
              <button class="btn bad peq" style="margin-top:10px" data-action="coord-cancelar" data-id="${esc(r.id)}">Cancelar recado</button>` : ""}
          </article>`).join("") : `<div class="card vacio">No hay recados con este filtro.</div>`}
        </div>` : `
        ${ays.length ? ays.map((a) => `
          <article class="card">
            <div class="cab" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>${esc(a.nombre)}</h3>
              <span class="chip ${a.aprobado ? (a.activo ? "e-cobrado" : "e-cancelado") : "e-pendiente"}">${a.aprobado ? (a.activo ? "Activo" : "Desactivado") : "Por aprobar"}</span></div>
            <p><a href="${telHref(a.telefono)}">${esc(a.telefono)}</a>${a.zona ? " · " + esc(a.zona) : ""}${a.email ? " · " + esc(a.email) : ""}</p>
            <p class="muted">${recs.filter((r) => r.ayudante_id === a.id && r.estado === "cobrado").length} recados hechos</p>
            <div class="fila">
              ${!a.aprobado ? `<button class="btn ok peq" data-action="ay-cambiar" data-id="${esc(a.id)}" data-campo="aprobado" data-valor="1">Aprobar</button>` : ""}
              ${a.aprobado ? `<button class="btn sec peq" data-action="ay-cambiar" data-id="${esc(a.id)}" data-campo="activo" data-valor="${a.activo ? "0" : "1"}">${a.activo ? "Desactivar" : "Reactivar"}</button>` : ""}
            </div>
          </article>`).join("") : `<div class="card vacio">Aún no hay ayudantes.</div>`}`}
      <button class="btn sec peq" data-action="salir" style="margin-top:20px">Salir</button>`;

    const fl = $("#filtro");
    if (fl) fl.addEventListener("change", () => { ss.set("rb_filtro", fl.value); render(); });
  }

  // ---------------- avisos nuevos para ayudantes ----------------
  async function comprobarNuevos() {
    if (ruta()[0] !== "ayudante") return;
    const yo = await store.sesionAyudante();
    if (!yo || !yo.aprobado || !yo.activo) return;
    const disp = await store.disponibles();
    const ids = disp.map((r) => r.id);
    if (vistosPendientes) {
      const nuevos = disp.filter((r) => !vistosPendientes.has(r.id));
      if (nuevos.length) {
        const r = nuevos[0];
        const txt = `${(TIPOS[r.tipo] || TIPOS.otro).t}: ${r.descripcion.slice(0, 80)}`;
        toast("🔔 Nuevo recado: " + txt);
        pitido();
        avisoNavegador("Nuevo recado en Benidorm", txt);
      }
    }
    vistosPendientes = new Set(ids);
  }

  // ---------------- acciones ----------------
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-action]");
    if (!b || b.tagName === "SELECT") return;
    const a = b.dataset.action, id = b.dataset.id;
    try {
      if (a === "demo-reset") { if (store.demo) { store.reset(); ls.set("rb_mis_codigos", []); vistosPendientes = null; toast("Demo reiniciada."); } }
      else if (a === "demo-ayudante") { vistosPendientes = null; store.entrarDemo(id); }
      else if (a === "demo-coord") store.entrarCoordDemo();
      else if (a === "salir") { vistosPendientes = null; await store.salir(); }
      else if (a === "pedir-avisos") { await Notification.requestPermission(); render(); }
      else if (a === "aceptar") {
        b.disabled = true;
        const ok = await store.aceptar(id);
        toast(ok ? "¡Es tuyo! Llama al cliente para confirmar." : "Otro ayudante se te ha adelantado.");
        if (ok) location.hash = "ayudante/mios";
      }
      else if (a === "avanzar") {
        const est = b.dataset.estado;
        if (est === "pendiente" && !confirmar(b, "Pulsa otra vez para devolverlo")) return;
        const ok = await store.avanzar(id, est);
        toast(ok ? ({ en_camino: "Hemos avisado al cliente de que vas.", hecho: "Ahora cobra el recado.", pendiente: "Recado devuelto. Lo verán los demás ayudantes." }[est]) : "No se ha podido cambiar.");
      }
      else if (a === "cliente-cancelar") {
        if (!confirmar(b, "Pulsa otra vez para cancelar")) return;
        const ok = await store.cancelarCliente(b.dataset.codigo);
        toast(ok ? "Recado cancelado." : "Ya no se puede cancelar. Llama a tu ayudante.");
      }
      else if (a === "coord-cancelar") {
        if (!confirmar(b, "Pulsa otra vez para cancelar")) return;
        await store.cancelar(id); toast("Recado cancelado.");
      }
      else if (a === "ay-cambiar") {
        await store.cambiarAyudante(id, { [b.dataset.campo]: b.dataset.valor === "1" });
        toast("Ayudante actualizado.");
      }
      if (!store.demo) render(); // en demo ya repinta el aviso de cambio
    } catch (ex) { console.error(ex); toast("Algo ha fallado. Inténtalo de nuevo."); render(); }
  });

  // Confirmación sin ventanas emergentes: primer toque cambia el texto, segundo confirma.
  function confirmar(b, texto) {
    if (b.dataset.armado) return true;
    b.dataset.armado = "1"; const orig = b.textContent; b.textContent = texto;
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armado; b.textContent = orig; } }, 4000);
    return false;
  }

  document.addEventListener("change", async (e) => {
    const s = e.target;
    if (s.dataset && s.dataset.action === "asignar") {
      try { await store.asignar(s.dataset.id, s.value); toast(s.value ? "Recado asignado." : "Recado liberado."); if (!store.demo) render(); }
      catch (ex) { console.error(ex); toast("No se ha podido asignar."); }
    }
  });

  const num = (v) => Math.max(0, Number(String(v || "0").replace(",", ".")) || 0);
  document.addEventListener("input", (e) => {
    const f = e.target.closest(".f-cobro");
    if (f) $(".total", f).textContent = euros(num(f.gastos.value) + num(f.tarifa.value));
  });
  document.addEventListener("submit", async (e) => {
    const f = e.target.closest(".f-cobro");
    if (!f) return;
    e.preventDefault();
    try {
      const ok = await store.avanzar(f.dataset.id, "cobrado", { gastos: num(f.gastos.value), tarifa: num(f.tarifa.value), metodo_pago: f.metodo.value });
      toast(ok ? "¡Cobrado! Recado terminado." : "No se ha podido guardar el cobro.");
      if (!store.demo) render();
    } catch (ex) { console.error(ex); toast("No se ha podido guardar el cobro."); }
  });

  // ---------------- render ----------------
  let pintando = false, otraVez = false;
  async function render() {
    if (pintando) { otraVez = true; return; }
    pintando = true;
    try {
      const [rol, sub] = ruta();
      document.querySelectorAll(".tabs [data-rol]").forEach((a) => { if (a.dataset.rol === rol) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
      // no repintar si el usuario está escribiendo en un formulario
      const enfocado = document.activeElement;
      if (enfocado && enfocado.closest && enfocado.closest("#f-recado, #f-registro, #f-login, .f-cobro") && render.forzar !== true) { await comprobarNuevos(); return; }
      if (rol === "ayudante") await vistaAyudante(sub);
      else if (rol === "coordinador") await vistaCoordinador(sub);
      else await vistaCliente(sub);
      await comprobarNuevos();
    } catch (ex) {
      console.error(ex);
      vista().innerHTML = `<div class="aviso" style="background:var(--bad-soft);color:var(--bad);border:2px solid currentColor">No se ha podido cargar. Revisa la conexión y vuelve a intentarlo.</div>`;
    } finally {
      pintando = false;
      if (otraVez) { otraVez = false; render(); }
    }
  }

  async function iniciar() {
    try { store = DEMO ? crearDemoStore() : await crearSupabaseStore(); }
    catch (ex) { console.error(ex); store = crearDemoStore(); }
    if (store.demo) $("#banner-demo").classList.remove("hide");
    store.onChange(render);
    window.addEventListener("hashchange", () => { render.forzar = true; render().finally(() => { render.forzar = false; }); window.scrollTo(0, 0); });
    render();
  }
  iniciar();
})();
