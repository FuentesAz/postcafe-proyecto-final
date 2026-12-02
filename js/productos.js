(function () {
  const categorias = Api.listarCategorias();
  let productos = Api.listarProductos();
  let filtroTexto = "";
  let filtroCat = 0;
  let filtroEstado = "todos";

  const form = document.getElementById("form-producto");
  const tabla = document.getElementById("tabla-productos");
  const titulo = document.getElementById("titulo-form");
  const btnCancelar = document.getElementById("btn-cancelar");
  const inputBuscar = document.getElementById("buscar-prod-tabla");
  const selectCat = document.getElementById("filtro-cat-tabla");
  const selectEstado = document.getElementById("filtro-estado-tabla");
  const avisoSoloLectura = document.getElementById("aviso-solo-lectura");

  form.elements.categoriaId.innerHTML =
    '<option value="">Selecciona una categoría</option>' +
    categorias.map((c) => '<option value="' + c.id + '">' + escaparHtml(c.nombre) + "</option>").join("");

  if (selectCat) {
    selectCat.innerHTML =
      '<option value="0">Todas las categorías</option>' +
      categorias.map((c) => '<option value="' + c.id + '">' + escaparHtml(c.nombre) + "</option>").join("");
  }

  function nombreCategoria(id) {
    const c = categorias.find((x) => x.id === id);
    return c ? c.nombre : "Sin categoría";
  }

  function aplicarPermisos() {
    const admin = esAdmin();
    if (avisoSoloLectura) avisoSoloLectura.classList.toggle("d-none", admin);
    Array.from(form.elements).forEach((el) => { el.disabled = !admin; });
  }

  function actualizarResumen() {
    const elTotal = document.getElementById("prod-total");
    const elActivos = document.getElementById("prod-activos");
    const elBajo = document.getElementById("prod-bajo");
    if (elTotal) elTotal.textContent = productos.length;
    if (elActivos) elActivos.textContent = productos.filter((p) => p.activo !== false).length;
    if (elBajo) elBajo.textContent = productos.filter((p) => p.activo !== false && p.existencias < 10).length;
  }

  function pintarTabla() {
    const admin = esAdmin();
    const q = filtroTexto.trim().toLowerCase();
    const filtrados = productos.filter((p) => {
      if (filtroCat !== 0 && p.categoriaId !== filtroCat) return false;
      if (filtroEstado === "activos" && p.activo === false) return false;
      if (filtroEstado === "inactivos" && p.activo !== false) return false;
      if (q && !p.nombre.toLowerCase().includes(q) && !(p.descripcion || "").toLowerCase().includes(q)) return false;
      return true;
    });

    actualizarResumen();

    if (filtrados.length === 0) {
      tabla.innerHTML = '<tr><td colspan="6" class="text-center text-secondary py-4">No hay productos que coincidan con el filtro.</td></tr>';
      return;
    }

    tabla.innerHTML = filtrados.map((p) => {
      const activo = p.activo !== false;
      const stock = estadoExistencias(p.existencias);
      return '<tr class="' + (activo ? "" : "table-light text-secondary") + '">' +
        "<td><strong>" + escaparHtml(p.nombre) + "</strong>" +
        (p.descripcion ? '<br><small class="text-secondary">' + escaparHtml(p.descripcion) + "</small>" : "") + "</td>" +
        "<td>" + escaparHtml(nombreCategoria(p.categoriaId)) + "</td>" +
        '<td class="text-end fw-semibold">' + formatearMoneda(p.precio) + "</td>" +
        '<td class="text-end"><span class="badge text-bg-' + stock.clase + '">' + p.existencias + "</span></td>" +
        '<td><span class="badge ' + (activo ? "text-bg-success" : "text-bg-secondary") + '">' + (activo ? "Activo" : "Inactivo") + "</span></td>" +
        '<td class="text-end text-nowrap">' +
        (admin
          ? '<button type="button" class="btn btn-sm btn-outline-primary me-1" data-accion="editar" data-id="' + p.id + '" title="Editar"><i class="bi bi-pencil"></i> Editar</button>' +
            '<button type="button" class="btn btn-sm btn-outline-' + (activo ? "warning" : "success") + ' me-1" data-accion="estado" data-id="' + p.id + '" title="' + (activo ? "Desactivar" : "Reactivar") + '">' +
            (activo ? "Desactivar" : "Activar") + "</button>" +
            '<button type="button" class="btn btn-sm btn-outline-danger" data-accion="eliminar" data-id="' + p.id + '" title="Eliminar"><i class="bi bi-trash"></i></button>'
          : '<span class="text-secondary small">Solo lectura</span>') +
        "</td></tr>";
    }).join("");
  }

  function leerProducto(f) {
    const datos = leerFormulario(f);
    const idActual = datos.id ? Number(datos.id) : null;
    datos.nombresExistentes = productos
      .filter((p) => p.id !== idActual)
      .map((p) => p.nombre.toLowerCase());
    return datos;
  }

  function salirDeEdicion() {
    control.reiniciar();
    form.elements.id.value = "";
    titulo.textContent = "Registrar producto";
    btnCancelar.classList.add("d-none");
  }

  async function guardar(datos) {
    const editando = !!datos.id;
    const existente = editando ? productos.find((p) => p.id === Number(datos.id)) : null;
    const res = await Api.guardarProducto({
      id: editando ? Number(datos.id) : undefined,
      nombre: datos.nombre.trim(),
      descripcion: datos.descripcion.trim(),
      precio: Number(datos.precio),
      existencias: Number(datos.existencias),
      categoriaId: Number(datos.categoriaId),
      activo: existente ? existente.activo !== false : true,
    });
    if (!res || !res.ok) {
      avisar((res && res.error) || "No se pudo guardar el producto.", "danger");
      return;
    }
    productos = Api.listarProductos();
    pintarTabla();
    salirDeEdicion();
    avisar(editando ? "Cambios guardados." : "Producto registrado.", "success");
  }

  tabla.addEventListener("click", async (ev) => {
    const boton = ev.target.closest("[data-accion]");
    if (!boton || !esAdmin()) return;
    const id = Number(boton.getAttribute("data-id"));
    const producto = productos.find((p) => p.id === id);
    if (!producto) return;
    const accion = boton.getAttribute("data-accion");

    if (accion === "editar") {
      form.elements.id.value = producto.id;
      form.elements.nombre.value = producto.nombre;
      form.elements.descripcion.value = producto.descripcion;
      form.elements.precio.value = producto.precio;
      form.elements.existencias.value = producto.existencias;
      form.elements.categoriaId.value = String(producto.categoriaId);
      titulo.textContent = "Editar producto";
      btnCancelar.classList.remove("d-none");
      form.elements.nombre.focus();
    } else if (accion === "estado") {
      const nuevoEstado = producto.activo === false;
      const res = await Api.cambiarEstadoProducto(id, nuevoEstado);
      if (!res || !res.ok) {
        avisar((res && res.error) || "No se pudo cambiar el estado.", "danger");
        return;
      }
      productos = Api.listarProductos();
      pintarTabla();
      avisar(nuevoEstado ? "Producto reactivado en el menú." : "Producto desactivado del menú.", "info");
    } else if (accion === "eliminar") {
      if (window.confirm("¿Eliminar \"" + producto.nombre + "\"? Si ya tiene ventas registradas se desactivará automáticamente.")) {
        const res = await Api.eliminarProducto(id);
        if (!res || !res.ok) {
          avisar((res && res.error) || "No se pudo eliminar el producto.", "danger");
          return;
        }
        productos = Api.listarProductos();
        pintarTabla();
        avisar(res.mensaje || "Producto eliminado.", res.desactivado ? "warning" : "info");
      }
    }
  });

  if (inputBuscar) inputBuscar.addEventListener("input", () => { filtroTexto = inputBuscar.value; pintarTabla(); });
  if (selectCat) selectCat.addEventListener("change", () => { filtroCat = Number(selectCat.value); pintarTabla(); });
  if (selectEstado) selectEstado.addEventListener("change", () => { filtroEstado = selectEstado.value; pintarTabla(); });

  btnCancelar.addEventListener("click", salirDeEdicion);
  window.alCambiarSesion = () => { aplicarPermisos(); pintarTabla(); };

  const control = conectarFormulario(form, { validar: validarProducto, alValido: guardar, leer: leerProducto });
  aplicarPermisos();
  pintarTabla();

  Api.cargarProductos().then((lista) => {
    productos = lista;
    pintarTabla();
  });
})();
