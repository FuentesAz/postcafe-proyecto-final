(function () {
  const categorias = Api.listarCategorias();
  let productos = Api.listarProductos();
  let carrito = Api.obtenerCarrito();
  let categoriaActiva = 0;
  let textoBusqueda = "";

  const filtros = document.getElementById("filtros-categoria");
  const inputBuscar = document.getElementById("buscar-producto");
  const listaProductos = document.getElementById("lista-productos");
  const listaCarrito = document.getElementById("carrito");
  const textoVacio = document.getElementById("carrito-vacio");
  const resumenUnidades = document.getElementById("resumen-unidades");
  const btnVaciar = document.getElementById("btn-vaciar");
  const ticketUsuario = document.getElementById("ticket-usuario");

  const formEditar = document.getElementById("form-editar-carrito");
  const btnCancelarEdicion = document.getElementById("btn-cancelar-edicion");

  const form = document.getElementById("form-pago");
  const grupoRecibido = document.getElementById("grupo-recibido");
  const textoCambio = document.getElementById("cambio");
  const modalTicketEl = document.getElementById("modal-ticket");
  const modalTicketBody = document.getElementById("modal-ticket-cuerpo");

  function enCarrito(id) {
    const item = carrito.find((i) => i.productoId === id);
    return item ? item.cantidad : 0;
  }

  function descuentoActual() {
    const bruto = form.elements.descuento.value.trim();
    const n = Number(bruto);
    return bruto !== "" && !isNaN(n) && n >= 0 && n <= 100 ? n : 0;
  }

  function pintarUsuarioSesion() {
    if (!ticketUsuario) return;
    const sesion = Api.obtenerSesion();
    if (sesion && sesion.nombre) {
      ticketUsuario.textContent = sesion.nombre + (sesion.rol ? " (" + sesion.rol + ")" : "");
    } else {
      ticketUsuario.textContent = "Invitado (sin sesión)";
    }
  }

  window.alCambiarSesion = function () {
    carrito = Api.obtenerCarrito();
    pintarUsuarioSesion();
    refrescar();
  };

  function pintarFiltros() {
    const todas = [{ id: 0, nombre: "Todos" }].concat(categorias);
    filtros.innerHTML = todas.map((c) =>
      '<button type="button" class="btn btn-sm ' + (c.id === categoriaActiva ? "btn-dark" : "btn-outline-dark") +
      '" data-categoria="' + c.id + '" aria-pressed="' + (c.id === categoriaActiva) + '">' +
      escaparHtml(c.nombre) + "</button>"
    ).join("");
  }

  function pintarProductos() {
    const q = textoBusqueda.trim().toLowerCase();
    const visibles = productos.filter((p) => {
      if (p.activo === false) return false;
      if (categoriaActiva !== 0 && p.categoriaId !== categoriaActiva) return false;
      if (q && !p.nombre.toLowerCase().includes(q) && !(p.descripcion || "").toLowerCase().includes(q)) return false;
      return true;
    });

    listaProductos.innerHTML = visibles.length ? visibles.map((p) => {
      const disponibles = p.existencias - enCarrito(p.id);
      const agotado = disponibles <= 0;
      const stockBajo = !agotado && disponibles < 10;
      const stockTexto = agotado ? "Agotado" : (disponibles + " disponibles");
      const stockClase = agotado ? "text-danger" : (stockBajo ? "text-warning-emphasis" : "text-secondary");
      return '<div class="col-6 col-md-4"><button type="button" class="producto cat-' + p.categoriaId +
        '" data-id="' + p.id + '"' + (agotado ? " disabled" : "") + ">" +
        '<span class="producto-nombre">' + escaparHtml(p.nombre) + "</span>" +
        (p.descripcion ? '<span class="producto-desc">' + escaparHtml(p.descripcion) + "</span>" : "") +
        '<div class="producto-pie">' +
        '<span class="producto-precio">' + formatearMoneda(p.precio) + "</span>" +
        '<span class="producto-stock ' + stockClase + '">' + stockTexto + "</span>" +
        "</div></button></div>";
    }).join("") : '<div class="col-12"><div class="estado-vacio"><i class="bi bi-cup-hot"></i><p class="mb-0">No se encontraron productos disponibles con ese criterio.</p></div></div>';
  }

  function pintarCarrito() {
    listaCarrito.innerHTML = carrito.map((i) =>
      '<li class="linea">' +
      '<div class="linea-nombre">' +
      escaparHtml(i.nombre) +
      "<small>" + formatearMoneda(i.precioUnitario) + " c/u</small>" +
      (i.nota ? '<small class="linea-nota"><i class="bi bi-chat-left-text me-1"></i>' + escaparHtml(i.nota) + "</small>" : "") +
      "</div>" +
      '<div class="linea-cantidad" role="group" aria-label="Cantidad de ' + escaparHtml(i.nombre) + '">' +
      '<button type="button" class="btn btn-sm btn-outline-secondary" data-accion="menos" data-id="' + i.productoId + '" aria-label="Quitar una unidad">−</button>' +
      "<span>" + i.cantidad + "</span>" +
      '<button type="button" class="btn btn-sm btn-outline-secondary" data-accion="mas" data-id="' + i.productoId + '" aria-label="Agregar una unidad">+</button>' +
      "</div>" +
      '<div class="linea-importe">' + formatearMoneda(i.precioUnitario * i.cantidad) + "</div>" +
      '<div class="linea-acciones">' +
      '<button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" data-accion="editar" data-id="' + i.productoId + '" aria-label="Modificar ' + escaparHtml(i.nombre) + '" title="Editar línea"><i class="bi bi-pencil"></i></button>' +
      '<button type="button" class="btn-close" data-accion="quitar" data-id="' + i.productoId + '" aria-label="Quitar ' + escaparHtml(i.nombre) + ' del carrito"></button>' +
      "</div>" +
      "</li>"
    ).join("");

    const totalUnidades = contarUnidadesCarrito(carrito);
    if (resumenUnidades) resumenUnidades.textContent = totalUnidades;
    if (btnVaciar) btnVaciar.classList.toggle("d-none", carrito.length === 0);
    textoVacio.classList.toggle("d-none", carrito.length > 0);
  }

  function actualizarTotales() {
    const t = calcularTotales(carrito, descuentoActual());
    document.getElementById("t-subtotal").textContent = formatearMoneda(t.subtotal);
    document.getElementById("t-descuento").textContent = "−" + formatearMoneda(t.descuento);
    document.getElementById("t-total").textContent = formatearMoneda(t.total);

    const esEfectivo = form.elements.metodo.value === "Efectivo";
    grupoRecibido.classList.toggle("d-none", !esEfectivo);
    const recibido = form.elements.recibido.value.trim();
    if (esEfectivo && recibido !== "" && !isNaN(Number(recibido)) && Number(recibido) >= t.total && t.total > 0) {
      textoCambio.textContent = "Cambio: " + formatearMoneda(calcularCambio(recibido, t.total));
    } else {
      textoCambio.textContent = "";
    }
  }

  function refrescar() {
    pintarProductos();
    pintarCarrito();
    actualizarTotales();
    if (form.dataset.intentado === "1") form.dispatchEvent(new Event("change"));
  }

  function agregar(id) {
    const p = productos.find((x) => x.id === id);
    if (!p) return;
    if (enCarrito(id) >= p.existencias) {
      avisar("No hay más existencias de " + p.nombre + ".", "warning");
      return;
    }
    carrito = Api.agregarAlCarrito(p, 1, "");
    refrescar();
  }

  function cambiarCantidad(id, delta) {
    const item = carrito.find((i) => i.productoId === id);
    const p = productos.find((x) => x.id === id);
    if (!item || !p) return;
    if (delta > 0 && item.cantidad >= p.existencias) {
      avisar("No hay más existencias de " + p.nombre + ".", "warning");
      return;
    }
    const nuevaCantidad = item.cantidad + delta;
    carrito = Api.modificarEnCarrito(id, { cantidad: nuevaCantidad });
    if (nuevaCantidad <= 0 && Number(formEditar.elements.productoId.value) === id) {
      cerrarEdicion();
    }
    refrescar();
  }

  function quitar(id) {
    carrito = Api.eliminarDelCarrito(id);
    if (Number(formEditar.elements.productoId.value) === id) {
      cerrarEdicion();
    }
    avisar("Producto eliminado del carrito.", "info");
    refrescar();
  }

  function abrirEdicion(id) {
    const item = carrito.find((i) => i.productoId === id);
    const p = productos.find((x) => x.id === id);
    if (!item) return;
    controlEditar.reiniciar();
    formEditar.elements.productoId.value = String(item.productoId);
    formEditar.elements.nombre.value = item.nombre;
    formEditar.elements.cantidad.value = String(item.cantidad);
    formEditar.elements.cantidad.max = String(p ? p.existencias : 9999);
    formEditar.elements.precioUnitario.value = Number(item.precioUnitario).toFixed(2);
    formEditar.elements.nota.value = item.nota || "";
    formEditar.classList.remove("d-none");
    formEditar.elements.cantidad.focus();
  }

  function cerrarEdicion() {
    controlEditar.reiniciar();
    formEditar.elements.productoId.value = "";
    formEditar.classList.add("d-none");
  }

  function leerEdicionCarrito(f) {
    const datos = leerFormulario(f);
    const id = Number(datos.productoId);
    const p = productos.find((x) => x.id === id);
    datos.maxExistencias = p ? p.existencias : 9999;
    return datos;
  }

  function guardarEdicionCarrito(datos) {
    const id = Number(datos.productoId);
    carrito = Api.modificarEnCarrito(id, {
      nombre: datos.nombre.trim(),
      cantidad: Number(datos.cantidad),
      precioUnitario: Number(datos.precioUnitario),
      nota: (datos.nota || "").trim(),
    });
    cerrarEdicion();
    avisar("Producto modificado en el carrito.", "success");
    refrescar();
  }

  function mostrarComprobante(venta, recibido, cambio) {
    if (!modalTicketEl || !modalTicketBody || typeof bootstrap === "undefined") return;
    const sesion = Api.obtenerSesion();
    modalTicketBody.innerHTML =
      '<div class="text-center border-bottom pb-2 mb-3">' +
      '<h4 class="h6 fw-bold mb-0">POSCafé — Comprobante de venta #' + venta.id + "</h4>" +
      '<small class="text-secondary">' + escaparHtml(formatearFechaHora(venta.fecha)) + "</small><br>" +
      '<small class="text-secondary">Atendió: ' + escaparHtml((sesion && sesion.nombre) || venta.usuarioNombre || "Cajero") + "</small>" +
      "</div>" +
      '<ul class="list-unstyled small mb-3">' +
      venta.detalle.map((d) =>
        '<li class="d-flex justify-content-between py-1 border-bottom">' +
        "<span>" + d.cantidad + "× " + escaparHtml(d.nombre) +
        (d.nota ? ' <em class="text-secondary">(' + escaparHtml(d.nota) + ")</em>" : "") + "</span>" +
        "<strong>" + formatearMoneda(d.cantidad * d.precioUnitario) + "</strong></li>"
      ).join("") +
      "</ul>" +
      '<div class="small">' +
      '<div class="d-flex justify-content-between"><span>Subtotal</span><span>' + formatearMoneda(venta.subtotal) + "</span></div>" +
      '<div class="d-flex justify-content-between"><span>Descuento</span><span>−' + formatearMoneda(venta.descuento) + "</span></div>" +
      '<div class="d-flex justify-content-between fw-bold fs-6 border-top pt-2 mt-1"><span>Total (' + escaparHtml(venta.metodoPago) + ")</span><span>" + formatearMoneda(venta.total) + "</span></div>" +
      (venta.metodoPago === "Efectivo" && recibido !== "" ? '<div class="d-flex justify-content-between text-secondary mt-1"><span>Recibido</span><span>' + formatearMoneda(recibido) + "</span></div>" : "") +
      (venta.metodoPago === "Efectivo" && cambio > 0 ? '<div class="d-flex justify-content-between text-success fw-semibold"><span>Cambio</span><span>' + formatearMoneda(cambio) + "</span></div>" : "") +
      "</div>";
    bootstrap.Modal.getOrCreateInstance(modalTicketEl).show();
  }

  if (inputBuscar) {
    inputBuscar.addEventListener("input", () => {
      textoBusqueda = inputBuscar.value;
      pintarProductos();
    });
  }

  filtros.addEventListener("click", (ev) => {
    const boton = ev.target.closest("[data-categoria]");
    if (!boton) return;
    categoriaActiva = Number(boton.getAttribute("data-categoria"));
    pintarFiltros();
    pintarProductos();
  });

  listaProductos.addEventListener("click", (ev) => {
    const boton = ev.target.closest("[data-id]");
    if (boton) agregar(Number(boton.getAttribute("data-id")));
  });

  listaCarrito.addEventListener("click", (ev) => {
    const boton = ev.target.closest("[data-accion]");
    if (!boton) return;
    const id = Number(boton.getAttribute("data-id"));
    const accion = boton.getAttribute("data-accion");
    if (accion === "mas") cambiarCantidad(id, 1);
    else if (accion === "menos") cambiarCantidad(id, -1);
    else if (accion === "editar") abrirEdicion(id);
    else quitar(id);
  });

  if (btnVaciar) {
    btnVaciar.addEventListener("click", () => {
      if (carrito.length === 0) return;
      carrito = Api.vaciarCarrito();
      cerrarEdicion();
      avisar("Se vació el carrito de compras.", "info");
      refrescar();
    });
  }

  document.querySelectorAll("[data-efectivo-rapido]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-efectivo-rapido");
      const total = calcularTotales(carrito, descuentoActual()).total;
      form.elements.recibido.value = val === "exacto" ? total.toFixed(2) : val;
      actualizarTotales();
      if (form.dataset.intentado === "1") form.dispatchEvent(new Event("change"));
    });
  });

  btnCancelarEdicion.addEventListener("click", cerrarEdicion);

  form.addEventListener("input", actualizarTotales);
  form.addEventListener("change", actualizarTotales);

  function leerPago(f) {
    const datos = leerFormulario(f);
    datos.total = calcularTotales(carrito, descuentoActual()).total;
    datos.hayProductos = carrito.length > 0;
    return datos;
  }

  async function cobrar(datos) {
    const t = calcularTotales(carrito, descuentoActual());
    const sesion = Api.obtenerSesion();
    const btnCobrar = form.querySelector('button[type="submit"]');
    if (btnCobrar) btnCobrar.disabled = true;

    const res = await Api.registrarVenta({
      fecha: new Date().toISOString(),
      usuarioId: sesion ? sesion.id : null,
      metodoPago: datos.metodo,
      subtotal: t.subtotal,
      descuento: t.descuento,
      total: t.total,
      detalle: carrito.map((i) => ({
        productoId: i.productoId,
        nombre: i.nombre,
        nota: i.nota || "",
        cantidad: i.cantidad,
        precioUnitario: i.precioUnitario,
      })),
    });

    if (btnCobrar) btnCobrar.disabled = false;

    if (!res || !res.ok) {
      avisar((res && res.error) || "No se pudo registrar la venta.", "danger");
      return;
    }

    const venta = res.venta;
    let cambio = 0;
    let mensaje = "Venta #" + venta.id + " cobrada: " + formatearMoneda(t.total) + ".";
    if (datos.metodo === "Efectivo") {
      cambio = calcularCambio(datos.recibido, t.total);
      if (cambio > 0) mensaje += " Cambio: " + formatearMoneda(cambio) + ".";
    }
    avisar(mensaje, "success");
    mostrarComprobante(venta, datos.recibido, cambio);

    carrito = Api.obtenerCarrito();
    productos = Api.listarProductos();
    cerrarEdicion();
    control.reiniciar();
    refrescar();
  }

  const controlEditar = conectarFormulario(formEditar, {
    validar: validarEdicionCarrito,
    alValido: guardarEdicionCarrito,
    leer: leerEdicionCarrito,
  });

  const control = conectarFormulario(form, { validar: validarVenta, alValido: cobrar, leer: leerPago });

  pintarUsuarioSesion();
  pintarFiltros();
  refrescar();

  Api.cargarProductos().then((lista) => {
    productos = lista;
    refrescar();
  });
})();
