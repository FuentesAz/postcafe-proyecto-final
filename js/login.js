(function () {
  const form = document.getElementById("form-login");
  const btnMostrar = document.getElementById("btn-toggle-pass");
  const errorAuth = document.getElementById("login-error-general");

  if (form.elements.mostrar) {
    form.elements.mostrar.addEventListener("change", (ev) => {
      form.elements.contrasena.type = ev.target.checked ? "text" : "password";
    });
  }
  if (btnMostrar) {
    btnMostrar.addEventListener("click", () => {
      const visible = form.elements.contrasena.type === "text";
      form.elements.contrasena.type = visible ? "password" : "text";
      if (form.elements.mostrar) form.elements.mostrar.checked = !visible;
      btnMostrar.innerHTML = visible
        ? '<i class="bi bi-eye" aria-hidden="true"></i>'
        : '<i class="bi bi-eye-slash" aria-hidden="true"></i>';
    });
  }

  document.querySelectorAll("[data-demo-correo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      form.elements.correo.value = btn.getAttribute("data-demo-correo") || "";
      form.elements.contrasena.value = btn.getAttribute("data-demo-clave") || "";
      if (errorAuth) errorAuth.classList.add("d-none");
      form.elements.correo.focus();
    });
  });

  function destinoPostLogin() {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next") || "";
    const permitidas = ["index.html", "pos.html", "productos.html", "inventario.html", "usuarios.html", "ventas.html", "base-datos.html"];
    return permitidas.includes(next) ? next : "pos.html";
  }

  conectarFormulario(form, {
    validar: validarLogin,
    alValido: async (datos) => {
      if (errorAuth) errorAuth.classList.add("d-none");
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;

      const res = await Api.iniciarSesion(datos.correo.trim(), datos.contrasena);
      if (btn) btn.disabled = false;

      if (!res || !res.ok) {
        const msg = (res && res.error) || "Correo o contraseña incorrectos.";
        if (errorAuth) {
          errorAuth.textContent = msg;
          errorAuth.classList.remove("d-none");
        }
        avisar(msg, "danger");
        return;
      }

      actualizarSesionEnMenu();
      avisar("Bienvenido, " + res.sesion.nombre + " (" + res.sesion.rol + ").", "success");
      setTimeout(() => { window.location.href = destinoPostLogin(); }, 550);
    },
  });
})();
