(function () {
  const form = document.getElementById("form-filtro");
  const tabla = document.getElementById("tabla-ventas");
  const vacio = document.getElementById("ventas-vacio");
  const modalDetalleEl = document.getElementById("modal-detalle-venta");
  const modalDetalleBody = document.getElementById("modal-detalle-venta-cuerpo");
  let usuarios = Api.listarUsuarios();
  let rangoActual = { desde: "", hasta: "" };

  function nombreUsuario(v) {
    if (v.usuarioNombre) return v.usuarioNombre;
    const u = usuarios.find((x) => x.id === v.usuarioId);
    return u ? u.nombre : "Sin sesión";
  }

  function pintar(desde, hasta) {
    rangoActual = { desde: desde || "", hasta: hasta || "" };
    const admin = esAdmin();
    const ventas = filtrarVentasPorFecha(Api.listarVentas(), desde, hasta)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    tabla.innerHTML = ventas.map((v) => {
      const cancelada = v.estado === "Cancelada";
      return '<tr class="' + (cancelada ? "table-light text-secondary" : "") + '">' +
        "<td><strong>#" + v.id + "</strong></td>" +
        "<td>" + escaparHtml(formatearFechaHora(v.fecha)) + "</td>" +
        "<td>" + escaparHtml(nombreUsuario(v)) + "</td>" +
        '<td><span class="badge text-bg-light border text-dark">' + escaparHtml(v.metodoPago) + "</span></td>" +
        "<td>" + (v.detalle || []).map((d) => d.cantidad + "× " + escaparHtml(d.nombre)).join(", ") + "</td>" +
        '<td><span class="badge ' + (cancelada ? "text-bg-danger" : "text-bg-success") + '">' + (cancelada ? "Cancelada" : "Completada") + "</span></td>" +
        '<td class="text-end fw-semibold">' + formatearMoneda(v.total) + "</td>" +
        '<td class="text-end text-nowrap">' +
        '<button type="button" class="btn btn-sm btn-outline-primary me-1" data-accion="ver" data-id="' + v.id + '" title="Ver ticket"><i class="bi bi-receipt"></i></button>' +
        (admin && !cancelada
          ? '<button type="button" class="btn btn-sm btn-outline-danger" data-accion="cancelar" data-id="' + v.id + '" title="Anular venta"><i class="bi bi-x-circle"></i></button>'
          : "") +
        "</td></tr>";
    }).join("");
    vacio.classList.toggle("d-none", ventas.length > 0);

    const r = resumenVentas(ventas);
    document.getElementById("rep-cantidad").textContent = r.cantidad;
    document.getElementById("rep-total").textContent = formatearMoneda(r.total);
    document.getElementById("rep-promedio").textContent = formatearMoneda(r.ticketPromedio);
    document.getElementById("rep-top").textContent = r.productoMasVendido
      ? r.productoMasVendido.nombre + " (" + r.productoMasVendido.cantidad + ")"
      : "Sin ventas";
  }

  tabla.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-accion]");
    if (!btn) return;
    const id = Number(btn.getAttribute("data-id"));
    const accion = btn.getAttribute("data-accion");
    const venta = Api.listarVentas().find((v) => v.id === id);
    if (!venta) return;

    if (accion === "ver" && modalDetalleEl && modalDetalleBody && typeof bootstrap !== "undefined") {
      modalDetalleBody.innerHTML =
        '<div class="d-flex justify-content-between align-items-center border-bottom pb-2 mb-3">' +
        '<div><strong>Venta #' + venta.id + "</strong><br><small class=\"text-secondary\">" + escaparHtml(formatearFechaHora(venta.fecha)) + "</small></div>" +
        '<span class="badge ' + (venta.estado === "Cancelada" ? "text-bg-danger" : "text-bg-success") + '">' + escaparHtml(venta.estado || "Completada") + "</span>" +
        "</div>" +
        '<p class="small mb-2"><strong>Atendió:</strong> ' + escaparHtml(nombreUsuario(venta)) + " · <strong>Pago:</strong> " + escaparHtml(venta.metodoPago) + "</p>" +
        '<ul class="list-unstyled small mb-3">' +
        (venta.detalle || []).map((d) =>
          '<li class="d-flex justify-content-between py-1 border-bottom">' +
          "<span>" + d.cantidad + "× " + escaparHtml(d.nombre) + (d.nota ? ' <em class="text-secondary">(' + escaparHtml(d.nota) + ")</em>" : "") + "</span>" +
          "<strong>" + formatearMoneda(d.cantidad * d.precioUnitario) + "</strong></li>"
        ).join("") +
        "</ul>" +
        '<div class="small">' +
        '<div class="d-flex justify-content-between"><span>Subtotal</span><span>' + formatearMoneda(venta.subtotal) + "</span></div>" +
        '<div class="d-flex justify-content-between"><span>Descuento</span><span>−' + formatearMoneda(venta.descuento) + "</span></div>" +
        '<div class="d-flex justify-content-between fw-bold fs-6 border-top pt-2 mt-1"><span>Total</span><span>' + formatearMoneda(venta.total) + "</span></div>" +
        "</div>";
      bootstrap.Modal.getOrCreateInstance(modalDetalleEl).show();
    } else if (accion === "cancelar" && esAdmin()) {
      if (window.confirm("¿Anular la venta #" + id + "? Se restaurarán las existencias de los productos vendidos.")) {
        const res = await Api.cancelarVenta(id);
        if (!res || !res.ok) {
          avisar((res && res.error) || "No se pudo anular la venta.", "danger");
          return;
        }
        avisar("Venta #" + id + " anulada y existencias restauradas.", "info");
        pintar(rangoActual.desde, rangoActual.hasta);
      }
    }
  });

  document.querySelectorAll("[data-rango-rapido]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tipo = btn.getAttribute("data-rango-rapido");
      const ahora = new Date();
      const hoy = fechaLocal(ahora.toISOString());
      let desde = "";
      let hasta = "";
      if (tipo === "hoy") {
        desde = hoy;
        hasta = hoy;
      } else if (tipo === "7d") {
        const f = new Date();
        f.setDate(f.getDate() - 6);
        desde = fechaLocal(f.toISOString());
        hasta = hoy;
      } else if (tipo === "mes") {
        const f = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
        desde = fechaLocal(f.toISOString());
        hasta = hoy;
      }
      form.elements.desde.value = desde;
      form.elements.hasta.value = hasta;
      pintar(desde, hasta);
    });
  });

  const control = conectarFormulario(form, {
    validar: validarFiltroFechas,
    alValido: (datos) => pintar(datos.desde, datos.hasta),
  });

  document.getElementById("btn-quitar-filtro").addEventListener("click", () => {
    control.reiniciar();
    pintar("", "");
  });

  window.alCambiarSesion = () => pintar(rangoActual.desde, rangoActual.hasta);
  pintar("", "");

  Promise.all([Api.cargarUsuarios(), Api.cargarVentas()]).then(([u]) => {
    usuarios = u;
    pintar(rangoActual.desde, rangoActual.hasta);
  });
})();
