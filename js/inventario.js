(function () {
  const categorias = Api.listarCategorias();
  let productos = Api.listarProductos();
  let filtroTexto = "";
  let filtroEstado = "todos";

  const form = document.getElementById("form-inventario");
  const tabla = document.getElementById("tabla-inventario");
  const inputBuscar = document.getElementById("buscar-inv");
  const selectEstado = document.getElementById("filtro-inv-estado");

  function nombreCategoria(id) {
    const c = categorias.find((x) => x.id === id);
    return c ? c.nombre : "Sin categoría";
  }

  function pintarResumen() {
    const activos = productos.filter((p) => p.activo !== false);
    const disp = activos.filter((p) => p.existencias >= 10).length;
    const bajo = activos.filter((p) => p.existencias > 0 && p.existencias < 10).length;
    const agot = activos.filter((p) => p.existencias <= 0).length;
    const elD = document.getElementById("inv-disp");
    const elB = document.getElementById("inv-bajo");
    const elA = document.getElementById("inv-agot");
    if (elD) elD.textContent = disp;
    if (elB) elB.textContent = bajo;
    if (elA) elA.textContent = agot;
  }

  function pintar() {
    const q = filtroTexto.trim().toLowerCase();
    const activos = productos.filter((p) => p.activo !== false);
    pintarResumen();

    const filtrados = activos.filter((p) => {
      const st = estadoExistencias(p.existencias).clase;
      if (filtroEstado === "disponible" && st !== "success") return false;
      if (filtroEstado === "bajo" && st !== "warning") return false;
      if (filtroEstado === "agotado" && st !== "danger") return false;
      if (q && !p.nombre.toLowerCase().includes(q)) return false;
      return true;
    });

    tabla.innerHTML = filtrados.length ? filtrados.map((p) => {
      const estado = estadoExistencias(p.existencias);
      return "<tr><td><strong>" + escaparHtml(p.nombre) + "</strong></td>" +
        "<td>" + escaparHtml(nombreCategoria(p.categoriaId)) + "</td>" +
        '<td class="text-end fw-semibold">' + p.existencias + "</td>" +
        '<td><span class="badge text-bg-' + estado.clase + '">' + estado.texto + "</span></td>" +
        '<td class="text-end text-nowrap">' +
        '<button type="button" class="btn btn-sm btn-outline-success me-1" data-sumar="5" data-id="' + p.id + '" title="Sumar 5 unidades">+5</button>' +
        '<button type="button" class="btn btn-sm btn-outline-primary" data-seleccionar="' + p.id + '">Ajustar</button>' +
        "</td></tr>";
    }).join("") : '<tr><td colspan="5" class="text-center text-secondary py-4">Sin productos en ese estado.</td></tr>';

    const seleccionado = form.elements.productoId.value;
    form.elements.productoId.innerHTML =
      '<option value="">Selecciona un producto</option>' +
      activos.map((p) =>
        '<option value="' + p.id + '">' + escaparHtml(p.nombre) + " (hay " + p.existencias + ")</option>"
      ).join("");
    if (seleccionado) form.elements.productoId.value = seleccionado;
  }

  tabla.addEventListener("click", async (ev) => {
    const btnSumar = ev.target.closest("[data-sumar]");
    if (btnSumar) {
      const id = Number(btnSumar.getAttribute("data-id"));
      const prod = productos.find((p) => p.id === id);
      if (!prod) return;
      const res = await Api.actualizarExistencias(id, prod.existencias + 5);
      if (!res || !res.ok) {
        avisar((res && res.error) || "No se pudo actualizar.", "danger");
        return;
      }
      productos = Api.listarProductos();
      pintar();
      avisar("Se agregaron 5 unidades a " + prod.nombre + ".", "success");
      return;
    }

    const btnSel = ev.target.closest("[data-seleccionar]");
    if (btnSel) {
      const id = btnSel.getAttribute("data-seleccionar");
      const prod = productos.find((p) => p.id === Number(id));
      form.elements.productoId.value = id;
      if (prod) form.elements.cantidad.value = String(prod.existencias);
      form.elements.cantidad.focus();
    }
  });

  if (inputBuscar) inputBuscar.addEventListener("input", () => { filtroTexto = inputBuscar.value; pintar(); });
  if (selectEstado) selectEstado.addEventListener("change", () => { filtroEstado = selectEstado.value; pintar(); });

  const control = conectarFormulario(form, {
    validar: validarInventario,
    alValido: async (datos) => {
      const res = await Api.actualizarExistencias(Number(datos.productoId), Number(datos.cantidad));
      if (!res || !res.ok) {
        avisar((res && res.error) || "No se pudieron actualizar las existencias.", "danger");
        return;
      }
      productos = Api.listarProductos();
      control.reiniciar();
      pintar();
      const actualizado = res.producto;
      avisar("Existencias de " + actualizado.nombre + " actualizadas a " + actualizado.existencias +
        " (motivo: " + datos.motivo.toLowerCase() + ").", "success");
    },
  });

  pintar();
  Api.cargarProductos().then((lista) => {
    productos = lista;
    pintar();
  });
})();
