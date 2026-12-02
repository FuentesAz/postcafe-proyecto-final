(function () {
  function pintar() {
    const hoy = fechaLocal(new Date().toISOString());
    const ventasHoy = filtrarVentasPorFecha(Api.listarVentas(), hoy, hoy);
    const resumen = resumenVentas(ventasHoy);
    const productos = Api.listarProductos().filter((p) => p.activo !== false);
    const stockBajo = productos.filter((p) => p.existencias < 10).length;

    document.getElementById("res-ventas").textContent = resumen.cantidad;
    document.getElementById("res-total").textContent = formatearMoneda(resumen.total);
    document.getElementById("res-stock").textContent = stockBajo;
    const resActivos = document.getElementById("res-activos");
    if (resActivos) resActivos.textContent = productos.length;

    const avisoSesion = document.getElementById("panel-sesion-estado");
    if (avisoSesion) {
      const sesion = Api.obtenerSesion();
      if (sesion) {
        avisoSesion.innerHTML =
          '<div class="d-flex flex-wrap align-items-center justify-content-between gap-2">' +
          '<div><span class="badge text-bg-success me-2"><i class="bi bi-shield-check me-1"></i>Sesión activa</span>' +
          '<strong>' + escaparHtml(sesion.nombre) + '</strong> <span class="text-secondary">(' + escaparHtml(sesion.rol) + ")</span></div>" +
          '<a href="pos.html" class="btn btn-primary btn-sm"><i class="bi bi-bag-check me-1"></i>Ir al punto de venta</a>' +
          "</div>";
      } else {
        avisoSesion.innerHTML =
          '<div class="d-flex flex-wrap align-items-center justify-content-between gap-2">' +
          '<div><span class="badge text-bg-warning me-2"><i class="bi bi-lock me-1"></i>Sin sesión</span>' +
          '<span class="text-secondary">Inicia sesión para operar el punto de venta, inventario y administración.</span></div>' +
          '<a href="login.html" class="btn btn-primary btn-sm"><i class="bi bi-box-arrow-in-right me-1"></i>Iniciar sesión</a>' +
          "</div>";
      }
    }
  }

  window.alCambiarSesion = pintar;
  pintar();
  Promise.all([Api.cargarProductos(), Api.cargarVentas()]).then(pintar);
})();
