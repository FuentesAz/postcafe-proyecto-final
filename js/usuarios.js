(function () {
  let usuarios = Api.listarUsuarios();

  const form = document.getElementById("form-usuario");
  const tabla = document.getElementById("tabla-usuarios");
  const tituloForm = document.getElementById("titulo-usr");
  const btnGuardar = document.getElementById("btn-guardar-usr");
  const btnCancelar = document.getElementById("btn-cancelar-usr");
  const ayudaClave = document.getElementById("ayuda-contrasena");
  const panelRestringido = document.getElementById("usuarios-restringido");
  const contenidoAdmin = document.getElementById("usuarios-contenido");

  form.elements.rol.innerHTML =
    '<option value="">Selecciona un rol</option>' +
    ROLES.map((r) => '<option value="' + r + '">' + r + "</option>").join("");

  function verificarRolAdmin() {
    const admin = esAdmin();
    if (panelRestringido) panelRestringido.classList.toggle("d-none", admin);
    if (contenidoAdmin) contenidoAdmin.classList.toggle("d-none", !admin);
    return admin;
  }

  function pintar() {
    const sesion = Api.obtenerSesion();
    tabla.innerHTML = usuarios.map((u) => {
      const activo = u.activo !== false;
      const esActual = sesion && sesion.id === u.id;
      return '<tr class="' + (activo ? "" : "table-light text-secondary") + '">' +
        "<td><strong>" + escaparHtml(u.nombre) + "</strong>" +
        (esActual ? ' <span class="badge text-bg-info ms-1">Tú</span>' : "") + "</td>" +
        "<td>" + escaparHtml(u.correo) + "</td>" +
        '<td><span class="badge ' + (u.rol === "Administrador" ? "text-bg-dark" : "text-bg-secondary") + '">' + escaparHtml(u.rol) + "</span></td>" +
        '<td><span class="badge ' + (activo ? "text-bg-success" : "text-bg-secondary") + '">' + (activo ? "Activo" : "Inactivo") + "</span></td>" +
        '<td class="text-end text-nowrap">' +
        '<button type="button" class="btn btn-sm btn-outline-primary me-1" data-accion="editar" data-id="' + u.id + '"><i class="bi bi-pencil"></i> Editar</button>' +
        (esActual
          ? ""
          : '<button type="button" class="btn btn-sm btn-outline-' + (activo ? "warning" : "success") + ' me-1" data-accion="estado" data-id="' + u.id + '">' +
            (activo ? "Desactivar" : "Activar") + "</button>" +
            '<button type="button" class="btn btn-sm btn-outline-danger" data-accion="eliminar" data-id="' + u.id + '" title="Eliminar"><i class="bi bi-trash"></i></button>') +
        "</td></tr>";
    }).join("");
  }

  function leerUsuario(f) {
    const datos = leerFormulario(f);
    const idActual = datos.id ? Number(datos.id) : null;
    datos.esEdicion = !!idActual;
    datos.correosExistentes = usuarios
      .filter((u) => u.id !== idActual)
      .map((u) => u.correo.toLowerCase());
    return datos;
  }

  function salirDeEdicion() {
    control.reiniciar();
    form.elements.id.value = "";
    if (tituloForm) tituloForm.textContent = "Registrar usuario";
    if (btnGuardar) btnGuardar.textContent = "Registrar usuario";
    if (btnCancelar) btnCancelar.classList.add("d-none");
    if (ayudaClave) ayudaClave.textContent = "Mínimo 8 caracteres, con al menos una letra y un número.";
  }

  tabla.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-accion]");
    if (!btn || !esAdmin()) return;
    const id = Number(btn.getAttribute("data-id"));
    const u = usuarios.find((x) => x.id === id);
    if (!u) return;
    const accion = btn.getAttribute("data-accion");

    if (accion === "editar") {
      control.reiniciar();
      form.elements.id.value = String(u.id);
      form.elements.nombre.value = u.nombre;
      form.elements.correo.value = u.correo;
      form.elements.rol.value = u.rol;
      form.elements.contrasena.value = "";
      form.elements.confirmacion.value = "";
      form.elements.confirmo.checked = true;
      if (tituloForm) tituloForm.textContent = "Editar usuario";
      if (btnGuardar) btnGuardar.textContent = "Guardar cambios";
      if (btnCancelar) btnCancelar.classList.remove("d-none");
      if (ayudaClave) ayudaClave.textContent = "Déjala en blanco si no deseas cambiar la contraseña.";
      form.elements.nombre.focus();
    } else if (accion === "estado") {
      const nuevoEstado = u.activo === false;
      const res = await Api.cambiarEstadoUsuario(id, nuevoEstado);
      if (!res || !res.ok) {
        avisar((res && res.error) || "No se pudo actualizar el estado.", "danger");
        return;
      }
      usuarios = Api.listarUsuarios();
      pintar();
      avisar(nuevoEstado ? "Usuario activado." : "Usuario desactivado.", "info");
    } else if (accion === "eliminar") {
      if (window.confirm("¿Eliminar permanentemente a \"" + u.nombre + "\"?")) {
        const res = await Api.eliminarUsuario(id);
        if (!res || !res.ok) {
          avisar((res && res.error) || "No se pudo eliminar el usuario.", "danger");
          return;
        }
        usuarios = Api.listarUsuarios();
        pintar();
        avisar("Usuario eliminado.", "info");
      }
    }
  });

  if (btnCancelar) btnCancelar.addEventListener("click", salirDeEdicion);

  const control = conectarFormulario(form, {
    validar: validarUsuario,
    leer: leerUsuario,
    alValido: async (datos) => {
      const editando = !!datos.id;
      const existente = editando ? usuarios.find((u) => u.id === Number(datos.id)) : null;
      const res = await Api.guardarUsuario({
        id: editando ? Number(datos.id) : undefined,
        nombre: datos.nombre.trim(),
        correo: datos.correo.trim(),
        contrasena: datos.contrasena || "",
        rol: datos.rol,
        activo: existente ? existente.activo !== false : true,
      });
      if (!res || !res.ok) {
        avisar((res && res.error) || "No se pudo guardar el usuario.", "danger");
        return;
      }
      usuarios = Api.listarUsuarios();
      salirDeEdicion();
      actualizarSesionEnMenu();
      pintar();
      avisar(editando ? "Usuario actualizado." : "Usuario registrado.", "success");
    },
  });

  window.alCambiarSesion = () => {
    if (verificarRolAdmin()) pintar();
  };

  if (verificarRolAdmin()) pintar();
  Api.cargarUsuarios().then((lista) => {
    usuarios = lista;
    if (verificarRolAdmin()) pintar();
  });
})();
