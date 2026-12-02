(function () {
  const cajaEstado = document.getElementById("estado-servidor");

  async function pintarEstado() {
    if (!cajaEstado) return;
    const res = await Api.obtenerEstadoServidor();
    if (res && res.ok) {
      const c = res.conteos || {};
      cajaEstado.innerHTML =
        '<div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">' +
        '<div><span class="badge text-bg-success me-2"><i class="bi bi-hdd-network me-1"></i>Servidor activo</span>' +
        '<strong>' + escaparHtml(res.motor || "Servidor") + "</strong></div>" +
        '<span class="badge ' + (res.sesionActiva ? "text-bg-primary" : "text-bg-secondary") + '">' +
        (res.sesionActiva && res.usuario
          ? "Sesión: " + escaparHtml(res.usuario.nombre) + " (" + escaparHtml(res.usuario.rol) + ")"
          : "Sin sesión iniciada") +
        "</span></div>" +
        '<div class="row g-2 text-center">' +
        '<div class="col-6 col-sm"><div class="bd-stat"><strong>' + (c.categorias ?? 4) + '</strong><span>Categorías</span></div></div>' +
        '<div class="col-6 col-sm"><div class="bd-stat"><strong>' + (c.productos ?? 0) + '</strong><span>Productos</span></div></div>' +
        '<div class="col-6 col-sm"><div class="bd-stat"><strong>' + (c.usuarios ?? 0) + '</strong><span>Usuarios</span></div></div>' +
        '<div class="col-6 col-sm"><div class="bd-stat"><strong>' + (c.ventas ?? 0) + '</strong><span>Ventas</span></div></div>' +
        '<div class="col-12 col-sm"><div class="bd-stat"><strong>' + (c.carrito ?? 0) + '</strong><span>En carrito</span></div></div>' +
        "</div>";
    } else {
      cajaEstado.innerHTML =
        '<div class="d-flex flex-wrap align-items-center justify-content-between gap-2">' +
        '<div><span class="badge text-bg-warning me-2"><i class="bi bi-pc-display me-1"></i>Modo local (sin servidor)</span>' +
        '<span class="text-secondary">Usando respaldo en <code>sessionStorage / localStorage</code>. Inicia <code>node servidor.js</code> o XAMPP para usar las APIs del servidor.</span></div>' +
        "</div>";
    }
  }

  document.getElementById("btn-restablecer").addEventListener("click", async () => {
    if (window.confirm("Se borrarán los productos, usuarios y ventas que agregaste y volverán los datos de ejemplo. ¿Continuar?")) {
      await Api.restablecerDatos();
      avisar("Datos de ejemplo restablecidos.", "success");
      pintarEstado();
    }
  });

  window.alCambiarSesion = pintarEstado;
  pintarEstado();
})();
